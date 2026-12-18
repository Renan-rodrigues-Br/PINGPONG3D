// Sala online via Supabase Realtime Broadcast (só HTTPS/WSS na porta 443, sem instalar nada).
// Mesma interface da sala do Claude: join(nome) -> {presence(patch), peers(), leave()}
// Cada aparelho envia o próprio estado ~12x por segundo; quem fica 6 s calado saiu da mesa.
(function () {
  const C = window.PP_SUPABASE || {};
  const ok = () => !!(C.url && C.key && window.supabase && window.supabase.createClient);
  let client = null;
  const GONE = 6000, RATE = 80;
  async function join(name) {
    if (!client) client = window.supabase.createClient(C.url, C.key, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { params: { eventsPerSecond: 30 } } });
    const me = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const state = {}, peers = {};
    const ch = client.channel('pp3d-' + name, { config: { broadcast: { self: false, ack: false } } });
    ch.on('broadcast', { event: 's' }, ({ payload }) => {
      if (payload && payload.id && payload.id !== me && payload.st && typeof payload.st === 'object') peers[payload.id] = { p: payload.st, t: Date.now() };
    });
    ch.on('broadcast', { event: 'bye' }, ({ payload }) => { if (payload && payload.id) delete peers[payload.id]; });
    await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error('timeout')), 15000);
      ch.subscribe((s) => {
        if (s === 'SUBSCRIBED') { clearTimeout(to); res(); }
        else if ((s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') && to) { clearTimeout(to); rej(new Error(s)); }
      });
    });
    let last = 0, timer = null, closed = false;
    const flush = () => { timer = null; if (closed) return; last = performance.now(); ch.send({ type: 'broadcast', event: 's', payload: { id: me, st: state } }).catch(() => {}); };
    // mesmo parado, avisa que continua na mesa
    const iv = setInterval(() => { if (performance.now() - last > 900) flush(); }, 1000);
    window.__ppNet = { me, peers, ch };
    return {
      presence(patch) {
        Object.assign(state, patch);
        const urgent = 'hit' in patch || 'pt' in patch || 'rm' in patch || 't' in patch;
        const now = performance.now();
        if (urgent || now - last > RATE) { if (timer) { clearTimeout(timer); timer = null; } flush(); }
        else if (!timer) timer = setTimeout(flush, RATE - (now - last));
        return Promise.resolve();
      },
      peers() {
        const out = [{ peer: me, kind: 'viewer', presence: state, sameTab: true }], now = Date.now();
        for (const k in peers) { if (now - peers[k].t > GONE) { delete peers[k]; continue; } out.push({ peer: k, kind: 'viewer', presence: peers[k].p, sameTab: false }); }
        return out;
      },
      async leave() {
        closed = true; clearInterval(iv); if (timer) clearTimeout(timer);
        try { await ch.send({ type: 'broadcast', event: 'bye', payload: { id: me } }); } catch (e) {}
        try { await client.removeChannel(ch); } catch (e) {}
      },
    };
  }
  window.PPNet = { ok, join };
})();
