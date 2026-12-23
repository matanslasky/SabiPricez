"""Publication policy for the optional Carrefour City Dizengoff legacy feed."""
from datetime import date, timedelta

IDENTITY = {'chain_id': '7290055700007', 'sub_chain_id': '001', 'store_id': '116'}


def is_dizengoff(store):
    return store.get('chain') == 'YAYNO_BITAN_AND_CARREFOUR' and str(store.get('store_id')) == IDENTITY['store_id']


def source_day(source, today):
    try:
        raw = source['day']
        stamp = date.fromisoformat(raw)
    except (KeyError, TypeError, ValueError):
        return None
    return stamp if stamp.isoformat() == raw and stamp <= today else None


def is_current(source, today):
    day = source_day(source, today)
    return (source.get('kind') in {'feed', 'carrefour_cache'} and source.get('feed_identity') == IDENTITY
            and day is not None and today - day < timedelta(days=2))


def unavailable_source(source, today):
    # Retain only a date for the historical-status notice, never a price or promo.
    historical = source_day(source, today)
    return {'kind': 'unavailable', 'day': historical.isoformat() if historical else None}


def prepare(payload, config, today):
    """Remove optional, unverified legacy prices from a publication candidate.

    A valid fresh official file may supply legacy prices. The separately built
    OVER catalog can supply full-search prices, never legacy promotions.
    """
    sources = payload.setdefault('price_sources', {})
    caller = next((store for store in config['stores'] if is_dizengoff(store)), None)
    if not caller:
        return payload
    label = caller['label']
    source = sources.get(label) or {}
    actual = next((store for store in payload['stores'] if store.get('label') == label), {})
    # A mismatched storefront must be rejected by the validator, not rewritten.
    if not is_dizengoff(actual) or is_current(source, today):
        return payload
    sources[label] = unavailable_source(source, today)
    for item in payload['items']:
        item['matches'] = [match for match in item.get('matches', []) if match.get('store') != label]
        # Legacy aggregate history has no per-branch provenance. When this
        # branch is unavailable it cannot justify a current 30-day low claim.
        item['trend'] = {'days': item.get('trend', {}).get('days', 0)}
    return payload
