"""End-to-end smoke test of the standalone build (local adapter + synthetic data).

    pip install playwright && playwright install chromium
    python -m http.server 8080 &                 # from the package root
    python tests/e2e_smoke.py http://localhost:8080/
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8080/'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CHROME = os.environ.get('CHROME')   # optional path to a Chrome binary
DBG = 'const {OTG, OTC, TREE, D, ms, sum, shareOf, deptStatus} = __dbg();'
RECON = '(() => {' + DBG + r""" let bad = 0; for (const o of [OTG, OTC]) { const w = n => { if (n.kids.size) { for (const s of ['T','L','F']) { const k = [...n.kids.values()].reduce((a,x)=>a+sum(x[s]),0); if (Math.abs(k - sum(n[s])) > 1) bad++; } n.kids.forEach(w); } }; w(o.root); }
  const Tg = ms(OTG.root.T), Tc = ms(OTC.root.T), minority = D.depts.reduce((a,d)=>{const n=OTG.m['o:'+d]; return a + (n ? ms(n.T)*(1-shareOf(d)) : 0)},0);
  return {bad, Tg, Tc, minority, model: ms(TREE.T), ok: Math.abs(Tg - minority - Tc) < 1 && Math.abs(ms(TREE.T) - Tc) < 1}; })()"""
async def main():
    fails = []
    async with async_playwright() as p:
        b = await p.chromium.launch(**({'executable_path': CHROME} if CHROME else {}), args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        errs = []; pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '?user=approver&reset=1#overview'); await pg.wait_for_timeout(2500)
        r = await pg.evaluate(RECON); print('reconciliation', r); r['ok'] and r['bad'] == 0 or fails.append('reconciliation')
        kp = await pg.eval_on_selector_all('#kpis .kpi .v', 'e=>e.map(x=>x.textContent)'); print('kpis', kp); len(kp) == 4 or fails.append('kpis')
        o = await ctx.new_page(); o.on('pageerror', lambda e: errs.append(str(e)))
        await o.goto(BASE + '?user=owner#upload'); await o.wait_for_timeout(1500)
        await o.set_input_files('#file', os.path.join(ROOT, 'samples', 'sample_upload_with_errors.xlsx')); await o.wait_for_timeout(1200)
        n_err = await o.eval_on_selector_all('#upBody table tbody tr', 'e=>e.length'); print('error rows listed', n_err); n_err >= 6 or fails.append('errors')
        await o.set_input_files('#file', os.path.join(ROOT, 'samples', 'sample_upload_valid.xlsx')); await o.wait_for_timeout(1200)
        await o.click('#submitUp'); await o.wait_for_timeout(800)
        before = await pg.evaluate('(() => {' + DBG + ' return ms(OTG.root.T); })()')
        await pg.goto(BASE + '?user=approver#review'); await pg.wait_for_timeout(1500)
        await pg.click('button[data-rv]'); await pg.wait_for_timeout(500); await pg.fill('#rvNote', 'OK'); await pg.click('button[data-approve]'); await pg.wait_for_timeout(1000)
        await pg.goto(BASE + '?user=approver#overview'); await pg.wait_for_timeout(1500)
        st = await pg.evaluate('(() => {' + DBG + ' return deptStatus(D.depts[0])[0]; })()'); print('status after approval', st); st == 'Approved' or fails.append('approval')
        print('page errors', errs); errs and fails.append('page errors')
        await b.close()
    print('FAILED: ' + ', '.join(fails) if fails else 'ALL CHECKS PASSED'); sys.exit(1 if fails else 0)
asyncio.run(main())
