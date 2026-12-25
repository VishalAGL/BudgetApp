"""Generate SYNTHETIC sample data for the AirLife budget dashboard (web/data.json).

Every name, customer and amount here is invented. The file has exactly the schema
the dashboard reads (see docs/DATA_SCHEMA.md), so replacing it with your own
extract is all that is needed to run on real figures.

    python tools/make_sample_data.py            # writes web/data.json
"""
import json, os, random

random.seed(2027)
OUT = os.path.join(os.path.dirname(__file__), '..', 'web', 'data.json')
FX = 90.0                      # ₹ per US$ (sample)
MCF_PER_LOAD = 950
SEASON = [0.90, 1.10, 1.05, 0.95, 1.00, 0.90, 0.85, 1.05, 0.95, 1.05, 1.10, 1.10]

DEPTS = ['Packaged Gases (IN)', 'Transfill (US)', 'Midstream JV', 'Plant JV (CA)', 'Energy Solutions', 'Industrial Gases', 'Biogas']
PRODUCTS = {  # product → allowed units (same rules as production)
    'Helium gas — cylinders/quads': ['m³', 'Litre LHe'], 'Liquid helium — dewars': ['m³', 'Litre LHe', 'kg'],
    'Bulk helium — ISO': ['Load (950 Mcf)', 'Mcf'], 'Helium swap': ['Load (950 Mcf)', 'Mcf'], 'Heliox / mixtures': ['m³'],
    'Hydrocarbons': ['₹ lump sum', 'Mcf'], 'ESG': ['₹ lump sum', 'kg'], 'Industrial gases': ['₹ lump sum', 'm³', 'kg'],
    'CBG': ['₹ lump sum', 'kg'], 'Tolling': ['₹ lump sum']}
REGIONS = ['West', 'North', 'South', 'East', 'USA — PA', 'USA', 'Canada', 'India — not set']
CONSOL = 0.75                  # group share of the two joint ventures
ORG = {'name': 'AirLife Group (sample)', 'ceo': 'Alex Morgan', 'finance': 'Maya Fernandes', 'gmGuide': 0.25,
       'inputsDue': '2026-12-25', 'due': {'Transfill (US)': '2027-01-14', 'Midstream JV': '2027-01-14', 'Plant JV (CA)': '2027-01-14'},
       'milestones': [['2026-12-14', 'Kick-off'], ['2026-12-25', 'Inputs due'], ['2026-12-28', 'First reviews'], ['2027-01-05', 'Final reviews'],
                      ['2027-01-20', 'Consolidation'], ['2027-01-29', 'Sign-off']],
       'note': 'SYNTHETIC SAMPLE DATA — every name and figure is invented.'}

rows, lines, master, act27 = [], {}, set(), []
nid = 0
def line(status, evidence='Sample evidence', assumptions='Sample assumption', flags=None, py=None, ctype='Dealer'):
    global nid; nid += 1; lid = f's{nid}'
    lines[lid] = {'status': status, 'evidence': evidence, 'assumptions': assumptions, 'flags': flags or [], 'py': py or {}, 'ctype': ctype}
    return lid
def add(d, p, r, o, c, unit, vols, asp, cost, lid):
    if not c.startswith('('): master.add(c)
    for m, v in enumerate(vols):
        if v: rows.append([d, p, r, o, c, m, round(v, 4), round(asp, 4), round(cost, 4), unit, lid])

# 1 Packaged Gases (IN): KAM-owned customers in m³, plus a top-down target above the lines
kams = {'West': 'Rohan Mehta', 'North': 'Kavya Nair', 'South': 'Imran Qureshi'}
for reg, kam in kams.items():
    for i in range(1, 7):
        cust = f'Sample Customer {reg[0]}{i:02d}'; base = random.uniform(120, 900); asp = random.choice([2200, 2500, 2800, 3100]); cost = round(asp * random.uniform(.6, .72), 2)
        py_val = base * 5 * asp * .95
        lid = line('Draft — run-rate, KAM has not confirmed', 'FY27 Apr–Aug invoices (sample)', f'Volume = FY27 run-rate {base:.0f} m³/month; price ₹{asp:,}/m³.',
                   py={'label': 'FY27 Apr–Aug actual (5 months)', 'value': round(py_val), 'vol': round(base * 5, 1), 'months': 5}, ctype=random.choice(['Dealer', 'Pharma', 'End User']))
        add(DEPTS[0], 'Helium gas — cylinders/quads', reg, kam, cust, 'm³', [base * s for s in SEASON], asp, cost, lid)
        for m in range(5): act27.append([DEPTS[0], 'Helium gas — cylinders/quads', reg, kam, cust, m, round(base * .95, 1), round(base * .95 * asp)])
