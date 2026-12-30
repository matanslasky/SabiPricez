import glob
import gzip
import json
import math
import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from scripts import legacy_carrefour

with open("config.json", "r", encoding="utf-8") as f:
    config = json.load(f)

try:
    TZ = ZoneInfo("Asia/Jerusalem")
except ZoneInfoNotFoundError:
    TZ = datetime.now().astimezone().tzinfo
TODAY = datetime.now(TZ).date()
TODAY_STR = TODAY.strftime("%Y-%m-%d")
STALE_CUTOFF = (TODAY - timedelta(days=365)).strftime("%Y-%m-%d")
HISTORY_CUTOFF = (TODAY - timedelta(days=30)).strftime("%Y-%m-%d")
HISTORY_FILE = "history.json"
CARREFOUR_CACHE_DIR = "carrefour_cache"

IGNORE_PROMO_TERMS = (
    "קופון", "פיצוי", "הנחת עובד", "תו זהב", "מצטרפים", "במתנה", 'ח"ע', "הטבת",
)
CLUB_TERMS = ("מועדון", "אשראי", "פלטינה", "חברי", "שופרסל כארד")
CONDITIONAL_TERMS = (
    "בקנייה מעל", "בקניה מעל", "מעל 50", "מעל 75", "מעל 100", "מעל 150", "מעל 200",
)


def local_tag(tag):
    return tag.split("}")[-1].lower()


def get_child_text(el, tag_name):
    target = tag_name.lower()
    for c in el:
        if local_tag(c.tag) == target and c.text:
            return c.text.strip()
    return ""


def get_child_float(el, *tag_names):
    for name in tag_names:
        txt = get_child_text(el, name)
        if txt:
            val = safe_float(txt, 0.0)
            if val > 0:
                return val
    return 0.0


def safe_float(val, default=0.0):
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def read_xml(path):
    try:
        raw = gzip.open(path, "rb").read() if path.endswith(".gz") else open(path, "rb").read()
        try:
            return ET.fromstring(raw)
        except ET.ParseError:
            for enc in ("utf-8-sig", "utf-16", "windows-1255", "iso-8859-8"):
                try:
                    return ET.fromstring(raw.decode(enc))
                except Exception:
                    continue
        return None
    except Exception as e:
        print(f"Error reading {path}: {e}")
        return None


def find_chain_dir(chain_norm):
    target = chain_norm.replace("_", "").lower()
    for root_dir, dirs, _ in os.walk("."):
        dirs[:] = [d for d in dirs if d not in (".git", ".github", "__pycache__")]
        for d in dirs:
            if d.replace("_", "").lower() == target:
                return os.path.join(root_dir, d)
    return None


def matches_keyword(name, kw):
    return re.search(rf"(?<![א-ת]){re.escape(kw)}(?![א-ת])", name) is not None


# Shared rejection terms, so a new catalog item cannot repeat a known mismatch.
# non_food applies to every item; the category guards apply to fresh departments,
# where a drink, snack, prepared dish, pickle or cleaning product is never the item.
GUARDS = config.get("guards", {})
GUARD_FOR_CATEGORY = {"ירקות ופירות": "produce", "בשר ועוף": "meat", "חלב וביצים": "dairy"}


def item_excludes(item, guards=None):
    """Every rejection term that applies to one catalog item."""
    guards = GUARDS if guards is None else guards
    terms = list(item.get("exclude") or [])
    terms.extend(guards.get("non_food") or [])
    category_guard = GUARD_FOR_CATEGORY.get(item.get("category"))
    if category_guard:
        terms.extend(guards.get(category_guard) or [])
    return terms


def matches_item(name, item, guards=None):
    """True when a feed name is the catalog item, not a similar product."""
    if not any(matches_keyword(name, kw) for kw in item["keywords"]):
        return False
    return not any(term in name for term in item_excludes(item, guards))


def parse_weight_from_name(name, price):
    """Fallback when XML mislabels a weighted package (e.g. 800g lentils) as 'יחידות'."""
    m_kg = re.search(r"(\d+(?:\.\d+)?)\s*(?:ק\"ג|קג|קילו)", name)
    if m_kg:
        val = safe_float(m_kg.group(1), 0.0)
        if 0.1 <= val <= 25:
            return round(price / val, 2), 'ק"ג'
    m_g = re.search(r"(\d+(?:\.\d+)?)\s*(?:גרם|גר|ג')", name)
    if m_g:
        val = safe_float(m_g.group(1), 0.0)
        if 50 <= val <= 5000:
            return round(price / (val / 1000.0), 2), 'ק"ג'
    return None, None


