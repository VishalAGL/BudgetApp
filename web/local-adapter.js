/*
 * Local adapter — DEMO ONLY, NOT SECURE.
 *
 * Inside Claude the page gets `window.claude` (shared database, signed-in user,
 * downloads). Outside Claude this file provides the same small interface backed by
 * the browser's localStorage, so every feature can be tried on one computer:
 * submissions, approvals, scenarios and template downloads.
 *
 *   index.html?user=approver   → approver (can approve, edit targets)
 *   index.html?user=owner      → contributor (can submit their own lines)
 *   index.html?user=viewer     → read-only
 *   index.html?reset=1         → clear the local demo store
 *
 * There is NO authentication and NO access control: anyone can pick any role, and
 * data never leaves this browser. For real multi-user use, replace this file with a
 * thin client for your backend (see docs/BACKEND.md); the page itself needs no change.
 */
(() => {
  if (window.claude?.use) return;                        // running inside Claude: do nothing
  const KEY = 'airlife-budget-demo-store-v1';
  const qs = new URLSearchParams(location.search);
  if (qs.get('reset')) localStorage.removeItem(KEY);
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  let store = load();
  const save = () => { localStorage.setItem(KEY, JSON.stringify(store)); notify(); };
  const listeners = new Set();
  const notify = () => listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  window.addEventListener('storage', e => { if (e.key === KEY) { store = load(); notify(); } });   // other tabs
  const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  const snap = p => ({id: p.split('/').pop(), exists: p in store, data: () => clone(store[p]), metadata: {fromCache: false, hasPendingWrites: false}});
  const docRef = p => ({
    id: p.split('/').pop(), path: p,
    get: async () => snap(p),
    set: async d => { store[p] = clone(d); save(); },
    update: async d => { if (!(p in store)) throw Object.assign(new Error('not found'), {code: 'not_found'}); Object.assign(store[p], clone(d)); save(); },
    delete: async () => { delete store[p]; save(); },
    onSnapshot: (next) => { const f = () => next(snap(p)); listeners.add(f); setTimeout(f, 0); return () => listeners.delete(f); }
  });
  const colRef = c => ({
    path: c, doc: id => docRef(c + '/' + id),
    onSnapshot: (next) => { const f = () => { const depth = c.split('/').length + 1;
      const docs = Object.keys(store).filter(k => k.startsWith(c + '/') && k.split('/').length === depth).map(snap);
      next({docs, size: docs.length, empty: !docs.length, metadata: {fromCache: false}, docChanges: () => []}); };
      listeners.add(f); setTimeout(f, 0); return () => listeners.delete(f); }
  });
  const ROLES = {approver: {id: 'demo-approver', name: 'Demo Approver', admin: true, write: true},
                 owner: {id: 'demo-owner', name: 'Demo Owner', admin: false, write: true},
                 viewer: {id: 'demo-viewer', name: 'Demo Viewer', admin: false, write: false}};
  const me = ROLES[qs.get('user')] || ROLES.approver;
  const user = {id: async () => me.id, canEdit: async () => me.admin, isOwner: async () => me.admin, can: async () => me.write,
    profiles: async ids => Object.fromEntries(ids.map(i => [i, {name: Object.values(ROLES).find(r => r.id === i)?.name || i}]))};
  const downloads = {save: async ({filename, data}) => {
    const blob = data instanceof Blob ? data : new Blob([data]); const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000); return {status: 'saved'}; }};
  window.claude = {use: async name => name === 'db' ? {doc: docRef, collection: colRef} : name === 'user' ? user : name === 'downloads' ? downloads : null};
})();
