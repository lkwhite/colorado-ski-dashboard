"""Fetch site/data/reports.json: open trails and lifts, base depth, and snow over a day, a week and the season.

The resorts publish these on their own sites. They come from an MIT-licensed
project that collects them: https://github.com/jacobschulman/ski-run-scraper
It has nothing for Eldora, whose own daily report is read instead.

To take a mountain's numbers off the page, set its "report_key" to null in
site/data/resorts.json. The publish workflow runs this every few hours.
"""

import re
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from common import fetch_json, fetch_text, load_resorts, save

BASE = "https://raw.githubusercontent.com/jacobschulman/ski-run-scraper/main/data"
ELDORA = "https://api.eldora.com/api/v1/dor/agent-friendly/snow-reports"
NOT_DOWNHILL = {"uphill_trail", "cross_country_trail", "nordic"}
OPEN = {"open", "scheduled", "expected"}
# These say everything is closed while the mountain is running, or once the
# lifts stop for the day, so a count would look as if the mountain were shut.
NO_LIFT_COUNT = {"telluride", "alta", "jacksonhole", "northstar", "mammoth", "junemountain", "stevenspass", "stratton"}
NO_TRAIL_COUNT = {"alta", "stevenspass", "revelstoke"}

# Every mountain names its trail ratings its own way. Black includes double black
# and beyond, because some use one name for both.
RATINGS = {
    "green": {"green", "easy", "easiest", "novice", "advanced novice", "beginner"},
    "blue": {"blue", "intermediate", "advanced intermediate"},
    "black": {"black", "double black", "doubleblack", "difficult", "very difficult", "extremely difficult", "advanced",
              "expert", "extreme", "extreme terrain", "high exposure"},
}
# Its ratings run from "slightly" to "extremely difficult", which don't match those colors.
NO_RATINGS = {"mammoth"}
# Quebec's "difficult" is the blue square, with "very difficult" for black.
OWN_RATINGS = {"tremblant": {"difficult": "blue"}}


def rating(trail, key):
    """A trail's color, or "other" for terrain parks and anything unrated."""
    name = str(trail.get("Difficulty")).lower().replace("_", " ").removeprefix("difficulty-")
    own = OWN_RATINGS.get(key, {}).get(name)
    return own or next((color for color, names in RATINGS.items() if name in names), "other")


def open_runs(trails, key):
    """How many trails of each color are open, or nothing if the mountain doesn't rate most of them."""
    ratings = [rating(t, key) for t in trails]
    if key in NO_RATINGS or ratings.count("other") > len(trails) / 2:
        return None
    is_open = [r for r, t in zip(ratings, trails) if t["IsOpen"] is True]
    return {color: is_open.count(color) for color in (*RATINGS, "other")} if is_open else None


def count_open(report, key):
    """Trails and lifts in one terrain file. A lift due to run that day counts as open."""
    trails = [t for part in report["GroomingAreas"] for t in part.get("Trails") or []
              if t.get("TrailType") not in NOT_DOWNHILL]
    if not trails:
        return {}
    result = {}
    if key not in NO_TRAIL_COUNT:
        result |= {"trails_open": sum(t["IsOpen"] is True for t in trails), "trails": len(trails)}
    lifts = report.get("Lifts") or []
    if lifts and key not in NO_LIFT_COUNT:
        result |= {"lifts_open": sum(lift["Status"].lower() in OPEN for lift in lifts), "lifts": len(lifts)}
    # Open trails need a lift and the reverse, so one count of 0 beside another that isn't is wrong.
    if {"trails", "lifts"} <= set(result) and (result["trails_open"] == 0) != (result["lifts_open"] == 0):
        wrong = "trails" if result["trails_open"] == 0 else "lifts"
        del result[wrong], result[f"{wrong}_open"]
    runs = open_runs(trails, key) if result.get("trails_open") else None
    if runs:
        result["open_runs"] = runs
    return result


def terrain(key, now, zone, fetch):
    """The newest usable counts from today or yesterday, by the mountain's clock.

    The files are named by the date in UTC, which in the evening is tomorrow's
    here, so the date shown comes from inside the file.
    """
    recent = days(now, zone)
    for back in range(3):
        try:
            report = fetch(f"{BASE}/{key}/terrain/{(now - timedelta(days=back)).date()}.json")
            read = datetime.fromisoformat(report["scrapedAt"].replace("Z", "+00:00")).astimezone(zone)
            counts = count_open(report, key)
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue  # No usable file for this date.
        return {"date": str(read.date()), **counts} if counts and str(read.date()) in recent else {}
    return {}