def sale_metadata(item_el):
    """Use the feed's sell-by-weight flag, not its normalized comparison rate."""
    flag = get_child_text(item_el, "bIsWeighted")
    if flag == "1":
        return {"sale_mode": "weight"}
    if flag != "0":
        return {"sale_mode": "unknown"}
    result = {"sale_mode": "count"}
    qty = safe_float(get_child_text(item_el, "Quantity"))
    unit = get_child_text(item_el, "UnitQty")
    if math.isfinite(qty) and qty > 0 and unit:
        result.update(package_quantity=qty, package_unit=unit)
    return result


def price_source(file_path, kind="feed"):
    match = re.search(r"-(\d{8})(?:-|\.gz|\.xml)", os.path.basename(file_path), re.I)
    if not match:
        return None
    try:
        day = datetime.strptime(match[1], "%Y%m%d").date()
    except ValueError:
        return None
    return {"kind": kind, "day": day.isoformat()}


def expected_feed_file(store, file_path, root, prefix):
    """Check both the filename and the retailer's XML header for a pinned store."""
    identity = store.get("feed_identity")
    if not identity or root is None:
        return not identity and root is not None
    expected = (identity["chain_id"], identity["sub_chain_id"], store["store_id"].zfill(3))
    fn = re.fullmatch(r"(PriceFull|PromoFull)(\d+)-(\d{3})-(\d{3})-\d{8}-\d{6}\.(?:gz|xml)",
                      os.path.basename(file_path), re.IGNORECASE)
    header = tuple(get_child_text(root, field) for field in ("ChainID", "SubChainID", "StoreID"))
    return (fn is not None and fn[1].lower() == prefix.lower() and fn.groups()[1:] == expected
            and header[0] == expected[0] and tuple(x.zfill(3) for x in header[1:]) == expected[1:])


def previous_store_is_same(previous_payload, store):
    identity = store.get("feed_identity")
    if not identity:
        return True
    label = store["label"]
    old_store = next((x for x in previous_payload.get("stores", []) if x.get("label") == label), {})
    old_source = previous_payload.get("price_sources", {}).get(label, {})
    expected = {**identity, "store_id": store["store_id"].zfill(3)}
    return old_store.get("store_id") == expected["store_id"] and old_source.get("feed_identity") == expected


def retain_matches(matches):
    """Keep catalog ordering and a verified alternative for each store/sale mode."""
    ranked = sorted(matches, key=lambda match: match["effective_unit_price"])
    selected = ranked[:15]
    covered = {(m["store"], m.get("sale_mode", "unknown")) for m in selected}
    for match in ranked[15:]:
        key = (match["store"], match.get("sale_mode", "unknown"))
        if key not in covered:
            selected.append(match)
            covered.add(key)
    return selected


def calc_normalized_unit_price(name, price, unit_price, unit, qty, unit_qty, is_weighted):
    if is_weighted:
        return round(price, 2), 'ק"ג'

    uq = (unit_qty or "").replace(" ", "").lower()
    if qty > 0 and uq:
        if "קילו" in uq or 'ק"ג' in uq or "קג" in uq:
            return round(price / qty, 2), 'ק"ג'
        if "גר" in uq or "ג'" in uq:
            return round(price / (qty / 1000.0), 2), 'ק"ג'
        if "מילי" in uq or 'מ"ל' in uq or "מל" in uq:
            return round(price / (qty / 1000.0), 2), "ליטר"
        if "ליטר" in uq:
            return round(price / qty, 2), "ליטר"

    up = unit_price if unit_price > 0 else price
    u = (unit or "").replace(" ", "").lower()
    if "100" in u and ("גר" in u or "ג'" in u):
        mult = 1000 if (up < 0.5 and price >= 5) else 10
        return round(up * mult, 2), 'ק"ג'
    if "100" in u and ("מל" in u or 'מ"ל' in u or "מילי" in u):
        mult = 1000 if (up < 0.5 and price >= 5) else 10
        return round(up * mult, 2), "ליטר"
    if u in ("גרם", "גרמים", "ג'"):
        return round(up * 1000, 2), 'ק"ג'
    if "קילו" in u or 'ק"ג' in u or "קג" in u:
        return round(up, 2), 'ק"ג'
    if "ליטר" in u:
        return round(up, 2), "ליטר"

    if "יח" in u or not u:
        parsed_up, parsed_u = parse_weight_from_name(name, price)
        if parsed_up is not None:
            return parsed_up, parsed_u

    return round(up, 2), unit or "יח'"


