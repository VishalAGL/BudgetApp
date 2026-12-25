# What works where

The page is plain HTML, CSS and JavaScript with no build step. All calculations run in the
browser. It talks to the outside world through one small interface, `window.claude`, with
three parts: `db` (shared documents with live updates), `user` (who is signed in and their role)
and `downloads` (save a file). Inside Claude these are provided by the platform. In this package
`web/local-adapter.js` provides them from the browser's localStorage, for a single-computer demo.

## A. Works outside Claude as it is (static hosting, no backend)

| Feature | Notes |
|---|---|
| Overview: status strip, four KPIs, allocation panel, exceptions, monthly chart, budget tree, detail panel | All calculated in the browser from `data.json` |
| Consolidated / gross-operating switch and reconciliation check | Section 3 of `FORMULAS.md` |
| Filters: year, quarter, month, division, budget version | |
| Budget Explorer: tree to customer and month, search, breadcrumbs, side panel, treemap | |
| Forecasts: table, waterfall, region × product, trend, division and owner charts | |
| FY 2026-27 view (budget, actuals, estimate) | From `data.json.fy27` |
| Excel upload: read the file, row-level validation, preview of proposed changes | SheetJS in the browser; files never leave the browser at this step |
| Online entry form with validation | |
| Scenario simulator (what-if on targets) | Calculation only |
| Excel template download | Needs the adapter's `downloads`, or a plain link to the `.xlsx` |
| Charts, fonts, Excel reading | Bundled in `web/vendor/` — no internet needed |

## B. Relies on Claude-specific capabilities (replaced by the local adapter for a demo)

| Capability | Used for | Local adapter | Production replacement |
|---|---|---|---|
| `db` — shared documents, live updates (`onSnapshot`) | Submissions, approvals, approved target changes, proposals, private scenarios | localStorage; live across tabs of one browser | Database + API + push or polling (`BACKEND.md`) |
| `db` access rules (`subs/{self}` etc.) | Owners see only their own submission; only approvers approve | **Not enforced** | Server-side authorization |
| `user.id`, `canEdit`, `can('data.write')`, `profiles` | Identity, approver vs contributor vs viewer, display names | Role picked by `?user=` — **no sign-in** | SSO (e.g. Microsoft Entra ID) + role table |
| `downloads.save` | Template download | Normal browser download | Normal browser download |
| Hosting, sign-in, sharing of the page link | Access to the page | — | Your web server / intranet / MIS portal behind SSO |

## C. Needs a backend before real multi-user use

1. **Authentication** — today anyone with the page can choose any role in the demo.
2. **Authorization** — approver vs owner; owners limited to their own division and lines.
   Note: even inside Claude, the "Submitting as (owner)" choice is not checked against the
   signed-in person. A backend should bind each user to the owners and divisions they may submit for.
3. **Shared, durable storage** for the five document types in `DATA_SCHEMA.md` §2, with backups.
4. **Atomic approvals** — approving writes one `approved/…` document per division + owner and
   updates the submission. Do this in one transaction server-side.
5. **Server-side re-validation** of submitted rows (the browser checks can be bypassed).
6. **Immutable audit log** — history arrays are kept in the documents today (last 40–60 entries).
7. **Data feed for `data.json`** — monthly actuals (working day 3), customer master, owner
   mapping and FY27 history, generated from ERP/MIS instead of a hand-made file.
8. **Optional**: storing the original uploaded Excel files; email reminders before due dates;
   live FY28 actuals (the Actual series appears automatically once `A` values are supplied).

## D. Not included in this package (by design)

* Live budget figures, customer names, people's names, and the per-stakeholder pre-filled
  workbooks — replaced by synthetic data.
* The internal scripts that built the live `data.json` from company spreadsheets (they embed
  live figures). A developer rebuilds that step as an ETL that writes the schema in
  `DATA_SCHEMA.md` §1.
* Credentials, private links and the Claude page's share settings.

## E. Known limits carried over from the current dashboard

* One submission per user holds at most about 1,500 rows inside Claude (document size limit);
  a backend can lift this.
* Approved lines for a division + owner replace that pair's baseline lines entirely.
* The budget model's consolidation line covers budget lines only (see `FORMULAS.md` §3 note).
* `window.__dbg()` exposes read-only internals for automated tests; remove it if not wanted.
