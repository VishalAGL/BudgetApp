# Data schema

The dashboard reads two kinds of data:

1. **`web/data.json`** — the baseline: structure, budget lines, FY27 history and lookups.
   Read-only at run time. Produce it from your systems (ERP/MIS extract, customer master, KAM
   list) with an ETL job; `tools/make_sample_data.py` shows the exact shape with synthetic values.
2. **The shared store** — submissions, approvals, approved target changes and scenarios, written
   by users through the page. Inside Claude this is Claude's shared database; outside it is
   whatever backend the adapter talks to (see `BACKEND.md`). The local adapter keeps it in the
   browser's localStorage.

All money is ₹. Months are indexed 0–11 = Apr–Mar of the financial year.

---

## 1. `data.json`

| Key | Type | Meaning |
|---|---|---|
| `fx` | number | ₹ per US$, used for US$ inputs and labels |
| `depts` | string[] | Divisions, in display order. `depts[0]` is the division that may carry a top-down target and FY27 seasonality |
| `products` | {product: unit[]} | Allowed units per product. Uploads with a unit not listed are rejected |
| `regions` | string[] | Allowed regions |
| `rows` | Row[] | **The central table of FY28 budget lines** (below) |
| `lines` | {lineId: LineMeta} | Evidence and status for each line id used in `rows` |
| `targets` | {division: number} | Top-down annual revenue targets (gross, ₹). Divisions without one take the sum of their lines |
| `bumeta` | {division: DivisionMeta} | Owner, contributors, overhead, group share, flags |
| `fy27` | FY27 | Prior-year budget, actuals and estimate (below) |
| `act27` | Act27Row[] | FY27 actuals with customer detail (optional) |
| `master` | string[] | Customer master. Uploads with other names get a warning |
| `owners` | string[] | People who may own lines (upload dropdown and validation) |
| `profitTarget` | number | Group net-profit target, ₹ (exceptions list) |
| `consol` | number | Group share of joint ventures (e.g. 0.75) |
| `excluded` | [name, ₹][] | Inter-unit amounts excluded from revenue (shown in checks) |
| `org` | Org | Organisation settings (below) |
| `issues` | Issue[] | Optional known model issues for "Needs your attention" |
| `variance` | string[7][] | Optional extra rows for the variance-review table |
| `missing` | string[4][] | Missing inputs: [what, who, team, needed by] |

### Row (array, 11 fields)

```
[ division, product, region, owner, customer, month, volume, asp, cost_per_unit, unit, lineId ]
  string    string   string  string string    0–11   number  ₹/unit ₹/unit        string string
```

* `owner` may be `""` (no accountable owner — counts as not allocated).
* `customer` starting with `(` (e.g. `"(no customer named)"`) is a placeholder — not allocated.
* `unit` must be one of `products[product]`.
* ₹ lump sum: `volume` = ₹ amount, `asp` = 1, `cost_per_unit` = cost as a fraction (e.g. 0.75).
* `lineId` joins to `lines` and is shared by the 12 monthly rows of one line.

### LineMeta

```json
{ "status": "Draft — run-rate, KAM has not confirmed",
  "evidence": "FY27 Apr–Aug invoices",
  "assumptions": "Volume = run-rate …",
  "flags": ["…"],
  "py": {"label": "FY27 Apr–Aug actual (5 months)", "value": 560000, "vol": 224, "months": 5},
  "ctype": "Dealer" }
```

A status starting with **`Allocated by assumption`** marks a customer split made by Finance,
not the owner; such lines are excluded from "allocated".

### DivisionMeta

```json
{ "owner": "Priya Shah", "contributors": ["…"], "overhead": 80000000, "consol": 1.0,
  "flags": ["…"], "status": "…", "assumptions": "…", "evidence": "…" }
```

`consol` < 1 marks a joint venture reported at the group share (uses the live value of
`targets/current.consol` if set, else `data.json.consol`).

### FY27

```json
{ "budget":   {"division": 1500000000, …},           // annual, ₹
  "actual":   {"division": [8 monthly values Apr–Nov]},
  "forecast": {"division": [4 monthly values Dec–Mar]},
  "gpActual": [8 values], "gpForecast": [4 values],   // group gross profit by month
  "season":   [12 indices],                           // phasing for depts[0]'s budget
  "loads":    {"budget", "latest", "aspBudget", "aspLatest", "costBudget", "costLatest"},
  "pat":      {"budget": 40.0, "latest": 15.0},       // ₹ Cr
  "note": "…" }
```

