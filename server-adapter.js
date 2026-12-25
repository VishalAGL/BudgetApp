(() => {
  async function request(path, method = 'GET', body) {
    const response = await fetch(path, {
      method, credentials: 'same-origin', cache: 'no-store',
      ...(body === undefined ? {} : {
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
      })
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.message || 'Budget service unavailable (' + response.status + ')');
    }
    return response.json();
  }

  let session;
  const snapshot = (id, value) => ({id, exists: value != null, data: () => value});
  const metadata = {fromCache: false};
  const denied = () => Promise.reject(new Error('This action is unavailable in the private portal.'));
  const watches = new Set();
  function subscribe(load, next, onError) {
    let previous, pending;
    const tick = () => {
      if (!pending) pending = (async () => {
        try {
          const value = await load();
          const serialized = JSON.stringify(value);
          if (previous !== serialized) {
            next(value);
            previous = serialized;
          }
        } catch (error) { onError?.(error); }
        finally { pending = null; }
      })();
      return pending;
    };
    watches.add(tick);
    tick();
    const interval = setInterval(tick, 8000);
    return () => { clearInterval(interval); watches.delete(tick); };
  }

  async function write(path, method, body) {
    const result = await request(path, method, body);
    await Promise.all([...watches].map(async tick => { await tick(); await tick(); }));
    return result;
  }

  const collection = name => ['approved','subs'].includes(name)
    ? request('/api/' + name) : Promise.resolve({});
  const db = {
    collection(name) {
      return {onSnapshot: (next, error) => subscribe(() => collection(name), docs => {
        const rows = Object.entries(docs).map(([id, value]) => snapshot(id, value));
        next({docs: rows, size: rows.length, empty: !rows.length, metadata});
      }, error)};
    },
    doc(path) {
      const [name, id] = path.split('/');
      const load = async () => (await collection(name))[id] ?? null;
      return {
        get: async () => snapshot(id, await load()),
        onSnapshot: (next, error) => subscribe(load, value => next({...snapshot(id,value),metadata}),error),
        set: body => name === 'subs' ? write('/api/submission','PUT',body) : denied(),
        update: denied
      };
    },
    decide: (id, revision, note, approve) =>
      write(approve ? '/api/approve' : '/api/request-changes','POST',{id,revision,note}),
    setDate: body => write('/api/dates','PUT',body)
  };
  const downloads = {
    async save({filename, data}) {
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
  };

  window.claude = {
    privateBudget: true,
    async use(name) {
      const me = await (session ??= request('/api/me'));
      if (name === 'db') return db;
      if (name === 'downloads') return downloads;
      if (name === 'user') return {
        id: async () => me.id,
        canEdit: async () => ['approver','admin'].includes(me.role),
        can: async () => me.role === 'contributor',
        canSetDates: async () => me.role === 'admin',
        assignedPairs: async () => me.role === 'contributor' ? me.pairs : null,
        profiles: () => request('/api/profiles')
      };
      return null;
    }
  };
})();
