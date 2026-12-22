# SabiPricez

Price comparison for a fixed basket of groceries across nearby Tel Aviv supermarkets.

## Stores

Configured in `config.json`:

- Rami Levy BaShchuna (Ben Yehuda 23)
- Rami Levy (Ayalon, 68 Mivtza Kadesh, Bnei Brak): retailer store 016, not store 017 (Rosh HaAyin).
- Osher Ad (Kremenetski, Tel Aviv)
- AM:PM (Ben Yehuda 61)
- Shufersal Sheli (Ben Yehuda 79)
- Carrefour City (Dizengoff Square, 9 Dizengoff Square)

## Carrefour geo-block

Carrefour publishes its price files at `https://prices.carrefour.co.il`, which
only accepts connections from Israeli IPs. This was verified from eight
countries: every non-Israeli node times out, and `www.carrefour.co.il` returns
403. The other chains are reachable worldwide (Shufersal over HTTPS, the rest
over `url.retail.publishedprices.co.il` FTP), but Carrefour has no account on
that FTP host and no public mirror, so there is no equivalent global source.

The workaround has two parts:

1. `refresh_carrefour.py` downloads the newest Carrefour `PriceFull` and
   `PromoFull` (walking back up to 7 days when the current day's file is not
   published yet) and stores them in `carrefour_cache/`, together with
   `meta.json`.
2. When the daily workflow cannot download Carrefour, `scraper.py` parses that
   committed snapshot with the normal matching/promo pipeline, so CI still
   recomputes real matches for every basket item instead of copying old rows.

To refresh Carrefour from a machine in Israel:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\refresh_carrefour.ps1
```

The script pulls the latest data, refreshes Carrefour, updates
`carrefour_cache/`, bumps the service-worker cache version, and pushes. The
`sw.js` change is what triggers the Pages deploy, because adding `data.json`
to `deploy-ui.yml`'s `paths` requires a token with the `workflow` scope
(`gh auth refresh -s workflow`).

### Daily refresh (optional)

Create a Windows Task Scheduler task that runs the command above daily after
the GitHub Actions run (which is at 09:00 Israel time).

## Daily update

`.github/workflows/update.yml` runs at 06:00 UTC, scrapes the reachable chains,
and deploys the site. It can also be triggered manually:

```powershell
gh workflow run update.yml
```

## Optional branch catalog pilot

The older standalone comparison at `/catalog/` is kept for bookmarks. The
main Prices screen uses the same verified branch files without a page switch.
The standalone list compares the same products at a single branch;
no promotions, membership prices, stock promises, travel estimates or routing.
The original 41-item Prices and Goal to Basket flows still use their existing
source and Basket. Users decide which branches work for walking and driving;
no coordinates or login are needed. Selection and lists are local browser settings, not pantry or household records.

The Jerusalem + Efrat pilot replaces the earlier five-city prototype. Jerusalem
covers seven full Rami Levy branches, four Beit HaPerot storefronts with their
own Rami Levy feed IDs, and three Osher Ad branches. Efrat has verified catalogs
for Shuk HaIr and Mahsanei HaShuk and shows several other local shops in a
separate section without comparison prices. This is a verified directory, not
proof that every independent shop was found. Rami Levy at the Gush Etzion
Junction is outside Efrat, and Be is a pharmacy rather than a grocery branch.

Physical addresses and feed IDs were cross-checked from the [Rami Levy
accessibility directory](https://www.rami-levy.co.il/he/stores-accessibility),
[Osher Ad branch list](https://osherad.co.il/stores/), [Rami Levy branch-ID
cross-check](https://www.netunim.co.il/kesef/mechirei-mazon/reshet/rami-levy),
[Osher Ad branch-ID cross-check](https://www.netunim.co.il/kesef/mechirei-mazon/reshet/osher-ad),
[Mahsanei HaShuk branch list](https://snfm.m-shuk.net/),
[Efrat Local](https://efratlocal.com/guides/where-to-shop-and-eat) and the
[Shuk HaIr branch directory feed](https://shuk-hayir.binaprojects.com/Main.aspx).
Price files come from [Published Prices](https://url.publishedprices.co.il/),
[Shuk HaIr](https://shuk-hayir.binaprojects.com/Main.aspx), and
[Mahsanei HaShuk](https://laibcatalog.co.il/mshuk/index.html). The official
[retailer-source index](https://www.gov.il/he/departments/legalInfo/cpfta_prices_regulations)
links retailer feeds. Missing or unverified catalogs should never get guessed prices.

- Exact packaged matches use a valid GTIN, normalized pack size and sale unit. Weighted
  items and internal codes use the same chain, code, published name, and sale
  unit. An identically named item is not automatically substituted. A weighted
  listing with a conflicting or unknown per-kg unit remains searchable but
  cannot be used as a weighed basket line.
- Hebrew and published product codes have full coverage. Common English
  search terms are aliases, not a translation of every product.
- A branch can only rank if a PriceFull snapshot from the last 48 hours covers
  every list line. Ties and missing lines are shown; per-item prices in older
  files remain visible with an older-price label. No incremental files are
  applied in this pilot, so same-day shelf changes can lag until the next full
  snapshot.
- JSON catalogs are fetched only for selected branches; current publication
  files are generated outside Git history. On retrieval failure, deployment
  may carry forward the last published files without changing their original
  times. If the required feeds fail and no prior artifact exists, the original
  staples remain usable and Prices reports that full files are unavailable. Mahsanei HaShuk's optional feed loaded in the Israeli-facing portal but
  timed out from the build network during local validation. A verified prior
  snapshot retains its original timestamp or the branch is listed without prices.
  When the official portal cannot be reached, the builder first tries [OVER’s
  documented public Prices API](https://www.over.org.il/api). It requires
  complete and stable PriceFull coverage and unambiguous purchase metadata
  and attributes the alternate source in the UI.
  To validate a public source file obtained directly from their Efrat branch 242
  list, run the builder with `--mahsanei-pricefile /path/to/original-file.gz`.
  It verifies header IDs and refuses stale or mismatched files.

### Main Prices

The public interface is Hebrew and right to left. The footer opens separate,
bookmarkable views at `#prices`, `#basket`, `#goal-to-basket`, `#pantry`, and
`#shopping-plan`. Basket and Goal share the same browser basket. Switching
views preserves the current draft until it is deliberately cleared or added.
Pantry and Shopping Plan use the same private iframe; the public site does
not fetch the iframe while the shopper is only viewing Prices.

