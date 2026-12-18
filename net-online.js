// Sala online via Supabase Realtime (só HTTPS/WSS na porta 443, sem instalar nada).
// Mesma interface da sala do Claude: join(nome) -> {presence(patch), peers(), leave()}
(function () {
  const C = window.PP_SUPABASE || {};
  const ok = () => !!(C.url && C.key && window.supabase && window.supabase.createClient);
  let client = null;
  async function join(name) {
    if (!client) client = window.supabase.createClient(C.url, C.key, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 40 } } });
    const me = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const state = {}, peers = {};
    const ch = client.channel('pp3d-' + name, { config: { broadcast: { self: false, ack: false }, presence: { key: me } } });
    ch.on('broadcast', { event: 's' }, ({ payload }) => {
      if (payload && payload.id && payload.id !== me && payload.st) peers[payload.id] = { p: payload.st, t: Date.now() };
    });
    ch.on('presence', { event: 'sync' }, () => {
      const ps = ch.presenceState(), now = Date.now();
      for (const k in peers) if (!ps[k] && now - peers[k].t > 8000) delete peers[k];
      for (const k in ps) if (k !== me && !peers[k]) { const l = ps[k][ps[k].length - 1]; if (l && l.st) peers[k] = { p: l.st, t: now }; }
    });
    ch.on('presence', { event: 'leave' }, ({ key }) => { delete peers[key]; });
    await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error('timeout')), 15000);
      ch.subscribe((s) => {
        if (s === 'SUBSCRIBED') { clearTimeout(to); res(); }
        else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { clearTimeout(to); rej(new Error(s)); }
      });
    });
    let last = 0, timer = null;
    const flush = () => { timer = null; last = performance.now(); ch.send({ type: 'broadcast', event: 's', payload: { id: me, st: state } }).catch(() => {}); };
    // a presença guarda o último estado para quem entra depois e avisa quando alguém sai
    const iv = setInterval(() => ch.track({ st: state }).catch(() => {}), 2000);
    ch.track({ st: state }).catch(() => {});
    return {
      presence(patch) {
        Object.assign(state, patch);
        const urgent = 'hit' in patch || 'pt' in patch || 'rm' in patch || 't' in patch;
        const now = performance.now();
        if (urgent || now - last > 70) { if (timer) { clearTimeout(timer); timer = null; } flush(); }
        else if (!timer) timer = setTimeout(flush, 70 - (now - last));
        return Promise.resolve();
      },
      peers() {
        const out = [{ peer: me, kind: 'viewer', presence: state, sameTab: true }];
        for (const k in peers) out.push({ peer: k, kind: 'viewer', presence: peers[k].p, sameTab: false });
        return out;
      },
      async leave() {
        clearInterval(iv); if (timer) clearTimeout(timer);
        try { await ch.untrack(); } catch (e) {}
        try { await client.removeChannel(ch); } catch (e) {}
      },
    };
  }
  window.PPNet = { ok, join };
})();
