"""Work out the drive from every ZIP code in Colorado and its seven neighbors to every mountain.

Colorado goes in site/data/drives.json. The neighbors go in neighbors.json, which
the browser loads only for a ZIP code that isn't in the first.

The browser looks a visitor's ZIP code up in these files, so the ZIP code never
leaves it. The publish workflow runs this only when this file, the ZIP codes or
resorts.json change, because the OSRM route service is for light use.

OSRM's map doesn't know which passes close for the winter. Without help it
would send people over Independence Pass to Aspen, Cottonwood Pass to Crested
Butte, and Trail Ridge Road to Granby. So those drives are measured in
two parts, through a town on the road that stays open.
"""

import json
import time
from pathlib import Path

from common import fetch_json, load_resorts, save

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
    if resort in GRAND and latitude > 40 and longitude > -105.70:
        return ["Empire"] if estes else ["Empire", "Walden"]
    if estes:
        return ["Lyons"]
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
    doors = [tuple(r["door"]) for r in resorts]
    starts = [tuple(point) for point in zips.values()]
    names = list(GATES)
    from_start = measure(starts, doors + list(GATES.values()))
    from_gate = dict(zip(names, measure(list(GATES.values()), doors)))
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


if __name__ == "__main__":
    for zips, name in (("zips.json", "drives.json"), ("neighbor-zips.json", "neighbors.json")):
        save(name, drives(json.loads((Path(__file__).parent / zips).read_text()), load_resorts()))
