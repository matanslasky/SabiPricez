#!/usr/bin/env python3
"""Keep the last published catalog on a refresh failure without changing its dates."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen

BASE = 'https://matanslasky.github.io/SabiPricez/catalog/'
ROOT = Path(__file__).resolve().parents[1]
PART = re.compile(r'[a-z-]+-\d+-\d{8}-\d{6}\.json\Z')


def get_json(name, limit):
    with urlopen(Request(BASE + name, headers={'Accept': 'application/json'}), timeout=12) as response:
        if response.url != BASE + name:
            raise ValueError('Unexpected published catalog location')
        raw = response.read(limit + 1)
    if len(raw) > limit:
        raise ValueError('Unexpected published catalog length')
    return json.loads(raw), raw


def branch_file(b):
    name = b['path']
    if not PART.fullmatch(name) or not name.startswith(f"{b['id']}-") or not isinstance(b['count'], int) or not 500 <= b['count'] <= 100_000:
        raise ValueError('Invalid branch entry in published snapshot')
    if datetime.fromisoformat(b['asOf']).tzinfo is None:
        raise ValueError('Published snapshot lacks a price timezone')
    data, raw = get_json(name, 8_000_000)
    rows = data.get('rows')
    if not isinstance(rows, list) or data.get('id') != b['id'] or data.get('asOf') != b['asOf'] or len(rows) != b['count']:
        raise ValueError(f'Published branch file disagrees with directory: {b["id"]}')
    return name, raw


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--output', required=True, type=Path)
    args = ap.parse_args()
    m, raw = get_json('branches.json', 50_000)
    if m.get('version') != 1 or m.get('scope') != 'jerusalem-efrat' or not isinstance(m.get('branches'), list) or not 1 <= len(m['branches']) <= 50:
        raise ValueError('Published directory missing or incompatible')
    config = json.loads((ROOT / 'catalog-pilot.json').read_text(encoding='utf-8'))
    # Never bring back retired branch IDs (including old Ayalon mislabeled
    # as 017) or misidentified retailer files from a previously live deploy.
    expected = {f"{chain}-{row[0]}": (cfg['id'], int(cfg['sub']), int(row[0]), row[1])
                for chain, cfg in config['chains'].items() for row in cfg['branches']}
    def keep_entry(b):
        ref = re.fullmatch(r'PriceFull(\d+)-(\d+)-(\d+)-\d{8}-\d{6}\.(?:gz|xml)', b.get('file',''), re.I)
        return ref is not None and expected.get(b['id']) == (ref[1], int(ref[2]), int(ref[3]), b['city'])
    kept = [b for b in m['branches'] if keep_entry(b)]
    if not kept:
        raise ValueError('Previous catalog has no currently configured branch files')
    if len(kept) != len(m['branches']):
        m['branches'] = kept
        raw = (json.dumps(m, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8')
    with ThreadPoolExecutor(max_workers=3) as pool:
        branches = list(pool.map(branch_file, m['branches']))
    args.output.mkdir(parents=True, exist_ok=True)
    for name, blob in branches:
        (args.output / name).write_bytes(blob)
    (args.output / 'branches.json').write_bytes(raw)
    print('Kept last published snapshot; retailer timestamps unchanged.')


if __name__ == '__main__':
    main()
