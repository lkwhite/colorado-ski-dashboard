"""Work out the drive from every ZIP code in Colorado and its seven neighbors to every mountain.

Colorado goes in site/data/drives.json. The neighbors go in neighbors.json, which
the browser loads only for a ZIP code that isn't in the first. Colorado's towns are
measured too, because the middle of a ZIP code can be ten miles from its town.

For everywhere else, and for the other regions, it measures from the middle of
each three-digit ZIP area instead. Those drives are rounded, and go in one
far-<region>.json for each region. Measuring every ZIP code to every mountain
would ask far too much of the route service.

The browser looks a visitor's ZIP code up in these files, so the ZIP code never
leaves it. The publish workflow runs this only when this file, the ZIP codes or
resorts.json change, because the OSRM route service is for light use.

OSRM's map doesn't know which passes close for the winter. Without help it
would send people over Independence Pass to Aspen, Cottonwood Pass to Crested
Butte, and Trail Ridge Road to Granby. So those drives are measured in
two parts, through a town on the road that stays open.

It also takes parts of CO 145 on both sides of Telluride for a 10 mph road, and
sends people the long way round. The last part of those drives is in LEGS.
"""

import json
import time
from pathlib import Path

from common import fetch_json, load_regions, read, save
from places import miles

URL = "https://router.project-osrm.org/table/v1/driving/"
MOST_POINTS = 100  # The most the service takes at once.
PAUSE = 2  # Seconds between requests. It asks for one a second at most.

GATES = {
    "Glenwood Springs": (39.550, -107.325),  # I-70, for the Roaring Fork Valley.
    "Redstone": (39.181, -107.239),  # CO 133 from the south, over McClure Pass.
    "East of Gunnison": (38.523, -106.870),  # US 50, after Monarch Pass and CO 114.
    "West of Gunnison": (38.520, -107.030),  # US 50, after the road from Lake City.
    "Blue Mesa Dam": (38.452, -107.335),  # US 50, for everyone farther west.
    "Pagosa Springs": (37.269, -107.010),  # US 160, after Wolf Creek Pass.
    "Lyons": (40.225, -105.271),  # The way out of Estes Park in winter.
    "Empire": (39.761, -105.685),  # US 40, before Berthoud Pass.
    "Walden": (40.732, -106.283),  # CO 125 from the north, over Willow Creek Pass.
}
# Mountains elsewhere whose quickest summer road closes: the towns that winter
# drives go through, and the area (south, north, west, east) that needs no detour.
WINTER = {
    "Mammoth Mountain": (["Carson Valley", "Inyokern"], (35.7, 38.6, -119.3, -105)),  # Tioga and Sonora passes
    "June Mountain": (["Carson Valley", "Inyokern"], (35.7, 38.6, -119.3, -105)),
    "Crystal Mountain (WA)": (["Enumclaw"], (46.8, 47.25, -122.1, -121.3)),  # Chinook and Cayuse passes
    "Mt. Bachelor": (["Bend"], (43.9, 44.2, -121.8, -121.2)),  # Cascade Lakes Highway
    "Stowe": (["Stowe village"], (44.4, 44.56, -72.9, -72.6)),  # Smugglers' Notch
    "Brighton": (["Cottonwood Heights"], (40.57, 40.66, -111.8, -111.56)),  # Guardsman Pass
    "Solitude": (["Cottonwood Heights"], (40.57, 40.66, -111.8, -111.56)),
    "Snowy Range": (["Laramie"], (41.2, 41.5, -106.3, -105.4)),  # WY 130
}
GATES |= {
    "Carson Valley": (38.954, -119.766), "Inyokern": (35.647, -117.813), "Enumclaw": (47.204, -121.991),
    "Bend": (44.058, -121.315), "Stowe village": (44.465, -72.687), "Cottonwood Heights": (40.620, -111.788),
    "Laramie": (41.311, -105.591),
    "Dolores": (37.474, -108.504), "Rico": (37.694, -108.031), "Norwood": (38.131, -108.292),
    "Ridgway": (38.153, -107.757),
}
# Minutes and miles from a town to a mountain, where the route service is wrong. The first
# two are from rome2rio.com's drives from Rico and Cortez. SMART's bus takes just over an hour from Norwood.
# The last two go south through Dolores and Durango.
LEGS = {("Rico", "Telluride"): (43, 28), ("Dolores", "Telluride"): (95, 65), ("Norwood", "Telluride"): (50, 33),
        ("Rico", "Purgatory"): (145, 110), ("Rico", "Silverton Mountain"): (190, 140)}
FARTHEST = 16 * 60  # Minutes. Nobody needs a longer drive than this.
ASPEN = {"Aspen Mountain", "Aspen Highlands", "Buttermilk", "Snowmass"}
SOUTHWEST = {"Telluride", "Purgatory", "Silverton Mountain"}
GRAND = {"Winter Park", "Granby Ranch"}  # Just west of Trail Ridge Road.


def inside(point, south, north, west, east):
    return south <= point[0] <= north and west <= point[1] <= east


