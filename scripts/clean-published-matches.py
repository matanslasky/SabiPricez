#!/usr/bin/env python3
"""Drop mismatched products from a published price snapshot, changing nothing else.

The daily scrape applies the catalog guards itself, so a fresh snapshot already
excludes the wrong products. This script exists for the window between a rule
change and the next successful refresh: it removes only the offers whose
product name fails the item's keywords, excludes and shared guards, and leaves
every remaining price, date, promo and store exactly as published.

    python scripts/clean-published-matches.py data.json --output /tmp/clean.json

No prices are created, adjusted or re-dated, and coverage validation still runs
on the result, so a snapshot that would lose a store is still refused.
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


def clean(payload, config, report=None):
    items = {item["name"]: item for item in config["items"]}
    cleaned = json.loads(json.dumps(payload))  # deep copy, keep field order
    removed, before_stores, after_stores = [], {}, {}
    for entry in cleaned.get("items", []):
        item = items.get(entry.get("name"))
        if not item:
            continue
        kept = []
        for match in entry.get("matches", []):
            product = match.get("product") or ""
            term = next((t for t in scraper.item_excludes(item) if t in product), None)
            before_stores.setdefault(entry["name"], set()).add(match.get("store"))
            if term is None:
                kept.append(match)
                after_stores.setdefault(entry["name"], set()).add(match.get("store"))
            else:
                removed.append({"item": entry["name"], "product": product, "store": match.get("store"),
                                "price": match.get("price"), "term": term})
        entry["matches"] = kept
    if report is not None:
        report.append({"removed": removed, "before": before_stores, "after": after_stores})
    return cleaned


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("payload", nargs="?", default="data.json")
    parser.add_argument("--config", default="config.json")
    parser.add_argument("--output", required=True)
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args()

    payload = json.loads(Path(args.payload).read_text(encoding="utf-8"))
    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    report = []
    cleaned = clean(payload, config, report)
    Path(args.output).write_text(json.dumps(cleaned, ensure_ascii=False, indent=2), encoding="utf-8")

    removed = report[0]["removed"]
    before, after = report[0]["before"], report[0]["after"]
    if not args.quiet:
        for row in removed:
            print(f"removed [{row['term']}] {row['product']}  ({row['store']}, ₪{row['price']})  under {row['item']}")
        lost = [(name, sorted(before[name] - after[name])) for name in before if before[name] - after[name]]
        print(f"\n{len(removed)} offers removed, {len(before)} items unchanged otherwise.")
        if lost:
            print("Stores that lose an item completely (the coverage gate will still run):")
            for name, stores in lost:
                print(f"    - {name}: {', '.join(s for s in stores if s)}")
        else:
            print("No item loses a store.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
