"""Fetch site/data/snow.json: measured snow depth at the federal station near each mountain.

The publish workflow runs this every few hours.
"""

import urllib.parse
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from common import fetch_json, load_resorts, save

URL = "https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data"
DAYS = 14


def readings(report):
    """Daily depths in inches, oldest first, keyed by station id."""
    result = {}
    for station in report:
        values = [v for series in station["data"] for v in series["values"] if v.get("value") is not None]
        if values:
            result[station["stationTriplet"]] = [
                [v["date"][:10], v["value"]] for v in sorted(values, key=lambda v: v["date"])]
    return result


def fetch(resorts, today):
    return readings(fetch_json(URL + "?" + urllib.parse.urlencode({
        "stationTriplets": ",".join(sorted({r["station"]["id"] for r in resorts if r["station"]})),
        "elements": "SNWD",
        "duration": "DAILY",
        "beginDate": str(today - timedelta(days=DAYS - 1)),
        "endDate": str(today),
    })))


if __name__ == "__main__":
    now = datetime.now(ZoneInfo("America/Denver"))
    stations = fetch(load_resorts(), now.date())
    if not stations:
        raise SystemExit("The snow stations returned no readings, so the last ones are kept.")
    save("snow.json", {"fetched": now.isoformat(timespec="minutes"), "stations": stations})
