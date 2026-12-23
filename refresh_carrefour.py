"""Refresh only the Carrefour store in data.json.

Carrefour's price host is reachable from Israel but blocked from GitHub's
runners, so the daily workflow cannot download it. Run this script from a
machine that can reach https://prices.carrefour.co.il (e.g. locally), then
commit the updated data.json/history.json.

The raw PriceFull/PromoFull files are also stored in carrefour_cache/, so the
CI run can keep parsing real files (and re-match new basket items) even while
it cannot download from Carrefour itself.
"""

import json
import os
import re
from tempfile import TemporaryDirectory
import urllib.request
from datetime import datetime, timedelta

import scraper
from scripts import legacy_carrefour

LISTING_URL = "https://prices.carrefour.co.il/"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read()


def list_files(date_path=None):
    url = LISTING_URL
    if date_path:
        url = f"{LISTING_URL}?date={date_path}"
    html = fetch(url).decode("utf-8", "replace")
    match = re.search(r"const files = (\[.*?\]);", html, re.S)
    path_match = re.search(r"const path = '([^']+)'", html)
    if not match or not path_match:
        raise RuntimeError("Could not find the file listing on " + url)
    return json.loads(match.group(1)), path_match.group(1)


def newest(files, prefix, store_id):
    candidates = [
        f for f in files
        if f["name"].startswith(prefix) and f"-{store_id}-" in f["name"]
    ]
    if not candidates:
        return None
    return sorted(candidates, key=lambda f: f["name"], reverse=True)[0]


def find_latest_listing(store_id, days=7):
    """Newest day that already has a PriceFull file for this store.

    Stores' files appear during the night, so the newest folder can be
    incomplete; walk back until the store shows up.
    """
    today = datetime.now(scraper.TZ).date()
    for offset in range(days + 1):
        day = today - timedelta(days=offset)
        date_path = day.strftime("%Y%m%d")
        try:
            files, date_path = list_files(date_path)
        except Exception as e:
            print(f"Listing {date_path}: {e}")
            continue
        price_file = newest(files, "PriceFull", store_id)
        if price_file:
            return price_file, newest(files, "PromoFull", store_id), date_path
        print(f"No PriceFull for store {store_id} in {date_path}")
    raise SystemExit(f"No PriceFull file found for store {store_id} in the last {days} days")


def bump_service_worker(stamp):
    """Version the service worker so the Pages deploy picks up new data.

    data.json is not in deploy-ui.yml's path trigger (editing that file needs a
    token with the `workflow` scope), so bumping sw.js triggers the deploy.
    """
    path = "sw.js"
    if not os.path.exists(path):
        return
    with open(path, "r", encoding="utf-8") as f:
        text = f.read()
    updated = re.sub(
        r"const CACHE_NAME = 'sabipricez-[^']*';",
        f"const CACHE_NAME = 'sabipricez-{stamp}';",
        text,
        count=1,
    )
    if updated != text:
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(updated)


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
        sale = scraper.sale_metadata(item_el)
        is_weighted = sale["sale_mode"] == "weight"
        if price <= 0.01:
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
            dedup_key = (store_cfg["label"], name, round(price, 2), sale["sale_mode"])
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
                **sale,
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
    price_file, promo_file, date_path = find_latest_listing(store_id)

    print("Price:", price_file["name"])
    print("Promo:", promo_file["name"] if promo_file else "none")

    cache_dir = scraper.CARREFOUR_CACHE_DIR
    os.makedirs(cache_dir, exist_ok=True)
    pinned = {**store_cfg, 'feed_identity': {k: v for k, v in legacy_carrefour.IDENTITY.items() if k != 'store_id'}}
    # Do not replace the historical official files until a candidate passes.
    with TemporaryDirectory(dir=cache_dir) as staging:
        if os.path.basename(price_file['name']) != price_file['name']:
            raise SystemExit('Unsafe Carrefour filename')
        price_path = download(price_file, staging, date_path)
        price_root = scraper.read_xml(price_path)
        source = scraper.price_source(price_path, 'carrefour_cache') or {}
        source['feed_identity'] = dict(legacy_carrefour.IDENTITY)
        if (not scraper.expected_feed_file(pinned, price_path, price_root, 'PriceFull')
                or not legacy_carrefour.is_current(source, scraper.TODAY)):
            raise SystemExit('No fresh verified official Carrefour 116 PriceFull; prior cache unchanged')
        promos_by_code = {}
        verified_promo = None
        if promo_file and os.path.basename(promo_file['name']) == promo_file['name']:
            promo_path = download(promo_file, staging, date_path)
            promo_root = scraper.read_xml(promo_path)
            promo_source = scraper.price_source(promo_path) or {}
            if (scraper.expected_feed_file(pinned, promo_path, promo_root, 'PromoFull')
                    and promo_source.get('day') == source['day']):
                promos_by_code = scraper.parse_promos(promo_root, require_current_interval=True)
                verified_promo = promo_path
        results, matched = build_matches(store_cfg, price_root, promos_by_code)
        if not matched:
            raise SystemExit('No matched Carrefour offers; prior cache unchanged')
        for path in (price_path, verified_promo):
            if path:
                os.replace(path, os.path.join(cache_dir, os.path.basename(path)))
        with open(os.path.join(cache_dir, 'meta.json'), 'w', encoding='utf-8') as f:
            json.dump({'store': store_cfg['label'], 'store_id': store_id, 'date_path': date_path,
                       'price_file': os.path.basename(price_path),
                       'promo_file': os.path.basename(verified_promo) if verified_promo else None,
                       'refreshed_at': datetime.now(scraper.TZ).strftime('%Y-%m-%d %H:%M')},
                      f, ensure_ascii=False, indent=2)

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
        combined = scraper.retain_matches(kept + results[item_name])
        trend = scraper.update_history_and_trend(history, item_name, combined)
        items_payload.append({
            "name": item_name,
            "category": cfg_item.get("category", "כללי"),
            "trend": trend,
            "matches": combined,
        })

    payload["stores"] = scraper.config["stores"]
    payload["items"] = items_payload
    payload.setdefault("price_sources", {})[label] = source
    payload["sale_mode_schema"] = 1
    updated_at = datetime.now(scraper.TZ)
    payload["updated_at"] = updated_at.strftime("%Y-%m-%d %H:%M")

    with open("data.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    with open(scraper.HISTORY_FILE, "w", encoding="utf-8") as f:
        json.dump(history, f, ensure_ascii=False, indent=2)

    bump_service_worker(updated_at.strftime("%Y%m%d%H%M"))

    print("Updated data.json, history.json and cached Carrefour files")


if __name__ == "__main__":
    main()