### Act27Row

```
[ division, product, region, owner, customer, month, volume, ₹ value ]
```

### Org

```json
{ "name": "AirLife Group (sample)", "ceo": "…", "finance": "…", "gmGuide": 0.25,
  "inputsDue": "2026-12-25", "due": {"division": "2027-01-14"},
  "milestones": [["2026-12-14", "Kick-off"], …, ["2027-01-29", "Sign-off"]] }
```

### Issue

```json
{ "kind": "Model issue", "title": "…", "amt": 1080000000, "weight": 0.7, "det": "…",
  "go": "Division›Product" }
```

`go` is a Budget Explorer node id (path joined by `›`) or `review:<tab>`.

---

## 2. Shared store documents

Paths are `collection/docId`. `uid` is the signed-in user's stable id.

| Path | Written by | Read by | Content |
|---|---|---|---|
| `subs/{uid}` | that user (owner) | that user + approvers | Their draft/submission |
| `approved/{division-slug}__{owner-slug}` | approvers | everyone | Approved lines for one division + owner; replaces that pair's baseline lines |
| `targets/current` | approvers | everyone | Approved target changes, scaling factors, group share, history |
| `proposals/{uid}` | that user | that user + approvers | A proposed target change (scenario) awaiting approval |
| `data/users/{uid}/scenario` | that user | that user | Private saved scenario |

### `subs/{uid}`

```json
{ "uid": "…", "status": "Draft | Submitted | Changes requested | Approved",
  "dept": "Packaged Gases (IN)", "owner": "Rohan Mehta", "file": "upload.xlsx",
  "rows": [[division, product, region, owner, customer, month, volume, asp, cost, unit, comment], …],
  "comment": "approver note", "updatedAt": "ISO", "submittedAt": "ISO|null",
  "reviewedBy": "uid", "reviewedAt": "ISO",
  "history": [{"a": "Submitted for review", "by": "uid", "at": "ISO", "note": "…"}] }
```

Inside Claude one document holds at most ~240 KB (about 1,500 rows); the page refuses larger
submissions and asks to split by division.

### `approved/{key}`

```json
{ "dept": "…", "owner": "…", "rows": [same row shape], "by": "approver uid", "at": "ISO",
  "sub": "submitter uid", "subAt": "ISO", "prevTotal": 123.0, "prevAt": "ISO", "prevBy": "uid" }
```

### `targets/current`

```json
{ "targets": {"division": ₹}, "adj": {"lineKey": factor}, "consol": 0.75,
  "history": [{"a": "Approved scenario “…”", "by": "uid", "at": "ISO", "note": "…"}] }
```

### `proposals/{uid}`

```json
{ "name": "…", "scope": "…", "scopeLabel": "…", "method": "…", "current": ₹, "proposed": ₹,
  "adj": {…}, "targets": {…}, "uid": "…", "status": "Submitted | Approved | Changes requested",
  "updatedAt": "ISO", "history": […] }
```

---

## 3. Excel upload format

Sheet **`Budget input`**, header in **row 4**, data from row 5, one row per
customer × product × month. Column order is free; names must match.

| Column | Required | Rule |
|---|---|---|
| Financial Year | yes | `FY 2027-28` |
| Department | yes | one of `depts` |
| Region | yes | one of `regions` |
| Employee / Owner | yes | one of `owners` (others accepted with a warning) |
| Customer | yes | from `master` (new names accepted with a warning) |
| Product | yes | one of `products` |
| Unit of Measure | yes | allowed for the product |
| Month | yes | `Apr-2027` … `Mar-2028` (Excel dates also accepted) |
| Planned Volume | yes | ≥ 0 |
| Planned ASP | yes | ₹ per unit |
| Revenue Target | no | if present, must equal volume × ASP (±0.1%) |
| Cost per Unit | recommended | ₹ per unit (fraction for ₹ lump sum); missing gives a warning |
| Expected Gross Profit | no | if present, must equal (ASP − cost) × volume (±0.1%) |
| Comments | no | a row whose comment starts with `EXAMPLE ROW` is skipped |

Duplicate rows (same division, owner, customer, product and month) are rejected. Errors are
listed by Excel row number; nothing can be submitted until there are none.
`samples/sample_upload_with_errors.xlsx` contains one example of each error.
