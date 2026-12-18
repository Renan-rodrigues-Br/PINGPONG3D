// CharacterAnimations: junta os clipes (do GLB principal e de arquivos extras do Mixamo),
// cria um AnimationMixer por personagem e liga eventos da partida a animações.
(function () {
  const NS = (window.PPChars = window.PPChars || {});
  const ONE_SHOT = ['serve', 'forehand', 'backhand', 'smash', 'intro', 'taunt', 'celebrate', 'victory', 'defeat'];

  // Ajusta nomes de trilhas do Mixamo ("mixamorig:Hips.position" -> "mixamorigHips.position")
  // e tira o deslocamento horizontal do quadril, para a animação ficar no lugar.
  function cleanClip(clip) {
    clip.tracks = clip.tracks.filter((t) => {
      const i = t.name.lastIndexOf('.');
      const node = t.name.slice(0, i), prop = t.name.slice(i + 1);
      t.name = node.replace(/[:\s]/g, '') + '.' + prop;
      if (prop === 'position' && /hips$/i.test(NS.normName(node) + '') ) {
        const v = t.values; for (let k = 0; k < v.length; k += 3) { v[k] = v[0]; v[k + 2] = v[2]; }
      }
      return true;
    });
    return clip;
  }

  NS.Animations = {
    async collect(prep) {
      const clips = {};
      for (const c of prep.gltf.animations || []) clips[c.name] = cleanClip(c);
      for (const f of prep.def.animationFiles || []) {
        try {
          const g = await NS.Assets.loadGLB(f.url);
          for (const c of g.animations || []) clips[f.as || c.name] = cleanClip(c);
        } catch (e) { console.warn('[personagens] animação extra não carregou:', f.url, e.message); }
      }
      prep.clips = clips;
      return clips;
    },

    // Um controlador por personagem: estado de animação nunca é compartilhado.
    create(inst, prep) {
      const mixer = new THREE.AnimationMixer(inst.root);
      const map = prep.def.animations || {};
      const act = {};
      for (const [evt, clipName] of Object.entries(map)) {
        const clip = clipName && prep.clips && prep.clips[clipName];
        if (!clip) continue;
        const a = mixer.clipAction(clip);
        if (ONE_SHOT.includes(evt)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.timeScale = ['serve', 'forehand', 'backhand', 'smash'].includes(evt) ? (prep.def.strokeSpeed || 1) : 1; }
        else if (evt === 'idle' && prep.def.idlePingPong) a.setLoop(THREE.LoopPingPong, Infinity);
        act[evt] = a;
      }
      if (act.idle) { act.idle.play(); act.idle.setEffectiveWeight(1); }
      if (act.move) { act.move.play(); act.move.setEffectiveWeight(0); }
      const contact = prep.def.contact || {};
      let shots = [], moveW = 0;   // golpes tocando agora, cada um com seu peso

      return {
        has: (evt) => !!act[evt],
        // golpe/gesto que domina agora (e quanto), para o controlador decidir o braço
        current() { let b = null; for (const sh of shots) if (!b || sh.w > b.w) b = sh; return b ? { evt: b.evt, w: b.w } : null; },
        setMove(speed) {
          const target = Math.min(1, speed / 1.6);
          moveW += (target - moveW) * 0.2;
        },
        // lead = segundos até o contato com a bola: a animação começa no ponto certo para bater junto
        trigger(evt, lead) {
          const a = act[evt];
          if (!a) return false;
          for (const sh of shots) sh.out = true;
          shots = shots.filter((sh) => sh.a !== a);
          const ts = a.timeScale || 1, dur = a.getClip().duration;
          let t0 = 0;
          if (contact[evt] != null) t0 = Math.max(0, Math.min(dur - 0.2, contact[evt] - (lead || 0.08) * ts));
          a.reset(); a.time = t0; a.setEffectiveWeight(0); a.play();
          shots.push({ a, evt, w: 0, left: (dur - t0) / ts, out: false });
          return true;
        },
        update(dt) {
          let tot = 0;
          for (const sh of shots) {
            sh.left -= dt;
            if (sh.out || sh.left < 0.2) sh.w = Math.max(0, sh.w - dt / 0.18); else sh.w = Math.min(1, sh.w + dt / 0.08);
            tot += sh.w;
          }
          shots = shots.filter((sh) => { if (sh.w <= 0 && (sh.out || sh.left < 0.2)) { sh.a.stop(); return false; } return true; });
          const k = tot > 1 ? 1 / tot : 1;
          for (const sh of shots) sh.a.setEffectiveWeight(sh.w * k);
          const base = Math.max(0, 1 - Math.min(1, tot));
          if (act.idle) act.idle.setEffectiveWeight(base * (act.move ? 1 - moveW : 1));
          if (act.move) { act.move.setEffectiveWeight(base * moveW); act.move.timeScale = 0.6 + moveW * 0.8; }
          mixer.update(dt);
        },
        stop() { mixer.stopAllAction(); mixer.uncacheRoot(inst.root); }
      };
    }
  };
})();