lid = line('Signed contract (sample)', 'Sample contract reference', 'Fixed price for 12 months.', ctype='Key account')
add(DEPTS[0], 'Heliox / mixtures', 'West', 'Rohan Mehta', 'Sample Hospital Network', 'm³', [400] * 12, 3600, 2300, lid)
lid = line('No customer named', 'Top-down plan', 'Bulk ISO volume with no buyer yet.', ['No named customer'])
add(DEPTS[0], 'Bulk helium — ISO', 'India — not set', '', '(no customer named)', 'Load (950 Mcf)', [0, 0, 0, .5, .5, .5, .5, .5, .5, .5, .5, .5], 640 * MCF_PER_LOAD * FX, 500 * MCF_PER_LOAD * FX, lid)

# 2 Transfill (US): loads; two customer splits are analyst assumptions (count as NOT allocated)
for i, (cust, share, assumed) in enumerate([('Sample Lab Supply Inc', .30, False), ('Sample Medical Gases LLC', .25, False), ('Sample Balloon Co', .2, True), ('Sample Research Park', .25, True)]):
    lid = line('Allocated by assumption — customer split estimated by Finance' if assumed else 'Draft — customer plan (sample)', 'Load plan (sample)', 'Share of 30 loads.', ['Split is an analyst assumption'] if assumed else [])
    add(DEPTS[1], 'Bulk helium — ISO', 'USA — PA', 'Dana Ortiz', cust, 'Load (950 Mcf)', [30 * share / 12] * 12, 660 * MCF_PER_LOAD * FX, 520 * MCF_PER_LOAD * FX, lid)

# 3 Midstream JV (75% group share): restart from July, no named buyer for helium
lid = line('No customer named', 'JV plan (sample)', '40 loads from July at US$450/Mcf.', ['No named buyer'])
add(DEPTS[2], 'Bulk helium — ISO', 'USA', 'Leo Martin', '(no customer named)', 'Load (950 Mcf)', [0, 0, 0] + [40 / 9] * 9, 450 * MCF_PER_LOAD * FX, 250 * MCF_PER_LOAD * FX, lid)
lid = line('Suspected formula error (sample)', 'JV plan (sample)', 'Revenue typed in, no volume driver.', ['No volume driver — rebuild as volume × price'])
add(DEPTS[2], 'Hydrocarbons', 'USA', 'Leo Martin', '(no customer named)', '₹ lump sum', [0, 0, 0] + [1.2e8] * 9, 1, .7, lid)

# 4 Plant JV (CA) (75% group share): a named swap partner + unnamed loads
lid = line('Draft — swap agreement (sample)', 'Swap terms (sample)', '12 loads at US$450/Mcf.')
add(DEPTS[3], 'Helium swap', 'Canada', 'Erin Walsh', 'Sample Swap Partner', 'Load (950 Mcf)', [1] * 12, 450 * MCF_PER_LOAD * FX, 275 * MCF_PER_LOAD * FX, lid)
lid = line('No customer named', 'Plant plan (sample)', '18 loads at US$475/Mcf.', ['No named buyer'])
add(DEPTS[3], 'Bulk helium — ISO', 'Canada', 'Erin Walsh', '(no customer named)', 'Load (950 Mcf)', [1.5] * 12, 475 * MCF_PER_LOAD * FX, 275 * MCF_PER_LOAD * FX, lid)

# 5–7 Plug figures with a few named lines
for d, prod, owner, plug, named in [(DEPTS[4], 'ESG', 'Kavya Nair', 6e7, [('Sample Solar Fab', 'kg', 4000, 1800, 1150)]),
                                    (DEPTS[5], 'Industrial gases', 'Arjun Das', 4e7, [('Sample Steel Works', 'm³', 60000, 32, 22), ('Sample Food Co', 'm³', 25000, 38, 26)]),
                                    (DEPTS[6], 'CBG', 'Nina Kapoor', 3e7, [('Sample City Gas', 'kg', 90000, 72, 48)])]:
    lid = line('Plug figure', 'Top-down plan (sample)', 'Monthly amount with cost at 75% of revenue.', ['Plug: no customers or volumes'])
    add(d, prod, 'India — not set', owner, '(no customer named)', '₹ lump sum', [plug] * 12, 1, .75, lid)
    for c, u, v, asp, cost in named:
        lid = line('Offer sent (sample)', 'Sample proposal', 'Volume from the proposal.')
        add(d, prod, 'West', owner, c, u, [v * s for s in SEASON], asp, cost, lid)

