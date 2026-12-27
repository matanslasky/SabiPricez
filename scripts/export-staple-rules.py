#!/usr/bin/env python3
"""Publish the current staple matching rules for the browser's branch catalogs.

The branch catalogs are built by a separate workflow and may be reused from an
older snapshot, whose manifest still carries the rules of the day it was built.
This file is generated from config.json at deploy time, so a rule change reaches
the per-branch comparison even when the catalogs themselves are reused.

    python scripts/export-staple-rules.py --output _site/catalog/staples-rules.json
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


def build(config):
    return {"version": 1,
            "staples": [dict(name=item["name"], category=item["category"],
                             keywords=list(item["keywords"]), exclude=scraper.item_excludes(item))
                        for item in config["items"]]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", default="config.json")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    payload = build(config)
    Path(args.output).write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {len(payload['staples'])} staple rules to {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
