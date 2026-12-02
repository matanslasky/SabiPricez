"""Refresh only the Carrefour store in data.json.

Carrefour's price host is reachable from Israel but blocked from GitHub's
runners, so the daily workflow cannot download it. Run this script from a
machine that can reach https://prices.carrefour.co.il (e.g. locally), then
commit the updated data.json/history.json.
"""

import json
import os
import re
import tempfile
import urllib.request
from datetime import datetime

import scraper

LISTING_URL = "https://prices.carrefour.co.il/"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read()


def list_files():
    html = fetch(LISTING_URL).decode("utf-8", "replace")
    match = re.search(r"const files = (\[.*?\]);", html, re.S)
    path_match = re.search(r"const path = '([^']+)'", html)
    if not match or not path_match:
        raise RuntimeError("Could not find the file listing on " + LISTING_URL)
    return json.loads(match.group(1)), path_match.group(1)


def newest(files, prefix, store_id):
    candidates = [
        f for f in files
        if f["name"].startswith(prefix) and f"-{store_id}-" in f["name"]
    ]
    if not candidates:
        return None
    return sorted(candidates, key=lambda f: f["name"], reverse=True)[0]


def download(file_entry, folder, date_path):
    path = os.path.join(folder, file_entry["name"])
    url = f"{LISTING_URL}{date_path}/{file_entry['name']}"
    with open(path, "wb") as f:
        f.write(fetch(url))
    return path


def build_matches(store_cfg, price_root, promos_by_code):
    results = {item["name"]: [] for item in scraper.config["items"]}
    seen = {item["name"]: set() for item in scraper.config["items"]}
    matched = 0

    for item_el in price_root.iter():
        if scraper.local_tag(item_el.tag) != "item":
            continue

        name = scraper.get_child_text(item_el, "ItemName")
        item_code = scraper.get_child_text(item_el, "ItemCode")
        price_updated = scraper.get_child_text(item_el, "PriceUpdateDate")[:10]
        if price_updated and price_updated < scraper.STALE_CUTOFF:
            continue

        price = scraper.safe_float(scraper.get_child_text(item_el, "ItemPrice"), 0.0)
        unit_price = scraper.safe_float(scraper.get_child_text(item_el, "UnitOfMeasurePrice"), 0.0)
        qty = scraper.safe_float(scraper.get_child_text(item_el, "Quantity"), 0.0)
        unit = scraper.get_child_text(item_el, "UnitOfMeasure")
        unit_qty = scraper.get_child_text(item_el, "UnitQty")
        is_weighted = scraper.get_child_text(item_el, "bIsWeighted") == "1"
        if price <= 0:
            continue

        item_promos = promos_by_code.get(item_code, [])
        promo_text_blob = " ".join(p["desc"] for p in item_promos)

        for cfg_item in scraper.config["items"]:
            if not (
                any(scraper.matches_keyword(name, kw) for kw in cfg_item["keywords"])
                and not any(ex in name for ex in cfg_item["exclude"])
                and not ("קפוא" in cfg_item["exclude"] and "קפוא" in promo_text_blob)
            ):
                continue

            norm_up, norm_unit = scraper.calc_normalized_unit_price(
                name, price, unit_price, unit, qty, unit_qty, is_weighted
            )
            dedup_key = (store_cfg["label"], name, round(price, 2))
            if dedup_key in seen[cfg_item["name"]]:
                continue
            seen[cfg_item["name"]].add(dedup_key)

            eff_up, promo_obj = scraper.resolve_best_promo(
                item_promos, price, norm_up, is_weighted
            )
            results[cfg_item["name"]].append({
                "store": store_cfg["label"],
                "short_store": store_cfg.get("short_name", store_cfg["label"]),
                "item_code": item_code,
                "product": name,
                "price": round(price, 2),
                "unit_price": norm_up,
                "effective_unit_price": eff_up,
                "unit": norm_unit,
                "price_updated": price_updated,
                "promo": promo_obj,
            })
            matched += 1

    return results, matched


def main():
    store_cfg = next(
        (s for s in scraper.config["stores"] if s["chain"] == "YAYNO_BITAN_AND_CARREFOUR"),
        None,
    )
    if store_cfg is None:
        raise SystemExit("No YAYNO_BITAN_AND_CARREFOUR store in config.json")

    store_id = store_cfg["store_id"].zfill(3)
    files, date_path = list_files()
    price_file = newest(files, "PriceFull", store_id)
    promo_file = newest(files, "PromoFull", store_id)
    if not price_file:
        raise SystemExit(f"No PriceFull file found for store {store_id}")

    print("Price:", price_file["name"])
    print("Promo:", promo_file["name"] if promo_file else "none")

    with tempfile.TemporaryDirectory() as tmp:
        price_root = scraper.read_xml(download(price_file, tmp, date_path))
        promos_by_code = {}
        if promo_file:
            promo_root = scraper.read_xml(download(promo_file, tmp, date_path))
            promos_by_code = scraper.parse_promos(promo_root)

    if price_root is None:
        raise SystemExit("Could not parse the downloaded price file")

    results, matched = build_matches(store_cfg, price_root, promos_by_code)
    covered = sum(1 for item in results if results[item])
    print(f"Carrefour matches: {matched} across {covered}/{len(results)} items")

    if not os.path.exists("data.json"):
        raise SystemExit("data.json is missing; run the main scraper first")

    with open("data.json", "r", encoding="utf-8") as f:
        payload = json.load(f)

    history = scraper.load_history()
    label = store_cfg["label"]
    items_payload = []

    for cfg_item in scraper.config["items"]:
        item_name = cfg_item["name"]
        existing = next(
            (it for it in payload.get("items", []) if it.get("name") == item_name),
            {},
        )
        kept = [
            m for m in existing.get("matches", [])
            if m.get("store") != label
        ]
        combined = sorted(
            kept + results[item_name],
            key=lambda m: m["effective_unit_price"],
        )[:15]
        trend = scraper.update_history_and_trend(history, item_name, combined)
        items_payload.append({
            "name": item_name,
            "category": cfg_item.get("category", "כללי"),
            "trend": trend,
            "matches": combined,
        })

    payload["stores"] = scraper.config["stores"]
    payload["items"] = items_payload
    payload["updated_at"] = datetime.now(scraper.TZ).strftime("%Y-%m-%d %H:%M")

    with open("data.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    with open(scraper.HISTORY_FILE, "w", encoding="utf-8") as f:
        json.dump(history, f, ensure_ascii=False, indent=2)

    print("Updated data.json and history.json")


if __name__ == "__main__":
    main()
