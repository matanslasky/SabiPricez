#!/usr/bin/env python3
"""Audit the products shown under each staple against the matching rules.

Reads the published data.json and reports, for every catalog item, which of the
displayed products the current config would no longer accept, and why. Use it
after a rule change to see exactly what the stricter matching removes, and after
a scrape to prove nothing mismatched is still on display.

    python scripts/audit-product-matches.py data.json
    python scripts/audit-product-matches.py data.json --strict   # exit 1 on any violation
"""

import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))

import scraper  # noqa: E402  (needs the repository root as the working directory)


def blocking_term(name, item):
    """The first rejection term that removes this name, or None when it passes."""
    for term in scraper.item_excludes(item):
        if term in name:
            return term
    return None


def keyword_hit(name, item):
    return next((kw for kw in item["keywords"] if scraper.matches_keyword(name, kw)), None)


def audit(payload, config, strict=False):
    items = {item["name"]: item for item in config["items"]}
    violations = []
    ambiguous = []
    rows = []

    shown = {}
    store_sets = {}
    for entry in payload.get("items", []):
        name = entry.get("name")
        products = []
        seen = set()
        for match in entry.get("matches", []):
            product = match.get("product") or ""
            if not product:
                continue
            store_sets.setdefault(name, set()).add(match.get("store"))
            if product not in seen:
                seen.add(product)
                products.append((product, match.get("store"), match.get("price")))
        shown[name] = products

    for item_name, products in shown.items():
        item = items.get(item_name)
        if not item:
            rows.append((item_name, len(products), 0, ["כלל הפריט אינו מוגדר ב-config.json"]))
            continue
        removed = []
        kept = 0
        for product, store, price in products:
            term = blocking_term(product, item)
            if term is None:
                kept += 1
            else:
                removed.append((product, store, price, term))
        rows.append((item_name, len(products), kept, removed))
        violations.extend({"item": item_name, **dict(product=p, store=s, price=pr, term=t)} for p, s, pr, t in removed)

    # A name that satisfies two catalog items cannot be compared under both.
    for item_name, products in shown.items():
        for product, _store, _price in products:
            hits = [other for other, other_item in items.items()
                    if other != item_name and keyword_hit(product, other_item) and blocking_term(product, other_item) is None]
            if hits:
                ambiguous.append({"item": item_name, "product": product, "also": hits})

    lost_stores = []
    for entry in payload.get("items", []):
        item_name = entry.get("name")
        item = items.get(item_name)
        if not item:
            continue
        before = {match.get("store") for match in entry.get("matches", [])}
        after = {match.get("store") for match in entry.get("matches", [])
                 if blocking_term(match.get("product") or "", item) is None}
        if before - after:
            lost_stores.append((item_name, sorted(s for s in before - after if s)))

    total_shown = sum(r[1] for r in rows)
    total_kept = sum(r[2] for r in rows)
    print(f"data.json: {payload.get('updated_at', 'unknown')} · {len(shown)} items · {total_shown} displayed products")
    print(f"accepted by the current rules: {total_kept} · rejected: {len(violations)}\n")
    for item_name, before, after, removed in rows:
        if not removed:
            continue
        print(f"{item_name}: {before} shown → {after} kept")
        for product, store, price, term in removed:
            print(f"    - [{term}] {product}  ({store}, ₪{price})")
    empty = [name for name, before, after, _ in rows if before and after == 0]
    if empty:
        print("\nItems that would lose every product (check the rules for these):")
        for name in empty:
            print(f"    - {name}")
    if lost_stores:
        print("\nStores that lose an item completely (nothing left to compare there):")
        for name, stores in lost_stores:
            print(f"    - {name}: {', '.join(stores)}")
    else:
        print("\nEvery item keeps at least one product in every store it had.")

    if ambiguous:
        print("\nProducts that also satisfy another catalog item:")
        for row in ambiguous:
            print(f"    - {row['item']}: {row['product']} → also {', '.join(row['also'])}")
    if strict and violations:
        print(f"\nFAIL: {len(violations)} displayed products are rejected by the current rules.")
        return 1
    return 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("payload", nargs="?", default="data.json")
    parser.add_argument("--config", default="config.json")
    parser.add_argument("--strict", action="store_true", help="exit 1 when a displayed product is rejected")
    args = parser.parse_args()
    payload = json.loads(Path(args.payload).read_text(encoding="utf-8"))
    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    return audit(payload, config, args.strict)


if __name__ == "__main__":
    raise SystemExit(main())
