"""Shared by the build scripts, which need only Python's standard library."""

import json
import time
import urllib.error
import urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "site" / "data"


def fetch_text(url):
    """GET a page of text, once."""
    request = urllib.request.Request(url, headers={"User-Agent": "colorado-ski-dashboard/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read().decode("utf-8")


def fetch_json(url, tries=3):
    """GET a JSON document, waiting and trying again if the service fails, but not if there's no such document."""
    request = urllib.request.Request(url, headers={"User-Agent": "colorado-ski-dashboard/1.0"})
    for attempt in range(1, tries + 1):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)
        except (OSError, ValueError) as error:
            if attempt == tries or isinstance(error, urllib.error.HTTPError) and error.code == 404:
                raise
            time.sleep(10 * attempt)


def read(name):
    return json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))


def load_regions():
    """The regions on the page's menu, each with its mountains."""
    return [{**region, "resorts": [r for r in read(region["resorts"])["resorts"]
                                   if "states" not in region or r["state"] in region["states"]]}
            for region in read("regions")]


def load_resorts():
    """Every mountain, or just Colorado's from load_regions()[0]."""
    return [resort for region in load_regions() for resort in region["resorts"]]


def save(name, data):
    (DATA / name).write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