def parse_promo_from_desc(desc):
    """Extract (min_qty, per_item_price, pct_off) from Israeli Hebrew promo strings."""
    # Pattern 1: Multi-buy bundle e.g. "2ב16", "3 ב 15", "2 יח ב 20"
    m_bundle = re.search(r"(?<!\d)([2-9])\s*(?:יח['\"]?\s*)?ב[-\s]*(\d+(?:\.\d+)?)", desc)
    if m_bundle:
        mq = int(m_bundle.group(1))
        total = safe_float(m_bundle.group(2), 0.0)
        if mq >= 2 and total > 0:
            return float(mq), round(total / mq, 2), 0.0

    # Pattern 2: Percentage discount e.g. "ב-20% הנחה", "30% הנחה"
    m_pct = re.search(r"(\d{1,2}(?:\.\d+)?)\s*%\s*הנחה", desc)
    if m_pct:
        pct = safe_float(m_pct.group(1), 0.0)
        if 1.0 <= pct <= 75.0:
            return 1.0, 0.0, pct

    # Pattern 3: Single-item fixed price e.g. "ב5.9", "ב-17.90", "ב 14.90"
    # Strip weight/volume prefixes first so "500 גרם" or "1.5 ליטר" isn't confused with price
    cleaned = re.sub(r"\d+(?:\.\d+)?\s*(?:גרם|גר|ג'|ק\"ג|קג|קילו|ליטר|לי|מ\"ל|מל)", "", desc)
    m_single = re.search(r"(?:^|\s)ב[-\s]*(\d+(?:\.\d+)?)(?!\s*%)", cleaned)
    if m_single:
        single_price = safe_float(m_single.group(1), 0.0)
        if single_price > 0:
            return 1.0, single_price, 0.0

    return 1.0, 0.0, 0.0


def parse_promos(xml_root, *, require_current_interval=False):
    promos_by_code = {}
    if xml_root is None:
        return promos_by_code

    for el in xml_root.iter():
        if local_tag(el.tag) != "promotion":
            continue
        try:
            if require_current_interval:
                start = datetime.fromisoformat(get_child_text(el, 'PromotionStartDateTime'))
                end = datetime.fromisoformat(get_child_text(el, 'PromotionEndDateTime'))
                start = start.replace(tzinfo=TZ) if start.tzinfo is None else start
                end = end.replace(tzinfo=TZ) if end.tzinfo is None else end
                if not start <= datetime.now(TZ) <= end:
                    continue
            end_date = get_child_text(el, "PromotionEndDate")[:10]
            start_date = get_child_text(el, "PromotionStartDate")[:10]
            if end_date and end_date < TODAY_STR:
                continue
            if start_date and start_date > TODAY_STR:
                continue

            desc = get_child_text(el, "PromotionDescription") or get_child_text(el, "Description")
            if not desc or any(t in desc for t in IGNORE_PROMO_TERMS):
                continue

            min_qty = get_child_float(el, "MinQty", "minqty")
            if min_qty <= 0:
                gift_qty = get_child_float(el, "IsGiftItem")
                min_qty = gift_qty if 1 <= gift_qty <= 10 else 1.0

            disc_price = get_child_float(el, "DiscountedPrice", "DiscountPrice", "PromoPrice")
            disc_per_mida = get_child_float(el, "DiscountedPricePerMida", "DiscountPricePerMida")
            disc_rate = get_child_float(el, "DiscountRate", "DiscountPercent", "PriceReduction")
            min_purchase = get_child_float(el, "MinPurchaseAmnt", "MinPurchaseAmount")

            # Fallback to parsing Hebrew PromotionDescription when XML omits numeric discount tags
            if disc_price <= 0 and disc_per_mida <= 0 and disc_rate <= 0:
                desc_mq, desc_per_item, desc_pct = parse_promo_from_desc(desc)
                if desc_mq > 1:
                    min_qty = desc_mq
                if desc_per_item > 0:
                    disc_price = desc_per_item * min_qty if min_qty > 1 else desc_per_item
                if desc_pct > 0:
                    disc_rate = desc_pct

            is_club = any(t in desc for t in CLUB_TERMS)
            is_conditional = (min_purchase > 0) or any(t in desc for t in CONDITIONAL_TERMS)

            promo_info = {
                "desc": desc,
                "min_qty": round(min_qty, 2),
                "disc_price": disc_price,
                "disc_per_mida": disc_per_mida,
                "disc_rate": disc_rate,
                "is_club": is_club,
                "is_conditional": is_conditional,
            }

            for code_el in el.iter():
                if local_tag(code_el.tag) in ("itemcode", "barcode", "item_code") and code_el.text:
                    code = code_el.text.strip()
                    if code:
                        promos_by_code.setdefault(code, []).append(promo_info)
        except Exception:
            continue

    return promos_by_code