def ways(start, resort):
    """The towns a winter drive can go through. None means the direct route is safe."""
    latitude, longitude = start
    estes = inside(start, 40.15, 40.60, -105.70, -105.40)  # Estes Park and Allenspark
    if resort in ASPEN and not inside(start, 39.05, 39.62, -107.36, -106.60):
        return ["Glenwood Springs", "Redstone"]
    if resort == "Crested Butte" and not inside(start, 38.20, 39.00, -107.10, -106.70):
        return ["East of Gunnison", "West of Gunnison" if longitude > -107.45 else "Blue Mesa Dam"]
    if resort in SOUTHWEST and longitude > -106.70 and latitude > 37:  # New Mexico has open roads of its own.
        return ["East of Gunnison", "Glenwood Springs", "Pagosa Springs"]
    if resort in SOUTHWEST and inside(start, 37.6, 37.83, -108.15, -107.93):  # Rico. Hermosa Park Road closes.
        return ["Rico"]
    if resort in SOUTHWEST and resort != "Telluride" and inside(start, 37.83, 38, -107.95, -107.75):
        return ["Ridgway"]  # From Telluride and Ophir. Ophir Pass closes.
    if resort == "Telluride" and longitude > -112:
        return [None, "Dolores", "Norwood"]
    if resort in GRAND and latitude > 40 and longitude > -105.70:
        return ["Empire"] if estes else ["Empire", "Walden"]
    if estes:
        return ["Lyons"]
    if resort in WINTER:
        towns, free = WINTER[resort]
        return [None] if inside(start, *free) else towns
    return [None]


def table(starts, ends):
    """Seconds and meters from every start to every end, or None where there is no road."""
    legs = []
    size = MOST_POINTS - len(ends)
    for first in range(0, len(starts), size):
        batch = starts[first:first + size]
        points = ";".join(f"{lon},{lat}" for lat, lon in batch + ends)
        sources = ";".join(str(i) for i in range(len(batch)))
        targets = ";".join(str(i) for i in range(len(batch), len(batch) + len(ends)))
        data = fetch_json(f"{URL}{points}?annotations=duration,distance&sources={sources}&destinations={targets}")
        legs += [[None if None in pair else pair for pair in zip(*rows)]
                 for rows in zip(data["durations"], data["distances"])]
        time.sleep(PAUSE)
    return legs


def add(first, second):
    return first and second and (first[0] + second[0], first[1] + second[1])


def drives(zips, resorts, measure=table):
    """For each ZIP code: latitude, longitude, and minutes and miles to every mountain."""
    doors = [tuple(r["door"]) for r in resorts]
    starts = [tuple(point) for point in zips.values()]
    names = sorted({way for r in resorts for start in starts for way in ways(start, r["name"]) if way})
    from_start = measure(starts, doors + [GATES[n] for n in names])
    from_gate = dict(zip(names, measure([GATES[n] for n in names], doors))) if names else {}
    for i, resort in enumerate(resorts):
        for name in names:
            if (name, resort["name"]) in LEGS:
                minutes, length = LEGS[name, resort["name"]]
                from_gate[name][i] = (minutes * 60, length * 1609.344)
    result = {}
    for (code, start), row in zip(zips.items(), from_start):
        to_gate = dict(zip(names, row[len(doors):]))
        best = []
        for i, resort in enumerate(resorts):
            options = [row[i] if way is None else add(to_gate[way], from_gate[way][i]) for way in ways(start, resort["name"])]
            quickest = min(filter(None, options), default=None)
            best.append(quickest and [round(quickest[0] / 60), round(quickest[1] / 1609.344)])
        result[code] = [*start, best]
    return {"resorts": [r["name"] for r in resorts], "zips": result}


def far(places, resorts, measure=table):
    """Rounded drives from the three-digit ZIP areas within reach of a region's mountains."""
    near = {code: (lat, lon) for code, (lat, lon, _) in places.items()
            if min(miles((lat, lon), r["door"]) for r in resorts) < 800}
    areas = {}
    for some in (resorts[i:i + 30] for i in range(0, len(resorts), 30)):
        for code, (_, _, row) in drives(near, some, measure)["zips"].items():
            areas.setdefault(code, []).extend(
                d and d[0] <= FARTHEST and [10 * round(d[0] / 10), 5 * round(d[1] / 5)] or None for d in row)
    return {"resorts": [r["name"] for r in resorts], "areas": {code: row for code, row in areas.items() if any(row)}}


if __name__ == "__main__":
    regions = load_regions()
    zips, neighbors, towns = (drives(json.loads((Path(__file__).parent / name).read_text(encoding="utf-8")), regions[0]["resorts"])
                              for name in ("zips.json", "neighbor-zips.json", "colorado-towns.json"))
    save("drives.json", {**zips, "towns": towns["zips"]})
    save("neighbors.json", neighbors)
    for region in regions:
        save(f"far-{region['id']}.json", far(read("places"), region["resorts"]))
