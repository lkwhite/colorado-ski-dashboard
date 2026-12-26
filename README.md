# Ski Pass Dashboard

Snow, forecasts, blackout dates, drive times and parking for ski
mountains across North America: all of Colorado's larger ones, and those on Epic or Ikon elsewhere.
The page shows one region at a time and opens on the one nearest the visitor. Visitors say which Epic or Ikon pass they have and where
they start from, as a town, address or ZIP code,
or skip both. With a pass, its mountains show first and one button
adds the rest.

It is a static site: `site/` is what gets published, with no server behind it.

## Publish it

1. In **Settings > Pages**, set **Source** to **GitHub Actions**.
2. On the **Actions** tab, open **Publish** and press **Run workflow**.
3. In **Settings > Environments**, add an environment named `refresh` with a **Wait timer**
   of 120 minutes.

After that it republishes whenever `main` changes, and each publish lines up the next one
two hours later. If the refreshes ever stop, run **Refresh** on the Actions tab.

## Run it on your computer

    python3 build/drives.py    # once; takes about five minutes
    python3 build/reports.py
    python3 build/snow.py
    python3 -m http.server 8000 --directory site

Then open http://localhost:8000. It needs Python 3.9 or newer and nothing else.
Run the tests with `python3 -m unittest discover tests` and `node --test tests/towns.test.js`.

## Tests

- **Build scripts and typed-in data:** `python3 -m unittest discover tests`
- **The page, in a browser with stand-in data:** `npm ci`, `npx playwright install`, then `npm run test:page`. Pull requests and
  changes to `main` run these in the engines behind Chrome, Firefox and Safari, and a failure stops the publish.
- **Fetched numbers:** `build/check.py` runs in each publish. It leaves out a number that can't be right, for that mountain only, and
  the page says so. The limits are at the top of the file.
- **The live site:** the "Check the live site" workflow opens it once a day and after each change. On Mondays it also checks the
  links and that the passes were read again in the fall. A failure opens an issue.

## Check each season

`site/data/resorts.json` holds what was copied by hand: passes, access, blackout
dates, lift hours and parking. `site/data/regions/` does the same for the other regions, each with its source page and the date it was checked.
`site/data/tickets.json` has each mountain's ticket page, its part-day tickets (`null` if its page names none), and the rules for
tickets bought through a friend with a pass. It has no prices, because those change by date. In `exceptions`, `none` means the
ticket isn't accepted there, `full` that it takes a full Ikon Pass, `window` that it's sold only at the ticket window, and
`unlisted` that Ikon's list leaves the mountain out.
`site/data/season-days.json` has each mountain's planned opening and last day, for mountains whose own page gives one:

- **Spring:** check the last days on March 1 and weekly until May, because most resorts announce or move them late.
  The page shows them from `last_shown_from`. `may_open_later` keeps a mountain that plans extra days from being called closed.
- **Summer:** during `off_season`, a mountain counts as closed unless its own report says otherwise. When all are closed, the page lists
  opening days instead of snow.
- **Fall:** from August, put next winter's opening days in `first`, and update `checked`. Before the season starts, clear the old `last`,
  and move `season`, `last_shown_from` and `off_season` on a year.

`site/data/pass-prices.json` has past pass prices for `passes.html`: adult, new buyer, before tax. Each is the first day
of a price, then the price, or `null` if the price wasn't found. Add a season at the top when passes launch in March, and check it after
each rise (Memorial Day, Labor Day, early October and mid-November for Epic; mid-April and early October for Ikon) and in
December for the last day sold. Its `limits` are the day limits in `resorts.json` and `regions/` as numbers, for the planner, and the tests
check that the two agree. `younger` has the first and last price for each age group that pays less than an adult, and
`day_pass` has Epic Day prices for 1 to 7 days, from between Memorial Day and Labor Day. Reports often give the renewal price as the launch price.
Run `python3 build/slopes.py` to refresh Colorado's slope directions.

## Where the numbers come from

- **Forecasts:** [Open-Meteo](https://open-meteo.com/), loaded in the visitor's
  browser and kept for an hour. It is free only while the site has no ads or
  subscriptions. Base and summit temperatures use one forecast adjusted for height,
  so they won't show a cold valley under warmer air.
- **Trails, lifts, base depth and recent and season snow:** the resorts' own reports, collected by
  [ski-run-scraper](https://github.com/jacobschulman/ski-run-scraper). It has nothing
  for Winter Park, Snowmass or the mountains on neither pass, and only 24-hour
  snow for the other three Aspen mountains. Eldora's base depth and snowfall come from
  [its own daily report](https://api.eldora.com/api/v1/dor/agent-friendly/snow-reports), which
  doesn't count open trails or lifts. Some resorts' terms ban collecting or
  republishing their pages. To take a mountain's numbers off the site, set its
  `report_key` to `null` in `resorts.json`.
- **Snow stations:** USDA NRCS SNOTEL, at the nearest suitable station.
- **Drive times:** [OSRM](https://project-osrm.org/), measured once from every ZIP
  code in Colorado and the seven states that touch it, and from Colorado's own towns, to the Colorado mountains, and from the
  middle of each three-digit ZIP area for everything else, and then looked up in the browser. They ignore traffic, and are routed
  around Independence, Cottonwood and Kebler passes and Trail Ridge Road, which close
  for winter.
- **Slope directions:** [OpenSkiStats](https://github.com/dhimmel/openskistats), from
  OpenSkiMap and OpenStreetMap. `site/data/slopes.json` and `drives.json` are available
  under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
- **State and province outlines:** [Natural Earth](https://www.naturalearthdata.com/), public domain.
- **Photos:** Wikimedia Commons, each under its own open license. The page credits every
  photo it shows, and `site/data/photos.json` lists them all.
- **ZIP code locations:** US Census Bureau, from
  [us-zips](https://www.npmjs.com/package/us-zips) (MIT, © 2021 Blake Knight). Where that is
  the middle of a large rural area, the town is used instead, from
  [zipcodes](https://www.npmjs.com/package/zipcodes) (BSD).
- **Towns:** `site/data/towns.json` gives each US town a ZIP code, from
  [zipcodes](https://www.npmjs.com/package/zipcodes) (BSD) and
  [cities.json](https://www.npmjs.com/package/cities.json), which is
  [GeoNames](https://www.geonames.org/) data (CC BY 4.0). `build/towns.py` writes it. Only the town
  in an address is used, not the street.
- **Typeface:** Barlow, under the SIL Open Font License (`site/fonts/OFL.txt`).

Colorado's very small town hills, and Hesperus, aren't included. Canadian postal codes don't work yet.

## Privacy

The visitor's town or ZIP code, and pass, are kept in their own browser. A street address is
used once to find its town, and isn't kept. None of it is sent anywhere, or is in the link they share.
