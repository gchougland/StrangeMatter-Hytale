import java.nio.file.Files

plugins {
    `maven-publish`
    id("hytale-mod") version "0.8.1"
}

group = "com.hexvane"
version = "0.9.12"

val hytaleHome = providers.environmentVariable("APPDATA").map { "$it/Hytale/install/release/package/game/latest" }
val localServerJar = providers.gradleProperty("hytaleServerJar").orElse(hytaleHome.map { "$it/Server/HytaleServer.jar" })
val apiClasses = providers.gradleProperty("hytaleApiClasses").orElse(localServerJar)
repositories { mavenCentral() }
// Use the installed release API, including when the build helper stages a local copy.
hytale {
    serverJar.set(layout.file(localServerJar.map { file(it) }))
    assetsFile.set(layout.file(hytaleHome.map { file("$it/Assets.zip") }))
    addServerDependency.set(false)
    addAssetsDependency.set(false)
    disableSentry.set(true)
    runDir.set("run")
    // Hytale 0.8 ships no HytaleServer.aot(.config), and the hytale-mod plugin's runServer setup needs one in serverDir
    // or the whole configuration fails. Keep the real server jar (set above) and give runServer a stub folder with an
    // empty AOT config until the game ships one again. (Same workaround as Aetherhaven and Building Tools.)
    val realServerDir = file(localServerJar.get()).parentFile
    if (listOf("HytaleServer.aot.config", "HytaleServer.aot").none { realServerDir.resolve(it).exists() }) {
        val stub = layout.buildDirectory.dir("aot-stub").get().asFile
        stub.mkdirs()
        stub.resolve("HytaleServer.aot.config").takeIf { !it.exists() }?.writeText("")
        serverDir.set(stub)
    }
}
dependencies { compileOnly(files(apiClasses)); runtimeOnly(files(localServerJar)); testImplementation(files(apiClasses)) }
java { toolchain { languageVersion = JavaLanguageVersion.of(25) }; withSourcesJar() }
idea { module { isDownloadSources = true; isDownloadJavadoc = true } }
tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    // Compile only this plugin's explicit source inputs, never dependency sources.
    options.sourcepath = files("build/empty-sourcepath")
    options.compilerArgs.add("-implicit:none")
    options.compilerArgs.addAll(listOf("-Xlint:deprecation", "-Xlint:removal", "-Xmaxwarns", "10000", "-Xmaxerrs", "10000"))
}
tasks.named<Jar>("jar") {
    archiveBaseName = "StrangeMatter"
    from("LICENSE.txt") { into("META-INF") }
    // A prefab cache inside a jar is loaded instead of its prefab, unchecked; never ship it or editor backups.
    exclude("**/*.lpf", "**/*.bak")
}
tasks.named<ProcessResources>("processResources") { exclude("**/*.lpf", "**/*.bak") }
tasks.named<Jar>("sourcesJar") { from("LICENSE.txt") { into("META-INF") } }
val verifyGameplay by tasks.registering(JavaExec::class) {
    dependsOn(tasks.testClasses)
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass = "com.hexvane.strangematter.GameplayVerification"
    systemProperty("java.util.logging.manager", "com.hypixel.hytale.logger.backend.HytaleLogManager")
    enableAssertions = true
}
tasks.test { enabled = false } // Deterministic main-based checks need no external test framework.
val verifyTextureFootprint by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/diagnostics/check_reports.py")
}
val verifyResearchAdmin by tasks.registering(JavaExec::class) {
    dependsOn(tasks.testClasses)
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass = "com.hexvane.strangematter.research.ResearchAdminVerification"
    systemProperty("java.util.logging.manager", "com.hypixel.hytale.logger.backend.HytaleLogManager")
    enableAssertions = true
}
tasks.check { dependsOn(verifyTextureFootprint, verifyResearchAdmin) }
val verifyFixtureSwitches by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/fixture_toggles.py")
}
val verifyWarpGunArt by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/test_warp_gun_revision.py")
}
tasks.check { dependsOn(verifyFixtureSwitches, verifyWarpGunArt) }
val verifyDiagnosticReports by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/diagnostics/test_check_reports.py")
}
tasks.check { dependsOn(verifyDiagnosticReports) }
val verifyResonantRouting by tasks.registering(JavaExec::class) {
    dependsOn(tasks.testClasses)
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass = "com.hexvane.strangematter.machine.ResonantNetworkVerification"
    enableAssertions = true
}
tasks.check { dependsOn(verifyResonantRouting) }
val verifyFloorPanel by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/test_floor_panel.py")
}
tasks.check { dependsOn(verifyFloorPanel) }
val verifyOptionalBeacon by tasks.registering(JavaExec::class) {
    dependsOn(tasks.testClasses)
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass = "com.hexvane.strangematter.telemetry.BeaconVerification"
    enableAssertions = true
}
tasks.check { dependsOn(verifyOptionalBeacon) }
val verifyRecipeAssets by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_recipes.py")
}
val verifyUiAssets by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_validate_ui.py")
}
val verifySharedUi by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_shared_ui.py")
}
val verifyMachineSettingsUi by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_machine_settings_ui.py")
}
tasks.check { dependsOn(verifyMachineSettingsUi) }
tasks.check { dependsOn(verifySharedUi) }
val verifyLaboratoryUi by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_laboratory_ui.py")
}
val verifyCognitionGlyphs by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_cognition_glyphs.py")
}
val verifyResearchTreeLayout by tasks.registering(JavaExec::class) {
    dependsOn(tasks.testClasses)
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass = "com.hexvane.strangematter.research.ResearchTreeLayoutVerification"
    enableAssertions = true
}
val verifyTabletUi by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_tablet_ui.py")
}
val verifyDisciplineIcons by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_discipline_icons.py")
}
val verifyDisciplineMinerals by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/test_discipline_minerals.py")
}
tasks.check { dependsOn(verifyDisciplineMinerals) }