# Top-down target for division 1 is above its customer lines → shows an unassigned gap
in_lines = sum(r[6] * r[7] for r in rows if r[0] == DEPTS[0])
targets = {DEPTS[0]: round(in_lines * 1.45)}

owners_of = {DEPTS[0]: ('Priya Shah', ['Rohan Mehta', 'Kavya Nair', 'Imran Qureshi']), DEPTS[1]: ('Dana Ortiz', []), DEPTS[2]: ('Leo Martin', ['Sam Hughes']),
             DEPTS[3]: ('Leo Martin', ['Erin Walsh']), DEPTS[4]: ('Priya Shah', ['Kavya Nair']), DEPTS[5]: ('Priya Shah', ['Arjun Das']), DEPTS[6]: ('Arjun Das', ['Nina Kapoor'])}
bumeta = {d: {'owner': o, 'contributors': c, 'overhead': random.choice([5e7, 8e7, 1.2e8]), 'consol': CONSOL if d in DEPTS[2:4] else 1.0,
              'flags': ['Sample flag: confirm volumes with the owner'], 'status': 'Draft (sample)', 'assumptions': 'Sample assumptions for demonstration.',
              'evidence': 'Synthetic data'} for d, (o, c) in owners_of.items()}

fy27_budget = {DEPTS[0]: 1.5e9, DEPTS[1]: 1.4e9, DEPTS[2]: 2.0e8, DEPTS[5]: 3.0e8, DEPTS[4]: 1.0e8}
fy27 = {'budget': fy27_budget,
        'actual': {DEPTS[0]: [round(1.5e9 / 12 * random.uniform(.5, .9)) for _ in range(8)], DEPTS[1]: [round(1.4e9 / 12 * random.uniform(.5, 1.0)) for _ in range(8)]},
        'forecast': {DEPTS[0]: [1.0e8, 1.1e8, 1.2e8, 1.0e8], DEPTS[1]: [1.1e8, 1.0e8, 1.15e8, 1.2e8], DEPTS[5]: [1e7, 1.5e7, 1.5e7, 1.5e7], DEPTS[4]: [0, 5e6, 1e7, 1e7]},
        'gpActual': [round(random.uniform(1.0e7, 4.0e7)) for _ in range(8)], 'gpForecast': [2.0e7, 3.0e7, 3.5e7, 3.0e7], 'season': SEASON,
        'loads': {'budget': 60, 'latest': 41.0, 'aspBudget': 560, 'aspLatest': 700.0, 'costBudget': 430, 'costLatest': 600.0},
        'pat': {'budget': 40.0, 'latest': 15.0}, 'note': 'Synthetic FY27 budget, actuals Apr–Nov and estimate Dec–Mar.'}

data = {'fx': FX, 'depts': DEPTS, 'products': PRODUCTS, 'regions': REGIONS, 'rows': rows, 'lines': lines, 'targets': targets, 'bumeta': bumeta,
        'fy27': fy27, 'act27': act27, 'master': sorted(master | {'Sample Prospect A', 'Sample Prospect B'}),
        'owners': sorted({o for o, _ in owners_of.values()} | {c for _, cs in owners_of.values() for c in cs}),
        'profitTarget': 2.0e9, 'consol': CONSOL, 'excluded': [['Sample inter-unit transfer', 2500000.0]], 'org': ORG,
        'issues': [{'kind': 'Model issue', 'title': 'Midstream JV hydrocarbons line has no volume driver', 'amt': 1.2e8 * 9, 'weight': .7,
                    'det': 'Sample issue · rebuild as volume × price', 'go': DEPTS[2] + '›Hydrocarbons'}],
        'variance': [['Sample sourcing cost overrun', 'Landed cost above budget (sample).', 'Example of a confirmed cause.', '≈₹5 Cr gross profit', 'Supply chain lead', 'Renegotiate the next contract.', 'Approve the sourcing plan']],
        'missing': [['Customer volumes and prices for Packaged Gases (replace run-rate)', 'KAMs', 'Sales', 'Before first reviews'],
                    ['Named buyers for Midstream JV and Plant JV loads', 'JV owner', 'JV', 'Before final reviews'],
                    ['Split of overhead by division', 'Finance', 'Finance', 'Before consolidation']]}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(data, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'wrote {OUT}: {len(rows)} rows, {len(lines)} lines, {len(master)} customers')