The default Prices screen keeps the original Tel Aviv-area stores and curated
staples, promotions and price history. The store picker saves your selected
Walk/Drive branches in this browser. It distinguishes the optional national
store directory and manually added stores from verified price coverage. Only
branches with a verified file can enter custom price comparisons. Nearby city
suggestions run locally after the shopper asks for them and are never saved.
An unavailable full file does not remove a default store from the original
staples view when there is still staple data for that store.

Search on Prices matches staples and exact listings from selected full files.
Full files give published shelf prices, not stock or promotions. The basket
can accept products with verified purchase units and current price files.
Stale and missing offers are not counted in a full-file estimate. `/catalog/`
continues to work as a separate comparison page for existing bookmarks.

Build and test with Python 3.10+ and Node 20+:

```sh
python3 -m venv .venv
.venv/bin/pip install 'israeli-prices==0.3.1'
.venv/bin/python scripts/build-branch-catalog.py
python3 -m http.server 8000
```

Open `http://localhost:8000/` for Prices or `/catalog/` for the older standalone view. Run `python3 -m unittest discover -s tests`
and `node tests/goal-to-basket.test.cjs` for the existing core suite. The
browser smoke tests `tests/main-prices-browser.cjs` and `tests/branch-catalog-browser.cjs` require Playwright Core,
Chromium and the December 22 two-town pilot snapshots. Set `PLAYWRIGHT_CORE`
if the module is outside the usual node_modules location, `CHROMIUM` for a
specific binary, and `QA_URL` for the site under test.

`tests/store-picker-browser.cjs` uses synthetic directory rows with a local
server to check search, location opt-in, manual additions, and the exclusion
of unpriced stores from comparisons.
