"""Offline fixtures for the trusted live-catalog and SHA guards."""
from datetime import datetime, timedelta
import json
from pathlib import Path
import runpy
from subprocess import run
from tempfile import TemporaryDirectory
import unittest
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
GATE = runpy.run_path(str(ROOT / 'scripts/check-live-catalog.py'))
NOW = datetime(2026, 12, 22, 22, tzinfo=ZoneInfo('Asia/Jerusalem'))


class LiveCatalogGate(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.manifest = {'version': 1, 'scope': 'jerusalem-efrat', 'staples': [{'name': 'test'}],
                         'branches': [], 'directoryOnly': []}
        for branch in GATE['SOURCES']:
            self.add_branch(branch)

    def write(self, name, value):
        (self.root / name).write_text(json.dumps(value), encoding='utf-8')

    def add_branch(self, branch, age=4, bad_price=None, via=None):
        city, stem, source = GATE['SOURCES'][branch]
        stamp = NOW - timedelta(hours=age)
        t = stamp.strftime('%Y%m%d-%H%M%S')
        self.manifest['branches'] = [b for b in self.manifest['branches'] if b['id'] != branch]
        row = {'id': branch, 'city': city, 'source': source, 'file': f'PriceFull{stem}-{t}.gz',
               'asOf': stamp.isoformat(), 'count': 500, 'path': f'{branch}-{t}.json'}
        if via:
            row['via'] = via
        self.manifest['branches'].append(row)
        prices = [[str(idx), f'fixture {idx}', str(idx), 500, 'unit', '', ''] for idx in range(500)]
        if bad_price is not None:
            prices[0][3] = bad_price
        self.write(row['path'], {'id': branch, 'asOf': row['asOf'], 'rows': prices})

    def check(self, scope='current-defaults'):
        self.write('branches.json', self.manifest)
        # Don't emit test fixture prices in the normal test log.
        from contextlib import redirect_stdout
        from io import StringIO
        with redirect_stdout(StringIO()):
            GATE['check'](self.root, scope, NOW)

    def test_default_scope_never_requires_unreleased_carrefour(self):
        self.manifest['branches'] = [b for b in self.manifest['branches'] if b['id'] != 'carrefour-116']
        self.check()
        with self.assertRaisesRegex(ValueError, 'Missing fresh branch files: carrefour-116'):
            self.check('include-carrefour-116')

    def test_fresh_attributed_carrefour_and_mahsanei_pass(self):
        for branch in ('carrefour-116', 'mahsanei-hashuk-242'):
            self.add_branch(branch, via=GATE['OVER'])
        self.check('include-carrefour-116')

    def test_stale_branch_files_fail_even_with_matching_counts(self):
        self.add_branch('mahsanei-hashuk-242', age=49, via=GATE['OVER'])
        with self.assertRaisesRegex(ValueError, 'stale'):
            self.check()

    def test_future_branch_file_fails(self):
        self.add_branch('shuk-hayir-16', age=-1)
        with self.assertRaisesRegex(ValueError, 'future-dated'):
            self.check()

    def test_retired_ayalon_is_rejected(self):
        self.manifest['directoryOnly'] = [{'id': 'rami-levy-17'}]
        with self.assertRaisesRegex(ValueError, 'retired Ayalon'):
            self.check()

    def test_carrefour_exact_branch_file_header_not_replaceable(self):
        row = next(b for b in self.manifest['branches'] if b['id'] == 'carrefour-116')
        row['file'] = row['file'].replace('-116-', '-117-')
        with self.assertRaisesRegex(ValueError, 'identity'):
            self.check('include-carrefour-116')

    def test_unattributed_archive_and_carrefour_placeholder_cannot_pass(self):
        self.add_branch('carrefour-116', via='https://example.invalid/')
        with self.assertRaisesRegex(ValueError, 'source disagrees'):
            self.check('include-carrefour-116')
        self.add_branch('carrefour-116', bad_price=1, via=GATE['OVER'])
        with self.assertRaisesRegex(ValueError, 'file content'):
            self.check('include-carrefour-116')

    def test_catalog_path_and_content_must_describe_same_branch(self):
        row = next(b for b in self.manifest['branches'] if b['id'] == 'shuk-hayir-16')
        payload = json.loads((self.root / row['path']).read_text())
        payload['id'] = 'carrefour-116'
        self.write(row['path'], payload)
        with self.assertRaisesRegex(ValueError, 'invalid file content'):
            self.check()


class CandidatePin(unittest.TestCase):
    def test_exact_branch_sha_and_moved_or_invalid_ref(self):
        with TemporaryDirectory() as folder:
            env = {'cwd': folder, 'check': True, 'capture_output': True, 'text': True}
            run(['git', 'init', '-b', 'sabi-fixture-preflight'], **env)
            for message in ('one', 'two'):
                run(['git', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
                     'commit', '--allow-empty', '-m', message], **env)
            first = run(['git', 'rev-parse', 'HEAD~1'], **env).stdout.strip()
            second = run(['git', 'rev-parse', 'HEAD'], **env).stdout.strip()
            cmd = ['bash', str(ROOT / 'scripts/pin-price-candidate.sh'), folder]
            for branch, sha, code in [('sabi-fixture-preflight', second, 0), ('sabi-fixture-preflight', first, 1),
                                      ('sabi-fixture-preflight', second[:9], 1), ('side', second, 1)]:
                result = run(cmd + [branch, sha], capture_output=True, text=True)
                self.assertEqual(result.returncode, code, result.stderr)
