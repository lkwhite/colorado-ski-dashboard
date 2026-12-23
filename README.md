# Colorado Ski Dashboard

Snow, forecasts, blackout dates, drive times and parking for 26 Colorado ski
mountains. Visitors say which Epic or Ikon pass they have and their ZIP code,
or skip both. With a pass, its mountains show first and one button
adds the rest.

It is a static site: `site/` is what gets published, with no server behind it.

## Publish it

1. In **Settings > Pages**, set **Source** to **GitHub Actions**.
2. On the **Actions** tab, open **Publish** and press **Run workflow**.

After that it republishes with fresh snow data several times a day, and whenever
`main` changes. GitHub stops the schedule after 60 days without a commit; press
**Enable workflow** on the Actions tab to resume it.

## Run it on your computer

    python3 build/drives.py    # once; takes about five minutes
    python3 build/reports.py
    python3 build/snow.py
    python3 -m http.server 8000 --directory site

Then open http://localhost:8000. It needs Python 3.9 or newer and nothing else.
Run the tests with `python3 -m unittest discover tests`.

## Check each season

`site/data/resorts.json` holds what was copied by hand: passes, access, blackout
dates, lift hours and parking, each with its source page and the date it was checked.
Run `python3 build/slopes.py` to refresh the slope directions.

## Where the numbers come from

- **Forecasts:** [Open-Meteo](https://open-meteo.com/), loaded in the visitor's
  browser and kept for an hour. It is free only while the site has no ads or
  subscriptions. Base and summit temperatures use one forecast adjusted for height,
  so they won't show a cold valley under warmer air.
- **Trails, lifts, base depth and 24-hour snow:** the resorts' own reports, collected by
  [ski-run-scraper](https://github.com/jacobschulman/ski-run-scraper). It has nothing
  for Winter Park, Eldora, Snowmass or the mountains on neither pass, and only 24-hour
  snow for the other three Aspen mountains. Some resorts' terms ban collecting or
  republishing their pages. To take a mountain's numbers off the site, set its
  `report_key` to `null` in `resorts.json`.
- **Snow stations:** USDA NRCS SNOTEL, at the nearest suitable station.
- **Drive times:** [OSRM](https://project-osrm.org/), measured once for every ZIP
  code in Colorado and the seven states that touch it, and then looked up in the browser. They ignore traffic, and are routed
  around Independence, Cottonwood and Kebler passes and Trail Ridge Road, which close
  for winter.
- **Slope directions:** [OpenSkiStats](https://github.com/dhimmel/openskistats), from
  OpenSkiMap and OpenStreetMap. `site/data/slopes.json` and `drives.json` are available
  under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
- **Photos:** Wikimedia Commons, each under its own open license. The page credits every
  photo it shows, and `site/data/photos.json` lists them all.
- **ZIP code locations:** US Census Bureau, from
  [us-zips](https://www.npmjs.com/package/us-zips) (MIT, © 2021 Blake Knight). Where that is
  the middle of a large rural area, the town is used instead, from
  [zipcodes](https://www.npmjs.com/package/zipcodes) (BSD).
- **Typeface:** Barlow, under the SIL Open Font License (`site/fonts/OFL.txt`).

Very small town hills, and Hesperus, aren't included.

## Privacy

The visitor's ZIP code and pass are kept in their own browser. The ZIP code is never
sent anywhere, and isn't in the link they share.
