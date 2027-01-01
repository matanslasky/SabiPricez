#!/usr/bin/env python3
"""Build searchable Prices catalogs from verified retailer PriceFull files."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import json
from pathlib import Path
import re
import sys
import unicodedata
from zoneinfo import ZoneInfo

import israeli_prices as feeds
from israeli_prices.core.http import HttpClient
import over_mahsanei

TZ = ZoneInfo('Asia/Jerusalem')
ROOT = Path(__file__).resolve().parents[1]
CONFIG = json.loads((ROOT / 'catalog-pilot.json').read_text(encoding='utf-8'))
CITIES = CONFIG['cities']
PILOT = CONFIG['chains']
STAPLE_CONFIG = json.loads((ROOT / 'config.json').read_text(encoding='utf-8'))
STAPLES = STAPLE_CONFIG['items']
STAPLE_GUARDS = STAPLE_CONFIG.get('guards', {})
STAPLE_GUARD_FOR_CATEGORY = {'ירקות ופירות': 'produce', 'בשר ועוף': 'meat', 'חלב וביצים': 'dairy'}


def staple_excludes(item):
    """Merge the shared guards so branch catalogs reject the same products as the daily scrape."""
    terms = list(item.get('exclude') or [])
    terms.extend(STAPLE_GUARDS.get('non_food') or [])
    category_guard = STAPLE_GUARD_FOR_CATEGORY.get(item.get('category'))
    if category_guard:
        terms.extend(STAPLE_GUARDS.get(category_guard) or [])
    return list(dict.fromkeys(terms))
REQUIRED_CITIES = {'3000', '10044'}


def identifier(x):
    value = str(x)
    if not re.fullmatch(r'\d{1,12}', value):
        raise ValueError('Invalid retailer identifier')
    return str(int(value))


def norm(x):
    return ' '.join(unicodedata.normalize('NFKC', x or '').strip().split()).casefold()


def finite_positive(x):
    return x is not None and x.is_finite() and x > 0


PACKAGE_UNITS = {
    'גרם': ('g', 1), 'גרמים': ('g', 1), 'קילוגרם': ('g', 1000), 'קילו': ('g', 1000), 'ק"ג': ('g', 1000), 'קג': ('g', 1000),
    'מיליליטר': ('ml', 1), 'מ"ל': ('ml', 1), 'מל': ('ml', 1), 'ליטר': ('ml', 1000),
    'יחידה': ('unit', 1), 'יחידות': ('unit', 1),
}


def packaged_identity(item, size, pack_count):
    matches = PACKAGE_UNITS.get(norm(item.unit_qty))
    if matches and finite_positive(item.quantity):
        u, multiplier = matches
        size = f'{format((item.quantity * multiplier).normalize(), "f")} {u}'
    # A blank or 1 QtyInPackage describes the named sellable item by GTIN.
    # An explicit count above 1 remains part of the key, never inferred.
    pack_count = '' if pack_count in ('', '1') else pack_count
    return f'g:{item.gtin}:{norm(size)}:{pack_count}'


def sale_mode(item):
    if item.is_weighted is False:
        return 'unit'
    if item.is_weighted is not True:
        return '?'
    # Some feeds set the weight flag on fixed-size packs, or identify the price
    # unit as pieces / 100 g. Only estimate arbitrary weights when the retailer
    # confirms both the 1 kg unit and the same sell/rate amount.
    per_kg = re.fullmatch(r'(?:1\s*)?(?:קילוגרם|קילו|ק"ג|קג)(?:\s*1)?', norm(item.unit_of_measure))
    return 'kg' if per_kg and finite_positive(item.unit_price) and item.unit_price == item.price else '?'


# Shefa Birkat HaShem publishes shop overheads in the item list. They are not
# products and must not appear in a catalog someone searches or baskets.
SHEFA_NON_PRODUCTS = {'עלות משלוח', 'מחיר כללי כולל מע"מ', 'החזר פיקדון של מיחזור בקבוקים'}


def priced_rows(items, chain):
    found, conflicts = {}, set()
    for p in items:
        if not (p.name and p.name.strip() and p.item_code and finite_positive(p.price)):
            continue
        if chain == 'shefa-birkat-hashem' and norm(p.name) in {norm(x) for x in SHEFA_NON_PRODUCTS}:
            continue
        cents = p.price * 100
        # Carrefour 116 lists some ordinary multi-packs and detergents at one
        # agora. Treat that exact observed placeholder-like rate as unpriced;
        # do not try to infer a correction or apply this rule to other chains.
        if chain == 'carrefour' and cents == 1:
            continue
        if cents != cents.to_integral_value() or cents > 100000000:
            continue
        qty = format(p.quantity.normalize(), 'f') if finite_positive(p.quantity) else ''
        mode = sale_mode(p)
        size = f'{qty} {p.unit_qty}'.strip() if qty and p.unit_qty else ''
        pack_count = format(p.qty_in_package.normalize(), 'f') if finite_positive(p.qty_in_package) else ''
        # Internal codes only match within a chain when the published name AND size agree.
        # Weighted rows cannot be matched across chains by loosely similar names.
        if p.item_type == 1 and p.gtin and mode == 'unit':
            key = packaged_identity(p, size, pack_count)
        else:
            key = f'c:{chain}:{p.item_code}:{mode}:{norm(size)}:{pack_count}:{norm(p.name)}'
        row = [key, p.name.strip(), str(p.item_code), int(cents), mode, size, p.manufacturer or '']
        if key in found and (found[key][3], found[key][4]) != (row[3], row[4]):
            conflicts.add(key)
        found.setdefault(key, row)
    return [found[key] for key in sorted(found) if key not in conflicts]


def fresh(stamp):
    now = datetime.now(TZ)
    return stamp is not None and now - timedelta(hours=48) <= stamp.replace(tzinfo=TZ) <= now + timedelta(minutes=10)


def branch_price(chain, cfg, branch_info, refname, timestamp, catalog):
    sid, city, name, address, *brand = branch_info
    allowed_subs = [identifier(x) for x in cfg.get('subs') or [cfg['sub']]]
    if (identifier(catalog.store_id) != sid or identifier(catalog.sub_chain_id) not in allowed_subs
            or catalog.chain_id != cfg['id']):
        raise ValueError('PriceFull XML chain/sub-chain/store IDs do not match the verified physical branch')
    rows = priced_rows(catalog.items, chain)
    if len(rows) < 500:
        raise ValueError('catalog did not meet pilot completeness floor')
    branch = dict(id=f'{chain}-{sid}', name=name, address=address, city=city, brand=brand[0] if brand else cfg['brand'],
                  source=cfg['source'], file=refname, asOf=timestamp.replace(tzinfo=TZ).isoformat(), count=len(rows))
    print(f"{branch['id']} {branch['city']}: {len(rows)} items, {branch['file']}", flush=True)
    return branch, rows


SEED = ROOT / 'catalog-seed'


def seed_branch(chain, cfg, branch_info):
    """A verified snapshot committed to the repo, used only when a branch fails live.

    The retailer's own host is geo-blocked for CI and the public OVER archive
    rate-limits shared runner addresses, so one branch can be impossible to
    fetch on a given day. The seed carries its own timestamp and attribution:
    it is published as that date, never as today's price.
    """
    sid, city, name, address, *brand = branch_info
    branch_id = f'{chain}-{sid}'
    path = SEED / f'{branch_id}.json'
    if not path.is_file():
        raise ValueError('no committed seed')
    doc = json.loads(path.read_text(encoding='utf-8'))
    rows = doc.get('rows')
    if doc.get('id') != branch_id or not isinstance(rows, list) or len(rows) < 500:
        raise ValueError('seed disagrees with the branch')
    if not all(isinstance(r, list) and len(r) == 7 and isinstance(r[3], int) and r[3] > 1 for r in rows):
        raise ValueError('seed contains an invalid price or row')
    at = datetime.fromisoformat(doc['asOf'])
    if at.tzinfo is None:
        raise ValueError('seed timestamp has no timezone')
    stem = f"PriceFull{cfg['id']}-{int(cfg['sub']):03d}-{int(sid):03d}-"
    if not str(doc.get('file', '')).startswith(stem) or doc.get('via') != over_mahsanei.SOURCE:
        raise ValueError('seed file name or attribution disagrees with the branch')
    branch = dict(id=branch_id, name=name, address=address, city=city, brand=brand[0] if brand else cfg['brand'],
                  source=cfg['source'], file=doc['file'], asOf=doc['asOf'], count=len(rows), via=doc['via'])
    return branch, rows


def read_mahsanei_file(path):
    cfg = PILOT['mahsanei-hashuk']
    match = re.fullmatch(r'PriceFull7290661400001-003-242-(\d{8}-\d{6})\.gz', path.name, re.I)
    if not match:
        raise ValueError('Select the original PriceFull for Mahsanei HaShuk Efrat branch 242')
    at = datetime.strptime(match[1], '%Y%m%d-%H%M%S')
    if not fresh(at):
        raise ValueError('Local Efrat file is too old for a new snapshot')
    return branch_price('mahsanei-hashuk', cfg, cfg['branches'][0], path.name, at, feeds.parse(path))


def fetch_chain(inp):
    chain, local = inp
    cfg = PILOT[chain]
    client = HttpClient(timeout=9 if cfg.get('optional') else 18, retries=1 if cfg.get('optional') else 2)
    adapter = feeds.get_adapter(chain, client=client)
    if chain == 'mahsanei-hashuk' and local is not None:
        return [read_mahsanei_file(local)], []
    wanted = {b[0] for b in cfg['branches']}
    refs = {}
    try:
        # Main Rami Levy and Osher Ad portals list current PriceFull files but didn't
        # have Stores at validation. The physical ID/name/address mapping was verified
        # separately against official branch lists and aligned retailer-facing IDs.
        for ref in adapter.iter_files(feeds.FileType.PRICE_FULL):
            if ref.store_id is None:
                continue
            sid = identifier(ref.store_id)
            if sid in wanted and fresh(ref.published_at):
                refs.setdefault(sid, ref)
            if wanted == refs.keys():
                break
    except Exception as error:
        print(f"{chain}: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
    output, failed = [], []
    for branch in cfg['branches']:
        try:
            ref = refs[branch[0]]
            output.append(branch_price(chain, cfg, branch, ref.name, ref.published_at, feeds.parse(adapter.download(ref))))
        except Exception as error:
            print(f"{chain}-{branch[0]}: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
            failed.append(branch)
    client.close()
    archive = {'mahsanei-hashuk': over_mahsanei.MAHSANEI, 'carrefour': over_mahsanei.CARREFOUR}.get(chain)
    for branch in failed.copy():
        if archive and branch[0] == archive.store:
            try:
                name, stamp, catalog = over_mahsanei.read_latest(fresh, archive)
                row, codes = branch_price(chain, cfg, branch, name, stamp, catalog)
                row['via'] = over_mahsanei.SOURCE
                print(f'{row["id"]}: validated attributed OVER fallback', flush=True)
                output.append((row, codes))
                failed.remove(branch)
                continue
            except Exception as error:
                print(f'{chain}-{branch[0]} OVER fallback not usable: {type(error).__name__}: {error}', file=sys.stderr, flush=True)
        try:
            row, codes = seed_branch(chain, cfg, branch)
            print(f'{row["id"]}: live fetch unavailable, publishing the committed seed of {row["asOf"]}', flush=True)
            output.append((row, codes))
            failed.remove(branch)
        except Exception as error:
            print(f'{chain}-{branch[0]} seed not usable: {type(error).__name__}: {error}', file=sys.stderr, flush=True)
    return output, failed


def save(path, content):
    path.write_text(json.dumps(content, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--output', type=Path, default=ROOT / 'catalog')
    ap.add_argument('--mahsanei-pricefile', type=Path, help='Unmodified original Efrat branch 242 PriceFull file, if the portal is unreachable from this runner')
    ap.add_argument('--previous', type=Path, help='Verified previous artifact; used only to carry forward optional branch files with their original dates')
    opts = ap.parse_args()
    with ThreadPoolExecutor(max_workers=len(PILOT)) as executor:
        batches = dict(zip(PILOT, executor.map(fetch_chain, ((k,opts.mahsanei_pricefile) for k in PILOT))))
    if any(branch[1] in REQUIRED_CITIES for chain, (_, errors) in batches.items() if not PILOT[chain].get('optional') for branch in errors):
        raise SystemExit('Required pilot refresh incomplete; keeping the previous published snapshot and original dates.')
    opts.output.mkdir(parents=True, exist_ok=True)
    directory = [dict(id=id, name=name, address=address, brand=brand, source=source, city='10044', status='not-verified')
                 for id,name,address,brand,source in CONFIG['directoryOnly']]
    manifest = dict(version=1, scope='jerusalem-efrat', cities=CITIES, branches=[], directoryOnly=directory, staples=[dict(name=x['name'], category=x['category'], keywords=x['keywords'], exclude=staple_excludes(x)) for x in STAPLES])
    for chain,(entries,errors) in batches.items():
        for branch,rows in entries:
            filename = f"{branch['id']}-{refstamp(branch['asOf'])}.json"
            save(opts.output / filename, dict(id=branch['id'], asOf=branch['asOf'], rows=rows))
            branch['path'] = filename
            manifest['branches'].append(branch)
        for sid,city,name,address,*_ in errors:
            branch_id=f'{chain}-{sid}'
            carried=False
            if opts.previous is not None:
                try:
                    old=json.loads((opts.previous / 'branches.json').read_text(encoding='utf-8'))
                    if old.get('scope') != manifest['scope']:
                        raise ValueError('Previous scope mismatch')
                    previous=next(b for b in old['branches'] if b['id']==branch_id)
                    filename=f"{branch_id}-{refstamp(previous['asOf'])}.json"
                    data=json.loads((opts.previous / filename).read_text(encoding='utf-8'))
                    if data.get('id') != branch_id or data.get('asOf') != previous['asOf'] or len(data.get('rows', [])) != previous['count']:
                        raise ValueError('Previous catalog disagrees with previous directory')
                    save(opts.output / filename,data)
                    manifest['branches'].append(previous)
                    carried=True
                except (OSError, ValueError, KeyError, StopIteration) as e:
                    print(f'{branch_id}: previous optional catalog not recovered: {e}',file=sys.stderr)
            if not carried:
                manifest['directoryOnly'].append(dict(id=branch_id,name=name,address=address,city=city,brand=PILOT[chain]['brand'],source=PILOT[chain]['source'],status='unavailable'))
    save(opts.output / 'branches.json', manifest)
    for old in opts.output.glob('*.json'):
        if old.name not in {'branches.json', *(x['path'] for x in manifest['branches'])}:
            old.unlink()


def refstamp(s):
    return datetime.fromisoformat(s).strftime('%Y%m%d-%H%M%S')


if __name__ == '__main__':
    main()
