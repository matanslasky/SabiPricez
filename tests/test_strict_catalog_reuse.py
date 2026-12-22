"""Offline replay of the read-only Pages recovery path."""
from datetime import datetime, timedelta
import json
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
RECOVER_SCRIPT = ROOT / 'scripts/recover-branch-catalog.py'
RECOVER = runpy.run_path(str(RECOVER_SCRIPT))['recover']
NOW = datetime(2026, 12, 22, 22, tzinfo=ZoneInfo('Asia/Jerusalem'))


class PublishedReuse(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.output = Path(self.tmp.name) / 'new'
        stamp = NOW - timedelta(hours=4)
        self.row = {'id': 'rami-levy-16', 'city': '6100', 'source': 'https://url.publishedprices.co.il/login#/RamiLevi',
                    'file': 'PriceFull7290058140886-001-016-20261222-180000.gz', 'asOf': stamp.isoformat(),
                    'count': 500, 'path': 'rami-levy-16-20261222-180000.json'}
        self.data = {'id': self.row['id'], 'asOf': self.row['asOf'],
                     'rows': [[str(i), 'item', str(i), 500, 'unit', '', ''] for i in range(500)]}
        self.manifest = {'version': 1, 'scope': 'jerusalem-efrat', 'branches': [self.row]}
        self.calls = []
        self.change_during_read = False

    def mock_pages(self, name, _size):
        self.calls.append(name)
        if name == 'branches.json':
            data = self.manifest
        elif name == self.row['path']:
            data = self.data
        else:
            raise AssertionError('Unexpected network read in fixture')
        raw = json.dumps(data).encode()
        if self.change_during_read and self.calls.count('branches.json') == 2:
            raw += b'\n'
        return data, raw

    def recover(self):
        with patch.dict(RECOVER.__globals__, {'get_json': self.mock_pages}):
            RECOVER(self.output, strict_reuse=True, now=NOW)

    def test_preserves_published_bytes_and_two_manifest_reads(self):
        self.recover()
        self.assertEqual(self.calls, ['branches.json', self.row['path'], 'branches.json'])
        self.assertEqual((self.output / 'branches.json').read_bytes(), json.dumps(self.manifest).encode())
        self.assertEqual((self.output / self.row['path']).read_bytes(), json.dumps(self.data).encode())

    def test_stale_directory_is_rejected_before_branch_download(self):
        self.row['asOf'] = (NOW - timedelta(hours=49)).isoformat()
        with self.assertRaisesRegex(ValueError, 'stale'):
            self.recover()
        self.assertEqual(self.calls, ['branches.json'])
        self.assertFalse(self.output.exists())

    def test_identity_or_rate_corruption_never_writes_output(self):
        for changed_item, changed_value in [('id', 'rami-levy-17'), ('rows', [])]:
            old = self.data[changed_item]
            self.data[changed_item] = changed_value
            with self.assertRaisesRegex(ValueError, 'disagrees'):
                self.recover()
            self.assertFalse(self.output.exists())
            self.data[changed_item] = old

    def test_moving_manifest_never_writes_output(self):
        self.change_during_read = True
        with self.assertRaisesRegex(ValueError, 'changed during recovery'):
            self.recover()
        self.assertFalse(self.output.exists())

    def test_unverified_attribution_never_writes_output(self):
        self.row['source'] = 'https://example.invalid/'
        with self.assertRaisesRegex(ValueError, 'provenance'):
            self.recover()
        self.assertFalse(self.output.exists())