def resolve_best_promo(promos, price, norm_up, is_weighted):
    if not promos:
        return norm_up, None

    best_open_up = norm_up
    best_open_promo = None
    fallback_info_promo = None

    for p in promos:
        if p["is_club"] or p["is_conditional"]:
            if fallback_info_promo is None:
                fallback_info_promo = {
                    "desc": p["desc"],
                    "min_qty": p["min_qty"],
                    "is_club": p["is_club"],
                    "is_conditional": p["is_conditional"],
                    "promo_unit_price": None,
                }
            continue

        candidate_up = None
        if is_weighted and p["disc_per_mida"] > 0:
            candidate_up = p["disc_per_mida"]
        elif p["disc_price"] > 0 and price > 0:
            mq = p["min_qty"]
            promo_shelf = (p["disc_price"] / mq) if (mq > 1 and p["disc_price"] >= price * 0.99) else p["disc_price"]
            candidate_up = norm_up * (promo_shelf / price)
        elif p["disc_rate"] > 0:
            rate = (p["disc_rate"] / 100.0) if p["disc_rate"] > 100 else p["disc_rate"]
            if 1.0 <= rate <= 75.0:
                candidate_up = norm_up * (1.0 - rate / 100.0)

        if candidate_up is not None and (0.25 * norm_up <= candidate_up < norm_up * 0.99):
            candidate_up = round(candidate_up, 2)
            if candidate_up < best_open_up:
                best_open_up = candidate_up
                best_open_promo = {
                    "desc": p["desc"],
                    "min_qty": p["min_qty"],
                    "is_club": False,
                    "is_conditional": False,
                    "promo_unit_price": candidate_up,
                }
        elif fallback_info_promo is None:
            fallback_info_promo = {
                "desc": p["desc"],
                "min_qty": p["min_qty"],
                "is_club": False,
                "is_conditional": False,
                "promo_unit_price": None,
            }

    if best_open_promo:
        return best_open_up, best_open_promo
    return norm_up, fallback_info_promo


