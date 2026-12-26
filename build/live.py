"""Check the published site's data: is it the newest version, is it fresh, and does it add up?

    python3 build/live.py [run id of the last publish]

The "Check the live site" workflow runs this each morning. It needs services
that are reached from GitHub. build/live-state.json holds the last run's
counts, so that a source losing mountains is noticed, and numbers that are left
out are reported once rather than every day. On Mondays, or with --weekly, it
also checks links and that the passes were read again for this season.
"""

import json
import os
import re
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from common import fetch_json, load_regions, read

SITE = os.environ.get("SITE", "https://lkwhite.github.io/colorado-ski-dashboard/")
STATE = Path(__file__).parent / "live-state.json"
FRESH = 12  # Hours.
REREAD = (9, 1)  # Pass rules last a season. Each fall they are read again from this month and day on,
REREAD_BY = (11, 10)  # and by this one.
CLOSE = 15  # °F between two forecasts.
COMPARED = ("Vail", "Park City", "Palisades Tahoe", "Stowe", "Whitetail", "Granite Peak", "Mt. Bachelor")


def lost(before, now):
    """Sources with clearly fewer mountains than last time.

    A few come and go. More of the separate numbers do, because small resorts can
    skip a day, and early in the morning many haven't reported yet.
    """
    return [f"{name} went from {before[name]} to {now.get(name, 0)}" for name in before
            if before[name] - now.get(name, 0) > max(5, (0.25 if name.endswith(" numbers") else 0.15) * before[name])]


def newly_left_out(before, now):
    """What is left out now and wasn't last time. The reason holds changing numbers, so it isn't compared."""
    known = {(name, number) for name, number, _ in before}
    return [f"{name}, {number}: {why}" for name, number, why in now if (name, number) not in known]


def stale(checked, today):
    """Whether the last fall recheck of the pass rules was missed."""
    fall = today.year if today >= date(today.year, *REREAD_BY) else today.year - 1
    return date.fromisoformat(checked) < date(fall, *REREAD)


def apart(pairs):
    """Whether two forecasts disagree in general, rather than at one odd mountain."""
    return bool(pairs) and statistics.median(abs(a - b) for a, b in pairs) > CLOSE


def get(path):
    return fetch_json(f"{SITE}data/{path}.json?t={int(time.time())}")


def up_to_date(version, expected):
    """Versions are the numbers of publish runs. A newer one can go live while this runs."""
    return not expected or bool(version and version.isdigit() and int(version) >= int(expected))


def published_version(expected):
    """The live page's version. After a publish, it can take a few minutes to appear."""
    for attempt in range(8):
        request = urllib.request.Request(f"{SITE}?t={int(time.time())}", headers={"User-Agent": "colorado-ski-dashboard/1.0"})
        with urllib.request.urlopen(request, timeout=60) as response:
            found = re.search(r'data-version="([^"]+)"', response.read().decode("utf-8"))
        version = found and found[1]
        if up_to_date(version, expected):
            return version
        if attempt < 7:
            time.sleep(45)
    return version


def tomorrow_highs():
    """(Open-Meteo, National Weather Service) highs for tomorrow, at the height the Weather Service uses."""
    places = {r["name"]: r for region in load_regions() for r in region["resorts"]}
    pairs = {}
    for name in COMPARED:
        resort = places[name]
        try:
            point = fetch_json(f"https://api.weather.gov/points/{resort['lat']},{resort['lon']}")
            nws = fetch_json(point["properties"]["forecast"])["properties"]
            daytime = [p for p in nws["periods"] if p["isDaytime"]]
            day = str(date.fromisoformat(daytime[0]["startTime"][:10]) + timedelta(days=1))
            high = next(p["temperature"] for p in daytime if p["startTime"].startswith(day))
            ours = fetch_json("https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode({
                "latitude": resort["lat"], "longitude": resort["lon"], "elevation": round(nws["elevation"]["value"]),
                "daily": "temperature_2m_max", "temperature_unit": "fahrenheit", "timezone": "auto"}))["daily"]
            pairs[name] = (ours["temperature_2m_max"][ours["time"].index(day)], high)
        except (OSError, ValueError, KeyError, StopIteration) as error:
            print(f"No comparison for {name}: {error!r}")
    return pairs


