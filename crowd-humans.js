// Ping-pong 3D — Crowd System 2.0: torcida de pessoas 3D sentadas (personagens Mixamo).
//   CrowdLoader     carrega os 8 personagens (versão completa e versão leve)
//   CrowdPlacement  escolhe as cadeiras e senta cada pessoa no degrau certo
//   CrowdAnimations um AnimationMixer por pessoa, atualizado conforme o nível de detalhe
//   CrowdReactions  palmas e comemoração em grupos, com atraso entre as pessoas
//   CrowdLOD        LOD0 perto (modelo completo + cabeça segue a bola), LOD1 leve, LOD2 leve e mais lento
// Não mexe na física, no placar, nas regras, nos controles nem no online: só lê eventos.
(function () {
  const NS = (window.PPHumans = window.PPHumans || {});
  let THREE, scene, MOB = false, ready = false, loading = false;
  const NAMES = ['remy', 'kate', 'brian', 'megan', 'josh', 'sophie', 'adam', 'elizabeth'];
  const HI = {}, LO = {}, STAND = {}; // gltf por nome; STAND.clips = animações em pé (servem em todos: mesmo esqueleto Mixamo)
  // no artifact os modelos ficam em /_blob/; fora dele (GitHub, servidor local) em assets/
  const BLOB = {remy:['52124b42451792bcdda8ba152ee3aa1d','0e3bf2c3915a3572f2e869d58503975b'],kate:['98537ee0cf1083b3f30b323a65a36195','405159a9e5f7e3653e8d013ac0f3ef34'],brian:['ac7a7a53470443c27c94f7c14ef77b77','514766c4dfc66a6f5d3e246f0e1f27c1'],josh:['0e4669bd947dad3f741d43073b92d8bd','81b366eefa465f1a920453c03a8e9002'],adam:['4beccd0fe6ffb5ec00dd196a177c8035','9a163df67370ecffbec4032292e5cd64'],megan:['05d4cd5bf7686a4e2818d3ce0e69927f','e7d1046a2da7e6ea23b216a97c350f6d'],sophie:['dcfbb5c4832ddf71ce7f28c8d6709622','778ea866fcf7fba445509fe8cb19119e'],elizabeth:['0301a082ec24ea580d99288d3e1490a2','51105c939c09f5f8b3a73016b17f522a']};
  const SEAT = { y: .44, back: .16 }; // quadril 0,44 m acima dos pés; quadril 0,16 m atrás da beira do degrau
  let people = [], group = null, lastSeats = null, lastLevel = 2, onSwap = null, tick = 0;
  let sc = [0, 0];

  // ---------------------------------------------------------------- CrowdLoader
  function load(cb) {
    if (ready) return cb && cb();
    if (loading) return;
    loading = true;
    const L = new THREE.GLTFLoader();
    const want = [];
    for (const n of NAMES) {
      want.push(['/_blob/' + BLOB[n][1], LO, n, 'assets/torcida_' + n + '_low.glb']);
      if (!MOB) want.push(['/_blob/' + BLOB[n][0], HI, n, 'assets/torcida_' + n + '.glb']);
    }
    want.push(['/_blob/62399c62b979328684bccf9559198ed8', STAND, 'clips', 'assets/torcida_em_pe_clips.glb']);
    let left = want.length;
    const done = () => { if (--left > 0) return; ready = Object.keys(LO).length > 0; loading = false; if (ready) { console.info('[torcida] pessoas 3D prontas', Object.keys(LO).length, 'modelos'); cb && cb(); } };
    for (const [url, bag, n, local] of want) L.load(url, (g) => { prep(g); bag[n] = g; done(); }, undefined, () => L.load(local, (g) => { prep(g); bag[n] = g; done(); }, undefined, () => done()));
  }
  // clipes em pé: tira as trilhas de posição (cada personagem tem um tamanho; o quadril fica na pose de cada um)
  function standClips() {
    const g = STAND.clips; if (!g) return null;
    if (!g._c) g._c = g.animations.map((c) => { const k = c.clone(); k.tracks = k.tracks.filter((t) => !/\.position$/.test(t.name)); return k; });
    return g._c;
  }
  function prep(g) {
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false;
      const hair = /hair|lash|brow/i.test(o.name);
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if ('roughness' in m) m.roughness = Math.max(m.roughness, .72);
        if ('metalness' in m) m.metalness = 0;
        if ('envMapIntensity' in m) m.envMapIntensity = .35;
        m.transparent = false; m.depthWrite = true;
        if (hair) m.alphaTest = .45; else { m.opacity = 1; m.alphaTest = 0; m.alphaMap = null; }
        m.needsUpdate = true;
      }
    });
  }

  // ---------------------------------------------------------------- CrowdPlacement
  const COUNT = { 2: 110, 1: 60, 0: 0 };
  function pickSeats(seats, n) {
    const sit = seats.filter((s) => s.sit);
    // mais perto da mesa primeiro, mas espalhando pelas quatro arquibancadas
    const key = (s) => Math.hypot(s.x * .8, s.z) + s.y * .9;
    const sides = {};
    for (const s of sit) { const k = s.ax ? s.ax + (s.x + s.z > 0 ? '+' : '-') : 'o'; (sides[k] = sides[k] || []).push(s); }
    for (const k in sides) sides[k].sort((a, b) => key(a) - key(b));
    const out = []; const ks = Object.keys(sides);
    // as arquibancadas atrás de cada jogador (eixo z) aparecem mais na câmera: pegam mais lugares
    const w = (k) => (k[0] === 'z' ? 1.6 : 1);
    const idx = {}; ks.forEach((k) => (idx[k] = 0));
    while (out.length < n) {
      let best = null, bk = null;
      for (const k of ks) { const s = sides[k][idx[k]]; if (!s) continue; const v = key(s) / w(k); if (!best || v < best.v) { best = { v, s }; bk = k; } }
      if (!best) break;
      out.push(best.s); idx[bk]++;
    }
    return out;
  }
  function seatPose(s) {
    // degrau de arquibancada: anda da cadeira até a beira do degrau (lado da mesa) e senta com o quadril 0,16 m para trás
    let x = s.x, z = s.z;
    if (s.st) {
      const d = s.st / 2 + .1 - SEAT.back;
      if (s.ax === 'x') x -= Math.sign(s.x) * d; else z -= Math.sign(s.z) * d;
    }
    return { x, y: s.y - SEAT.y, z, yaw: s.yaw };
  }

  // ---------------------------------------------------------------- montagem
  function clear() {
    if (group) { scene.remove(group); group = null; }
    for (const p of people) p.mx.stopAllAction();
    people = [];
  }
  function build(seats, level) {
    lastSeats = seats; lastLevel = level;
    for (const s of seats) s.human = false;
    clear();
    const n = MOB ? Math.round((COUNT[level] || 0) * .55) : COUNT[level] || 0;
    if (!ready || !n) { onSwap && onSwap(); return; }
    const list = pickSeats(seats, n);
    const standing = STAND.clips ? seats.filter((s) => !s.sit).slice(0, MOB ? 24 : 45) : [];
    group = new THREE.Group(); group.name = 'torcida-humana';
    // LOD por distância até a mesa: 24 perto, 36 no meio, o resto longe
    const order = list.map((s, i) => ({ s, i, d: Math.hypot(s.x, s.z) + s.y })).sort((a, b) => a.d - b.d);
    order.forEach((o, rank) => {
      const s = o.s; s.human = true;
      const lod = rank < 24 ? 0 : rank < 60 ? 1 : 2;
      const name = NAMES[(o.i * 5 + Math.floor(Math.abs(s.x * 3 + s.z * 7))) % NAMES.length];
      const src = (lod === 0 && HI[name]) || LO[name] || LO[NAMES[0]];
      const root = THREE.SkeletonUtils.clone(src.scene);
      const ps = seatPose(s);
      root.position.set(ps.x, ps.y, ps.z); root.rotation.y = ps.yaw;
      root.scale.setScalar(.94 + ((o.i * 37) % 13) / 100);
      group.add(root);
      const mx = new THREE.AnimationMixer(root), acts = {};
      for (const c of src.animations) acts[c.name] = mx.clipAction(c);
      let head = null, neck = null;
      if (lod === 0) root.traverse((b) => { if (b.isBone) { if (/Head$/.test(b.name)) head = b; else if (/Neck$/.test(b.name)) neck = b; } });
      const p = { s, root, mx, acts, lod, head, neck, cur: null, next: null, at: 0, until: 0, yaw: 0, pitch: 0,
        fan: Math.abs(s.z) > .4 ? Math.sign(s.z) : (o.i % 2 ? 1 : -1), rate: .9 + ((o.i * 13) % 21) / 100, acc: 0 };
      play(p, 'IDLE_SEATED', 0);
      if (p.cur) p.cur.time = ((o.i * 0.73) % 1) * p.cur.getClip().duration; // ninguém começa no mesmo quadro
      mx.timeScale = p.rate; mx.update(0);
      people.push(p);
    });
    // torcedores em pé (bar, rua, clássica): modelo leve com palmas e comemoração em pé
    const sc2 = standClips();
    standing.forEach((s, i) => {
      s.human = true;
      const name = NAMES[(i * 3 + 1) % NAMES.length], src = LO[name] || LO[NAMES[0]];
      const root = THREE.SkeletonUtils.clone(src.scene);
      root.position.set(s.x, s.y, s.z); root.rotation.y = s.yaw; root.scale.setScalar(.95 + ((i * 29) % 11) / 100);
      group.add(root);
      const mx = new THREE.AnimationMixer(root), acts = {};
      for (const c of sc2) acts[c.name.replace('STANDING', 'SEATED')] = mx.clipAction(c); // usa os mesmos nomes das reações
      const p = { s, root, mx, acts, lod: 1, head: null, neck: null, cur: null, next: null, at: 0, until: 0, yaw: 0, pitch: 0,
        fan: Math.abs(s.z) > .4 ? Math.sign(s.z) : (i % 2 ? 1 : -1), rate: .9 + ((i * 13) % 21) / 100, acc: 0 };
      play(p, 'IDLE_SEATED', 0); if (p.cur) p.cur.time = ((i * .61) % 1) * p.cur.getClip().duration;
      mx.timeScale = p.rate; mx.update(0); people.push(p);
    });
    scene.add(group);
    onSwap && onSwap();
  }
  function play(p, name, fade) {
    const a = p.acts[name]; if (!a || p.cur === a) return;
    a.reset(); a.setEffectiveWeight(1); a.play();
    if (p.cur && fade) p.cur.crossFadeTo(a, fade, false); else if (p.cur) p.cur.stop();
    p.cur = a;
  }

  // ---------------------------------------------------------------- CrowdReactions
  // kind: 'clap' | 'cheer' | 'big' (todo mundo) ; side: lado que marcou (torcedores daquele lado reagem mais)
  function react(kind, side, dur) {
    const now = performance.now() / 1000;
    people.forEach((p, i) => {
      const mine = !side || p.fan === side;
      const r = ((i * 7919) % 100) / 100;
      let anim = null;
      if (kind === 'big') anim = r < .7 ? 'CHEER_SEATED' : 'CLAP_SEATED';
      else if (kind === 'cheer') anim = mine ? (r < .55 ? 'CHEER_SEATED' : 'CLAP_SEATED') : (r < .35 ? 'CLAP_SEATED' : null);
      else if (kind === 'clap') anim = mine ? (r < .75 ? 'CLAP_SEATED' : null) : (r < .3 ? 'CLAP_SEATED' : null);
      if (!anim) return;
      p.next = anim; p.at = now + .05 + r * .7 + (p.lod === 2 ? .15 : 0); p.until = p.at + (dur || 3) * (.8 + r * .4);
    });
  }
  function onEvent(type, info) {
    info = info || {};
    if (type === 'point') {
      const a = sc[0], b = sc[1], tie = a === b && a >= 9, gp = (a >= 10 || b >= 10) && Math.abs(a - b) === 1;
      react(tie || gp ? 'cheer' : 'clap', info.w, tie || gp ? 3.4 : 2.6);
    } else if (type === 'victory') react('big', 0, 6);
    else if (type === 'rally') react('clap', 0, 2.2);
    else if (type === 'serve' && sc[0] + sc[1] === 0 && !NS._started) { NS._started = true; react('clap', 0, 2.5); }
    if (type === 'point' || type === 'victory') NS._started = sc[0] + sc[1] > 0 && type !== 'victory';
  }

  // ---------------------------------------------------------------- atualização (CrowdAnimations + CrowdLOD)
  function update(dt, now, info) {
    if (!people.length) return;
    tick++;
    const t = performance.now() / 1000, bx = info.bx || 0, by = info.by == null ? 1 : info.by, bz = info.bz || 0;
    for (const p of people) {
      if (p.next && t >= p.at) { play(p, p.next, .3); p.next = null; }
      else if (p.until && t >= p.until && p.cur !== p.acts.IDLE_SEATED) { play(p, 'IDLE_SEATED', .45); p.until = 0; }
      // LOD0 todo quadro; LOD1 a cada 2; LOD2 a cada 4 (com o tempo acumulado, o movimento continua na mesma velocidade)
      p.acc += dt;
      const every = p.lod === 0 ? 1 : p.lod === 1 ? 2 : 4;
      if ((tick + (p.s.x * 10 | 0)) % every) continue;
      p.mx.update(p.acc); p.acc = 0;
      if (p.head) { // WATCH_BALL: cabeça e pescoço viram para a bola, somado à animação
        const r = p.root, dx = bx - r.position.x, dz = bz - r.position.z, dy = by - (r.position.y + 1.2);
        const cy = Math.cos(-r.rotation.y), sy = Math.sin(-r.rotation.y);
        const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
        const yaw = Math.max(-.8, Math.min(.8, Math.atan2(lx, lz))), pitch = Math.max(-.35, Math.min(.35, -Math.atan2(dy, Math.hypot(dx, dz))));
        const k = Math.min(1, dt * 5); p.yaw += (yaw - p.yaw) * k; p.pitch += (pitch - p.pitch) * k;
        const w = p.cur === p.acts.CHEER_SEATED ? .3 : 1;
        rot(p.neck, p.pitch * .35 * w, p.yaw * .35 * w); rot(p.head, p.pitch * .55 * w, p.yaw * .5 * w);
      }
    }
  }
  let QA = null, EA = null;
  function rot(b, x, y) { if (!b) return; QA = QA || new THREE.Quaternion(); EA = EA || new THREE.Euler(); QA.setFromEuler(EA.set(x, y, 0)); b.quaternion.multiply(QA); }

  // ---------------------------------------------------------------- API
  NS.init = (ctx) => { THREE = ctx.THREE; scene = ctx.scene; MOB = ctx.mob != null ? !!ctx.mob : matchMedia('(pointer:coarse)').matches; onSwap = ctx.onSwap || null; };
  NS.build = (seats, level) => { lastSeats = seats; lastLevel = level; if (!level) { build(seats, 0); return; } if (ready) build(seats, level); else load(() => { if (lastSeats) build(lastSeats, lastLevel); }); };
  NS.update = (dt, now, info) => update(dt, now, info || {});
  NS.event = (type, info) => onEvent(type, info);
  NS.score = (s) => { if (Array.isArray(s)) sc = s.slice(); };
  NS.count = () => people.length;
  NS.ready = () => ready;
})();
