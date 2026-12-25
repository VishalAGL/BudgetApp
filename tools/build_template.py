"""Build the Excel upload template from web/data.json (departments, regions, products, units, owners, customer master).

    python tools/build_template.py
"""
import json, openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.comments import Comment
import os
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '..', 'web', 'data.json'), encoding='utf-8'))
F = 'Arial'
wb = openpyxl.Workbook()
ws = wb.active; ws.title = 'Budget input'
COLS = ['Financial Year', 'Department', 'Region', 'Employee / Owner', 'Customer', 'Product', 'Unit of Measure', 'Month', 'Planned Volume', 'Planned ASP',
        'Revenue Target', 'Cost per Unit', 'Expected Gross Profit', 'Comments']
W = [13, 24, 16, 22, 34, 28, 16, 11, 14, 13, 16, 13, 18, 40]
ws['A1'] = 'AirLife — budget input FY 2027-28 (sample lists)'; ws['A1'].font = Font(name=F, bold=True, size=13)
ws['A2'] = 'Fill the yellow columns, one row per customer, product and month. Revenue Target and Expected Gross Profit calculate themselves. Amounts in ₹. Do not rename columns.'
ws['A2'].font = Font(name=F, italic=True, size=9, color='555555')
hdr = PatternFill('solid', fgColor='12223D'); inp = PatternFill('solid', fgColor='FFF7D6'); calc = PatternFill('solid', fgColor='EEF1F5')
for i, (c, w) in enumerate(zip(COLS, W), 1):
    x = ws.cell(4, i, c); x.font = Font(name=F, bold=True, color='FFFFFF'); x.fill = hdr; x.alignment = Alignment(wrap_text=True, vertical='center')
    ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
ws.row_dimensions[4].height = 30
ws.freeze_panes = 'A5'
ws.sheet_view.showGridLines = False
example = ['FY 2027-28', D['depts'][0], 'West', D['owners'][0], 'Sample Customer W01', 'Helium gas — cylinders/quads', 'm³', 'Apr-2027', 500, 2500, None, 1650, None, 'EXAMPLE ROW — delete or overwrite. Sample values only.']
N = 1000
thin = Side(style='hair', color='D0D5DD')
for r in range(5, 5 + N):
    for c in range(1, 15):
        x = ws.cell(r, c); x.font = Font(name=F, size=10, color='0000FF' if c not in (11, 13) else '000000'); x.border = Border(bottom=thin)
        x.fill = calc if c in (11, 13) else inp
    ws.cell(r, 11, f'=IF(OR(I{r}="",J{r}=""),"",I{r}*J{r})').number_format = '#,##,##0'
    ws.cell(r, 13, f'=IF(OR(I{r}="",J{r}="",L{r}=""),"",(J{r}-L{r})*I{r})').number_format = '#,##,##0'
    for c in (9,): ws.cell(r, c).number_format = '#,##0.00'
    for c in (10, 12): ws.cell(r, c).number_format = '#,##,##0.00'
for i, v in enumerate(example, 1):
    if v is not None: ws.cell(5, i, v)
ws['K4'].comment = Comment('Formula: Planned Volume × Planned ASP. Do not type over it.', 'Finance')
ws['J4'].comment = Comment('Average selling price in ₹ per unit of measure (e.g. ₹ per m³, ₹ per load). For "₹ lump sum" enter 1 and put the rupee amount in Planned Volume.', 'Finance')
ws['L4'].comment = Comment('Sourcing cost in ₹ per unit of measure. For "₹ lump sum" enter the cost as a fraction of revenue, e.g. 0.75.', 'Finance')
ls = wb.create_sheet('Lists')
months = [f'{m}-{y}' for m, y in zip(['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'], [2027]*9 + [2028]*3)]
units = sorted({u for us in D['products'].values() for u in us})
cols = {'A': ('Department', D['depts']), 'B': ('Region', D['regions']), 'C': ('Product', list(D['products'])), 'D': ('Unit of Measure', units),
        'E': ('Month', months), 'F': ('Financial Year', ['FY 2027-28']), 'G': ('Employee / Owner', D['owners']), 'H': ('Customer (master)', D['master'])}
for col, (h, vals) in cols.items():
    ls[f'{col}1'] = h; ls[f'{col}1'].font = Font(name=F, bold=True)
    for i, v in enumerate(vals, 2): ls[f'{col}{i}'] = v
    ls.column_dimensions[col].width = 30
ls['J1'] = 'Allowed units per product'; ls['J1'].font = Font(name=F, bold=True)
for i, (p, us) in enumerate(D['products'].items(), 2): ls[f'J{i}'] = p; ls[f'K{i}'] = ', '.join(us)
ls.column_dimensions['J'].width = 30; ls.column_dimensions['K'].width = 34
def dv(col_letter, n, rng, allow_other=False):
    d = DataValidation(type='list', formula1=f'=Lists!${col_letter}$2:${col_letter}${n+1}', allow_blank=True, showErrorMessage=not allow_other)
    ws.add_data_validation(d); d.add(rng)
dv('F', 1, f'A5:A{4+N}'); dv('A', len(D['depts']), f'B5:B{4+N}'); dv('B', len(D['regions']), f'C5:C{4+N}'); dv('G', len(D['owners']), f'D5:D{4+N}', True)
dv('H', len(D['master']), f'E5:E{4+N}', True); dv('C', len(D['products']), f'F5:F{4+N}'); dv('D', len(units), f'G5:G{4+N}'); dv('E', 12, f'H5:H{4+N}')
pos = DataValidation(type='decimal', operator='greaterThanOrEqual', formula1='0', showErrorMessage=True, error='Volume cannot be negative'); ws.add_data_validation(pos); pos.add(f'I5:I{4+N}')
hw = wb.create_sheet('How to fill', 0)
steps = ['1. Go to the "Budget input" sheet. Row 5 is an example — overwrite or delete it.', '2. One row per customer × product × month. Pick values from the dropdowns.',
         '3. Planned Volume in the unit you chose; Planned ASP and Cost per Unit in ₹ per that unit.', '4. Revenue Target and Expected Gross Profit (grey) calculate themselves.',
         '5. A new customer not in the dropdown may be typed in — Finance will be asked to add it to the customer master.', '6. Save and upload the file on the dashboard ("Upload Excel"). Errors are listed by row number; fix and re-upload.',
         '7. Your upload becomes a submission for review. Approved figures update the budget only after your manager approves.']
hw['A1'] = 'How to fill the budget template'; hw['A1'].font = Font(name=F, bold=True, size=13)
for i, s in enumerate(steps, 3): hw[f'A{i}'] = s; hw[f'A{i}'].font = Font(name=F, size=11)
hw.column_dimensions['A'].width = 120
wb.active = 1
wb.save(os.path.join(HERE, '..', 'web', 'AirLife_Budget_Input_Template_FY28.xlsx'))
print('ok')