def days(now, zone):
    today = now.astimezone(zone).date()
    return [str(today), str(today - timedelta(days=1))]


def totals(day, two_days, week, season):
    """Snow over 24 hours, a week and the season.

    Some send 0 for a longer period when they have no number, so a total can't be
    less than a shorter period's.
    """
    if week is not None and week < max(day or 0, two_days or 0):
        week = None
    if season is not None and season < max(day or 0, two_days or 0, week or 0):
        season = None
    return {"last_24h_in": day, "last_7d_in": week, "season_in": season}


def updated(text, zone):
    """The day a resort last changed its report, from any of the ways they write it, or None."""
    text = str(text)
    try:
        if re.match(r"\d{4}-", text):  # 2026-12-23T07:47:00.000Z
            return str(datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(zone).date())
        if match := re.search(r"[A-Z][a-z]+ \d+, \d{4}", text):  # Updated December 22, 2026 at 5:35 AM MST
            return str(datetime.strptime(match[0], "%B %d, %Y").date())
        if match := re.match(r"\d+/\d+/\d\d\b", text):  # 12/22/26, 6:00 AM
            return str(datetime.strptime(match[0], "%m/%d/%y").date())
    except ValueError:
        pass
    return None


def snow(entry, dates, zone):
    """The file keeps a resort's last report until a new one arrives, so check its date.

    Its own date turns at midnight, before the resort has written that day's report.
    """
    if not isinstance(entry, dict) or not entry.get("date"):
        return {}
    data = entry.get("data") or {}
    date = min(entry["date"], updated(data.get("lastUpdated"), zone) or entry["date"])
    if date not in dates:
        return {}
    base = data.get("baseDepth") or {}
    # Some send 0 with an empty range when they mean that they have no number.
    empty = base.get("inches") == 0 and base.get("range_inches") in ("0-0", "--")
    fallen = data.get("snowfall") or {}
    found = {"base_in": None if empty else base.get("inches"),
             **totals(*(fallen.get(f"{period}_inches") for period in ("24hour", "48hour", "7day", "season_total")))}
    found = {name: value for name, value in found.items() if value is not None}
    return {"date": date, **found} if found else {}


def eldora(text, dates):
    """Base depth and recent and season snow from Eldora's report, which is labeled lines above a written part.

    It has no count of open trails or lifts. A number whose label is missing is left out.
    """
    published = re.search(r"Published Date: (\d{4}-\d\d-\d\d)", text)
    if not published or published[1] not in dates:
        return {}

    def number(label):
        match = re.search(label + r": (\d+(?:\.\d+)?)", text)
        value = float(match[1]) if match else None
        return int(value) if value is not None and value.is_integer() else value

    found = {"base_in": number("Base Depth"),
             **totals(*(number(f"{period} Total") for period in ("24 Hour", "48 Hour", "7 Day", "Season")))}
    found = {name: value for name, value in found.items() if value is not None}
    return {"date": published[1], **found} if found else {}


def reports(resorts, now, fetch, fetch_page):
    latest = fetch(f"{BASE}/latest-snow.json")
    result = {}
    for resort in resorts:
        key = resort["report_key"]
        if key:
            zone = ZoneInfo(resort.get("timezone", "America/Denver"))
            if key == "eldora":
                try:
                    found = eldora(fetch_page(ELDORA), days(now, zone))
                except (OSError, ValueError) as error:
                    print(f"Eldora's report couldn't be read: {error}")
                    found = {}
            else:
                # Snow comes last, so that the date shown is the one its numbers are from.
                found = {**terrain(key, now, zone, fetch), **snow(latest.get(key), days(now, zone), zone)}
            if found.get("base_in") == 0 and found.get("trails_open"):
                del found["base_in"]  # Some send 0 when they mean that they have no number.
            if found:
                result[resort["name"]] = found
    return result


if __name__ == "__main__":
    now = datetime.now(timezone.utc)
    found = reports(load_resorts(), now, fetch_json, fetch_text)
    if not found:
        raise SystemExit("There were no recent resort reports, so the last ones are kept.")
    save("reports.json", {"fetched": now.isoformat(timespec="minutes"), "areas": found})