val verifyWarpGateStates by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/test_warp_gate_states.py")
}
tasks.check { dependsOn(verifyWarpGateStates) }

val verifyAnomalyMemories by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_anomaly_memories.py")
}
tasks.check { dependsOn(verifyAnomalyMemories) }
val verifyEffects by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_effects.py")
}
val verifyPresentation by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_validate_presentation.py")
}
val verifyMachineWork by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_machine_work.py")
}
val verifyHeldLights by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/test_held_light_fix.py")
}
val verifyResonatorGrip by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/test_resonator_grip.py")
}
val verifyTabletGrip by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/test_tablet_grip.py")
}
val verifyEnergeticPresentation by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_energetic_presentation.py")
}
val verifyClientAnimations by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_validate_blockyanim_client.py")
}
val verifyGrassStatusIcon by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_grass_status_icon.py")
}
val verifyThoughtwellEchoes by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_thoughtwell_echoes.py")
}
val verifyThoughtwellHallucinations by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_thoughtwell_hallucinations.py")
}
val verifySeamlessTerrain by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_seamless_terrain.py")
}
val verifyWarpBolts by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_warp_bolts.py")
}
val verifyPluginIdentity by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "-m", "unittest", "discover", "-s", "tools", "-p", "test_migrate_plugin_identity.py")
}
val verifyArchitectureSet by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/validate_architecture_set.py")
}
val verifyFurnitureSet by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_validate_furniture_set.py")
}
val verifyRealityForge by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_reality_forge.py")
}
val verifyNullifierPresentation by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_validate_nullifier.py")
}
val verifyNullifierContent by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/validate_nullifier_content.py")
}
val verifyWallSupport by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_block_support.py")
}
val verifyTexturePacking by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/assets/test_verify_texture_repack.py")
}
val verifyModelAtlases by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_validate_model_atlases.py")
}
tasks.check { dependsOn(verifyTexturePacking, verifyModelAtlases) }
val verifyAutomationArt by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_automation_art.py")
}
val verifyMachineInventories by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_machine_inventory_panel.py")
}
tasks.check { dependsOn(verifyAutomationArt, verifyMachineInventories) }
val verifyFactoryPickup by tasks.registering(Exec::class) {
    commandLine(providers.gradleProperty("pythonExecutable").orElse("python").get(), "tools/test_factory_pickup.py")
}
tasks.check { dependsOn(verifyFactoryPickup) }
tasks.check { dependsOn(verifyArchitectureSet, verifyFurnitureSet, verifyResonatorGrip, verifyTabletGrip, verifyRealityForge, verifyNullifierPresentation, verifyNullifierContent, verifyWallSupport) }
tasks.check { dependsOn(verifyGameplay, verifyRecipeAssets, verifyUiAssets, verifyLaboratoryUi, verifyCognitionGlyphs, verifyResearchTreeLayout, verifyTabletUi, verifyDisciplineIcons, verifyEffects, verifyPresentation, verifyMachineWork, verifyHeldLights, verifyEnergeticPresentation, verifyClientAnimations, verifyGrassStatusIcon, verifyThoughtwellEchoes, verifyThoughtwellHallucinations, verifySeamlessTerrain, verifyWarpBolts, verifyPluginIdentity) }
// Match Aetherhaven: the editor changes build/resources/main during a development
// run; copy those edits back only after the server exits. This is Copy, not Sync:
// generated output must never delete source assets or overwrite manifest metadata.
val syncAssets by tasks.registering(Copy::class) {
    group = "hytale"
    description = "Copy asset-editor changes from the development run back into source resources."
    from(layout.buildDirectory.dir("resources/main"))
    into(layout.projectDirectory.dir("src/main/resources"))
    exclude("manifest.json", "subplugin-packs/**")
    duplicatesStrategy = DuplicatesStrategy.INCLUDE
}

