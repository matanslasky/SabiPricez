#!/usr/bin/env python3
"""Keep the last published catalog on a refresh failure without changing its dates."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

BASE = 'https://matanslasky.github.io/SabiPricez/catalog/'
ROOT = Path(__file__).resolve().parents[1]
PART = re.compile(r'[a-z-]+-\d+-\d{8}-\d{6}\.json\Z')
TZ = ZoneInfo('Asia/Jerusalem')
OVER = 'https://www.over.org.il/projects/prices'
# The published directory grows with every branch the pilot adds (21 branches
# and the staple rules already pass 70 KB), so the cap must stay well above it.
MANIFEST_LIMIT = 500_000


def get_json(name, limit):
    with urlopen(Request(BASE + name, headers={'Accept': 'application/json'}), timeout=12) as response:
        if response.url != BASE + name:
            raise ValueError('Unexpected published catalog location')
        raw = response.read(limit + 1)
    if len(raw) > limit:
        raise ValueError('Unexpected published catalog length')
    return json.loads(raw), raw


def branch_file(b, *, strict=False):
    name = b['path']
    if not PART.fullmatch(name) or not name.startswith(f"{b['id']}-") or not isinstance(b['count'], int) or not 500 <= b['count'] <= 100_000:
        raise ValueError('Invalid branch entry in published snapshot')
    if datetime.fromisoformat(b['asOf']).tzinfo is None:
        raise ValueError('Published snapshot lacks a price timezone')
    data, raw = get_json(name, 8_000_000)
    rows = data.get('rows')
    if not isinstance(rows, list) or data.get('id') != b['id'] or data.get('asOf') != b['asOf'] or len(rows) != b['count']:
        raise ValueError(f'Published branch file disagrees with directory: {b["id"]}')
    if strict and (any(not isinstance(r, list) or len(r) != 7 or not isinstance(r[0], str)
                       or type(r[3]) is not int or r[3] <= 0 for r in rows)
                   or len({r[0] for r in rows}) != len(rows)):
        raise ValueError(f'Invalid published prices for {b["id"]}')
    return name, raw


def recover(output, *, strict_reuse=False, now=None):
    now = now or datetime.now(timezone.utc)
    m, raw = get_json('branches.json', MANIFEST_LIMIT)
    if m.get('version') != 1 or m.get('scope') != 'jerusalem-efrat' or not isinstance(m.get('branches'), list) or not 1 <= len(m['branches']) <= 50:
        raise ValueError('Published directory missing or incompatible')
    config = json.loads((ROOT / 'catalog-pilot.json').read_text(encoding='utf-8'))
    # Never bring back retired branch IDs (including old Ayalon mislabeled
    # as 017) or misidentified retailer files from a previously live deploy.
    def subs_of(cfg):
        return {int(x) for x in (cfg.get('subs') or [cfg['sub']])}
    expected = {f"{chain}-{row[0]}": (cfg['id'], subs_of(cfg), int(row[0]), row[1])
                for chain, cfg in config['chains'].items() for row in cfg['branches']}
    def keep_entry(b):
        ref = re.fullmatch(r'PriceFull(\d+)-(\d+)-(\d+)-\d{8}-\d{6}\.(?:gz|xml)', b.get('file',''), re.I)
        entry = expected.get(b['id'])
        return (ref is not None and entry is not None and entry[0] == ref[1] and int(ref[2]) in entry[1]
                and entry[2] == int(ref[3]) and entry[3] == b['city'])
    kept = [b for b in m['branches'] if keep_entry(b)]
    if not kept:
        raise ValueError('Previous catalog has no currently configured branch files')
    if strict_reuse:
        branch_ids = {b['id'] for b in m['branches']}
        if len(kept) != len(m['branches']) or len(branch_ids) != len(m['branches']):
            raise ValueError('Published catalog includes an unexpected or duplicate branch')
        sources = {f"{chain}-{row[0]}": cfg['source']
                   for chain, cfg in config['chains'].items() for row in cfg['branches']}
        directory_ids = {row['id'] for row in m.get('directoryOnly', [])}
        for b in kept:
            as_of = datetime.fromisoformat(b['asOf'])
            if (as_of.tzinfo is None or as_of.utcoffset() != as_of.astimezone(TZ).utcoffset()
                    or not now - timedelta(hours=48) <= as_of <= now + timedelta(minutes=10)):
                raise ValueError(f'Published catalog is stale or future-dated: {b["id"]}')
            stamp = as_of.strftime('%Y%m%d-%H%M%S')
            if (b['id'] in directory_ids or b['source'] != sources[b['id']] or b['path'] != f"{b['id']}-{stamp}.json"
                    or not re.search(rf'-{stamp}\.(?:gz|xml)\Z', b['file'], re.I)
                    or (b.get('via') is not None and (b['id'] not in {'mahsanei-hashuk-242', 'carrefour-116'} or b['via'] != OVER))):
                raise ValueError(f'Published branch has mismatched provenance or time: {b["id"]}')
    if len(kept) != len(m['branches']):
        m['branches'] = kept
        raw = (json.dumps(m, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8')
    with ThreadPoolExecutor(max_workers=3) as pool:
        branches = list(pool.map(lambda b: branch_file(b, strict=strict_reuse), m['branches']))
    if strict_reuse and get_json('branches.json', MANIFEST_LIMIT)[1] != raw:
        raise ValueError('Published manifest changed during recovery')
    output.mkdir(parents=True, exist_ok=not strict_reuse)
    for name, blob in branches:
        (output / name).write_bytes(blob)
    (output / 'branches.json').write_bytes(raw)
    print('Kept last published snapshot; retailer timestamps unchanged.')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--output', required=True, type=Path)
    ap.add_argument('--strict-reuse', action='store_true', help='Require the complete, fresh, unchanged published artifact')
    args = ap.parse_args()
    try:
        recover(args.output, strict_reuse=args.strict_reuse)
    except (OSError, TypeError, ValueError, KeyError, IndexError) as error:
        ap.exit(1, f'Could not verify the published branch catalog: {error}\n')


if __name__ == '__main__':
    main()
