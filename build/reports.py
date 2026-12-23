"""Fetch site/data/reports.json: open trails and lifts, base depth and 24-hour snow.

The resorts publish these on their own sites. They come from an MIT-licensed
project that collects them: https://github.com/jacobschulman/ski-run-scraper

To take a mountain's numbers off the page, set its "report_key" to null in
site/data/resorts.json. The publish workflow runs this every few hours.
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from common import fetch_json, load_resorts, save

BASE = "https://raw.githubusercontent.com/jacobschulman/ski-run-scraper/main/data"
NOT_DOWNHILL = {"uphill_trail", "cross_country_trail"}
# Telluride marks every lift closed once they stop for the day, so an evening
# count would look as if the mountain were shut.
NO_LIFT_COUNT = {"telluride"}


def count_open(report, key):
    """Trails and lifts in one terrain file. A lift due to run that day counts as open."""
    trails = [t for part in report["GroomingAreas"] for t in part.get("Trails") or []
              if t.get("TrailType") not in NOT_DOWNHILL]
    if not trails:
        return {}
    result = {"trails_open": sum(t["IsOpen"] is True for t in trails), "trails": len(trails)}
    lifts = report.get("Lifts") or []
    if lifts and key not in NO_LIFT_COUNT:
        result |= {"lifts_open": sum(lift["Status"] in ("Open", "Scheduled") for lift in lifts), "lifts": len(lifts)}
    return result


def terrain(key, dates, fetch):
    for date in dates:
        try:
            counts = count_open(fetch(f"{BASE}/{key}/terrain/{date}.json"), key)
            return {"date": date, **counts} if counts else {}
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue  # No usable file for this date.
    return {}


def snow(entry, dates):
    """The file keeps a resort's last report until a new one arrives, so check its date."""
    if not isinstance(entry, dict) or entry.get("date") not in dates:
        return {}
    data = entry.get("data") or {}
    found = {"base_in": (data.get("baseDepth") or {}).get("inches"),
             "last_24h_in": (data.get("snowfall") or {}).get("24hour_inches")}
    found = {name: value for name, value in found.items() if value is not None}
    return {"date": entry["date"], **found} if found else {}


def reports(resorts, dates, fetch):
    latest = fetch(f"{BASE}/latest-snow.json")
    result = {}
    for resort in resorts:
        key = resort["report_key"]
        if key:
            found = {**snow(latest.get(key), dates), **terrain(key, dates, fetch)}
            if found:
                result[resort["name"]] = found
    return result


if __name__ == "__main__":
    today = datetime.now(ZoneInfo("America/Denver")).date()
    recent = [str(today), str(today - timedelta(days=1))]
    save("reports.json", {"areas": reports(load_resorts(), recent, lambda url: fetch_json(url, tries=1))})
