#!/usr/bin/env python3
"""Require current Efrat coverage and verify the catalog files before launch."""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

EXPECTED = ('shuk-hayir-16', 'mahsanei-hashuk-242')
root = Path(sys.argv[1])
manifest = json.loads((root / 'branches.json').read_text(encoding='utf-8'))
if manifest.get('scope') != 'jerusalem-efrat' or manifest.get('version') != 1:
    raise SystemExit('Unexpected branch catalog version or scope')
now = datetime.now(timezone.utc)
for id in EXPECTED:
    entries = [b for b in manifest['branches'] if b['id'] == id]
    if len(entries) != 1 or entries[0].get('city') != '10044':
        raise SystemExit(f'Missing freshly fetched Efrat branch: {id}')
    b = entries[0]
    at = datetime.fromisoformat(b['asOf'])
    if at.tzinfo is None or not now - timedelta(hours=48) <= at <= now + timedelta(minutes=10):
        raise SystemExit(f'Efrat price timestamp is stale or invalid: {id}')
    expected_path = f'{id}-{at:%Y%m%d-%H%M%S}.json'
    if b['path'] != expected_path:
        raise SystemExit(f'Unexpected Efrat branch file: {id}')
    data = json.loads((root / expected_path).read_text(encoding='utf-8'))
    if data['id'] != id or data['asOf'] != b['asOf'] or len(data['rows']) != b['count'] or b['count'] < 500:
        raise SystemExit(f'Efrat catalog failed its completeness checks: {id}')
    print(f'Verified Efrat {id}: {b["count"]} listed prices dated {b["asOf"]} ({"OVER archive" if b.get("via") else "retailer feed"})')
