#!/usr/bin/env python3
"""Build the small same-origin branch discovery directory, separate from prices.

CBS source: official 2024 locality point layer (EPSG:2039).
OVER source: retailers' current Stores data, no prices or shopper data.
Run in a venv with pyogrio and pyproj. See docs/store-directory.md.
"""
import argparse
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import string
import unicodedata
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
CBS = ('https://www.cbs.gov.il/he/publications/DocLib/2022/%D7%A7%D7%98%D7%9C%D7%95%D7%92/'
       '1.%20%D7%99%D7%99%D7%A9%D7%95%D7%91%D7%99%D7%9D%20%D7%95%D7%97%D7%9C%D7%95%D7%A7%D7%95%D7%AA%20'
       '%D7%92%D7%90%D7%95%D7%92%D7%A8%D7%A4%D7%99%D7%95%D7%AA/Localities_2024.gdb.zip')
API = 'https://www.over.org.il/api/prices/table/prices_stores'
OVER = 'https://www.over.org.il/projects/prices'
FOOD_EXCLUDED = {'bina:goodpharm', 'superpharm:superpharm', 'wolt:wolt'}  # pharmacies / delivery-only chain
KNOWN_CHAINS = dict(zip(('cerberus:ramilevi', 'cerberus:osherad', 'bina:shuk-hayir', 'laib:mshuk',
                         'cerberus:doralon', 'shufersal:shufersal', 'carrefour:carrefour'),
                        ('rami-levy', 'osher-ad', 'shuk-hayir', 'mahsanei-hashuk', 'dor-alon', 'shufersal', 'carrefour')))
HE_CHAIN = {'cerberus:doralon': 'דור אלון', 'cerberus:salachd': 'סאלח דבאח'}
CITY_ALIASES = {'10044': '3650'}  # Legacy Efrat picker ID, not a CBS locality code.
CITY_SEARCH = {'5000': ['תל אביב', 'יפו', 'תא', 'Tel Aviv', 'Jaffa'], '9000': ['בש', 'Beer Sheva', 'Beersheba'],
               '3000': ['י-ם', 'Jerusalem'], '3650': ['Efrata'], '2630': ['Kiryat Gat'],
               '6400': ['הרצליה', 'Herzliya'], '7900': ['פתח תקוה', 'Petah Tikva'],
               '8300': ['Rishon LeZion'], '8400': ['Rehovot'], '4000': ['Haifa']}


def normalize(value):
    stage = unicodedata.normalize('NFKD', value).casefold()
    stage = ''.join(ch for ch in stage if unicodedata.category(ch)[0] != 'M' and ch not in "'\"׳״’ʻ`“”")
    return ' '.join(''.join(ch if ch.isalnum() else ' ' for ch in stage).split())


def text(value, maxlen=150):
    if not isinstance(value, str):
        return ''
    return ' '.join(''.join(' ' if unicodedata.category(ch).startswith('C') else ch for ch in value).split())[:maxlen]


def number(value):
    s = str(value)
    return str(int(s)) if re.fullmatch(r'\d{1,10}', s) else ''


def consume_cbs(path):
    from pyogrio.raw import read
    from pyproj import Transformer
    meta, _, _, fields = read(path, read_geometry=False, columns=['SETL_CODE','HEB_NAME','ENG_NAME','X_COORD','Y_COORD'])
    if meta['crs'] != 'EPSG:2039':
        raise ValueError('Unexpected locality coordinate system')
    cols = dict(zip(meta['fields'], fields))
    project = Transformer.from_crs(meta['crs'],'EPSG:4326',always_xy=True)
    cities = {}
    for code,he,en,x,y in zip(*(cols[k] for k in ('SETL_CODE','HEB_NAME','ENG_NAME','X_COORD','Y_COORD'))):
        if not math.isfinite(code) or code != int(code):
            raise ValueError('Invalid CBS locality code')
        code, he, en = number(int(code)), text(he), text(en)
        lon, lat = project.transform(x,y)
        if not code or code in cities or not he or not (29 < lat < 34 and 33 < lon < 37):
            raise ValueError(f'Locality data failed validation for code {code}')
        aliases = [*CITY_SEARCH.get(code,[]), *([he.replace('קריית','קרית',1)] if he.startswith('קריית ') else [])]
        names = list(dict.fromkeys(x for x in (he,en,*aliases) if x))
        cities[code] = [he,names,round(lat,5),round(lon,5)]
    if len(cities) < 1200 or not all(x in cities for x in ('2600','3000','3650','4000','5000','6400','9000')):
        raise ValueError('Incomplete CBS locality layer')
    return cities


def fetch_pages():
    for offset in range(0, 9_000, 1_000):
        args = dict(current='true',limit=1000,order='chain,sub_chain_id,store_id',offset=offset)
        url = API+'?'+urlencode(args)
        with urlopen(Request(url,headers={'Accept':'application/json','User-Agent':'SabiPricez store directory'}),timeout=25) as r:
            if r.url != url or r.status != 200:
                raise ValueError('Unexpected store API location or status')
            raw = r.read(2_000_001)
        if len(raw)>2_000_000:
            raise ValueError('Store page is too large')
        doc = json.loads(raw)
        yield doc
        if not doc.get('has_more'):
            return
    raise ValueError('Overflow: directory did not reach its final page')


