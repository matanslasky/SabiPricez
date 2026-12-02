# SabiPricez

Price comparison for a fixed basket of groceries across nearby Tel Aviv supermarkets.

## Stores

Configured in `config.json`:

- Rami Levy BaShchuna (Ben Yehuda 23)
- Rami Levy (Ayalon, Bnei Brak)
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
