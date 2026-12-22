"""Supported public OVER API fallback for the single Mahsanei HaShuk Efrat branch.

Privacy: queries contain only public branch codes and public product identifiers.
Source documentation: https://www.over.org.il/api (the Prices section).
"""
from datetime import datetime
from decimal import Decimal
import json
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from israeli_prices import PriceFile, PriceItem

BASE = 'https://www.over.org.il/api/prices/table/'
KEY = 'laib:mshuk'
STORE = '242'
SUB = '3'
DATASET = '8377b1b0-aa62-488a-bb41-0e99de206251'
SOURCE = 'https://www.over.org.il/projects/prices'
FILENAME = re.compile(r'PriceFull7290661400001-003-242-(\d{8}-\d{6})\.gz\Z', re.I)
CODE = re.compile(r'[0-9]{1,24}\Z')


def api(table, **params):
    url = BASE + table + '?' + urlencode(dict(chain=KEY, **params))
    req = Request(url, headers={'User-Agent':'SabiPricez catalog refresh', 'Accept':'application/json'})
    # This is a per-page timeout, not permission to accept partial data.
    # A transient read failure gets a bounded retry of the same request.
    # HTTP 429, unexpected sources, and invalid data still fail closed.
    for attempt in range(2):
        try:
            with urlopen(req, timeout=12) as res:
                if not res.url.startswith(BASE):
                    raise ValueError('Unexpected redirect from price API')
                blob = res.read(4_000_001)
            break
        except (TimeoutError, ConnectionError, URLError) as exc:
            if isinstance(exc, HTTPError):
                retryable = exc.code in (502, 503, 504)
            elif isinstance(exc, URLError):
                retryable = isinstance(exc.reason, (TimeoutError, ConnectionError))
            else:
                retryable = True
            if attempt or not retryable:
                raise
            print(f'OVER {table}: transient read failure; retrying this page once', flush=True)
            time.sleep(1.5)
    if len(blob) > 4_000_000:
        raise ValueError('Price API response too large')
    d = json.loads(blob, parse_float=Decimal)
    if d.get('table') != table or d.get('processed') is not False or not isinstance(d.get('rows'), list) or d.get('count') != len(d['rows']):
        raise ValueError('Unexpected price API response')
    return d


def coverage():
    rows = api('prices_coverage', store_id=STORE, order='-snapshot_date', limit=2)['rows']
    if not rows:
        raise ValueError('No Efrat branch coverage')
    r = rows[0]
    check_provenance(r, True)
    m = FILENAME.fullmatch(r['price_file'])
    if not m:
        raise ValueError('No recognized PriceFull name in coverage')
    pub = datetime.strptime(m[1], '%Y%m%d-%H%M%S')
    n = int(r['price_items'])
    if not 500 <= n <= 20000 or n != r['price_items'] or pub.date().isoformat() != r['snapshot_date']:
        raise ValueError('Coverage count or date did not match PriceFull filename')
    return r['price_file'], pub, n


def check_provenance(r, branch):
    if r.get('chain') != KEY or r.get('dataset_id') != DATASET:
        raise ValueError('Wrong chain or dataset')
    if branch and (r.get('store_id') != STORE or r.get('sub_chain_id') != SUB):
        raise ValueError('Wrong store or sub-chain')


def decimal(value):
    return Decimal(str(value)) if value not in ('', None) else None


def fetch_data(stamp, expected):
    by_code = {}
    today = stamp.date().isoformat()
    for offset in range(0,expected,1000):
        r = api('prices_market',store_id=STORE,current='true',limit=1000,order='item_code',offset=offset)
        if len(r['rows']) != min(1000,expected-offset) or r.get('has_more') != (offset+1000<expected):
            raise ValueError('Market rows do not match coverage count')
        for x in r['rows']:
            check_provenance(x, True)
            code=x['item_code']
            if x['as_of'] != today or x.get('is_current') is not True or not CODE.fullmatch(code) or code in by_code:
                raise ValueError('Market page contained wrong date, invalid or duplicate product')
            # The market view can contain later updates, whereas the pilot
            # promises one dated full catalog, not a mix with later prices.
            updated = datetime.fromisoformat(x['price_update_time'])
            if updated.tzinfo is not None or updated > stamp:
                raise ValueError('Market price update is inconsistent with the PriceFull timestamp')
            by_code[code]=x
        time.sleep(.4)
    out, codes = [], sorted(by_code)
    for offset in range(0,len(codes),250):
        batch=set(codes[offset:offset+250]); found={}
        p = api('prices_products',current='true',item_code=','.join(sorted(batch)),limit=700)
        if p.get('has_more'):
            raise ValueError('Product metadata was paginated unexpectedly')
        for meta in p['rows']:
            check_provenance(meta,False)
            code=meta['item_code']
            if code not in batch:  # endpoint tolerates leading zeros; match exact published code
                continue
            if code in found or meta.get('is_current') is not True:
                raise ValueError('Ambiguous product metadata')
            found[code]=meta
        if batch != found.keys():
            raise ValueError('Missing product metadata')
        for code, m in found.items():
            x=by_code[code]
            if x['is_weighted'] not in ('0','1') or m['item_type'] not in ('0','1') or any(x[k] != m[k] for k in ('is_weighted','unit_qty','unit_of_measure')) or decimal(x['quantity']) != decimal(m['quantity']):
                raise ValueError('Branch fields and product size metadata disagree')
            out.append(PriceItem(item_code=code, item_type=int(m['item_type']), name=x['item_name'], manufacturer=x['manufacturer_name'],
                                 unit_qty=x['unit_qty'], unit_of_measure=x['unit_of_measure'], quantity=decimal(x['quantity']),
                                 is_weighted=x['is_weighted']=='1', qty_in_package=decimal(m['qty_in_package']),
                                 price=decimal(x['item_price']), unit_price=decimal(x['unit_of_measure_price'])))
        time.sleep(.4)
    return PriceFile(chain_id='7290661400001', sub_chain_id=SUB, store_id=STORE, items=out)


def read_latest(is_fresh):
    name, stamp, expected = coverage()
    if not is_fresh(stamp):
        raise ValueError('PriceFull too old to refresh')
    blob = fetch_data(stamp, expected)
    if coverage() != (name, stamp, expected):
        raise ValueError('PriceFull metadata changed during download')
    return name, stamp, blob