val prepareDevRun by tasks.registering {
    group = "hytale"
    description = "Preserve old jar-based development installs outside the active mods directory."
    doLast {
        val modDir = file("run/mods").toPath().toAbsolutePath().normalize()
        val backupDir = file("run/legacy-mods").toPath().toAbsolutePath().normalize()
        val runRoot = file("run").toPath().toAbsolutePath().normalize()
        check(modDir.startsWith(runRoot) && backupDir.startsWith(runRoot))
        modDir.toFile().listFiles { f -> f.isFile && f.name.matches(Regex("StrangeMatter-[0-9].*\\.jar")) }?.forEach { old ->
            Files.createDirectories(backupDir)
            Files.move(old.toPath(), backupDir.resolve("${System.currentTimeMillis()}-${old.name}"))
            logger.lifecycle("Preserved old development install: ${old.name} in run/legacy-mods")
        }
    }
}

afterEvaluate {
    val server = tasks.getByName("runServer") as JavaExec
    server.dependsOn(tasks.classes, prepareDevRun)
    server.jvmArgs = server.jvmArgs.orEmpty().filter { it.isNotBlank() }
    server.finalizedBy(syncAssets)
    tasks.register<JavaExec>("runServerNoSync") {
        group = "hytale"
        description = "Run the same development server without copying editor changes back to source."
        dependsOn(tasks.classes, prepareDevRun)
        classpath = server.classpath
        mainClass.set(server.mainClass)
        mainModule.set(server.mainModule)
        modularity.inferModulePath.set(server.modularity.inferModulePath)
        javaLauncher.set(server.javaLauncher)
        jvmArgs = server.jvmArgs.orEmpty()
        args = server.args.orEmpty()
        workingDir = server.workingDir
        systemProperties(server.systemProperties)
        environment(server.environment)
        standardInput = System.`in`
        enableAssertions = server.enableAssertions
    }
}

// Native world tests: the production jar plus the in-server fixtures, started as a plugin whose entry point is
// NativeWorldVerification. Run the jar on a real server (the Hytale MCP's server_start, or tools/verify-native-world.ps1)
// and read the log for NATIVE_WORLD_VERIFICATION_PASSED. It never goes to build/libs, so it can never be published.
val nativeWorldManifest by tasks.registering {
    val source = file("src/main/resources/manifest.json")
    val target = layout.buildDirectory.file("native-world/manifest/manifest.json")
    inputs.file(source)
    outputs.file(target)
    doLast {
        @Suppress("UNCHECKED_CAST")
        val manifest = groovy.json.JsonSlurper().parse(source) as MutableMap<String, Any?>
        manifest["Main"] = "com.hexvane.strangematter.equipment.NativeWorldVerification"
        manifest["Dependencies"] = mapOf("Hytale:Universe" to "*", "Hytale:Memories" to "*")
        val out = target.get().asFile
        out.parentFile.mkdirs()
        out.writeText(groovy.json.JsonOutput.prettyPrint(groovy.json.JsonOutput.toJson(manifest)), Charsets.UTF_8)
    }
}
val nativeWorldJar by tasks.registering(Jar::class) {
    group = "verification"
    description = "Build the native world test jar (mod plus in-server fixtures)."
    dependsOn(tasks.jar, tasks.testClasses)
    destinationDirectory = layout.buildDirectory.dir("native-world")
    archiveFileName = "StrangeMatter-NativeWorld.jar"
    duplicatesStrategy = DuplicatesStrategy.EXCLUDE
    from(nativeWorldManifest)
    from(tasks.jar.flatMap { it.archiveFile }.map { zipTree(it) }) { exclude("manifest.json") }
    from(sourceSets.test.get().output.classesDirs) {
        val root = "com/hexvane/strangematter"
        include("dev/zero/atlasaudit/*.class", "$root/diagnostics/*.class")
        include("$root/research/ResearchNoteVerification.class", "$root/research/GadgetEnergyResearchVerification*.class",
            "$root/research/ResearchUnlockVerification*.class", "$root/research/ResearchAdminVerification*.class",
            // Checks that build a PlayerRef need a running server since 0.8.
            "$root/research/ResearchVerification*.class", "$root/ui/LivePageVerification*.class",
            // ...and the helpers those two reach.
            "$root/ui/gadget/GadgetHudVerification*.class", "$root/research/ResearchBootstrapVerification*.class",
            "$root/research/ResearchPuzzleVerification*.class", "$root/research/ResearchStabilityVerification*.class")
        include("$root/machine/NativeMachineVerification.class", "$root/machine/NativeMachineWorkVerification.class",
            "$root/machine/NativePower*.class", "$root/machine/NativeNullifierContentVerification*.class",
            "$root/machine/MachineControlsVerification.class")
        listOf("anomaly", "automation", "ui", "effects", "block", "equipment").forEach { include("$root/$it/Native*.class") }
    }
    from("tools/diagnostics/atlas-audit-LICENSE.txt")
}

// CurseForge uploads: ./gradlew publishCurseForge. Settings are in gradle/curseforge.gradle.kts.
apply(from = "gradle/curseforge.gradle.kts")
