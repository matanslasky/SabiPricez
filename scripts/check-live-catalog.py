"""Trusted-control, cache-free release gate for the verified Prices branches."""
import argparse
from datetime import datetime, timedelta
import json
from pathlib import Path
from zoneinfo import ZoneInfo

TZ = ZoneInfo('Asia/Jerusalem')
OVER = 'https://www.over.org.il/projects/prices'
SOURCES = {
    'rami-levy-733': ('5000', '7290058140886-001-733', 'https://url.publishedprices.co.il/login#/RamiLevi'),
    'rami-levy-16': ('6100', '7290058140886-001-016', 'https://url.publishedprices.co.il/login#/RamiLevi'),
    'osher-ad-24': ('5000', '7290103152017-001-024', 'https://url.publishedprices.co.il/login#/osherad'),
    'dor-alon-524': ('5000', '7290492000005-001-524', 'https://url.publishedprices.co.il/login#/doralon'),
    'shufersal-1': ('5000', '7290027600007-001-001', 'https://prices.shufersal.co.il/'),
    'shuk-hayir-16': ('10044', '7290058148776-000-016', 'https://shuk-hayir.binaprojects.com/Main.aspx'),
    'mahsanei-hashuk-242': ('10044', '7290661400001-003-242', 'https://laibcatalog.co.il/mshuk/index.html'),
    'carrefour-116': ('5000', '7290055700007-001-116', 'https://prices.carrefour.co.il/'),
    'shefa-birkat-hashem-1': ('3780', '7290058134977-000-001', 'https://shefabirkathashem.binaprojects.com/Main.aspx'),
    'shefa-birkat-hashem-2': ('3780', '7290058134977-000-002', 'https://shefabirkathashem.binaprojects.com/Main.aspx'),
    'shefa-birkat-hashem-5': ('3780', '7290058134977-000-005', 'https://shefabirkathashem.binaprojects.com/Main.aspx'),
    'shefa-birkat-hashem-18': ('3780', '7290058134977-000-018', 'https://shefabirkathashem.binaprojects.com/Main.aspx'),
    'shefa-birkat-hashem-19': ('3780', '7290058134977-000-019', 'https://shefabirkathashem.binaprojects.com/Main.aspx'),
    'shefa-birkat-hashem-26': ('3780', '7290058134977-000-026', 'https://shefabirkathashem.binaprojects.com/Main.aspx'),
    'shefa-birkat-hashem-28': ('3780', '7290058134977-000-028', 'https://shefabirkathashem.binaprojects.com/Main.aspx'),
    'shefa-birkat-hashem-29': ('3780', '7290058134977-000-029', 'https://shefabirkathashem.binaprojects.com/Main.aspx'),
    'super-sapir-40': ('3780', '7290058156016-003-040', 'https://supersapir.binaprojects.com/Main.aspx'),
}


def check(root, scope, now):
    if scope not in {'current-defaults', 'include-carrefour-116'}:
        raise ValueError('Unknown release scope')
    manifest = json.loads((root / 'branches.json').read_text(encoding='utf-8'))
    if manifest.get('version') != 1 or manifest.get('scope') != 'jerusalem-efrat' or not manifest.get('staples'):
        raise ValueError('Unexpected manifest or missing staple rules')
    rows = manifest['branches']
    by_id = {row['id']: row for row in rows}
    directory_only = {row['id'] for row in manifest.get('directoryOnly', [])}
    if len(by_id) != len(rows) or 'rami-levy-17' in (by_id.keys() | directory_only):
        raise ValueError('Duplicate branch listings or retired Ayalon 017 found')
    required = set(SOURCES) if scope == 'include-carrefour-116' else set(SOURCES) - {'carrefour-116'}
    missing = required - by_id.keys()
    if missing:
        raise ValueError('Missing fresh branch files: ' + ', '.join(sorted(missing)))
    for branch in sorted(required | ({'carrefour-116'} & by_id.keys())):
        city, stem, source = SOURCES[branch]
        row = by_id[branch]
        at = datetime.fromisoformat(row['asOf'])
        if at.tzinfo is None or at.utcoffset() != at.astimezone(TZ).utcoffset() or not now - timedelta(hours=48) <= at <= now + timedelta(minutes=10):
            raise ValueError(f'{branch}: stale, future-dated or invalid timestamp')
        stamp = at.strftime('%Y%m%d-%H%M%S')
        path = f'{branch}-{stamp}.json'
        if (branch in directory_only or row['city'] != city or row['source'] != source or row['path'] != path
                or row['file'].lower() != f'PriceFull{stem}-{stamp}.gz'.lower()
                or (row.get('via') is not None and (branch not in {'mahsanei-hashuk-242', 'carrefour-116'} or row['via'] != OVER))):
            raise ValueError(f'{branch}: branch identity, dated file or source disagrees')
        payload = json.loads((root / path).read_text(encoding='utf-8'))
        count = row['count']
        prices = payload['rows']
        if (payload['id'] != branch or payload['asOf'] != row['asOf'] or type(count) is not int
                or count < 500 or count != len(prices) or len({p[0] for p in prices}) != count
                or any(type(p[3]) is not int or p[3] <= (1 if branch == 'carrefour-116' else 0) for p in prices)):
            raise ValueError(f'{branch}: invalid file content, price or completeness count')
        print(f'{branch}: {count} listings from {row.get("via") or source}, published {row["asOf"]}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--coverage', required=True, choices=('current-defaults', 'include-carrefour-116'))
    args = parser.parse_args()
    try:
        check(args.directory, args.coverage, datetime.now(TZ))
    except (OSError, ValueError, TypeError, KeyError, IndexError) as problem:
        parser.exit(1, f'Fresh-feed gate failed: {problem}\n')
