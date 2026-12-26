# Working on this site

README.md says how the site is built, run, tested and refreshed, and REGIONS.md how a region's data is laid out. Read the
part you need before changing anything.

## The site

- It is static, with no server, no framework and no packages. `package.json` is for the tests only.
- Keep the page clean: no added caveats or explanatory text, unless Laura asks.
- Show conditions side by side. No rankings, recommendations or alerts.
- Say which days a snow number covers. Show elevations and temperatures for base and summit, never the freezing level.
- What a visitor types stays in their browser.

## Data

- Typed-in facts come from the resort's or pass's own page for this season, with its `url` and the date in `checked`.
  Use `null` rather than a guess.
- Numbers from outside feeds can be wrong. `build/reports.py` handles known faults, and `build/check.py` leaves out impossible numbers.

## Changes

- Run the tests that the README lists. A change of wording can break a page test.
- The page tests use stand-in data. Only GitHub's jobs can be counted on to reach the live services.
- Merging to `main` publishes the site, so merge only with Laura's OK, after merging `main` into the branch and passing the checks.

## Issues

- Each piece of work has an issue, with one of `bug`, `feature`, `tech debt` or `data`. Its pull request says `Fixes #12`, so merging closes it.
- An issue says who or what it helps and what "done" looks like.
- `needs decision` waits for Laura, and `parked` is on hold on purpose. Start neither without being asked.
- The `Now` milestone holds five issues at most, at least one of them tech debt. `Spring` and `Fall` milestones follow the ski year.
  No milestone means an idea. Laura sets the order.
- When you find a problem outside your task, open an issue instead of widening the pull request.
- This repository is public: no personal details in issues, pull requests or code.
