// =====================================================================
// Ping-pong 3D — Arenas, mesas e plateia (só visual).
// Não mexe em física, regras, placar, controles nem online: o jogo só
// chama PPArena.init / setArena / setTable / setCrowd / update / event.
//
// Módulos internos (sem etapa de build):
//   Tex             texturas desenhadas em canvas
//   ArenaManager    troca de ambiente, luzes e fundo
//   ArenaProfessional, ArenaBar, ArenaNeon, ArenaStreet, ArenaClassic
//   TableSkinManager  5 visuais de mesa com as MESMAS medidas
//   CrowdManager    plateia com InstancedMesh (poucas chamadas de desenho)
//   CrowdReactions  ponto, troca longa e vitória
//   EnvironmentSelector  escolhas salvas (arena, mesa, plateia)
// =====================================================================
(function () {
  'use strict';
  const NS = (window.PPArena = window.PPArena || {});
  let THREE, scene, renderer, C = {}, base = {};

  // ---------------------------------------------------------------- utilidades
  const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const seeded = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const lin = (c) => new THREE.Color(c).convertSRGBToLinear();
  const MAT = {};
  function mat(key, o) {
    if (MAT[key]) return MAT[key];
    const p = Object.assign({ roughness: 0.8, metalness: 0 }, o);
    if (p.color) p.color = lin(p.color);
    if (p.emissive) p.emissive = lin(p.emissive);
    return (MAT[key] = new THREE.MeshStandardMaterial(p));
  }
  const GEO = { box: null };
  function boxAt(g, w, h, d, m, x, y, z, ry) {
    if (!GEO.box) GEO.box = new THREE.BoxGeometry(1, 1, 1);
    const b = new THREE.Mesh(GEO.box, m);
    b.scale.set(w, h, d); b.position.set(x, y, z); if (ry) b.rotation.y = ry;
    g.add(b); return b;
  }
  function plane(g, w, h, m, x, y, z, rx, ry) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.set(x, y, z); p.rotation.set(rx || 0, ry || 0, 0); g.add(p); return p;
  }

  // ---------------------------------------------------------------- Tex
  const Tex = {
    make(w, h, draw, rep) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
      if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
      return t;
    },
    noise(g, w, h, n, a, cols) { for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.globalAlpha = a * Math.random(); g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } g.globalAlpha = 1; },
    planks(light) {
      return Tex.make(512, 512, (g, w, h) => {
        const base = light ? ['#c99a62', '#b9884f', '#d2a56c', '#be8f58'] : ['#5a3a22', '#4b2f1b', '#654229', '#3f2716'];
        for (let r = 0; r < 8; r++) { let x = -((r * 97) % 200);
          while (x < w) { const L = 180 + Math.random() * 160; g.fillStyle = base[(Math.random() * base.length) | 0]; g.fillRect(x, r * 64, L, 64);
            g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.strokeRect(x, r * 64, L, 64);
            g.globalAlpha = 0.18; g.strokeStyle = '#000'; for (let k = 0; k < 5; k++) { g.beginPath(); const yy = r * 64 + 8 + Math.random() * 48; g.moveTo(x, yy); g.bezierCurveTo(x + L * .3, yy + 6, x + L * .6, yy - 6, x + L, yy + 2); g.stroke(); } g.globalAlpha = 1; x += L; } }
      }, [6, 6]);
    },
    brick() {
      return Tex.make(512, 512, (g, w, h) => {
        g.fillStyle = '#3a2a22'; g.fillRect(0, 0, w, h);
        const bw = 64, bh = 28;
        for (let r = 0; r * bh < h; r++) for (let c = -1; c * bw < w; c++) {
          const x = c * bw + (r % 2 ? bw / 2 : 0), v = Math.random();
          g.fillStyle = `rgb(${120 + v * 50 | 0},${50 + v * 25 | 0},${36 + v * 18 | 0})`; g.fillRect(x + 2, r * bh + 2, bw - 4, bh - 4);
        }
        Tex.noise(g, w, h, 6000, .25, ['#000', '#fff']);
      }, [4, 2]);
    },
    concrete(dark) {
      return Tex.make(512, 512, (g, w, h) => {
        g.fillStyle = dark ? '#55585c' : '#8d8f91'; g.fillRect(0, 0, w, h);
        Tex.noise(g, w, h, 30000, .35, ['#000', '#fff', '#666']);
        g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.5;
        for (let i = 0; i < 6; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (Math.random() - .5) * 60; y += Math.random() * 40; g.lineTo(x, y); } g.stroke(); }
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 256); g.lineTo(512, 256); g.moveTo(256, 0); g.lineTo(256, 512); g.stroke();
      }, [8, 8]);
    },
    // painel de publicidade com marcas inventadas
    ad(text, bg, fg, accent) {
      return Tex.make(512, 128, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.fillStyle = accent; g.fillRect(0, h - 10, w, 10);
        g.font = '900 58px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.fillText(text, w / 2, h / 2 - 2, w - 30);
      });
    },
    text(txt, w, h, font, fg, bg, glow) {
      return Tex.make(w, h, (g) => {
        if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
        g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
        if (glow) { g.shadowColor = glow; g.shadowBlur = 24; }
        g.fillStyle = fg; g.fillText(txt, w / 2, h / 2, w - 20); if (glow) g.fillText(txt, w / 2, h / 2, w - 20);
      });
    },
    graffiti() {
      return Tex.make(1024, 384, (g, w, h) => {
        g.fillStyle = '#7d7a76'; g.fillRect(0, 0, w, h); Tex.noise(g, w, h, 20000, .3, ['#000', '#fff']);
        const tags = [['PONG', '#ff3d7f', '#1b1b1b', 150, 40, 190], ['SMASH', '#29c7ff', '#08264a', 120, 520, 140], ['TOP!', '#ffd23f', '#5a2a00', 130, 640, 300], ['RUA', '#6dff6d', '#0f3f0f', 110, 180, 320]];
        for (const [t, c, o, s, x, y] of tags) {
          g.save(); g.translate(x, y); g.rotate((Math.random() - .5) * .25);
          g.font = `900 ${s}px "Arial Black", Impact, sans-serif`; g.lineJoin = 'round';
          g.lineWidth = s * .16; g.strokeStyle = o; g.strokeText(t, 0, 0); g.lineWidth = s * .06; g.strokeStyle = '#fff'; g.strokeText(t, 0, 0);
          g.fillStyle = c; g.fillText(t, 0, 0);
          g.fillStyle = c; for (let i = 0; i < 6; i++) g.fillRect(Math.random() * s * 2.4, 4, 4, 18 + Math.random() * 40);
          g.restore();
        }
        for (let i = 0; i < 40; i++) { g.fillStyle = ['#ff3d7f', '#29c7ff', '#ffd23f', '#fff'][i % 4]; g.globalAlpha = .5; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 0, 7); g.fill(); }
        g.globalAlpha = 1;
      });
    },
    windows(lit) {
      return Tex.make(256, 512, (g, w, h) => {
        g.fillStyle = '#4e5560'; g.fillRect(0, 0, w, h);
        for (let y = 16; y < h - 20; y += 42) for (let x = 14; x < w - 30; x += 46) {
          g.fillStyle = Math.random() < lit ? '#ffd98a' : '#26303d'; g.fillRect(x, y, 30, 28);
          g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(x, y, 30, 4);
        }
      });
    },
    grid() {
      return Tex.make(512, 512, (g, w, h) => {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#00e5ff'; g.lineWidth = 3; g.shadowColor = '#00e5ff'; g.shadowBlur = 10;
        for (let i = 0; i <= 512; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
      }, [12, 12]);
    },
    screen(a, b) {
      return Tex.make(512, 256, (g, w, h) => {
        for (let x = 0; x < w; x += 8) { const t = x / w; g.fillStyle = `hsl(${a + (b - a) * t},90%,${40 + 15 * Math.sin(t * 12)}%)`; g.fillRect(x, 0, 8, h); }
        g.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
        g.font = '900 70px "Arial Black", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 18; g.fillText('PONG 3D', w / 2, h / 2);
      }, [1, 1]);
    },
  };

  // ---------------------------------------------------------------- arquibancada
  // Degraus ao longo de um lado; devolve os lugares (para a plateia) .
  function stands(g, o) {
    // o: {axis:'x'|'z', sign, start, rows, len, rise, depth, mat, seatMat, stripe}
    const seats = [];
    for (let r = 0; r < o.rows; r++) {
      const d = o.start + r * o.depth + o.depth / 2, y = r * o.rise;
      const w = o.len, h = y + o.rise;
      if (o.axis === 'x') boxAt(g, o.depth, h, w, o.mat, o.sign * d, h / 2, 0);
      else boxAt(g, w, h, o.depth, o.mat, 0, h / 2, o.sign * d);
      if (o.stripe) { // faixa de LED / cor na beira do degrau
        const m = o.stripe(r);
        if (o.axis === 'x') boxAt(g, .03, .03, w, m, o.sign * (d - o.depth / 2 + .02), h + .015, 0);
        else boxAt(g, w, .03, .03, m, 0, h + .015, o.sign * (d - o.depth / 2 + .02));
      }
      for (let k = -w / 2 + .35; k < w / 2 - .2; k += o.gap || .62) {
        const jitter = (seeded(r * 91 + k * 7) - .5) * .12;
        const x = o.axis === 'x' ? o.sign * (d + .1) : k + jitter, z = o.axis === 'x' ? k + jitter : o.sign * (d + .1);
        const yaw = Math.atan2(-x, -z) * 0.25 + (o.axis === 'x' ? (o.sign > 0 ? -Math.PI / 2 : Math.PI / 2) : (o.sign > 0 ? Math.PI : 0)) * 0.75 + (o.axis === 'x' ? 0 : 0);
        seats.push({ x, y: h, z, yaw: facing(x, z, o), sit: true, st: o.depth, ax: o.axis });
      }
    }
    return seats;
  }
  // todos olham para a mesa (centro)
  function facing(x, z) { return Math.atan2(-x, -z); }

  // ---------------------------------------------------------------- arenas
  const ARENAS = {};

  ARENAS.professional = {
    name: 'Professional Arena', icon: '🏟️', grad: 'linear-gradient(135deg,#0b2a6b,#c4123a)',
    build(g) {
      const seats = [];
      plane(g, 80, 80, mat('pro-out', { color: '#0b1430', roughness: .9 }), 0, 0, 0, -Math.PI / 2);
      plane(g, 7.2, 11.4, mat('pro-court', { color: '#17202e', roughness: .85 }), 0, .002, 0, -Math.PI / 2).receiveShadow = true;
      // linhas brancas da quadra
      const wl = mat('white-line', { color: '#f2f2f2' });
      boxAt(g, 7.2, .004, .05, wl, 0, .004, 5.7); boxAt(g, 7.2, .004, .05, wl, 0, .004, -5.7);
      boxAt(g, .05, .004, 11.4, wl, 3.6, .004, 0); boxAt(g, .05, .004, 11.4, wl, -3.6, .004, 0);
      // barreiras com propaganda (marcas inventadas)
      const ads = [['PRO PING-PONG TOUR', ['#0d3fa6', '#1667e0'], '#fff', '#ffd23f'], ['SMASH ENERGY', ['#0a3392', '#0d5ad1'], '#ffd23f', '#fff'], ['TOP SPIN', ['#0e46b8', '#1c74f0'], '#fff', '#ff3b3b'], ['RAQUETE+', ['#0a3392', '#145fd6'], '#fff', '#3ee07a']];
      const adM = ads.map((a, i) => new THREE.MeshStandardMaterial({ map: Tex.ad(...a), roughness: .6, emissive: lin('#ffffff'), emissiveIntensity: .18, emissiveMap: null }));
      adM.forEach((m) => { m.emissiveMap = m.map; });
      barriers(g, 3.6, 5.7, .75, adM);
      // arquibancadas nos 4 lados
      const st = mat('pro-stand', { color: '#1a2142', roughness: .9 });
      const blueSeat = mat('pro-seat', { color: '#1d4fd6', roughness: .7 });
      seats.push(...stands(g, { axis: 'x', sign: 1, start: 5.2, rows: 9, len: 17, rise: .42, depth: .85, mat: st, stripe: () => blueSeat }));
      seats.push(...stands(g, { axis: 'x', sign: -1, start: 5.2, rows: 9, len: 17, rise: .42, depth: .85, mat: st, stripe: () => blueSeat }));
      seats.push(...stands(g, { axis: 'z', sign: -1, start: 7.4, rows: 9, len: 10.4, rise: .42, depth: .85, mat: st, stripe: () => blueSeat }));
      seats.push(...stands(g, { axis: 'z', sign: 1, start: 7.4, rows: 9, len: 10.4, rise: .42, depth: .85, mat: st, stripe: () => blueSeat }));
      // faixa luminosa no alto
      const ring = new THREE.MeshStandardMaterial({ map: Tex.text('PRO PING-PONG TOUR  •  FINAL  •  PRO PING-PONG TOUR', 2048, 128, '900 70px "Arial Black", Arial', '#fff', '#0d3fa6'), emissive: lin('#ffffff'), emissiveIntensity: .7 });
      ring.emissiveMap = ring.map;
      for (const s of [-1, 1]) { plane(g, 18, .8, ring, s * 13.5, 4.6, 0, 0, -s * Math.PI / 2); plane(g, 27, .8, ring, 0, 4.6, s * 15.4, 0, s > 0 ? Math.PI : 0); }
      // teto escuro com luzes
      lampsGrid(g, 9.5, '#ffffff');
      // telões de placar
      const board = scoreboard(g, [[0, 6.3, -14.2, 0], [0, 6.3, 14.2, Math.PI]], 7, 3.5);
      return { seats, board, env: { bg: '#03050b', fog: [16, 46], hemi: ['#b9c8ff', '#0a0c14', .22], sun: .75, spot: ['#ffffff', 1.7], exp: .85 } };
    }
  };

  ARENAS.bar = {
    name: 'Bar Arena', icon: '🍻', grad: 'linear-gradient(135deg,#3b1d0e,#d9822b)',
    build(g) {
      const seats = [];
      const wood = new THREE.MeshStandardMaterial({ map: Tex.planks(false), roughness: .7 });
      plane(g, 14, 16, wood, 0, 0, 0, -Math.PI / 2).receiveShadow = true;
      const brick = new THREE.MeshStandardMaterial({ map: Tex.brick(), roughness: .95 });
      plane(g, 16, 4.2, brick, 0, 2.1, -7.8);
      plane(g, 16, 4.2, brick, 0, 2.1, 7.8, 0, Math.PI);
      const brick2 = new THREE.MeshStandardMaterial({ map: Tex.brick(), roughness: .95 }); brick2.map.repeat.set(5, 2);
      plane(g, 16, 4.2, brick2, -6.5, 2.1, 0, 0, Math.PI / 2); plane(g, 16, 4.2, brick2, 6.5, 2.1, 0, 0, -Math.PI / 2);
      const ceil = mat('bar-ceil', { color: '#2a1a10' }); plane(g, 14, 16, ceil, 0, 4.2, 0, Math.PI / 2);
      for (let z = -6; z <= 6; z += 2) boxAt(g, 13, .18, .22, mat('bar-beam', { color: '#3e2615' }), 0, 4.1, z);
      // balcão ao fundo + prateleiras com garrafas
      const counterM = mat('bar-counter', { color: '#4a2c17', roughness: .5 });
      boxAt(g, 7, 1.1, .7, counterM, 0, .55, -6.6); boxAt(g, 7.2, .06, .85, mat('bar-top', { color: '#2b170b', roughness: .25, metalness: .2 }), 0, 1.12, -6.6);
      for (const y of [1.6, 2.15, 2.7]) boxAt(g, 6.5, .05, .3, counterM, 0, y, -7.6);
      bottles(g, -3.1, 3.1, [1.6, 2.15, 2.7], -7.6);
      // letreiros de neon (nomes inventados)
      neonSign(g, 'PING PONG BAR', '#ff4fa3', 0, 3.4, -7.75, 4.4, .75);
      neonSign(g, 'CERVEJA GELADA', '#4ff0ff', -4.6, 2.9, -7.75, 2.6, .5);
      neonSign(g, 'MESA LIVRE', '#ffd23f', 6.45, 2.8, -1, 2.4, .5, -Math.PI / 2);
      // janelas (noite)
      const win = mat('bar-win', { color: '#1b2a4a', emissive: '#22355e', emissiveIntensity: .6 });
      for (const z of [-4, 0, 4]) { plane(g, 1.4, 1.6, win, -6.48, 2, z, 0, Math.PI / 2); boxAt(g, .08, 1.7, .08, counterM, -6.45, 2, z); }
      // luminárias quentes sobre a mesa
      for (const z of [-.8, .8]) { boxAt(g, 1.2, .25, .4, mat('bar-lamp', { color: '#1e5b2d', roughness: .4 }), 0, 2.9, z); boxAt(g, 1.0, .04, .3, mat('bar-bulb', { color: '#fff1c4', emissive: '#ffd27a', emissiveIntensity: 2 }), 0, 2.76, z); boxAt(g, .02, 1.2, .02, mat('chain', { color: '#222' }), 0, 3.6, z); }
      const p1 = new THREE.PointLight(lin('#ffb764'), 1.2, 9, 2); p1.position.set(-3.5, 3.2, -5); g.add(p1);
      const p2 = new THREE.PointLight(lin('#ffb764'), .9, 9, 2); p2.position.set(4, 3.2, 3); g.add(p2);
      // varal de lâmpadas
      bulbs(g, [[-6.3, 3.6, -7.5], [6.3, 3.6, -7.5]], 24); bulbs(g, [[-6.3, 3.6, 7.5], [-6.3, 3.6, -7.5]], 28); bulbs(g, [[6.3, 3.6, 7.5], [6.3, 3.6, -7.5]], 28);
      // mesinhas e banquetas dos lados, com gente sentada
      const tm = mat('bar-table', { color: '#5b351b', roughness: .5 });
      for (const sx of [-1, 1]) for (const z of [-4.6, -1.6, 1.6, 4.6]) {
        const x = sx * 4.6; boxAt(g, .7, .05, .7, tm, x, .75, z); boxAt(g, .08, .75, .08, tm, x, .375, z);
        for (const [dx, dz] of [[.55, 0], [-.55, 0], [0, .55]]) { boxAt(g, .35, .05, .35, mat('bar-stool', { color: '#7a1f1f' }), x + dx, .48, z + dz); boxAt(g, .05, .46, .05, tm, x + dx, .23, z + dz); seats.push({ x: x + dx, y: .5, z: z + dz, yaw: facing(x + dx, z + dz), sit: true }); }
      }
      // gente em pé no balcão e encostada na parede
      for (let i = 0; i < 9; i++) { const x = -3 + i * .75 + (seeded(i) - .5) * .2; seats.push({ x, y: 0, z: -5.9, yaw: facing(x, -5.9) * .6, sit: false }); }
      for (let i = 0; i < 6; i++) { const z = -5 + i * 2 + seeded(i + 40); seats.push({ x: -5.9, y: 0, z, yaw: facing(-5.9, z), sit: false }); seats.push({ x: 5.9, y: 0, z: z - .6, yaw: facing(5.9, z - .6), sit: false }); }
      return { seats, env: { bg: '#120a06', fog: [9, 20], hemi: ['#ffcf9a', '#2a160c', .42], sun: .55, spot: ['#ffd59a', 1.7], exp: 1.0 } };
    }
  };

  ARENAS.neon = {
    name: 'Neon Arena', icon: '🌌', grad: 'linear-gradient(135deg,#12002b,#00e5ff 55%,#ff2bd6)',
    build(g) {
      const seats = [];
      const gm = new THREE.MeshStandardMaterial({ color: lin('#05060a'), roughness: .25, metalness: .6, emissive: lin('#ffffff'), emissiveIntensity: .55 });
      gm.emissiveMap = Tex.grid(); gm.map = null;
      plane(g, 60, 60, gm, 0, 0, 0, -Math.PI / 2).receiveShadow = true;
      const cy = mat('neon-cyan', { color: '#00e5ff', emissive: '#00e5ff', emissiveIntensity: 2.2 });
      const mg = mat('neon-mag', { color: '#ff2bd6', emissive: '#ff2bd6', emissiveIntensity: 2.2 });
      // contorno da área de jogo em LED
      boxAt(g, 7.2, .02, .06, cy, 0, .01, 5.7); boxAt(g, 7.2, .02, .06, cy, 0, .01, -5.7);
      boxAt(g, .06, .02, 11.4, mg, 3.6, .01, 0); boxAt(g, .06, .02, 11.4, mg, -3.6, .01, 0);
      // barreiras pretas com faixa de LED
      const bm = mat('neon-barrier', { color: '#0a0a12', roughness: .3, metalness: .5 });
      barriers(g, 3.6, 5.7, .7, [bm]);
      boxAt(g, 7.3, .04, .04, cy, 0, .68, 5.75); boxAt(g, 7.3, .04, .04, cy, 0, .68, -5.75);
      boxAt(g, .04, .04, 11.5, mg, 3.65, .68, 0); boxAt(g, .04, .04, 11.5, mg, -3.65, .68, 0);
      // arquibancadas escuras com LED em cada degrau
      const st = mat('neon-stand', { color: '#0b0b16', roughness: .6 });
      const stripe = (r) => (r % 2 ? cy : mg);
      seats.push(...stands(g, { axis: 'x', sign: 1, start: 5.4, rows: 8, len: 16, rise: .45, depth: .9, mat: st, stripe }));
      seats.push(...stands(g, { axis: 'x', sign: -1, start: 5.4, rows: 8, len: 16, rise: .45, depth: .9, mat: st, stripe }));
      seats.push(...stands(g, { axis: 'z', sign: -1, start: 7.6, rows: 8, len: 10.8, rise: .45, depth: .9, mat: st, stripe }));
      seats.push(...stands(g, { axis: 'z', sign: 1, start: 7.6, rows: 8, len: 10.8, rise: .45, depth: .9, mat: st, stripe }));
      // painéis digitais animados
      const scr = [];
      for (const [x, z, ry, a, b] of [[0, -14.6, 0, 180, 320], [0, 14.6, Math.PI, 300, 190], [-13.2, 0, Math.PI / 2, 190, 300], [13.2, 0, -Math.PI / 2, 300, 180]]) {
        const t = Tex.screen(a, b); t.wrapS = THREE.RepeatWrapping;
        const m = new THREE.MeshBasicMaterial({ map: t }); scr.push(t);
        plane(g, ry && Math.abs(ry) < 2 ? 10 : 8, 3.2, m, x, 6, z, 0, ry);
      }
      // colunas e anéis de luz
      for (const [x, z] of [[-4.5, -6.6], [4.5, -6.6], [-4.5, 6.6], [4.5, 6.6]]) boxAt(g, .12, 5, .12, (x > 0) === (z > 0) ? cy : mg, x, 2.5, z);
      for (const [r, y, m] of [[4.2, 6.5, cy], [3.2, 7.2, mg]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, .05, 8, 64), m); t.rotation.x = Math.PI / 2; t.position.y = y; g.add(t); }
      const board = scoreboard(g, [[0, 3.1, -13.6, 0]], 5, 2.2, { bg: '#05010d', fg: '#00e5ff', acc: '#ff2bd6' });
      return { seats, board, screens: scr, palette: ['#14141f', '#1b1030', '#0d2233', '#ff2bd6', '#00e5ff', '#2a2a40', '#3d0f3a'], env: { bg: '#04010b', fog: [12, 34], hemi: ['#a66bff', '#050010', .28], sun: .55, spot: ['#f0e6ff', 2.0], exp: 1.05 } };
    }
  };

  ARENAS.street = {
    name: 'Street Arena', icon: '🏙️', grad: 'linear-gradient(135deg,#6f7a86,#ffb347)',
    build(g) {
      const seats = [];
      const cm = new THREE.MeshStandardMaterial({ map: Tex.concrete(false), roughness: .95 });
      plane(g, 60, 60, cm, 0, 0, 0, -Math.PI / 2).receiveShadow = true;
      // área pintada
      plane(g, 6.6, 10.6, mat('street-paint', { color: '#2f6f8f', roughness: .9 }), 0, .003, 0, -Math.PI / 2).receiveShadow = true;
      const wl = mat('white-line', { color: '#f2f2f2' });
      boxAt(g, 6.6, .004, .07, wl, 0, .005, 5.3); boxAt(g, 6.6, .004, .07, wl, 0, .005, -5.3); boxAt(g, .07, .004, 10.6, wl, 3.3, .005, 0); boxAt(g, .07, .004, 10.6, wl, -3.3, .005, 0);
      // muro com grafite ao fundo (dos dois lados)
      const gw = new THREE.MeshStandardMaterial({ map: Tex.graffiti(), roughness: .95 });
      plane(g, 14, 4, gw, 0, 2, -8.5); plane(g, 14, 4, gw, 0, 2, 8.5, 0, Math.PI);
      // alambrado
      const fence = Tex.make(128, 128, (g2, w, h) => { g2.strokeStyle = 'rgba(200,205,210,.9)'; g2.lineWidth = 3; g2.beginPath(); for (let i = -128; i < 256; i += 32) { g2.moveTo(i, 0); g2.lineTo(i + 128, 128); g2.moveTo(i + 128, 0); g2.lineTo(i, 128); } g2.stroke(); }, [12, 2]);
      const fm = new THREE.MeshStandardMaterial({ map: fence, transparent: true, alphaTest: .3, side: THREE.DoubleSide, roughness: .5, metalness: .6 });
      for (const s of [-1, 1]) { plane(g, 17, 3, fm, s * 5.2, 1.5, 0, 0, Math.PI / 2); for (let z = -8; z <= 8; z += 2.66) boxAt(g, .06, 3.1, .06, mat('pole', { color: '#7c8288', metalness: .7, roughness: .4 }), s * 5.2, 1.55, z); }
      // prédios
      const wt = Tex.windows(.35);
      for (let i = 0; i < 14; i++) {
        const s = i % 2 ? 1 : -1, h = 7 + seeded(i) * 12, z = -20 + (i >> 1) * 6.2, x = s * (11 + seeded(i + 9) * 3);
        const m = new THREE.MeshStandardMaterial({ map: wt.clone(), color: lin(['#c8b8a6', '#9ea8b2', '#b48a6a', '#d2cbbf'][i % 4]), roughness: .9 }); m.map.needsUpdate = true; m.map.repeat.set(2, h / 5); m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
        boxAt(g, 5, h, 5.5, m, x, h / 2, z);
      }
      for (let i = 0; i < 6; i++) { const h = 9 + seeded(i + 70) * 10, x = -14 + i * 5.6; const m = new THREE.MeshStandardMaterial({ map: wt.clone(), color: lin('#b9b2a8') }); m.map.needsUpdate = true; m.map.repeat.set(2, h / 5); m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; boxAt(g, 5, h, 5, m, x, h / 2, -15 - seeded(i) * 4); boxAt(g, 5, h, 5, m, x, h / 2, 15 + seeded(i + 3) * 4); }
      // postes, bancos e caixotes
      for (const [x, z] of [[-5.8, -6], [5.8, 6], [-5.8, 6], [5.8, -6]]) { boxAt(g, .1, 4.5, .1, mat('pole', {}), x, 2.25, z); boxAt(g, .7, .1, .25, mat('lamp-head', { color: '#333' }), x + (x > 0 ? -.3 : .3), 4.5, z); boxAt(g, .5, .04, .18, mat('lamp-glow', { color: '#fff6d8', emissive: '#fff1c0', emissiveIntensity: 1.5 }), x + (x > 0 ? -.3 : .3), 4.44, z); }
      const bench = mat('bench', { color: '#7a4b2a', roughness: .7 });
      for (const s of [-1, 1]) for (const z of [-3.2, 0, 3.2]) { const x = s * 4.4; boxAt(g, .45, .06, 1.8, bench, x, .45, z); boxAt(g, .08, .45, .08, mat('pole', {}), x, .22, z - .8); boxAt(g, .08, .45, .08, mat('pole', {}), x, .22, z + .8);
        for (const dz of [-.55, .1, .65]) if (seeded(z * 3 + dz * 11 + s) > .25) seats.push({ x, y: .47, z: z + dz, yaw: facing(x, z + dz), sit: true }); }
      for (const [x, z] of [[-3.8, -7.6], [3.6, -7.8], [4.2, 7.6]]) { boxAt(g, .7, .5, .7, mat('crate', { color: '#2f6fb3', roughness: .8 }), x, .25, z); boxAt(g, .7, .5, .7, mat('crate2', { color: '#e0b03a', roughness: .8 }), x + .15, .75, z); }
      // gente em pé do lado de fora do alambrado
      for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, z = -7 + (i >> 1) * 1.15 + (seeded(i) - .5) * .4, x = s * (5.7 + seeded(i + 5) * 1.4); seats.push({ x, y: 0, z, yaw: facing(x, z), sit: false }); }
      for (let i = 0; i < 10; i++) { const x = -4 + i * .9 + (seeded(i + 20) - .5) * .3; seats.push({ x, y: 0, z: -7.4 - seeded(i) * .6, yaw: facing(x, -7.4), sit: false }); }
      return { seats, env: { bg: '#9cc4ea', fog: [24, 70], hemi: ['#d9ecff', '#6b5a48', .6], sun: 1.25, spot: ['#fff3e0', .4], exp: .85, sky: true } };
    }
  };

  ARENAS.classic = {
    name: 'Classic Club', icon: '🏓', grad: 'linear-gradient(135deg,#c99a62,#f3ead7)',
    build(g) {
      const seats = [];
      const wood = new THREE.MeshStandardMaterial({ map: Tex.planks(true), roughness: .55 }); wood.map.repeat.set(5, 7);
      plane(g, 14, 18, wood, 0, 0, 0, -Math.PI / 2).receiveShadow = true;
      const wall = mat('club-wall', { color: '#efe7d6', roughness: .95 }), wain = mat('club-wain', { color: '#7a4a26', roughness: .6 });
      for (const s of [-1, 1]) { plane(g, 18, 4.5, wall, s * 6.5, 2.25, 0, 0, -s * Math.PI / 2); boxAt(g, .06, 1.1, 18, wain, s * 6.47, .55, 0); plane(g, 13, 4.5, wall, 0, 2.25, s * 8.8, 0, s > 0 ? Math.PI : 0); boxAt(g, 13, 1.1, .06, wain, 0, .55, s * 8.77); }
      plane(g, 13, 18, mat('club-ceil', { color: '#f7f4ee' }), 0, 4.5, 0, Math.PI / 2);
      for (let z = -6; z <= 6; z += 3) for (const x of [-2.2, 2.2]) boxAt(g, 1.3, .04, .45, mat('club-tube', { color: '#ffffff', emissive: '#f4f8ff', emissiveIntensity: 1.6 }), x, 4.47, z);
      // janelas com luz do dia
      const win = mat('club-win', { color: '#bfe2ff', emissive: '#d9efff', emissiveIntensity: .9 });
      for (const s of [-1, 1]) for (const z of [-5, -1.7, 1.7, 5]) { plane(g, 1.6, 1.4, win, s * 6.46, 2.6, z, 0, -s * Math.PI / 2); boxAt(g, .08, 1.5, .08, wain, s * 6.44, 2.6, z); boxAt(g, .08, .08, 1.7, wain, s * 6.44, 2.6, z); }
      // separadores verdes de clube
      const sep = mat('club-sep', { color: '#1f5d3a', roughness: .8 });
      barriers(g, 3.4, 5.4, .55, [sep]);
      // bandeirinhas
      pennants(g, [[-6.3, 3.9, -8.6], [6.3, 3.9, -8.6]], 30); pennants(g, [[-6.3, 3.9, 8.6], [6.3, 3.9, 8.6]], 30);
      // estante de troféus e quadro de avisos ao fundo
      boxAt(g, 3, .06, .45, wain, 0, 1.6, -8.55); boxAt(g, 3, .06, .45, wain, 0, 2.3, -8.55);
      const gold = mat('trophy', { color: '#d4af37', metalness: .9, roughness: .25 });
      for (let i = 0; i < 7; i++) { const x = -1.3 + i * .43, y = i % 2 ? 1.63 : 2.33, h = .25 + seeded(i) * .2; boxAt(g, .1, h, .1, gold, x, y + h / 2, -8.5); }
      plane(g, 2.4, 1.2, new THREE.MeshStandardMaterial({ map: Tex.text('CLUBE DE TÊNIS DE MESA', 1024, 256, '900 74px "Arial Black", Arial', '#1f5d3a', '#f7f0dc'), roughness: .9 }), 0, 3.3, -8.7);
      // relógio
      const clock = Tex.make(256, 256, (c, w) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(128, 128, 120, 0, 7); c.fill(); c.lineWidth = 10; c.strokeStyle = '#222'; c.stroke(); c.lineWidth = 8; c.beginPath(); c.moveTo(128, 128); c.lineTo(128, 50); c.moveTo(128, 128); c.lineTo(185, 150); c.stroke(); });
      plane(g, .7, .7, new THREE.MeshStandardMaterial({ map: clock, transparent: true }), 3.6, 3.3, -8.7);
      // bancos com público
      const bench = mat('club-bench', { color: '#8a5a33', roughness: .6 });
      for (const s of [-1, 1]) for (const z of [-5.2, -2.6, 0, 2.6, 5.2]) { const x = s * 5.4; boxAt(g, .5, .07, 2.2, bench, x, .45, z); boxAt(g, .5, .45, .08, bench, x, .22, z - 1); boxAt(g, .5, .45, .08, bench, x, .22, z + 1);
        for (const dz of [-.7, 0, .7]) if (seeded(z * 7 + dz * 13 + s * 3) > .3) seats.push({ x, y: .48, z: z + dz, yaw: facing(x, z + dz), sit: true }); }
      for (let i = 0; i < 8; i++) { const x = -3 + i * .85; seats.push({ x, y: 0, z: -7.9, yaw: facing(x, -7.9), sit: false }); }
      return { seats, palette: ['#ffffff', '#1f5d3a', '#c62828', '#283593', '#f9a825', '#6d4c41', '#90a4ae'], env: { bg: '#d9d2c3', fog: [14, 30], hemi: ['#fff7ea', '#8a6d4c', .95], sun: 1.0, spot: ['#ffffff', .9], exp: .95 } };
    }
  };

  // ---------------------------------------------------------------- peças comuns
  function barriers(g, hx, hz, h, mats) {
    let i = 0; const seg = 1.6;
    const put = (w, x, z, ry) => { const m = mats[i++ % mats.length]; boxAt(g, w, h, .06, m, x, h / 2, z, ry); };
    for (const s of [-1, 1]) {
      for (let x = -hx + seg / 2; x < hx; x += seg) put(Math.min(seg, hx - x + seg / 2) - .02, x, s * hz, 0);
      for (let z = -hz + seg / 2; z < hz; z += seg) put(Math.min(seg, hz - z + seg / 2) - .02, s * hx, z, Math.PI / 2);
    }
  }
  function lampsGrid(g, y, col) {
    const geo = new THREE.BoxGeometry(.5, .12, .5), m = mat('lamp-' + col, { color: col, emissive: col, emissiveIntensity: 2.5 });
    const pts = []; for (let x = -9; x <= 9; x += 2.25) for (let z = -11; z <= 11; z += 2.75) pts.push([x, z]);
    const im = new THREE.InstancedMesh(geo, m, pts.length); const o = new THREE.Object3D();
    pts.forEach(([x, z], k) => { o.position.set(x, y + Math.abs(x) * .15, z); o.updateMatrix(); im.setMatrixAt(k, o.matrix); }); g.add(im);
    // fachos de luz (cones transparentes)
    const cm = new THREE.MeshBasicMaterial({ color: lin('#9fb8ff'), transparent: true, opacity: .018, depthWrite: false, side: THREE.DoubleSide });
    for (const [x, z] of [[-2.25, -2.75], [2.25, 2.75], [2.25, -2.75], [-2.25, 2.75]]) { const c = new THREE.Mesh(new THREE.ConeGeometry(2.2, y, 24, 1, true), cm); c.position.set(x * .6, y / 2, z * .6); g.add(c); }
  }
  function bottles(g, x0, x1, ys, z) {
    const geo = new THREE.CylinderGeometry(.04, .045, .3, 8); geo.translate(0, .15, 0);
    const m = new THREE.MeshStandardMaterial({ roughness: .15, metalness: .1, emissive: lin('#222'), emissiveIntensity: .4 });
    const n = ys.length * Math.floor((x1 - x0) / .16); const im = new THREE.InstancedMesh(geo, m, n); const o = new THREE.Object3D(); let k = 0;
    const cols = ['#2e7d32', '#8d6e63', '#c62828', '#f9a825', '#1565c0', '#d7ccc8'];
    for (const y of ys) for (let x = x0; x <= x1 - .16 && k < n; x += .16) { o.position.set(x, y + .03, z); o.scale.setScalar(.8 + seeded(k) * .5); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, lin(cols[k % cols.length])); k++; }
    im.count = k; g.add(im);
  }
  function neonSign(g, txt, col, x, y, z, w, h, ry) {
    const t = Tex.text(txt, 1024, Math.round(1024 * h / w), `900 ${Math.round(1024 * h / w * .62)}px "Arial Black", Arial`, '#ffffff', null, col);
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, color: lin(col).multiplyScalar(1.6) });
    plane(g, w, h, m, x, y, z, 0, ry || 0);
  }
  function bulbs(g, ends, n) {
    const geo = new THREE.SphereGeometry(.04, 8, 6), m = mat('bulb', { color: '#fff3c4', emissive: '#ffcf70', emissiveIntensity: 2.5 });
    const im = new THREE.InstancedMesh(geo, m, n); const o = new THREE.Object3D(); const [a, b] = ends;
    for (let i = 0; i < n; i++) { const t = i / (n - 1); o.position.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI * 4) * .12 - .1, a[2] + (b[2] - a[2]) * t); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } g.add(im);
  }
  function pennants(g, ends, n) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-.12, 0, 0, .12, 0, 0, 0, -.3, 0], 3)); geo.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8 });
    const im = new THREE.InstancedMesh(geo, m, n); const o = new THREE.Object3D(); const [a, b] = ends; const cols = ['#c62828', '#1f5d3a', '#f9a825', '#283593', '#ffffff'];
    for (let i = 0; i < n; i++) { const t = i / (n - 1); o.position.set(a[0] + (b[0] - a[0]) * t, a[1] - Math.sin(t * Math.PI) * .35, a[2] + (b[2] - a[2]) * t); o.rotation.y = Math.atan2(b[2] - a[2], b[0] - a[0]) * -1; o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, lin(cols[i % cols.length])); } g.add(im);
  }
  // telão: canvas redesenhado quando o placar muda
  function scoreboard(g, spots, w, h, st) {
    st = st || { bg: '#081022', fg: '#ffffff', acc: '#ffd23f' };
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    const m = new THREE.MeshBasicMaterial({ map: t });
    for (const [x, y, z, ry] of spots) { const p = plane(g, w, h, m, x, y, z, 0, ry); boxAt(g, w + .2, h + .2, .15, mat('board-frame', { color: '#111' }), x, y, z + (ry ? .09 : -.09)); }
    const draw = (d) => {
      const x = c.getContext('2d'); x.fillStyle = st.bg; x.fillRect(0, 0, 1024, 512);
      x.strokeStyle = st.acc; x.lineWidth = 8; x.strokeRect(10, 10, 1004, 492);
      x.font = '900 46px "Arial Black", Arial'; x.textBaseline = 'middle'; x.fillStyle = st.acc; x.textAlign = 'center'; x.fillText(d.title || 'PRO PING-PONG TOUR', 512, 64);
      const rows = [[d.names[0], d.sc[0], 190], [d.names[1], d.sc[1], 360]];
      for (const [n, s, y] of rows) { x.textAlign = 'left'; x.fillStyle = st.fg; x.font = '800 64px Arial'; x.fillText(String(n || 'Jogador').toUpperCase().slice(0, 14), 60, y, 700); x.textAlign = 'right'; x.font = '900 120px "Arial Black", Arial'; x.fillStyle = st.acc; x.fillText(String(s), 970, y); }
      t.needsUpdate = true;
    };
    draw({ names: ['JOGADOR', 'ADVERSÁRIO'], sc: [0, 0], title: 'BEM-VINDOS' });
    return draw;
  }

  // ---------------------------------------------------------------- TableSkinManager
  // Todas as mesas usam as mesmas medidas do jogo (C.TH, C.HL, C.HW, C.NET).
  const TABLES = {
    blue: { name: 'Professional Blue', sw: '#1f5fa8', top: '#1d5aa6', line: '#ffffff', edge: '#163f76', base: 'steel', leg: '#2a2f3a', net: '#20242c' },
    black: { name: 'Black Edition', sw: '#0b0b0f', original: true },
    wood: { name: 'Vintage Wood', sw: '#7b4a26', top: '#7b4a26', line: '#f3e7c9', edge: '#4e2c14', base: 'wood', leg: '#5a341a', net: '#3b2a1c', woodTop: true },
    neon: { name: 'Neon Edition', sw: '#ff2bd6', top: '#0c0d18', line: '#00e5ff', lineGlow: true, edge: '#ff2bd6', edgeGlow: true, base: 'neon', leg: '#1a1a2a', net: '#0a0a14' },
    street: { name: 'Street Table', sw: '#8d8f91', top: '#7f8285', line: '#ffffff', edge: '#5a5d60', base: 'concrete', leg: '#6b6e71', net: 'metal', concreteTop: true },
  };
  function buildTable(sk) {
    const g = new THREE.Group(); const { TH, HL, HW, NET } = C;
    let topM;
    if (sk.woodTop) { topM = new THREE.MeshStandardMaterial({ map: Tex.planks(false), roughness: .55, envMapIntensity: .6 }); topM.map.repeat.set(1, 2); }
    else if (sk.concreteTop) topM = new THREE.MeshStandardMaterial({ map: Tex.concrete(true), roughness: .9 });
    else topM = new THREE.MeshStandardMaterial({ color: lin(sk.top), roughness: .66, metalness: 0, envMapIntensity: .55 }); // mesa oficial é fosca: sem reflexo branco de nenhum ângulo
    const top = boxAt(g, HW * 2, .03, HL * 2, topM, 0, TH - .015, 0); top.castShadow = top.receiveShadow = true;
    const lm = new THREE.MeshStandardMaterial({ color: lin(sk.line), roughness: .4, emissive: lin(sk.lineGlow ? sk.line : '#000'), emissiveIntensity: sk.lineGlow ? 1.6 : 0 });
    boxAt(g, .02, .003, HL * 2, lm, -HW + .01, TH + .001, 0); boxAt(g, .02, .003, HL * 2, lm, HW - .01, TH + .001, 0);
    boxAt(g, HW * 2, .003, .02, lm, 0, TH + .001, -HL + .01); boxAt(g, HW * 2, .003, .02, lm, 0, TH + .001, HL - .01); boxAt(g, .004, .003, HL * 2, lm, 0, TH + .001, 0);
    const em = new THREE.MeshStandardMaterial({ color: lin(sk.edge), roughness: .5, emissive: lin(sk.edgeGlow ? sk.edge : '#000'), emissiveIntensity: sk.edgeGlow ? 1.8 : 0 });
    for (const z of [-1, 1]) boxAt(g, HW * 2 + .01, .03, .01, em, 0, TH - .045, z * (HL + .004));
    for (const x of [-1, 1]) boxAt(g, .01, .03, HL * 2 + .01, em, x * (HW + .004), TH - .045, 0);
    const legM = new THREE.MeshStandardMaterial({ color: lin(sk.leg), roughness: .45, metalness: sk.base === 'steel' || sk.base === 'neon' ? .6 : 0 });
    const legH = TH - .03;
    if (sk.base === 'steel') {
      for (const x of [-1, 1]) for (const z of [-1, 1]) { boxAt(g, .05, legH, .05, legM, x * (HW - .12), legH / 2, z * (HL - .35)).castShadow = true; const w = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .03, 12), mat('wheel', { color: '#111' })); w.rotation.z = Math.PI / 2; w.position.set(x * (HW - .12), .04, z * (HL - .35)); g.add(w); }
      for (const z of [-1, 1]) boxAt(g, HW * 2 - .3, .04, .04, legM, 0, .35, z * (HL - .35));
      boxAt(g, .05, .05, HL * 2 - .8, legM, 0, .42, 0);
      for (const x of [-1, 1]) boxAt(g, .04, .04, HL * 2 - .2, legM, x * (HW - .1), TH - .06, 0);
    } else if (sk.base === 'wood') {
      for (const x of [-1, 1]) for (const z of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.05, .035, legH, 12), legM); l.position.set(x * (HW - .1), legH / 2, z * (HL - .15)); l.castShadow = true; g.add(l); for (const yy of [.2, .55]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.05, .012, 6, 16), legM); r.rotation.x = Math.PI / 2; r.position.set(x * (HW - .1), yy, z * (HL - .15)); g.add(r); } }
      for (const z of [-1, 1]) boxAt(g, HW * 2 - .2, .1, .04, legM, 0, TH - .09, z * (HL - .15));
      for (const x of [-1, 1]) boxAt(g, .04, .1, HL * 2 - .3, legM, x * (HW - .1), TH - .09, 0);
      boxAt(g, .06, .06, HL * 2 - .3, legM, 0, .2, 0);
    } else if (sk.base === 'neon') {
      const glow = mat('neon-cyan', { color: '#00e5ff', emissive: '#00e5ff', emissiveIntensity: 2.2 });
      for (const z of [-1, 1]) for (const d of [-1, 1]) { const l = boxAt(g, .05, legH * 1.25, .05, legM, 0, legH / 2, z * .7); l.rotation.z = d * .9; l.scale.y = Math.hypot(HW * 1.4, legH); const s = boxAt(g, .015, 1, .015, glow, 0, legH / 2, z * .7 + .03); s.rotation.z = d * .9; s.scale.y = Math.hypot(HW * 1.4, legH) * .95; }
      boxAt(g, .06, .06, 1.5, legM, 0, legH / 2, 0);
      boxAt(g, .9, .02, 2, mat('neon-mag', { color: '#ff2bd6', emissive: '#ff2bd6', emissiveIntensity: 2.2 }), 0, .01, 0);
    } else if (sk.base === 'concrete') {
      for (const z of [-1, 1]) boxAt(g, HW * 2 - .4, legH, .22, topM, 0, legH / 2, z * .75).castShadow = true;
    }
    // rede
    const netM = sk.net === 'metal'
      ? new THREE.MeshStandardMaterial({ map: Tex.make(256, 32, (c) => { c.fillStyle = '#9aa0a6'; c.fillRect(0, 0, 256, 32); c.fillStyle = '#6d7276'; for (let x = 6; x < 256; x += 14) for (let y = 6; y < 32; y += 10) c.fillRect(x, y, 6, 5); }), metalness: .7, roughness: .4, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ map: Tex.make(256, 32, (c) => { c.strokeStyle = sk.net; c.lineWidth = 1; for (let x = 0; x < 256; x += 5) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 32); c.stroke(); } for (let y = 0; y < 32; y += 5) { c.beginPath(); c.moveTo(0, y); c.lineTo(256, y); c.stroke(); } }), transparent: true, side: THREE.DoubleSide, depthWrite: false });
    plane(g, 1.83, NET, netM, 0, TH + NET / 2, 0);
    boxAt(g, 1.83, .016, .008, new THREE.MeshStandardMaterial({ color: lin(sk.lineGlow ? sk.line : '#f5f5f5'), emissive: lin(sk.lineGlow ? sk.line : '#000'), emissiveIntensity: sk.lineGlow ? 1.5 : 0 }), 0, TH + NET, 0);
    // postes da rede presos na lateral da mesa: braço até a borda e grampo que abraça o tampo (a rede não fica "voando")
    const postM = new THREE.MeshStandardMaterial({ color: lin(sk.net === 'metal' ? '#6d7276' : '#1a1d23'), roughness: .45, metalness: .5 });
    for (const x of [-1, 1]) {
      boxAt(g, .022, NET + .02, .022, postM, x * .915, TH + (NET + .02) / 2, 0).castShadow = true;           // poste
      boxAt(g, .915 - HW + .02, .03, .04, postM, x * (HW + (.915 - HW) / 2), TH + .015, 0).castShadow = true; // braço até a mesa
      boxAt(g, .03, .07, .05, postM, x * (HW + .012), TH - .02, 0);                                          // grampo na lateral
      boxAt(g, .09, .012, .05, postM, x * (HW - .03), TH - .036, 0);                                         // garra por baixo do tampo
      boxAt(g, .035, .025, .045, postM, x * .915, TH + NET + .01, 0);                                         // tampa do poste
    }
    // sombra de contato da rede no tampo
    { const cs = new THREE.Mesh(new THREE.PlaneGeometry(1.53, .05), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .28, depthWrite: false }));
      cs.rotation.x = -Math.PI / 2; cs.position.set(0, TH + .0012, 0); g.add(cs); }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.castShadow || false; } });
    return g;
  }
  const TableSkinManager = {
    cur: null, group: null,
    set(id) {
      if (!TABLES[id]) id = 'blue';
      if (this.group) { scene.remove(this.group); this.group = null; }
      const sk = TABLES[id]; this.cur = id;
      for (const o of base.table) o.visible = !!sk.original;
      if (!sk.original) { this.group = buildTable(sk); scene.add(this.group); }
    }
  };

  // ---------------------------------------------------------------- CrowdManager
  // Cada parte do corpo é um InstancedMesh: centenas de pessoas em ~5 chamadas de desenho.
  const SKIN = ['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#5c3a1e'];
  const SHIRT = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff', '#212121', '#8e24aa', '#fb8c00', '#00acc1', '#6d4c41', '#c62828', '#3949ab'];
  const PANTS = ['#263238', '#1a237e', '#3e2723', '#212121', '#455a64', '#1b5e20'];
  const CrowdManager = {
    level: 2, seats: [], people: [], meshes: null, group: null, tick: 0,
    geos: null,
    init() {
      const torso = new THREE.CylinderGeometry(.15, .18, .5, 8); torso.translate(0, .25, 0);
      const head = new THREE.SphereGeometry(.105, 10, 8);
      const arm = new THREE.BoxGeometry(.075, .46, .075); arm.translate(0, -.23, 0);
      const legs = new THREE.BoxGeometry(.3, .5, .2); legs.translate(0, .25, 0);
      const thighs = new THREE.BoxGeometry(.3, .14, .42); thighs.translate(0, .07, .18);
      const hair = new THREE.SphereGeometry(.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      const neck = new THREE.CylinderGeometry(.05, .06, .1, 6); neck.translate(0, .05, 0);
      const brim = new THREE.CylinderGeometry(.13, .13, .015, 12); brim.translate(0, 0, .07); brim.scale(1, 1, 1.1);
      const pole = new THREE.CylinderGeometry(.008, .008, .7, 4); pole.translate(0, .35, 0);
      const flag = new THREE.PlaneGeometry(.34, .22); flag.translate(.17, .58, 0);
      const flash = new THREE.PlaneGeometry(.18, .18);
      this.geos = { torso, head, arm, legs, thighs, hair, neck, brim, pole, flag, flash };
    },
    build(seats, palette) {
      if (this.group) { scene.remove(this.group); this.group.traverse((o) => { if (o.isInstancedMesh) o.dispose && o.dispose(); }); this.group = null; }
      this.people = [];
      const keep = this.level === 0 ? 0 : this.level === 1 ? .35 : 1;
      const cap = this.level === 1 ? 160 : 520;
      const H = window.PPHumans && window.PPHumans.count && window.PPHumans.count() > 0; // com a torcida humana, os bonecos sentados saem
      let list = seats.filter((s, i) => !s.human && !H && seeded(i * 3.7 + 1) < (s.sit ? .86 : 1) * keep);
      if (list.length > cap) { const step = list.length / cap; list = Array.from({ length: cap }, (_, i) => list[Math.floor(i * step)]); }
      if (!list.length) return;
      const n = list.length, G = this.geos, g = new THREE.Group();
      const mk = (geo, count, m) => { const im = new THREE.InstancedMesh(geo, m, count); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; g.add(im); return im; };
      const cm = (r) => new THREE.MeshStandardMaterial({ roughness: r || .85 });
      const M = { torso: mk(G.torso, n, cm()), head: mk(G.head, n, cm(.6)), hair: mk(G.hair, n, cm(.9)), arm: mk(G.arm, n * 2, cm()), legs: mk(G.legs, n, cm()),
        thighs: mk(G.thighs, n, cm()), neck: mk(G.neck, n, cm(.6)), brim: mk(G.brim, n, cm(.8)), pole: mk(G.pole, n, cm(.5)),
        flag: mk(G.flag, n, new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide })),
        flash: mk(G.flash, n, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95, depthWrite: false, blending: THREE.AdditiveBlending })) };
      const FLAGC = [['#009c3b', '#ffdf00'], ['#c8102e', '#ffffff'], ['#0033a0', '#ffffff'], ['#ff6600', '#ffffff'], ['#00843d', '#ffd100'], ['#75aadb', '#ffffff']];
      const CAPC = ['#c62828', '#1565c0', '#fdd835', '#2e7d32', '#212121', '#ffffff', '#ff6f00'];
      const pal = palette || SHIRT;
      list.forEach((s, i) => {
        const shirt = lin(pal[Math.floor(seeded(i * 5.1) * pal.length)]), skin = lin(SKIN[Math.floor(seeded(i * 2.3) * SKIN.length)]);
        const hairC = lin(['#1b1b1b', '#3b2416', '#6b4423', '#c9a15a', '#888'][Math.floor(seeded(i * 8.9) * 5)]);
        const pants = lin(PANTS[Math.floor(seeded(i * 6.7) * PANTS.length)]);
        const cap = seeded(i * 7.7) < .28, cc = lin(CAPC[Math.floor(seeded(i * 2.9) * CAPC.length)]);
        const hasFlag = seeded(i * 5.9) < .11, fc = FLAGC[Math.floor(seeded(i * 3.1) * FLAGC.length)];
        M.torso.setColorAt(i, shirt); M.head.setColorAt(i, skin); M.hair.setColorAt(i, cap ? cc : hairC); M.arm.setColorAt(i * 2, skin.clone().lerp(shirt, .35)); M.arm.setColorAt(i * 2 + 1, skin.clone().lerp(shirt, .35)); M.legs.setColorAt(i, pants);
        M.thighs.setColorAt(i, pants); M.neck.setColorAt(i, skin); M.brim.setColorAt(i, cc); M.pole.setColorAt(i, lin('#d7ccc8')); M.flag.setColorAt(i, lin(fc[seeded(i * 9.7) < .5 ? 0 : 1])); M.flash.setColorAt(i, lin('#ffffff'));
        // torcedor do lado +z ou -z (igual nos dois aparelhos: depende só do lugar)
        const fan = Math.abs(s.z) > .4 ? Math.sign(s.z) * (seeded(i * 4.4) < .75 ? 1 : -1) : (seeded(i) < .5 ? 1 : -1);
        this.people.push({ s, ph: seeded(i * 9.3) * 6.28, sc: .9 + seeded(i * 1.7) * .2, wid: .92 + seeded(i * 6.1) * .25, fan, ex: 0, mood: 0, look: 0, clap: seeded(i * 3.3) < .15, cap, hasFlag, phone: seeded(i * 4.7) < .12 });
      });
      for (const k in M) M[k].instanceColor.needsUpdate = true;
      this.meshes = M; this.group = g; scene.add(g);
      this.update(0, 0, {}, true);
    },
    update(dt, now, info, force) {
      if (!this.meshes) return;
      if (!force && (this.tick++ % 2)) return; // 30 Hz basta para a plateia
      const M = this.meshes, o = this.o || (this.o = new THREE.Object3D()), t = now * .001;
      const R = CrowdReactions, att = R.attention;
      this.people.forEach((p, i) => {
        const s = p.s; let ex = 0, mood = 0;
        if (R.t > 0) { const mine = R.side === 0 ? 1 : (p.fan === R.side ? 1 : -1); mood = mine; ex = Math.min(1, R.t / 1.2) * (mine > 0 ? 1 : .6); }
        const jump = mood > 0 ? Math.abs(Math.sin(t * 11 + p.ph)) * .16 * ex : 0;
        const bob = Math.sin(t * 1.6 + p.ph) * .012 + jump;
        const slump = mood < 0 ? .35 * ex : 0;
        const lean = att * .18 + (p.clap ? Math.sin(t * 3 + p.ph) * .03 : 0);
        // olham a bola durante a troca longa
        const lookYaw = att * Math.max(-.6, Math.min(.6, Math.atan2(-(info.bx || 0) + s.x, 1) * -.5));
        const yaw = s.yaw + lookYaw * .5;
        const hipY = s.y + (s.sit ? 0 : .78) + bob;
        // pernas (só quem está em pé)
        if (!s.sit) { o.position.set(s.x, s.y + jump * .4, s.z); o.rotation.set(0, yaw, 0); o.scale.set(p.sc, p.sc * 1.55, p.sc); }
        else { o.position.set(s.x, -50, s.z); o.scale.set(0, 0, 0); }
        o.updateMatrix(); M.legs.setMatrixAt(i, o.matrix);
        // coxas de quem está sentado
        if (s.sit) { o.position.set(s.x, s.y, s.z); o.rotation.set(0, yaw, 0); o.scale.set(p.sc * p.wid, p.sc, p.sc); } else { o.position.set(s.x, -50, s.z); o.scale.set(0, 0, 0); }
        o.updateMatrix(); M.thighs.setMatrixAt(i, o.matrix);
        o.position.set(s.x, hipY, s.z); o.rotation.set(lean + slump, yaw, 0, 'YXZ'); o.scale.set(p.sc * p.wid * 1.12, p.sc, p.sc * .78); o.updateMatrix(); M.torso.setMatrixAt(i, o.matrix);
        { const np = new THREE.Vector3(0, .5 * p.sc, 0).applyEuler(o.rotation).add(o.position); o.position.copy(np); o.scale.setScalar(p.sc); o.updateMatrix(); M.neck.setMatrixAt(i, o.matrix); o.position.set(s.x, hipY, s.z); }
        // cabeça
        const hp = new THREE.Vector3(0, .62 * p.sc, 0).applyEuler(o.rotation).add(o.position);
        o.position.copy(hp); o.rotation.set(lean + slump * 1.6, yaw + lookYaw, 0, 'YXZ'); o.updateMatrix(); M.head.setMatrixAt(i, o.matrix);
        o.position.y += .02; o.updateMatrix(); M.hair.setMatrixAt(i, o.matrix);
        if (p.cap) { o.position.y += .005; o.updateMatrix(); } else { o.scale.set(0, 0, 0); o.updateMatrix(); o.scale.setScalar(p.sc); }
        M.brim.setMatrixAt(i, o.matrix);
        // bandeira: sobe e balança quando o time dele marca ou na vitória
        const wave = p.hasFlag ? (mood > 0 ? ex : .25 + att * .3) : 0;
        if (p.hasFlag) {
          const fp = new THREE.Vector3(.22 * p.sc, .55 * p.sc, .15).applyEuler(new THREE.Euler(0, yaw, 0)).add(new THREE.Vector3(s.x, hipY, s.z));
          o.position.copy(fp); o.rotation.set(Math.sin(t * 6 + p.ph) * .35 * wave - .1, yaw + Math.PI / 2, Math.sin(t * 4 + p.ph) * .2 * wave, 'YXZ'); o.scale.setScalar(p.sc * (.7 + wave * .45)); o.updateMatrix();
        } else { o.position.set(0, -50, 0); o.scale.set(0, 0, 0); o.updateMatrix(); }
        M.pole.setMatrixAt(i, o.matrix); M.flag.setMatrixAt(i, o.matrix);
        // flashes de celular nos pontos
        const fl = p.phone && R.t > 0 && Math.sin(t * 17 + p.ph * 9) > .93;
        if (fl) { o.position.copy(hp).add(new THREE.Vector3(Math.sin(yaw) * .25, .1, Math.cos(yaw) * .25)); o.rotation.set(0, yaw, 0); o.scale.setScalar(1); } else { o.position.set(0, -50, 0); o.scale.set(0, 0, 0); }
        o.updateMatrix(); M.flash.setMatrixAt(i, o.matrix); o.scale.setScalar(p.sc);
        // braços: para cima na comemoração, batendo palma às vezes
        const up = mood > 0 ? 2.6 * ex + Math.sin(t * 14 + p.ph) * .25 * ex : (p.clap || att > .5 ? .9 + Math.sin(t * 9 + p.ph) * .25 : .15);
        for (const side of [-1, 1]) {
          const sh = new THREE.Vector3(side * .19 * p.sc, .47 * p.sc, 0).applyEuler(new THREE.Euler(lean + slump, yaw, 0, 'YXZ')).add(new THREE.Vector3(s.x, hipY, s.z));
          o.position.copy(sh); o.rotation.set(-up, yaw, side * (mood > 0 ? .35 * ex : .08), 'YXZ'); o.updateMatrix(); M.arm.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), o.matrix);
        }
      });
      for (const k in M) M[k].instanceMatrix.needsUpdate = true;
    }
  };

  // ---------------------------------------------------------------- CrowdReactions
  const CrowdReactions = {
    t: 0, side: 0, attention: 0, attT: 0,
    event(type, info) {
      info = info || {};
      if (type === 'point') { this.t = 2.4; this.side = info.w; this.attT = 0; }
      else if (type === 'victory') { this.t = 5; this.side = 0; this.attT = 0; }
      else if (type === 'rally') { this.attT = 3; }
      else if (type === 'serve') { this.attT = 0; }
    },
    update(dt) {
      this.t = Math.max(0, this.t - dt); this.attT = Math.max(0, this.attT - dt);
      const tgt = this.attT > 0 && this.t <= 0 ? 1 : 0;
      this.attention += (tgt - this.attention) * Math.min(1, dt * 3);
    }
  };

  // ---------------------------------------------------------------- ArenaManager
  const ArenaManager = {
    cur: null, group: null, data: null,
    set(id) {
      if (!ARENAS[id]) id = 'professional';
      if (this.group) { scene.remove(this.group); dispose(this.group); this.group = null; }
      for (const o of base.env) o.visible = false;
      const g = new THREE.Group(); const d = ARENAS[id].build(g);
      g.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) { o.matrixAutoUpdate = false; o.updateMatrix(); } });
      scene.add(g); this.group = g; this.data = d; this.cur = id;
      const e = d.env;
      scene.background = lin(e.bg); scene.fog.color = lin(e.bg); scene.fog.near = e.fog[0]; scene.fog.far = e.fog[1];
      base.hemi.color = lin(e.hemi[0]); base.hemi.groundColor = lin(e.hemi[1]); base.hemi.intensity = e.hemi[2];
      base.sun.intensity = e.sun; base.spot.color = lin(e.spot[0]); base.spot.intensity = e.spot[1];
      renderer.toneMappingExposure = e.exp || .92;
      if (window.PPHumans) window.PPHumans.build(d.seats, CrowdManager.level);
      CrowdManager.build(d.seats, d.palette);
      if (d.board && NS._last) d.board(NS._last);
    },
    update(dt) { const d = this.data; if (d && d.screens) for (const t of d.screens) t.offset.x = (t.offset.x + dt * .05) % 1; }
  };
  function dispose(g) { g.traverse((o) => { if (o.geometry && o.geometry !== GEO.box) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { if (Object.values(MAT).includes(m)) return; if (m.map) m.map.dispose(); m.dispose(); }); } }); }

  // ---------------------------------------------------------------- EnvironmentSelector
  const EnvironmentSelector = {
    get(k, d) { try { return localStorage.getItem('pp-' + k) || d; } catch (e) { return d; } },
    put(k, v) { try { localStorage.setItem('pp-' + k, v); } catch (e) {} },
  };

  // ---------------------------------------------------------------- API usada pelo jogo
  NS.ARENAS = ARENAS; NS.TABLES = TABLES;
  NS.init = function (ctx) {
    THREE = ctx.THREE; scene = ctx.scene; renderer = ctx.renderer;
    C = { TH: ctx.TH, HL: ctx.HL, HW: ctx.HW, NET: ctx.NET };
    base = { env: ctx.baseEnv, table: ctx.baseTable, hemi: ctx.hemi, sun: ctx.sun, spot: ctx.spot };
    CrowdManager.init();
    if (window.PPHumans) window.PPHumans.init({ THREE, scene, onSwap: () => { if (ArenaManager.data) CrowdManager.build(ArenaManager.data.seats, ArenaManager.data.palette); } });
    CrowdManager.level = +EnvironmentSelector.get('crowd', '2');
    ArenaManager.set(EnvironmentSelector.get('arena', 'professional'));
    TableSkinManager.set(EnvironmentSelector.get('table', 'blue'));
  };
  NS.arena = () => ArenaManager.cur; NS.table = () => TableSkinManager.cur; NS.crowd = () => CrowdManager.level;
  NS.setArena = (id) => { ArenaManager.set(id); EnvironmentSelector.put('arena', ArenaManager.cur); };
  NS.setTable = (id) => { TableSkinManager.set(id); EnvironmentSelector.put('table', TableSkinManager.cur); };
  NS.setCrowd = (lv) => { CrowdManager.level = lv; EnvironmentSelector.put('crowd', String(lv)); if (ArenaManager.data) { if (window.PPHumans) window.PPHumans.build(ArenaManager.data.seats, lv); CrowdManager.build(ArenaManager.data.seats, ArenaManager.data.palette); } };
  NS.update = (dt, now, info) => { CrowdReactions.update(dt); ArenaManager.update(dt); CrowdManager.update(dt, now, info || {}); if (window.PPHumans) window.PPHumans.update(dt, now, info || {}); };
  NS.event = (type, info) => { CrowdReactions.event(type, info); if (window.PPHumans) window.PPHumans.event(type, info); };
  NS.score = (d) => { NS._last = d; if (window.PPHumans && d) window.PPHumans.score(d.sc); if (ArenaManager.data && ArenaManager.data.board) ArenaManager.data.board(d); };
})();
