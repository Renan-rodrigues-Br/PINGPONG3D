// =====================================================================
// CrowdAudioManager — som da torcida (Ping-pong 3D)
// Só áudio: não mexe em física, placar, regras, controles, IA nem online.
// Tenta carregar assets/audio/<nome>.mp3|.ogg; se o arquivo não existir,
// sintetiza o som na hora (ruído filtrado = murmúrio, aplauso, "uhhh", grito),
// então a torcida já funciona antes dos arquivos chegarem.
// =====================================================================
(function () {
  'use strict';
  const NAMES = ['crowd_ambient', 'crowd_applause', 'crowd_cheer', 'crowd_roar', 'crowd_tension', 'crowd_surprise', 'crowd_victory'];
  const LS = (k, d) => { try { const v = localStorage.getItem('pp-' + k); return v == null ? d : v; } catch (e) { return d; } };
  const SV = (k, v) => { try { localStorage.setItem('pp-' + k, String(v)); } catch (e) {} };

  const CA = {
    ctx: null, master: null, crowdBus: null, buffers: {}, ready: false, unlocked: false,
    enabled: LS('snd-on', '1') === '1', crowdVol: +LS('snd-crowd', '0.8'), fxVol: +LS('snd-fx', '0.9'),
    amb: null, ambGain: null, ambBase: .16, ambBoost: 0, last: '', lastAt: {}, active: 0, seen: new Set(), token: 0,

    // ------------------------------------------------ início (após 1ª interação)
    unlock() {
      if (this.unlocked) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.unlocked = true;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.crowdBus = this.ctx.createGain(); this.crowdBus.connect(this.master);
      this.applyVolumes();
      this.preload();
    },
    async preload() {
      const tasks = NAMES.map(async (n) => {
        for (const ext of ['mp3']) {
          try {
            const r = await fetch(`assets/audio/${n}.${ext}`, { cache: 'force-cache' });
            if (!r.ok) continue;
            const b = await this.ctx.decodeAudioData(await r.arrayBuffer());
            this.buffers[n] = b; return;
          } catch (e) { /* tenta o próximo */ }
        }
        try { this.buffers[n] = await Synth[n](this.ctx.sampleRate); } catch (e) { console.warn('[torcida] sem som', n, e); }
      });
      await Promise.all(tasks);
      this.ready = true;
      if (this.wantAmbient) this.playAmbient();
    },

    // ------------------------------------------------ volume
    applyVolumes() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this.enabled ? 1 : 0, t, .08);
      this.crowdBus.gain.setTargetAtTime(this.crowdVol, t, .08);
    },
    setCrowdVolume(v) { this.crowdVol = Math.max(0, Math.min(1, +v)); SV('snd-crowd', this.crowdVol); this.applyVolumes(); },
    setFxVolume(v) { this.fxVol = Math.max(0, Math.min(1, +v)); SV('snd-fx', this.fxVol); },
    setEnabled(on) { this.enabled = !!on; SV('snd-on', on ? '1' : '0'); this.applyVolumes(); },
    fx() { return this.enabled ? this.fxVol : 0; },   // usado pelos efeitos do jogo (batida, quique…)

    // ------------------------------------------------ tocar um som (com regras)
    play(name, o) {
      o = o || {};
      if (!this.ctx || !this.ready || !this.buffers[name]) return null;
      const now = this.ctx.currentTime;
      if (this.active >= 3 && !o.force) return null;                         // não empilhar demais
      if (this.lastAt[name] && now - this.lastAt[name] < (o.gap || 1.2)) return null; // nem repetir em sequência
      this.lastAt[name] = now; this.last = name;
      const src = this.ctx.createBufferSource(); src.buffer = this.buffers[name];
      src.playbackRate.value = 1 + (Math.random() - .5) * .08;             // pequena variação
      const g = this.ctx.createGain(); const vol = (o.vol || 1) * (.88 + Math.random() * .2);
      const fi = o.fadeIn || .05, dur = Math.min(o.dur || src.buffer.duration, src.buffer.duration), fo = o.fadeOut || .6;
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol, now + fi);
      g.gain.setValueAtTime(vol, now + Math.max(fi, dur - fo)); g.gain.linearRampToValueAtTime(0, now + dur);
      src.connect(g).connect(this.crowdBus); src.start(now + (o.delay || 0), 0, dur + .05);
      this.active++; src.onended = () => { this.active = Math.max(0, this.active - 1); };
      return src;
    },

    // ------------------------------------------------ API pedida
    playAmbient() {
      this.wantAmbient = true;
      if (!this.ctx || !this.ready || this.amb || !this.buffers.crowd_ambient) return;
      const src = this.ctx.createBufferSource(); src.buffer = this.buffers.crowd_ambient; src.loop = true;
      const g = this.ctx.createGain(); g.gain.value = 0; src.connect(g).connect(this.crowdBus); src.start();
      g.gain.setTargetAtTime(this.ambBase, this.ctx.currentTime, 1.2);         // fade in lento
      this.amb = src; this.ambGain = g; this.ambBoost = 0;
    },
    stopAmbient() {
      this.wantAmbient = false;
      if (!this.amb) return; const a = this.amb, g = this.ambGain, t = this.ctx.currentTime;
      g.gain.setTargetAtTime(0, t, .5); setTimeout(() => { try { a.stop(); } catch (e) {} }, 2500);
      this.amb = null; this.ambGain = null;
    },
    // troca longa: sobe o murmúrio aos poucos, sem som por rebatida
    playLongRally(hits) {
      if (!this.ambGain) return;
      const k = Math.max(0, Math.min(1, (hits - 4) / 10));
      this.ambBoost = k;
      this.ambGain.gain.setTargetAtTime(this.ambBase * (1 + k * 2.6), this.ctx.currentTime, .8);
    },
    calm() { if (this.ambGain) { this.ambBoost = 0; this.ambGain.gain.setTargetAtTime(this.ambBase, this.ctx.currentTime, 1.5); } },
    playPoint(big) { return big ? this.play('crowd_cheer', { vol: .85, dur: 3.2 }) : this.play('crowd_applause', { vol: .7, dur: 2.4 }); },
    playTension(level) { return this.play('crowd_tension', { vol: level > 1 ? 1 : .7, dur: level > 1 ? 3 : 2.2, fadeIn: .4, gap: 2 }); },
    playClutchPoint() { this.play('crowd_roar', { vol: 1, dur: 3.5, force: true }); this.play('crowd_applause', { vol: .7, dur: 4, delay: .4, force: true, gap: 0 }); },
    playVictory() { this.play('crowd_victory', { vol: 1, dur: 11, force: true, fadeOut: 3 }); this.play('crowd_applause', { vol: .8, dur: 7, delay: .8, force: true, gap: 0, fadeOut: 2 }); },
    playDefeat() { this.play('crowd_surprise', { vol: .8, dur: 2.2, force: true }); this.play('crowd_applause', { vol: .45, dur: 4, delay: 1.2, force: true, gap: 0, fadeOut: 1.5 }); },
    stopAll() { this.stopAmbient(); if (this.crowdBus && this.ctx) { const t = this.ctx.currentTime; this.crowdBus.gain.setTargetAtTime(0, t, .15); setTimeout(() => this.applyVolumes(), 600); } this.seen.clear(); },

    // ------------------------------------------------ ligação com o placar (eventos reais)
    // sc = [lado +1, lado -1] já com o ponto somado; w = lado que marcou; mine = lado do jogador local.
    // Cada ponto tem um id único (partida + placar): a mesma confirmação chegando duas vezes não toca de novo.
    newMatch() { this.token++; this.seen.clear(); this.playAmbient(); this.calm(); },
    onScore(sc, w, mine, rally) {
      const id = this.token + ':' + sc[0] + '-' + sc[1];
      if (this.seen.has(id)) return; this.seen.add(id);
      this.calm();
      const a = sc[0], b = sc[1], hi = Math.max(a, b), lead = Math.abs(a - b);
      const over = hi >= 11 && lead >= 2;
      const prevA = w === 1 ? a - 1 : a, prevB = w === -1 ? b - 1 : b;
      const wasGamePoint = Math.max(prevA, prevB) >= 10 && Math.abs(prevA - prevB) === 1 || (Math.max(prevA, prevB) >= 10 && prevA !== prevB);
      if (over) { this.playClutchPoint(); return; }          // grito forte no ponto que fecha (vitória/derrota vem em seguida)
      if (a === b && a >= 10) { this.playTension(2); return; } // 10–10, 11–11…: tensão mais forte
      if (wasGamePoint) { this.playClutchPoint(); return; }   // salvou/virou um ponto de jogo
      if (a === 9 && b === 9) { this.playTension(1); return; } // 9–9: expectativa
      this.playPoint(rally >= 8 || (w === mine && Math.random() < .25));
    },
    // pausa antes do saque: suspense quando alguém tem ponto de jogo
    onServe(sc) {
      const a = sc[0], b = sc[1], hi = Math.max(a, b);
      if (hi >= 10 && a !== b && !(hi >= 11 && Math.abs(a - b) >= 2)) {
        const id = this.token + ':s' + a + '-' + b; if (this.seen.has(id)) return; this.seen.add(id);
        this.play('crowd_tension', { vol: .45, dur: 2, fadeIn: .8, gap: 1 });
      }
    },
    onEnd(iWon) { const id = this.token + ':end'; if (this.seen.has(id)) return; this.seen.add(id); iWon ? this.playVictory() : this.playDefeat(); this.calm(); },
  };

  // ------------------------------------------------ síntese de reserva (sem arquivo)
  function render(sr, secs, build) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OC(2, Math.ceil(sr * secs), sr); build(oc); return oc.startRendering();
  }
  function noiseBuf(oc, secs, brown) {
    const b = oc.createBuffer(2, Math.ceil(oc.sampleRate * secs), oc.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = brown ? (l + .02 * w) / 1.02 : w; d[i] = brown ? l * 3.5 : w; } }
    return b;
  }
  function noise(oc, secs, brown) { const s = oc.createBufferSource(); s.buffer = noiseBuf(oc, secs, brown); return s; }
  function bp(oc, f, q) { const n = oc.createBiquadFilter(); n.type = 'bandpass'; n.frequency.value = f; n.Q.value = q; return n; }
  // "vozes" da multidão: ruído passando por formantes de vogal, com vibrato lento
  function voices(oc, secs, f1, f2, env, vol) {
    const out = oc.createGain(); out.gain.value = 0; out.connect(oc.destination);
    env(out.gain, oc);
    for (const [f, q, v] of [[f1, 4, 1], [f2, 5, .6], [f1 * 3.2, 6, .25]]) {
      const n = noise(oc, secs, false), fl = bp(oc, f, q), g = oc.createGain(); g.gain.value = v * vol;
      const lfo = oc.createOscillator(), lg = oc.createGain(); lfo.frequency.value = 3 + Math.random() * 2; lg.gain.value = f * .04; lfo.connect(lg).connect(fl.frequency); lfo.start();
      n.connect(fl).connect(g).connect(out); n.start();
    }
    return out;
  }
  // palmas: centenas de estalos curtos com densidade controlada
  function claps(oc, secs, dens, vol, t0) {
    const sr = oc.sampleRate, b = oc.createBuffer(2, Math.ceil(sr * secs), sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c), n = Math.floor(secs * dens);
      for (let k = 0; k < n; k++) {
        const t = Math.random() * secs, env = Math.min(1, t / .25) * Math.max(0, 1 - Math.pow(t / secs, 3));
        const i0 = Math.floor(t * sr), L = Math.floor(sr * (.006 + Math.random() * .01)), a = (.25 + Math.random() * .75) * env;
        const f = 1 + Math.random() * 2;
        for (let i = 0; i < L && i0 + i < d.length; i++) d[i0 + i] += (Math.random() * 2 - 1) * a * Math.exp(-i / (L / 4)) * (i % Math.round(f) === 0 ? 1 : .6);
      }
    }
    const s = oc.createBufferSource(); s.buffer = b;
    const hp = oc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
    const g = oc.createGain(); g.gain.value = vol; s.connect(hp).connect(g).connect(oc.destination); s.start(t0 || 0);
  }
  const Synth = {
    crowd_ambient: (sr) => render(sr, 8, (oc) => {
      // murmúrio: ruído grave + vozes baixinhas; início e fim iguais para o loop não estalar
      const n = noise(oc, 8, true), f = bp(oc, 520, .7), g = oc.createGain(); g.gain.value = .55; n.connect(f).connect(g).connect(oc.destination); n.start();
      voices(oc, 8, 450, 1100, (p) => { p.setValueAtTime(.18, 0); p.linearRampToValueAtTime(.26, 3); p.linearRampToValueAtTime(.2, 6); p.linearRampToValueAtTime(.18, 8); }, .5);
      claps(oc, 8, 4, .25);
    }),
    crowd_applause: (sr) => render(sr, 3.2, (oc) => { claps(oc, 3.2, 420, .9); voices(oc, 3.2, 650, 1300, (p) => { p.setValueAtTime(0, 0); p.linearRampToValueAtTime(.18, .3); p.linearRampToValueAtTime(0, 3); }, .4); }),
    crowd_cheer: (sr) => render(sr, 3.6, (oc) => {
      voices(oc, 3.6, 760, 1250, (p) => { p.setValueAtTime(0, 0); p.linearRampToValueAtTime(.9, .35); p.linearRampToValueAtTime(.55, 1.6); p.linearRampToValueAtTime(0, 3.6); }, .9);
      claps(oc, 3.6, 520, .8, .3);
    }),
    crowd_roar: (sr) => render(sr, 4, (oc) => {
      voices(oc, 4, 620, 1050, (p) => { p.setValueAtTime(0, 0); p.linearRampToValueAtTime(1.2, .25); p.linearRampToValueAtTime(.9, 1.8); p.linearRampToValueAtTime(0, 4); }, 1.1);
      const n = noise(oc, 4, true), g = oc.createGain(); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(.9, .2); g.gain.linearRampToValueAtTime(0, 3.8); n.connect(bp(oc, 300, .6)).connect(g).connect(oc.destination); n.start();
      claps(oc, 4, 600, .9, .4);
    }),
    crowd_tension: (sr) => render(sr, 3, (oc) => {
      // "uuuuh" que cresce (vogal U: formantes graves)
      voices(oc, 3, 340, 780, (p) => { p.setValueAtTime(0, 0); p.linearRampToValueAtTime(.35, 1); p.linearRampToValueAtTime(.8, 2.4); p.linearRampToValueAtTime(0, 3); }, .9);
    }),
    crowd_surprise: (sr) => render(sr, 2.4, (oc) => {
      // "ôôô!" curto que sobe e cai
      voices(oc, 2.4, 480, 900, (p) => { p.setValueAtTime(0, 0); p.linearRampToValueAtTime(1, .18); p.linearRampToValueAtTime(.4, .9); p.linearRampToValueAtTime(0, 2.4); }, .9);
    }),
    crowd_victory: (sr) => render(sr, 6.5, (oc) => {
      voices(oc, 6.5, 720, 1200, (p) => { p.setValueAtTime(0, 0); p.linearRampToValueAtTime(1.2, .3); p.linearRampToValueAtTime(.8, 3); p.linearRampToValueAtTime(.5, 5); p.linearRampToValueAtTime(0, 6.5); }, 1.1);
      claps(oc, 6.5, 700, 1, .2);
      const n = noise(oc, 6.5, true), g = oc.createGain(); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(.8, .3); g.gain.linearRampToValueAtTime(0, 6); n.connect(bp(oc, 280, .6)).connect(g).connect(oc.destination); n.start();
    }),
  };

  window.CrowdAudioManager = CA;
  // áudio só depois do primeiro toque/tecla (regra de autoplay dos navegadores)
  const first = () => { CA.unlock(); };
  addEventListener('pointerdown', first, { capture: true });
  addEventListener('keydown', first, { capture: true });
})();
