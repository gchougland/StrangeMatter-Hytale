"""Portable validation of the client's strict System.Text.Json Int32 animation fields.

JSON integer tokens decode as int; decimal/exponent tokens decode as float and
must be rejected even when their numeric value is integral (0.0 or 0e0).
The optional PowerShell verifier exercises System.Text.Json itself.
"""
import argparse
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def reject_constant(value):
    raise ValueError(f'Invalid JSON number: {value}')


def int32(value, name):
    if type(value) is not int or not -(2**31) <= value < 2**31:
        raise ValueError(f'{name}: expected an Int32 integer token')
    return value


def validate(text, name='<animation>'):
    root = json.loads(text, parse_constant=reject_constant)
    version = int32(root['formatVersion'], f'{name}: formatVersion')
    duration = int32(root['duration'], f'{name}: duration')
    if version != 1 or duration < 0:
        raise ValueError(f'{name}: invalid format or duration')
    count = 0
    for bone, tracks in root['nodeAnimations'].items():
        for track, keys in tracks.items():
            if not isinstance(keys, list):
                raise ValueError(f'{name}: {bone}.{track} must be an array')
            previous = -1
            for key in keys:
                time = int32(key['time'], f'{name}: {bone}.{track}.time')
                if time < 0 or time > duration or time <= previous:
                    raise ValueError(f'{name}: unordered or out of range keyframe on {bone}.{track}')
                previous = time
                count += 1
    return count


def validate_files(directory=ROOT / 'src/main/resources/Common'):
    files = sorted(directory.rglob('*.blockyanim'))
    if not files:
        raise ValueError(f'No animation files found in {directory}')
    keyframes = sum(validate(path.read_text(encoding='utf-8-sig'), str(path)) for path in files)
    print(f'CLIENT_ANIMATIONS_PASSED: {len(files)} animations, {keyframes} strict Int32 keyframes.')
    return len(files), keyframes


def validate_snapshot(path):
    rejected = 0
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            if '/Hoverboard/' not in name or not Path(name).match('Surf_*.blockyanim'):
                continue
            try:
                validate(archive.read(name).decode('utf-8-sig'), name)
            except (ValueError, KeyError, TypeError, AttributeError):
                rejected += 1
            else:
                raise ValueError(f'Expected the old client-invalid animation to fail: {name}')
    if rejected != 3:
        raise ValueError(f'Expected three legacy surfing clips, found {rejected}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--regression-snapshot', type=Path)
    args = parser.parse_args()
    validate_files()
    if args.regression_snapshot:
        validate_snapshot(args.regression_snapshot)