def links():
    found = set()

    def collect(value):
        if isinstance(value, dict):
            for key, inner in value.items():
                if key.endswith("url") and isinstance(inner, str):
                    found.add(inner)
                collect(inner)
        elif isinstance(value, list):
            for inner in value:
                collect(inner)

    for name in {*(r["resorts"] for r in read("regions")), "tickets"}:
        collect(read(name))
    return sorted(found)


def try_link(url):
    """None if it works, or (whether it's surely broken, what happened)."""
    request = urllib.request.Request(url, headers={"User-Agent": "colorado-ski-dashboard/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=30):
            return None
    except urllib.error.HTTPError as error:
        return error.code in (404, 410), f"answered {error.code}"
    except OSError as error:  # Slow, or refuses anything that isn't a browser.
        return False, str(error)


def weekly(today):
    problems, notes = [], []
    for name in sorted({r["resorts"] for r in read("regions")}):
        checked = read(name)["checked"]
        if stale(checked, today):
            problems.append(f"Passes and blackout dates in {name}.json were last read on {checked}, before this season's recheck.")
    urls = links()
    with ThreadPoolExecutor(8) as pool:
        for url, result in zip(urls, pool.map(try_link, urls)):
            if result:
                (problems if result[0] else notes).append(f"{url} {result[1]}")
    return problems, notes


def main(arguments):
    expected = next((a for a in arguments if not a.startswith("--")), None)
    now = datetime.now(timezone.utc)
    before = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    problems, notes = [], []

    version = published_version(expected)
    if not up_to_date(version, expected):
        problems.append(f"The live page is version {version}, but the last publish was {expected}.")

    snow, reports = get("snow"), get("reports")
    ages = {name: round((now - datetime.fromisoformat(data["fetched"])).total_seconds() / 3600, 1)
            for name, data in (("snow stations", snow), ("resort reports", reports)) if "fetched" in data}
    problems += [f"The {name} were last read {age:.0f} hours ago." for name, age in ages.items() if age > FRESH]
    newest = max(r["date"] for r in reports["areas"].values())
    if newest < str((now - timedelta(days=1, hours=8)).date()):
        problems.append(f"The newest resort report is from {newest}.")
    counts = {"reports": len(reports["areas"]), "stations": len(snow["stations"]),
              **{f"{key} numbers": sum(key in r for r in reports["areas"].values()) for key in ("base_in", "last_24h_in", "trails", "lifts")}}
    problems += lost(before.get("counts", {}), counts)

    left_out = before.get("left_out", [])
    try:
        left_out = get("checks")["left_out"]
        problems += newly_left_out(before.get("left_out", []), left_out)
        notes += [f"Left out: {name}, {number}: {why}" for name, number, why in left_out]
    except (OSError, ValueError) as error:
        notes.append(f"The list of left-out numbers couldn't be read: {error}")

    pairs = tomorrow_highs()
    notes += [f"Tomorrow's high at {name}: Open-Meteo {a:.0f}°F, Weather Service {b}°F" for name, (a, b) in pairs.items()]
    if not pairs:
        problems.append("The two forecasts couldn't be compared.")
    elif apart(list(pairs.values())):
        problems.append(f"The forecast is more than {CLOSE}°F from the National Weather Service's at most mountains.")

    if "--weekly" in arguments or now.weekday() == 0:
        more = weekly(now.date())
        problems += more[0]
        notes += more[1]

    STATE.write_text(json.dumps({"counts": counts, "left_out": left_out}) + "\n", encoding="utf-8")
    lines = [f"Version {version}. {counts}. Hours since they were read: {ages}.", "", "## Problems", *(f"- {p}" for p in problems or ["None"]),
             "", "## Notes", *(f"- {n}" for n in notes or ["None"])]
    print("\n".join(lines))
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(summary).write_text("\n".join(lines) + "\n", encoding="utf-8")
    for problem in problems:
        print(f"::error title=Live site::{problem}")
    return bool(problems)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
