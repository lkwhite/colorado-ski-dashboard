# Adding a region

Each region is two files, so that regions can be added without touching each other.
Colorado is in `site/data/resorts.json` and `slopes.json`. `site/data/regions.json`
lists the regions on the page's menu. After adding one, run `build/places.py`
and add its mountains to `site/data/tickets.json`. Announced opening and last days go in `site/data/season-days.json`.

| Region | Files in `site/data/regions/` |
| --- | --- |
| UT, WY, MT, ID, NM, AZ | `rockies.json`, `rockies-slopes.json` |
| CA, NV, OR, WA, AK | `west-coast.json`, `west-coast-slopes.json` |
| US mountains east of the Rockies | `east.json`, `east-slopes.json` |
| Canada | `canada.json`, `canada-slopes.json` |
| Europe | `europe.json`, `europe-slopes.json` |
| Japan, China and South Korea | `asia.json`, `asia-slopes.json` |

Add only those files, then run `python3 -m unittest discover tests`, which checks them.

## `<region>.json`

    {
      "season": "2026-27",
      "checked": "2026-12-22",
      "passes": [
        {"id": "epic-local", "areas": {"Park City": {"access": "Unlimited", "blackouts": [["2026-12-26", "2026-12-31"]]}}}
      ],
      "resorts": [ ... ]
    }

- **passes:** a list. For a pass that `resorts.json` has (`epic`, `epic-local`, `ikon`,
  `ikon-base`, `ikon-session`), give only `id` and this region's `areas`. A pass it doesn't
  have needs `family`, `name` and `url` too.
- **resorts:** the same fields as in `resorts.json`, plus three:
  - `country`: `US` or `CA`
  - `state`: the two-letter state or province, such as `UT` or `BC`
  - `timezone`: such as `America/Denver`
- `name` must be unique across every region. Where two mountains share a name, add the
  state: `Crystal Mountain (WA)`.
- `door` is where a driver arrives, as latitude and longitude. It can differ from `lat` and `lon`,
  which are for the forecast.
- `station` is a USDA SNOTEL station, or `null` if none is close enough to say something about the mountain.
- `roads` is `[]`. It names lines on the Colorado map.
- `report_key` is the mountain's key in
  [ski-run-scraper](https://github.com/jacobschulman/ski-run-scraper), or `null`.
  Eldora's is `eldora`, which reads its own report instead.
- `lift_hours` and `parking` are `null` unless this season's details are on the resort's own page.
  Give that page as `url` and the day you read it as `checked`. Don't fill gaps with guesses.

## `<region>-slopes.json`

The same shape as `slopes.json`, from the same source (see `build/slopes.py`). Leave out
a mountain that OpenSkiStats doesn't have.

## Regions people fly to

In `regions.json` these have `"abroad": true`, so the page leaves out drives and parking and names the country. Their mountains differ in a few fields:

- A destination is one entry, even when the pass covers a whole valley of ski areas. `access` names the areas.
- `spot`: the ski area that the forecast, heights and slope directions are for, or `null` when they are for the whole destination.
- `country`: the two-letter code, which also needs a name in `COUNTRIES` in `site/tiles.js`. `state` is `null`.
- `base_ft` and `top_ft` are the lowest and highest points of the runs in OpenSkiStats, rounded to 10 feet. They can differ a little from the resort's own figures.
- `door` is the same as `lat` and `lon`.
- In `tickets.json`, `url` is `null` until someone adds the ticket page.
- Outlines for the map are in `outlines.json`, from Natural Earth by way of the npm package world-atlas.
