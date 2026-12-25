# Formulas and reconciliation

Every figure on the dashboard comes from one central table of budget lines (`rows` in
`web/data.json`, see `DATA_SCHEMA.md`). Nothing is typed in at a summary level: divisions,
regions, owners and the company total are sums of lines, plus any top-down target that has not
yet been assigned to lines.

All amounts are in ₹. 1 Cr = 10,000,000. Months run April to March (index 0 = Apr).
The sample figures below come from the synthetic `web/data.json` shipped in this package and
were read from the running dashboard, so they match what you see on screen.

## 1. Line revenue, cost and gross profit

For one line *l* (customer × product × month):

```
revenue(l)      = volume(l) × ASP(l)
cost(l)         = volume(l) × cost_per_unit(l)
gross_profit(l) = (ASP(l) − cost_per_unit(l)) × volume(l)
```

* Volume is in the line's unit (m³, litre LHe, kg, load of 950 Mcf, Mcf).
* For a **₹ lump-sum** line, volume holds the ₹ amount, ASP = 1, and cost per unit is a fraction
  of revenue (for example 0.75). These lines have no volume driver and are flagged.

**Sample (Packaged Gases (IN), Sample Customer W01, Apr-2027):**
184.0499 m³ × ₹3,100 = **₹570,554.69** revenue; cost 184.0499 × ₹1,889.60 = ₹347,780.69;
gross profit = (3,100 − 1,889.60) × 184.0499 = **₹222,774.00**.

## 2. Gross operating target (100%)

```
line_total(d)  = Σ revenue(l) for lines of division d in the selected months
top_down(d)    = target in D.targets[d] (or an approved target change), if any
target_gross(d)= top_down(d) when one exists, else line_total(d)
unassigned(d)  = top_down(d) − line_total(d)              (shown as "Target not yet assigned";
                                                           can be negative if lines exceed the target)
target_gross   = Σ target_gross(d)
```

The unassigned amount is phased by month in proportion to the division's line phasing (flat if
the division has no lines), so monthly and quarterly views still add up. It carries cost at the
division's average cost ratio (cost ÷ revenue of its lines; 0.79 if it has none), so gross profit
does not jump when lines replace it.

## 3. Group-share (consolidated) target

Joint ventures are reported at the group's share `s(d)` (`bumeta[d].consol`; 0.75 in the sample;
1.0 for wholly owned divisions). The approved share can be changed in the shared store
(`targets/current.consol`).

```
target_group(d) = target_gross(d) × s(d)
minority        = Σ target_gross(d) × (1 − s(d))
target_group    = target_gross − minority
```

The same factor `s(d)` is applied to **every** measure of that division (target, allocated,
forecast, cost, gross profit), so all figures on one screen are on one basis. The switch at the
top of the overview chooses the basis; the allocation panel always shows both.

The budget model also books the minority as a separate negative "consolidation" line at
company level. The dashboard checks that the two routes agree. Note: that line is built from
budget lines only. If you give a joint venture a top-down target that differs from its lines,
the two routes will differ by 25% of the gap and the check will show ✕ — extend the
consolidation line in `build()` to include the gap before you do that.

## 4. Allocation

A line counts as **allocated** only when all three hold:

1. it has an accountable owner,
2. it names a real customer (not a placeholder such as "(no customer named)"), and
3. its customer split is not an analyst assumption (line status not "Allocated by assumption…").

```
allocated(n)   = Σ revenue(l) × s(d) for allocated lines under node n   (s = 1 on the gross basis)
remaining(n)   = target(n) − allocated(n)
completion(n)  = allocated(n) / target(n)
```

Unassigned top-down targets, lines with no owner, lines with no named customer and assumed
splits all sit in `remaining`.

## 5. Forecast

```
working_lines  = approved lines, overlaid by submitted lines
                 (a submission replaces all baseline lines for the same division + owner)
forecast(n)    = Σ revenue(l) × s(d) for working lines under n
```

The forecast does **not** include unassigned top-down targets, so the forecast-vs-target gap
equals unassigned target plus any change submitted by owners. In FY27 view, forecast is actual
(Apr–Nov) plus latest estimate (Dec–Mar) from the MIS extract.

## 6. Gross profit and margin

```
gross_profit_target(n) = target(n) − cost(n)        (cost = Σ cost(l) × s(d))
gross_margin(n)        = gross_profit_target(n) / target(n)
net_profit (plan)      = gross_profit_target − Σ overhead(d) × s(d)
```

Unassigned top-down targets carry cost at the division's average cost ratio (section 2), so their
margin is an assumption until owners add lines; the exceptions list flags such divisions.

## 7. Sample reconciliation — gross operating basis (100%), FY 2027-28, full year

| Division | Share | Target | Allocated | Remaining | Forecast | Cost |
|---|---:|---:|---:|---:|---:|---:|
| Packaged Gases (IN) | 100% | 83.00 | 32.62 | 50.38 | 57.24 | 59.09 |
| Transfill (US) | 100% | 169.29 | 93.11 | 76.18 | 169.29 | 133.38 |
| Midstream JV | 75% | 261.90 | 0.00 | 261.90 | 261.90 | 161.10 |
| Plant JV (CA) | 75% | 119.27 | 46.17 | 73.10 | 119.27 | 70.54 |
| Energy Solutions | 100% | 80.64 | 8.64 | 72.00 | 80.64 | 59.52 |
| Industrial Gases | 100% | 51.44 | 3.44 | 48.00 | 51.44 | 38.36 |
| Biogas | 100% | 43.78 | 7.78 | 36.00 | 43.78 | 32.18 |
| **Company** | | **809.32** | **191.75** | **617.57** | **783.56** | **554.18** |

₹ Cr, synthetic data. Checks:

* Packaged Gases: top-down target ₹83.00 Cr − lines ₹57.24 Cr = **₹25.76 Cr unassigned**; this
  is also the company gap between target (809.32) and forecast (783.56).
* Packaged Gases allocated 32.62 = lines 57.24 − bulk ISO line with no owner or customer 24.62.
* Transfill allocated 93.11 = 169.29 − two assumed customer splits (45% of 30 loads) 76.18.
* Completion = 191.75 / 809.32 = **23.7%**. Gross profit = 809.32 − 554.18 = **₹255.14 Cr**,
  margin **31.5%**.

## 8. Sample reconciliation — group-share (consolidated) basis

| Step | ₹ Cr |
|---|---:|
| Gross operating target | 809.32 |
| Less minority: 25% × (Midstream JV 261.90 + Plant JV 119.27 = 381.17) | −95.29 |
| **Group-share target** | **714.03** |
| Budget model consolidation route (lines + negative consolidation line) | 714.03 ✓ |
| Allocated: 191.75 − 25% × (0.00 + 46.17) | 180.21 |
| Remaining | 533.82 |
| Completion: 180.21 / 714.03 | 25.2% |
| Forecast: 783.56 − 25% × (261.90 + 119.27) | 688.27 |
| Cost: 554.18 − 25% × (161.10 + 70.54) | 496.27 |
| Gross profit: 714.03 − 496.27 | 217.76 |
| Gross margin: 217.76 / 714.03 | 30.5% |

(The dashboard shows ₹217.75 Cr gross profit because it sums unrounded values.)

## 9. Built-in checks

The dashboard recomputes these on every change and shows the result:

* every parent equals the sum of its children (target, allocated, forecast) on both bases;
* gross − minority = group share, and equals the budget model's consolidation route;
* allocated never exceeds target on any node;
* an approved submission never changes a top-down target (it moves lines from unassigned to
  allocated).

`tests/e2e_smoke.py` runs the first two checks automatically.
