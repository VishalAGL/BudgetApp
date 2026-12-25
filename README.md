# AirLife FY28 Budget Dashboard — standalone package

Driver-based budget dashboard: company → division → region → owner → customer → month,
with consolidated (group-share) and gross operating views, allocation tracking, exceptions,
Excel uploads with row-level validation, online entry, approvals and scenarios.

> **All data in this package is synthetic.** No live budget figures, customers, employee names,
> credentials or private links are included. Replace `web/data.json` with your own extract
> (schema in `docs/DATA_SCHEMA.md`) to run on real figures.

## Private portal build

For the backend-connected local pilot and the AirLife hosting handover, use
[docs/BACKEND.md](docs/BACKEND.md). Run `python3 tools/run_private_pilot.py`
for a sample-only pilot. It uses database-backed approvals. The production app
requires a verified identity from AirLife's HTTPS gateway and a private account map.

## Browser-only sample demo

Any static web server works — the page cannot be opened as a `file://` URL because it loads
`data.json`.

```bash
cd airlife-budget-dashboard
python3 -m http.server 8080 --bind 127.0.0.1 -d web          # or: npm install && npm start
```

Open:

| URL | You are |
|---|---|
| http://localhost:8080/?user=approver | Approver: sees all submissions, approves, edits targets |
| http://localhost:8080/?user=owner | Line owner: downloads template, uploads, submits |
| http://localhost:8080/?user=viewer | Read-only |
| http://localhost:8080/?reset=1 | Clears the local demo store |

Try the workflow: as **owner**, go to *Excel Uploads*, upload
`samples/sample_upload_with_errors.xlsx` (see errors by row), then
`samples/sample_upload_valid.xlsx`, submit. In another tab as **approver**, open
*Approvals*, approve, and watch the overview and tree update.

Docker: `docker build -t airlife-budget . && docker run -p 8080:8080 airlife-budget`

**Demo mode is not secure.** `web/local-adapter.js` keeps data in the browser and lets anyone
pick any role. Read `docs/FEATURES.md` and `docs/BACKEND.md` before hosting for real users.

## What is in the box

```
web/
  index.html                  page, layout and styles
  app.js                      all logic: model tree, calculations, views, upload parser, approvals
  data.json                   SYNTHETIC baseline data (schema: docs/DATA_SCHEMA.md)
  local-adapter.js            stand-in for Claude's shared storage / user / downloads (demo only)
  AirLife_Budget_Input_Template_FY28.xlsx   Excel upload template (sample lists)
  vendor/                     echarts, SheetJS, Inter font + licences (no internet needed)
samples/
  sample_upload_valid.xlsx            passes validation
  sample_upload_with_errors.xlsx      one example of each row-level error
tools/
  make_sample_data.py         regenerates web/data.json (synthetic)
  build_template.py           regenerates the Excel template from data.json
  make_sample_uploads.py      regenerates the sample uploads
tests/
  e2e_smoke.py                browser test: reconciliation, upload errors, submit → approve
docs/
  FEATURES.md                 works standalone / Claude-specific / needs a backend
  FORMULAS.md                 gross and group-share targets, allocation, forecast, margin,
                              with a worked reconciliation on each basis
  DATA_SCHEMA.md              data.json, shared-store documents, Excel upload columns
  BACKEND.md                  API, authorization rules, storage, sign-in, data feed, hosting
Dockerfile, package.json, requirements.txt
```

## Regenerate sample files

```bash
pip install -r requirements.txt
python3 tools/make_sample_data.py && python3 tools/build_template.py && python3 tools/make_sample_uploads.py
```

## Test

```bash
playwright install chromium
python3 -m http.server 8080 --bind 127.0.0.1 -d web &
python3 tests/e2e_smoke.py http://localhost:8080/
```

Expected output ends with `ALL CHECKS PASSED`.

## Using your own data

1. Produce `web/data.json` in the schema of `docs/DATA_SCHEMA.md` §1 (an ETL from ERP/MIS).
2. Set `org` (name, CEO, finance owner, due dates, milestones, margin guide).
3. Run `python3 tools/build_template.py` so the template's dropdowns match your lists.
4. Connect a backend (`docs/BACKEND.md`) and replace `web/local-adapter.js`.

## Status of this export

The complete front-end source of the current dashboard is included; nothing is minified or
generated at build time. Content tied to live data was replaced: the embedded review notes
(previous-format critique, variance narrative, missing-input list) are now generic or read from
`data.json`, and names that were hard-coded (CEO, finance owner, due dates, joint-venture labels,
one known model issue) now come from `data.json`. What does **not** exist yet and must be built
is listed in `docs/FEATURES.md` §C.

## New release candidate: deployment and transfill sales
Read [IT launch guide](deploy/IT-LAUNCH.md) before use. This is not a live system. The old demo workflow is not an employee production upload path.
