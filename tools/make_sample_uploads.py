"""Create two SYNTHETIC upload files in samples/: one that passes validation and one
with one example of each row-level error the dashboard reports.

    python tools/make_sample_uploads.py
"""
import json, os, openpyxl
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..')
D = json.load(open(os.path.join(ROOT, 'web', 'data.json'), encoding='utf-8'))
COLS = ['Financial Year', 'Department', 'Region', 'Employee / Owner', 'Customer', 'Product', 'Unit of Measure', 'Month', 'Planned Volume', 'Planned ASP',
        'Revenue Target', 'Cost per Unit', 'Expected Gross Profit', 'Comments']
MONTHS = [f'{m}-{y}' for m, y in zip(['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'], [2027] * 9 + [2028] * 3)]
dept, owner, region = D['depts'][0], 'Rohan Mehta', 'West'
def book(rows, name):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Budget input'
    ws['A1'] = 'Sample upload (synthetic)'; ws['A2'] = 'Header row is row 4; data from row 5.'
    for i, c in enumerate(COLS, 1): ws.cell(4, i, c)
    for r, row in enumerate(rows, 5):
        for c, v in enumerate(row, 1): ws.cell(r, c, v)
    wb.save(os.path.join(ROOT, 'samples', name))
def row(cust, m, vol, asp, cost, prod='Helium gas — cylinders/quads', unit='m³', own=owner, month=None, rev=None, comment=''):
    return ['FY 2027-28', dept, region, own, cust, prod, unit, month or MONTHS[m], vol, asp, vol * asp if rev is None else rev, cost, (asp - cost) * vol, comment]
good = [row(c, m, v, 2600, 1700) for c, v in [('Sample Customer W01', 420), ('Sample Customer W02', 300), ('Sample Customer W03', 650), ('Sample Prospect A', 150)] for m in range(12)]
bad = [row('Sample Customer W01', 0, 400, 2600, 1700),
       row('Sample Customer W01', 0, 400, 2600, 1700, comment='duplicate of the row above'),
       row('Sample Customer W02', 1, 300, 2600, 1700, own='', comment='missing owner'),
       row('Sample Customer W03', 2, 300, 2600, 1700, unit='Load (950 Mcf)', comment='unit not allowed for this product'),
       row('Sample Customer W04', 3, -50, 2600, 1700, comment='negative volume'),
       row('Sample Customer W05', 0, 100, 2600, 1700, month='Apr-2029', comment='month outside FY 2027-28'),
       row('Sample Customer W06', 4, 100, 2600, 1700, rev=999999, comment='revenue does not equal volume × ASP'),
       row('Sample Customer W01', 5, 100, 2600, 1700, prod='Neon', comment='unknown product'),
       row('Brand New Customer Ltd', 6, 100, 2600, 1700, comment='not in the customer master (warning only)')]
os.makedirs(os.path.join(ROOT, 'samples'), exist_ok=True)
book(good, 'sample_upload_valid.xlsx'); book(bad, 'sample_upload_with_errors.xlsx'); print('ok')
