"""Read-only GitHub Pages guard for the fixed-weight pricing schema."""
import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
import json
import math
try:
    from scripts.legacy_carrefour import is_current, is_dizengoff, prepare, source_day
except ModuleNotFoundError:  # Direct CLI invocation puts scripts/ on sys.path.
    from legacy_carrefour import is_current, is_dizengoff, prepare, source_day
from pathlib import Path
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Asia/Jerusalem")
KNOWN = {"weight", "count"}


def issues(payload, config, today, previous=None):
    if payload.get("sale_mode_schema") != 1:
        return ["Waiting for the first price refresh with sale-mode metadata."]
    problems = []
    configured = {store["label"]: store for store in config["stores"]}
    actual = {store["label"]: store for store in payload["stores"]}
    if actual.keys() != configured.keys():
        problems.append("Configured store coverage does not match the price snapshot.")
    age = today - datetime.fromisoformat(payload["updated_at"]).date()
    if not timedelta(0) <= age <= timedelta(days=2):
        problems.append("Price snapshot is outside the 2-day publication window.")

    sources = payload.get("price_sources", {})
    match_counts, verified = Counter(), Counter()
    item_counts = defaultdict(set)
    recipe_modes = defaultdict(set)
    previous_counts = defaultdict(set)
    for item in (previous or {}).get("items", []):
        for match in item.get("matches", []):
            previous_counts[match["store"]].add(item["name"])
    recipe = {"Tomatoes": "weight", "Onions": "weight", "Eggs 12-Pack": "count", "Garlic": "count"}
    names = {item["name"] for item in config["items"]}
    if {item["name"] for item in payload["items"]} != names:
        problems.append("Price snapshot does not contain the configured catalog.")
    for item in payload["items"]:
        name = item["name"]
        has_known = False
        for match in item.get("matches", []):
            label = match["store"]
            mode = match.get("sale_mode")
            if label not in configured or mode not in KNOWN | {"unknown"}:
                problems.append(f"{name}: an offer has no valid store or explicit sale mode.")
                continue
            match_counts[label] += 1
            if mode not in KNOWN:
                continue
            price = float(match["price"])
            if not math.isfinite(price) or price <= 0:
                problems.append(f"{name}: an offer has an invalid shelf price.")
                continue
            has_known = True
            verified[label] += 1
            item_counts[label].add(name)
            for prefix, expected in recipe.items():
                if name.startswith(prefix + " (") and mode == expected:
                    recipe_modes[label].add(prefix)
        previously_listed = any(name in entries for entries in previous_counts.values())
        if not has_known and (item.get("matches") or previously_listed):
            problems.append(f"{name}: no offer with a verified sale mode.")

    for label, store in configured.items():
        source = sources.get(label) or {}
        kind = source.get("kind")
        if identity := store.get("feed_identity"):
            checked = {**identity, "store_id": store["store_id"].zfill(3)}
            if (actual.get(label, {}).get("store_id") != checked["store_id"] or source.get("feed_identity") != checked):
                problems.append(f"{label}: retailer branch identity is not verified.")
        optional = is_dizengoff(store)
        if optional and not is_dizengoff(actual.get(label, {})):
            problems.append(f"{label}: unexpected Carrefour store identity.")
        if optional and kind == "unavailable":
            if match_counts[label] or (source.get('day') is not None and source_day(source, today) is None):
                problems.append(f"{label}: unavailable legacy source cannot include price or promo rows or an invalid date.")
            continue
        if optional:
            if not is_current(source, today):
                problems.append(f"{label}: present legacy prices require a fresh verified Carrefour 116 snapshot.")
        else:
            day = date.fromisoformat(source["day"]) if source.get("day") else None
            if kind != "feed" or day is None:
                problems.append(f"{label}: no verified source date.")
            elif not timedelta(0) <= today - day <= timedelta(days=2):
                problems.append(f"{label}: supplier snapshot is too old or future-dated.")
        if not match_counts[label] or verified[label] * 100 < match_counts[label] * 95:
            problems.append(f"{label}: fewer than 95% of offers have verified sale modes.")
        # A thin supplier file is merged upstream, so a smaller catalog is not a
        # failure by itself. This floor only stops a snapshot that lost most of
        # the shop, so an empty or broken file can never replace good prices.
        old = len(previous_counts[label])
        if old and len(item_counts[label]) < math.ceil(old * .5):
            problems.append(f"{label}: fewer than half of its previous catalog would be published.")
    offered = sum(match_counts.values())
    previously_offered = sum(len(entries) for entries in previous_counts.values())
    if previously_offered and offered < math.ceil(previously_offered * .5):
        problems.append("Price snapshot keeps less than half of the previous offers.")
    if not any(modes == recipe.keys() for modes in recipe_modes.values()):
        problems.append("No single store can price the default shakshuka draft in the intended units.")
    return problems


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    parser.add_argument("--previous", type=Path)
    parser.add_argument("--prepare-for-publication", type=Path)
    args = parser.parse_args()
    try:
        read = lambda path: json.loads(path.read_text(encoding="utf-8"))
        today = datetime.now(TZ).date()
        config = read(Path("config.json"))
        candidate = read(args.data)
        if args.prepare_for_publication:
            candidate = prepare(candidate, config, today)
        problems = issues(candidate, config, today, read(args.previous) if args.previous else None)
        if args.prepare_for_publication and not problems:
            args.prepare_for_publication.write_text(json.dumps(candidate, ensure_ascii=False, indent=2), encoding="utf-8")
    except (OSError, KeyError, TypeError, ValueError) as err:
        problems = [f"Cannot verify price data: {err}"]
    for problem in problems:
        print(problem)
    if not problems:
        print("Price data can be deployed with fixed-weight controls.")
    return bool(problems)


if __name__ == "__main__":
    raise SystemExit(main())
