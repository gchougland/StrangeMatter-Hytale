"""Keep client integer-token validation strict without requiring PowerShell 7."""
import json
from pathlib import Path
import tempfile
import unittest

from validate_blockyanim_client import int32, validate, validate_files


def animation(times='0,1', duration='1', version='1'):
    keys = ','.join('{"time":' + token + '}' for token in times.split(','))
    return ('{"formatVersion":' + version + ',"duration":' + duration
            + ',"nodeAnimations":{"Root":{"position":[' + keys + ']}}}')


class ClientAnimations(unittest.TestCase):
    def test_integer_tokens_match_client_int32_rules(self):
        for token in ('0.0', '11.25', '0e0', '1E0', '2147483648', '-2147483649', 'true', '"0"', 'null'):
            with self.subTest(token=token), self.assertRaises(ValueError):
                validate(animation(token, duration='2147483647'))
        self.assertEqual(validate(animation('-0,2147483647', duration='2147483647')), 2)
        self.assertEqual(int32(json.loads('-2147483648'), 'minimum'), -(2**31))

    def test_duration_and_version_are_strict(self):
        for duration in ('1.0', '1e0', '-1', '2147483648', 'true'):
            with self.subTest(duration=duration), self.assertRaises(ValueError):
                validate(animation(duration=duration))
        for version in ('1.0', '1e0', '0', '2', 'true'):
            with self.subTest(version=version), self.assertRaises(ValueError):
                validate(animation(version=version))

    def test_frame_order_and_bounds(self):
        for times in ('-1', '2', '0,0', '1,0'):
            with self.subTest(times=times), self.assertRaises(ValueError):
                validate(animation(times))
        self.assertEqual(validate(animation()), 2)
        self.assertEqual(validate(animation('0', duration='0')), 1)

    def test_invalid_json_and_track_shape(self):
        for text in ('{', animation('NaN'), animation('Infinity'), animation().replace('[{"time":0},{"time":1}]', '{}')):
            with self.subTest(text=text), self.assertRaises(ValueError):
                validate(text)

    def test_missing_assets_do_not_pass_silently(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(ValueError):
                validate_files(Path(directory))

    def test_shipped_animations(self):
        files, frames = validate_files()
        self.assertGreater(files, 0)
        self.assertGreater(frames, 0)


if __name__ == '__main__':
    unittest.main()
