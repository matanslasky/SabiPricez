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
    with ThreadPoolExecutor(max_workers=3) as pool:
        branches = list(pool.map(branch_file, m['branches']))
    args.output.mkdir(parents=True, exist_ok=True)
    for name, blob in branches:
        (args.output / name).write_bytes(blob)
    (args.output / 'branches.json').write_bytes(raw)
    print('Kept last published snapshot; retailer timestamps unchanged.')


if __name__ == '__main__':
    main()
