"""Copy site/ to _site/ for publishing, with each page's scripts and styles inside it.

Browsers keep each file for ten minutes, so after an update a visitor could get
the new page with an old script, and the page would break. One file can't be
mixed up like that. Data files get a new address with each publish instead.
"""

import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def bundle(site, version, name="index.html"):
    """A page as one file. Its data requests end in ?v=version."""
    page = (site / name).read_text(encoding="utf-8")

    def script(match):
        code = (site / match[1]).read_text(encoding="utf-8")
        if "</script" in code:
            raise ValueError(f"{match[1]} would end the script early")
        return f"<script>\n{code}</script>"

    page = re.sub(r'<script src="([^"]+)"></script>', script, page)
    page = page.replace('<link rel="stylesheet" href="style.css">',
                        f"<style>\n{(site / 'style.css').read_text(encoding='utf-8')}</style>")
    return page.replace('<html lang="en">', f'<html lang="en" data-version="{version}">')


if __name__ == "__main__":
    target = ROOT / "_site"
    shutil.rmtree(target, ignore_errors=True)
    shutil.copytree(ROOT / "site", target, ignore=shutil.ignore_patterns("*.js", "style.css"))
    for page in (ROOT / "site").glob("*.html"):
        (target / page.name).write_text(bundle(ROOT / "site", sys.argv[1], page.name), encoding="utf-8")
