param([switch]$SkipBuild, [switch]$Benchmarks, [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9-]{5,90}$')][string]$RunName, [string]$PowerSnapshotRegion)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
    # The Gradle task nativeWorldJar packages the mod jar, the native fixtures and the test manifest.
    if (-not $SkipBuild) { & "$PSScriptRoot/build.ps1" -Tasks @('nativeWorldJar') }
    $gamePath = Join-Path $env:APPDATA 'Hytale/install/release/package/game/latest'
    $serverJar = Join-Path $projectRoot 'build/deps/HytaleServer.jar'
    if (-not (Test-Path -LiteralPath $serverJar)) { $serverJar = Join-Path $gamePath 'Server/HytaleServer.jar' }
    $assetsZip = Join-Path $gamePath 'Assets.zip'
    $nativeJar = Join-Path $projectRoot 'build/native-world/StrangeMatter-NativeWorld.jar'
    foreach ($required in @($serverJar, $assetsZip, $nativeJar)) {
        if (-not (Test-Path -LiteralPath $required)) { throw "Missing test input: $required. Build nativeWorldJar and install Hytale first." }
    }
    $javaCommand = Get-Command java -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
    if (-not $javaCommand -and $env:JAVA_HOME) { $javaCommand = Join-Path $env:JAVA_HOME 'bin/java.exe' }
    if (-not $javaCommand -or -not (Test-Path -LiteralPath $javaCommand)) {
        $javaCommand = Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE '.jdks') -Filter java.exe -Recurse -ErrorAction SilentlyContinue |
            Where-Object FullName -Match 'temurin-25' | Select-Object -ExpandProperty FullName -First 1
    }
    if (-not $javaCommand) { throw 'Java 25 was not found on PATH, in JAVA_HOME or under ~/.jdks.' }
    $runRoot = Join-Path $projectRoot $(if ($Benchmarks) { 'build/performance-runs' } else { 'build/native-world-run' })
    if (-not $RunName) { $RunName = (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '-' + ([guid]::NewGuid().ToString('N').Substring(0, 8)) }
    $runPath = Join-Path $runRoot $runName
    if (Test-Path -LiteralPath $runPath) { throw "Test run already exists: $runPath" }
    $modsPath = Join-Path $runPath 'mods'
    New-Item -ItemType Directory -Force $modsPath | Out-Null
    $snapshotCopy = $null
    $snapshotOriginal = $null
    $snapshotHash = $null
    if ($PowerSnapshotRegion) {
        $snapshotOriginal = (Resolve-Path -LiteralPath $PowerSnapshotRegion).Path
        if ([System.IO.Path]::GetFileName($snapshotOriginal) -ne '-2.0.region.bin') { throw 'The saved power probe accepts only the named -2.0.region.bin snapshot.' }
        $snapshotDirectory = Join-Path $runPath 'power-snapshot'
        New-Item -ItemType Directory -Path $snapshotDirectory | Out-Null
        $snapshotCopy = Join-Path $snapshotDirectory '-2.0.region.bin'
        $snapshotHash = (Get-FileHash -LiteralPath $snapshotOriginal -Algorithm SHA256).Hash
        Copy-Item -LiteralPath $snapshotOriginal -Destination $snapshotCopy
        if ((Get-FileHash -LiteralPath $snapshotCopy -Algorithm SHA256).Hash -ne $snapshotHash -or
            (Get-FileHash -LiteralPath $snapshotOriginal -Algorithm SHA256).Hash -ne $snapshotHash) {
            throw 'The snapshot changed while copying; the native probe will not read an inconsistent copy.'
        }
        Set-Content -LiteralPath (Join-Path $snapshotDirectory 'source-sha256.txt') -Value $snapshotHash -Encoding ascii
    }
    Copy-Item -LiteralPath $nativeJar -Destination (Join-Path $modsPath 'StrangeMatter-NativeWorld.jar')
    # This avoids Hytale 0.6.4's bare-mode first-run temporary-writer bug; this isolated file grants no user permissions.
    [System.IO.File]::WriteAllText((Join-Path $runPath 'permissions.json'), '{"users":{},"groups":{}}', [System.Text.UTF8Encoding]::new($false))
    Push-Location $runPath
    try {
        # The current server rejects bare mode's empty listener list. An ephemeral loopback
        # listener permits normal startup without exposing this isolated test to the network.
        $benchmarkFlag = '-Dstrangematter.benchmarks=' + $Benchmarks.IsPresent.ToString().ToLowerInvariant()
        $snapshotFlags = @()
        if ($snapshotCopy) { $snapshotFlags += '-Dstrangematter.powerSnapshotRegion=' + $snapshotCopy }
        # Windows PowerShell 5.1 turns redirected native stderr into error records; the exit code and log decide the result.
        $ErrorActionPreference = 'Continue'
        & $javaCommand -Xmx3G $benchmarkFlag @snapshotFlags -jar $serverJar --bind 127.0.0.1:0 --assets $assetsZip --disable-sentry --disable-file-watcher --auth-mode offline --log 'HytaleServer:INFO,PluginManager:INFO,Strange Matter|P:INFO' *> native-world.log
        $serverExit = $LASTEXITCODE
        $ErrorActionPreference = 'Stop'
        if ($snapshotCopy -and ((Get-FileHash -LiteralPath $snapshotCopy -Algorithm SHA256).Hash -ne $snapshotHash -or
            (Get-FileHash -LiteralPath $snapshotOriginal -Algorithm SHA256).Hash -ne $snapshotHash)) {
            throw 'Power snapshot integrity check failed: the original and disposable copy must remain byte-identical.'
        }
        $logPath = Join-Path $runPath 'native-world.log'
        Copy-Item -LiteralPath $logPath -Destination (Join-Path $runRoot 'native-world.log')
        $resultPath = Join-Path $runPath 'native-world-result.txt'
        if (Test-Path -LiteralPath $resultPath) { Copy-Item -LiteralPath $resultPath -Destination (Join-Path $runRoot 'native-world-result.txt') }
        $resultMarker = if ($Benchmarks) { 'NATIVE_BENCHMARKS' } else { 'NATIVE_WORLD_VERIFICATION' }
        $passed = Select-String -LiteralPath $logPath -Pattern "${resultMarker}_PASSED:" -Quiet
        $failed = Select-String -LiteralPath $logPath -Pattern "${resultMarker}_FAILED:" -Quiet
        if ($serverExit -ne 0 -or -not $passed -or $failed) { throw "Native world verification did not pass (server exit $serverExit). See $logPath" }
        if ($snapshotCopy -and -not (Select-String -LiteralPath $logPath -Pattern 'NATIVE_SAVED_POWER_REGION_VERIFICATION_PASSED:' -Quiet)) {
            throw "The requested saved-region probe did not pass. See $logPath"
        }
        & python (Join-Path $PSScriptRoot 'diagnostics/check_reports.py') --atlas (Join-Path $runPath 'atlas-audit-report.json')
        if ($LASTEXITCODE -ne 0) { throw "Atlas budget check failed. See $runPath" }
        Get-Content -LiteralPath $resultPath
        Write-Output "Isolated world and log: $runPath"
    } finally { Pop-Location }
} finally { Pop-Location }