def load_history():
    if os.path.exists(HISTORY_FILE):
        try:
            with open(HISTORY_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    return data
        except Exception as e:
            print(f"Warning: could not read {HISTORY_FILE}: {e}")
    return {}


def update_history_and_trend(history, item_name, sorted_matches):
    item_hist = history.get(item_name, {})
    if not isinstance(item_hist, dict):
        item_hist = {}

    item_hist = {d: v for d, v in item_hist.items() if d >= HISTORY_CUTOFF and isinstance(v, (int, float)) and v > 0}

    if sorted_matches:
        current_min = round(sorted_matches[0]["effective_unit_price"], 2)
        item_hist[TODAY_STR] = current_min
    else:
        current_min = None

    history[item_name] = dict(sorted(item_hist.items()))

    values = list(history[item_name].values())
    if current_min is None or len(values) < 3:
        return {"days": len(values)}

    min_30d = round(min(values), 2)
    avg_30d = round(sum(values) / len(values), 2)
    pct_below_avg = round(((avg_30d - current_min) / avg_30d) * 100) if avg_30d > 0 else 0
    is_low = (current_min <= min_30d + 0.01) and (pct_below_avg >= 2)

    return {
        "days": len(values),
        "min_30d": min_30d,
        "avg_30d": avg_30d,
        "pct_below_avg": pct_below_avg,
        "is_low": is_low,
    }


def newest_cached_files(store_cfg):
    """Return the newest PriceFull/PromoFull snapshot committed in carrefour_cache.

    Carrefour's host only answers Israeli IPs, so GitHub runners cannot download
    it. refresh_carrefour.py stores the raw files here so CI can still parse
    them with the normal pipeline instead of reusing stale match rows.
    """
    cache_dir = CARREFOUR_CACHE_DIR
    if not os.path.isdir(cache_dir):
        return None, None

    sid_pad = store_cfg["store_id"].zfill(3)
    price_files, promo_files = [], []
    for name in os.listdir(cache_dir):
        path = os.path.join(cache_dir, name)
        if not os.path.isfile(path):
            continue
        if not re.search(rf"-{sid_pad}-\d{{8}}", name):
            continue
        lowered = name.lower()
        if lowered.endswith((".gz", ".xml")):
            if "pricefull" in lowered:
                price_files.append(path)
            elif "promofull" in lowered:
                promo_files.append(path)

    price = sorted(price_files, reverse=True)[0] if price_files else None
    promo = sorted(promo_files, reverse=True)[0] if promo_files else None
    return price, promo


# A retailer file can arrive with only part of its catalog (a supplier dip).
# Above this share of the previous catalog the file is merged and only the
# missing items keep their last known price; below it the file is treated as
# broken and the whole previous snapshot for that store is kept instead.
PARTIAL_KEEP_FLOOR = 0.5


def previous_matches_by_store(previous_payload):
    """Index the previous snapshot as store -> item name -> matches."""
    by_store = {}
    for prev_item in (previous_payload or {}).get("items", []):
        name = prev_item.get("name")
        for match in prev_item.get("matches", []):
            by_store.setdefault(match.get("store"), {}).setdefault(name, []).append(match)
    return by_store


def merge_partial_stores(results, previous_payload, processed_stores, fresh_counts):
    """Merge a partial refresh instead of failing the whole publish.

    A store that returned a usable file keeps its new prices; every catalog
    item it did not cover keeps the last price we published for that store, so
    one thin feed never blanks the comparison. A store whose file covers less
    than PARTIAL_KEEP_FLOOR of its previous catalog is dropped from this run, so
    the existing preserve-missing path republishes its last good snapshot whole.

    Returns {store label: number of carried offers}.
    """
    previous = previous_matches_by_store(previous_payload)
    carried = {}
    for store_cfg in config["stores"]:
        label = store_cfg["label"]
        if label not in processed_stores or not previous_store_is_same(previous_payload, store_cfg):
            continue
        old = previous.get(label) or {}
        if not old:
            continue
        fresh = fresh_counts.get(label, 0)
        if fresh < max(1, math.ceil(len(old) * PARTIAL_KEEP_FLOOR)):
            for item in config["items"]:
                results[item["name"]] = [m for m in results[item["name"]] if m.get("store") != label]
            processed_stores.discard(label)
            print(f"  -> {label}: only {fresh} of {len(old)} items in this file; keeping the previous snapshot")
            continue
        count = 0
        for item in config["items"]:
            name = item["name"]
            if any(m.get("store") == label for m in results[name]):
                continue
            for match in old.get(name, []):
                results[name].append({**match, "carried": True})
                count += 1
        if count:
            carried[label] = count
            print(f"  -> {label}: merged this file, kept the last known price for {count} offers")
    return carried


def preserve_missing_stores(results, previous_payload, processed_stores):
    """Keep last-known matches for stores that could not be downloaded."""
    if not previous_payload:
        return 0

    previous_by_store = {}
    for prev_item in previous_payload.get("items", []):
        item_name = prev_item.get("name")
        for match in prev_item.get("matches", []):
            previous_by_store.setdefault(match.get("store"), {}).setdefault(item_name, []).append(match)

    total = 0
    for store_cfg in config["stores"]:
        label = store_cfg["label"]
        if label in processed_stores or legacy_carrefour.is_dizengoff(store_cfg) or not previous_store_is_same(previous_payload, store_cfg):
            continue
        preserved = previous_by_store.get(label, {})
        count = 0
        for item in config["items"]:
            for match in preserved.get(item["name"], []):
                results[item["name"]].append(match)
                count += 1
        if count:
            print(f"  -> preserved {count} matches for {label} from previous data.json")
            total += count
    return total


def main():
    from il_supermarket_scarper import ScarpingTask, FileTypesFilters

    # 1. Fast targeted download of PriceFull + PromoFull for our 5 Store IDs
    chains = list({s["chain"] for s in config["stores"]})
    known_ids = [s["store_id"].zfill(3) for s in config["stores"] if s.get("store_id")]
    id_pattern = "|".join(known_ids)
    file_regex = rf"(?i).*(PriceFull|PromoFull).*-({id_pattern})-\d{{8}}"

    promo_file_types = [f.name for f in FileTypesFilters if "PROMO" in f.name and "FULL" in f.name]
    target_types = [FileTypesFilters.PRICE_FULL_FILE.name] + promo_file_types

    print("Downloading types:", target_types, "with regex:", file_regex)
    scraper = ScarpingTask(
        enabled_scrapers=chains,
        files_types=target_types,
        file_name_regex=file_regex,
    )
    scraper.start()
    scraper.join()

    # 2. Parse newest PriceFull + PromoFull XML for each configured store
    results = {item["name"]: [] for item in config["items"]}
    seen_entries = {item["name"]: set() for item in config["items"]}

    previous_payload = None
    if os.path.exists("data.json"):
        try:
            with open("data.json", "r", encoding="utf-8") as f:
                previous_payload = json.load(f)
        except Exception as e:
            print(f"Warning: could not read previous data.json: {e}")

    processed_stores = set()
    fresh_counts = {}
    sources = {}

    for store_cfg in config["stores"]:
        sid_pad = store_cfg["store_id"].zfill(3)
        chain_dir = find_chain_dir(store_cfg["chain"])

        all_files = []
        if chain_dir:
            all_files = [
                p for p in glob.glob(os.path.join(chain_dir, "**", "*"), recursive=True)
                if os.path.isfile(p) and re.search(rf"-{sid_pad}-\d{{8}}", os.path.basename(p))
            ]
        else:
            print(f"Missing folder for {store_cfg['chain']}")

        price_files = sorted([p for p in all_files if "pricefull" in os.path.basename(p).lower()], reverse=True)
        promo_files = sorted([p for p in all_files if "promofull" in os.path.basename(p).lower()], reverse=True)

        source_kind = "feed"
        if not price_files:
            cached_price, cached_promo = newest_cached_files(store_cfg)
            if not cached_price:
                print(f"No PriceFull file found for {store_cfg['label']} (ID {sid_pad})")
                continue
            print(f"Using committed Carrefour snapshot {os.path.basename(cached_price)}")
            source_kind = "carrefour_cache"
            price_files = [cached_price]
            promo_files = [cached_promo] if cached_promo else []

        pf = price_files[0]
        print(f"Parsing prices {os.path.basename(pf)} for {store_cfg['label']}")
        root = read_xml(pf)
        source = price_source(pf, source_kind)
        optional = legacy_carrefour.is_dizengoff(store_cfg)
        pinned = ({**store_cfg, 'feed_identity': {k: v for k, v in legacy_carrefour.IDENTITY.items() if k != 'store_id'}}
                  if optional else store_cfg)
        if source is None or not expected_feed_file(pinned, pf, root, "PriceFull"):
            continue
        if identity := pinned.get("feed_identity"):
            source["feed_identity"] = {**identity, "store_id": sid_pad}
        if optional and not legacy_carrefour.is_current(source, TODAY):
            sources[store_cfg['label']] = legacy_carrefour.unavailable_source(source, TODAY)
            print(f"  -> {store_cfg['label']}: old or unavailable snapshot omitted from current prices")
            continue

        promos_by_code = {}
        if promo_files:
            promo_source = price_source(promo_files[0], source_kind)
            promo_root = read_xml(promo_files[0])
            if (expected_feed_file(pinned, promo_files[0], promo_root, "PromoFull")
                    and (not optional or (promo_source and promo_source['day'] == source['day']))):
                promos_by_code = parse_promos(promo_root, require_current_interval=optional)
            print(f"  -> {len(promos_by_code)} active promo barcodes indexed")

        matched_count = 0
        matched_items = set()
        promo_hits = 0
        discounted_hits = 0
        for item_el in root.iter():
            if local_tag(item_el.tag) == "item":
                name = get_child_text(item_el, "ItemName")
                item_code = get_child_text(item_el, "ItemCode")
                price_updated = get_child_text(item_el, "PriceUpdateDate")[:10]

                if price_updated and price_updated < STALE_CUTOFF:
                    continue

                price = safe_float(get_child_text(item_el, "ItemPrice"), 0.0)
                unit_price = safe_float(get_child_text(item_el, "UnitOfMeasurePrice"), 0.0)
                qty = safe_float(get_child_text(item_el, "Quantity"), 0.0)
                unit = get_child_text(item_el, "UnitOfMeasure")
                unit_qty = get_child_text(item_el, "UnitQty")
                sale = sale_metadata(item_el)
                is_weighted = sale["sale_mode"] == "weight"
                if price <= 0 or (optional and price <= 0.01):
                    continue

                item_promos = promos_by_code.get(item_code, [])
                promo_text_blob = " ".join(p["desc"] for p in item_promos)

                for cfg_item in config["items"]:
                    if (
                        matches_item(name, cfg_item)
                        and not ("קפוא" in item_excludes(cfg_item) and "קפוא" in promo_text_blob)
                    ):
                        norm_up, norm_unit = calc_normalized_unit_price(
                            name, price, unit_price, unit, qty, unit_qty, is_weighted
                        )
                        # Carrefour reports some individual herb bunches as meters.
                        if (
                            cfg_item.get("correct_meter_unit") and not is_weighted
                            and qty == 1 and unit == unit_qty == "מטרים"
                        ):
                            norm_up, norm_unit = round(price, 2), "יח'"
                        dedup_key = (store_cfg["label"], name, round(price, 2), sale["sale_mode"])
                        if dedup_key in seen_entries[cfg_item["name"]]:
                            continue
                        seen_entries[cfg_item["name"]].add(dedup_key)

                        eff_up, promo_obj = resolve_best_promo(
                            item_promos, price, norm_up, is_weighted
                        )
                        if promo_obj:
                            promo_hits += 1
                        if eff_up < norm_up - 0.01:
                            discounted_hits += 1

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
                        matched_count += 1
                        matched_items.add(cfg_item["name"])
        if matched_count:
            processed_stores.add(store_cfg["label"])
            fresh_counts[store_cfg["label"]] = len(matched_items)
            sources[store_cfg["label"]] = source
        print(f"  -> {matched_count} matches ({promo_hits} promos, {discounted_hits} lowered price)")

    # 2b. A store that returned a partial file keeps its new prices and the
    # last known price for whatever the file left out. A broken or nearly empty
    # file is discarded here so the next step republishes the previous snapshot.
    carried = merge_partial_stores(results, previous_payload, processed_stores, fresh_counts)
    for label, count in carried.items():
        sources.setdefault(label, {})["carried_items"] = count

    # 2c. If a store could not be downloaded (e.g. geo-blocked Carrefour),
    # keep its last known matches instead of dropping it from the comparison.
    preserve_missing_stores(results, previous_payload, processed_stores)
    previous_sources = (previous_payload or {}).get('price_sources', {})
    for store in config['stores']:
        label = store['label']
        if label in processed_stores:
            continue
        old_source = previous_sources.get(label) or {}
        if legacy_carrefour.is_dizengoff(store):
            sources.setdefault(label, legacy_carrefour.unavailable_source(old_source, TODAY))
        elif old_source and previous_store_is_same(previous_payload, store):
            # Preserve the original date and cache policy; never freshen a failed feed.
            sources[label] = {**old_source, 'preserved': True}

    # 3. Update 30-day history and save history.json + data.json
    history = load_history()
    items_payload = []

    for item in config["items"]:
        sorted_matches = retain_matches(results[item["name"]])
        trend = update_history_and_trend(history, item["name"], sorted_matches)
        items_payload.append({
            "name": item["name"],
            "category": item.get("category", "כללי"),
            "trend": trend,
            "matches": sorted_matches,
        })

    with open(HISTORY_FILE, "w", encoding="utf-8") as f:
        json.dump(history, f, ensure_ascii=False, indent=2)

    now = datetime.now(TZ).strftime("%Y-%m-%d %H:%M")
    payload = {
        "updated_at": now,
        "sale_mode_schema": 1,
        "price_sources": sources,
        "stores": config["stores"],
        "items": items_payload,
    }
    with open("data.json", "w", encoding="utf-8") as f:
        json.dump(legacy_carrefour.prepare(payload, config, TODAY), f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
