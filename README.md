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
only accepts connections from Israeli IPs. GitHub Actions runners cannot reach
it, so `scraper.py` keeps the last known Carrefour matches from `data.json`
when the download fails instead of dropping the store.

To refresh Carrefour from a machine in Israel:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\refresh_carrefour.ps1
```

The script pulls the latest data, downloads the newest Carrefour price/promo
files, merges only Carrefour matches into `data.json`, pushes the result, and
starts the Pages deploy (`deploy-ui.yml`).

Note: adding `data.json` to `deploy-ui.yml`'s `paths` trigger requires a token
with the `workflow` scope (`gh auth refresh -s workflow`), so the script
triggers the deploy explicitly instead.

### Daily refresh (optional)

Create a Windows Task Scheduler task that runs the command above daily after
the GitHub Actions run (which is at 09:00 Israel time).

## Daily update

`.github/workflows/update.yml` runs at 06:00 UTC, scrapes the reachable chains,
and deploys the site. It can also be triggered manually:

```powershell
gh workflow run update.yml
```
