"""Work out site/data/slopes.json: which way each mountain's runs face.

Run it by hand, about once a season: python3 build/slopes.py
The figures are from OpenSkiStats, which measures the ski runs in OpenStreetMap.
They are shares of the runs' vertical drop, and are licensed ODbL 1.0.
"""

from common import fetch_json, load_regions, save

URL = "https://raw.githubusercontent.com/dhimmel/openskistats/gh-pages/data/ski-areas.json"

# Our name for a mountain, where OpenSkiStats uses another.
THEIR_NAMES = {
    "Beaver Creek": "Beaver Creek Resort (Arrowhead Mountain)", "Breckenridge": "Breckenridge Ski Resort",
    "Crested Butte": "Crested Butte Mountain Resort", "Telluride": "Telluride Ski Area",
    "Winter Park": "Winter Park Resort", "Steamboat": "Steamboat Ski Resort", "Snowmass": "Aspen Snowmass",
    "Loveland": "Loveland Basin Ski Area", "Howelsen Hill": "Howelson Hill Ski Area",
    "Sunlight": "Sunlight Mountain Resort", "Monarch": "Monarch Mountain", "Wolf Creek": "Wolf Creek Ski Area",
    "Purgatory": "Purgatory Resort",
}


def slopes(resorts, report):
    theirs = {a["ski_area_name"]: a for a in report["ski_areas"] if a["country_subdiv_code"] == "US-CO"}
    result = {}
    for resort in resorts:
        area = theirs[THEIR_NAMES.get(resort["name"], resort["name"])]
        result[resort["name"]] = {way: round(100 * area[f"run_proportion_4_{way}"])
                                  for way in ("north", "east", "south", "west")}
    return {"updated": report["data_updated_at"][:10], "license": "ODbL-1.0", "areas": result}


if __name__ == "__main__":
    save("slopes.json", slopes(load_regions()[0]["resorts"], fetch_json(URL)))