def load_rows(pages):
    rows = []
    for i,p in enumerate(pages):
        if p.get('table') != 'prices_stores' or p.get('processed') is not False or p.get('offset') != i*1000:
            raise ValueError('Wrong store table or pagination metadata')
        if p.get('count') != len(p['rows']) or not 0 < len(p['rows']) <= 1000 or type(p.get('has_more')) is not bool:
            raise ValueError('Wrong store row count')
        if p['has_more'] and len(p['rows']) != 1000:
            raise ValueError('Non-final store page is incomplete')
        rows.extend(p['rows'])
    if not rows or p['has_more'] or len(rows)<2000:
        raise ValueError('Premature end of source store list')
    return rows


def safe_pilot_ids(pilot):
    configured = {}
    for chain,cfg in pilot['chains'].items():
        for sid, city, *_ in cfg['branches']:
            if chain == 'rami-levy' and sid == '17':
                continue  # Pre-correction baseline: do not alias Rosh HaAyin to Ayalon.
            configured[(chain,cfg['sub'],sid)] = CITY_ALIASES.get(city,city)
    configured[('rami-levy','1','16')] = '6100'  # Independently audited Ayalon identity.
    return configured


def build(rows, cities, pilot):
    aliases = {}
    for code,data in cities.items():
        for label in data[1]:
            key = normalize(label)
            if key:
                aliases.setdefault(key,set()).add(code)
    expected = safe_pilot_ids(pilot)
    feeds, candidates, input_keys, skipped = set(), {}, set(), 0
    for row in rows:
        key = text(row['chain'],70); sid = number(row['store_id']); sub = number(row['sub_chain_id'])
        raw = (key, text(row['sub_chain_id']), text(row['store_id']))
        if raw in input_keys or row.get('is_current') is not True:
            raise ValueError('Duplicate or non-current page row')
        input_keys.add(raw)
        if key in FOOD_EXCLUDED or not key or not sid:
            skipped += 1
            continue
        name, address, brand = text(row['store_name']), text(row['address']), HE_CHAIN.get(key,text(row['chain_name']))
        if not name or re.search(r'(?<![א-ת])אונ[\s-]?ליין(?![א-ת])|(?<!\w)online(?!\w)',name,re.I):
            skipped += 1
            continue
        if not brand:
            brand = text(row.get('sub_chain_name'))
        brand = brand or name
        code = number(row.get('city_code'))
        if code not in cities:
            good = {next(iter(xs)) for value in (row.get('city'),row.get('city_raw'),name)
                    if len(xs := aliases.get(normalize(text(value)),set())) == 1}
            code = next(iter(good)) if len(good)==1 else '0'
        pilot_slug = KNOWN_CHAINS.get(key)
        if pilot_slug and expected.get((pilot_slug,sub,sid)) == code:
            branch = f'{pilot_slug}-{sid}'
        else:
            slug = re.sub('[^a-z]+','-',key).strip('-')
            if not slug:
                raise ValueError('Unknown store source key format')
            # Lossless numeric suffix for current retailer subchain and store IDs.
            # Remaining chain-key characters are encoded as alphabetic hex so
            # old client validators can preserve these new branch IDs.
            key_letters = key.encode().hex().translate(str.maketrans(string.hexdigits[:16], string.ascii_lowercase[:16]))
            branch = f'dir-{slug}-{key_letters}-{(sub or "0").zfill(10)}{sid.zfill(10)}'
        if branch in candidates:
            raise ValueError(f'Conflicting normalized retail identity: {branch}')
        # Include the chain in the picker when the raw branch label is only a neighborhood/name.
        shown = name if normalize(brand) in normalize(name) else f'{brand} · {name}'
        candidates[branch] = [code,shown,address,brand]
        feeds.add(key)
    if len(candidates)<1800 or len(feeds)<25 or len({v[0] for v in candidates.values()})<100:
        raise ValueError('Directory coverage unexpectedly low')
    cities = {'0':['יישוב לא מזוהה',['יישוב לא מזוהה'],None,None], **cities}
    return cities, candidates, feeds, skipped


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cbs-gdb',type=Path,required=True,help='Extracted official CBS Localities_2024.gdb')
    parser.add_argument('--pilot',type=Path,default=ROOT/'catalog-pilot.json')
    parser.add_argument('--output',type=Path,default=ROOT/'catalog/store-directory.json')
    parser.add_argument('--pages',type=Path,nargs='+',help='Optional verified original Stores pages, in pagination order, for reruns')
    args = parser.parse_args()
    cities = consume_cbs(args.cbs_gdb)
    if args.pages:
        docs = [json.loads(p.read_text()) for p in args.pages]
        # Stored pages only come from the bound source; use its HTTP capture time,
        # not the time someone reran the generator, when publishing a replay.
        stamp = datetime.fromtimestamp(min(p.stat().st_mtime for p in args.pages), timezone.utc)
    else:
        docs = list(fetch_pages())
        stamp = datetime.now(timezone.utc)
    rows=load_rows(docs)
    cities, branches, chains, skipped = build(rows,cities,json.loads(args.pilot.read_text()))
    directory = dict(version=1, fetchedAt=stamp.isoformat(timespec='seconds'), source={'branches':OVER,'localities':CBS},
                     aliases=CITY_ALIASES, cities=cities, branches=branches,
                     coverage=dict(sourceRows=len(rows), retailerFeeds=len(chains), omittedRows=skipped,
                                   unplacedBranches=sum(v[0]=='0' for v in branches.values()),
                                   officialLocalities=len(cities)-1))
    args.output.write_text(json.dumps(directory,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    print(f'{len(branches)} discoverable branches in {len({v[0] for v in branches.values() if v[0]!="0"})} resolved localities; '
          f'{directory["coverage"]["unplacedBranches"]} with no reliable city; {len(chains)} grocery feeds; '
          f'{len(cities)-1} official CBS localities; {skipped} filtered rows.')


if __name__ == '__main__':
    main()
