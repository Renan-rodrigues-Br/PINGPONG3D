// CharacterAnimations: junta os clipes (do GLB principal e de arquivos extras do Mixamo),
// cria um AnimationMixer por personagem e liga eventos da partida a animações.
(function () {
  const NS = (window.PPChars = window.PPChars || {});
  const ONE_SHOT = ['serve', 'forehand', 'backhand', 'celebrate', 'victory', 'defeat'];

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
        if (ONE_SHOT.includes(evt)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
        act[evt] = a;
      }
      if (act.idle) { act.idle.play(); act.idle.setEffectiveWeight(1); }
      if (act.move) { act.move.play(); act.move.setEffectiveWeight(0); }
      let oneShot = null, oneShotT = 0, moveW = 0;

      return {
        has: (evt) => !!act[evt],
        // velocidade lateral em m/s -> mistura parado/andando
        setMove(speed) {
          const target = Math.min(1, speed / 1.6);
          moveW += (target - moveW) * 0.2;
        },
        trigger(evt) {
          const a = act[evt];
          if (!a) return false;
          if (oneShot && oneShot !== a) oneShot.fadeOut(0.12);
          a.reset(); a.setEffectiveWeight(1); a.fadeIn(0.1); a.play();
          oneShot = a; oneShotT = a.getClip().duration;
          return true;
        },
        update(dt) {
          const base = oneShot ? 0.15 : 1;
          if (act.idle) act.idle.setEffectiveWeight(base * (act.move ? 1 - moveW : 1));
          if (act.move) { act.move.setEffectiveWeight(base * moveW); act.move.timeScale = 0.6 + moveW * 0.8; }
          if (oneShot) { oneShotT -= dt; if (oneShotT <= 0) { oneShot.fadeOut(0.2); oneShot = null; } }
          mixer.update(dt);
        },
        stop() { mixer.stopAllAction(); mixer.uncacheRoot(inst.root); }
      };
    }
  };
})();
