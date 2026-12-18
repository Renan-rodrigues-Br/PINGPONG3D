// CharacterSystem: porta de entrada usada pelo jogo. Carrega todos os modelos do characters.json
// e escolhe o modelo pelo país do jogador ("countries"); sem modelo do país, usa o padrão.
// Se o padrão falhar, status vira 'failed' e o jogo continua com os bonecos antigos.
(function () {
  const NS = (window.PPChars = window.PPChars || {});
  const preps = {};
  let def = null;
  NS.System = {
    status: 'idle', error: null,
    async init(modelKey) {
      if (this.status === 'ready') return true;
      this.status = 'loading';
      try {
        if (!window.THREE || !THREE.GLTFLoader || !THREE.SkeletonUtils) throw new Error('Bibliotecas 3D extras não carregaram');
        await NS.Uniforms.load();
        const man = await NS.Assets.manifest();
        def = modelKey || man.default;
        const p = await NS.Model.prepare(def);
        await NS.Animations.collect(p); preps[def] = p;
        // os outros modelos carregam sem travar o jogo; se falharem, o país usa o padrão
        for (const k of Object.keys(man.models)) if (k !== def) {
          NS.Model.prepare(k).then(async (q) => { await NS.Animations.collect(q); preps[k] = q; console.info('[personagens] modelo extra pronto:', q.def.label); if (NS.onExtra) NS.onExtra(k); })
            .catch((e) => console.warn('[personagens] modelo extra falhou:', k, e && e.message));
        }
        this.status = 'ready';
        console.info('[personagens] modelo pronto:', p.def.label, 'clipes:', Object.keys(p.clips));
        return true;
      } catch (e) {
        this.status = 'failed'; this.error = e && e.message || String(e);
        console.warn('[personagens] usando bonecos antigos:', this.error);
        return false;
      }
    },
    modelFor(code) {
      for (const [k, p] of Object.entries(preps)) if ((p.def.countries || []).includes(code)) return k;
      return def;
    },
    create(opts) {
      if (this.status !== 'ready') throw new Error('Sistema de personagens não está pronto');
      return NS.Controller.create(preps[this.modelFor(opts.code)] || preps[def], opts);
    }
  };
})();
