// CharacterAssets: carrega JSON e modelos GLB uma única vez (cache por URL).
(function () {
  const NS = (window.PPChars = window.PPChars || {});
  const cache = new Map();

  // Nome de osso sem prefixo do Mixamo e sem símbolos: "mixamorig:Spine2" -> "spine2"
  NS.normName = (s) => String(s || '').replace(/[^A-Za-z0-9]/g, '').replace(/^mixamorig\d*/i, '').toLowerCase();

  function remember(key, promise) {
    cache.set(key, promise);
    // Se falhar, tira do cache para permitir nova tentativa depois.
    promise.catch(() => { if (cache.get(key) === promise) cache.delete(key); });
    return promise;
  }

  NS.Assets = {
    loadJSON(url) {
      const key = 'json:' + url;
      if (cache.has(key)) return cache.get(key);
      return remember(key, fetch(url).then((r) => {
        if (!r.ok) throw new Error('Não foi possível ler ' + url + ' (' + r.status + ')');
        return r.json();
      }));
    },
    manifest() { return this.loadJSON('data/characters.json'); },
    loadGLB(url, timeoutMs) {
      const key = 'glb:' + url;
      if (cache.has(key)) return cache.get(key);
      const p = new Promise((resolve, reject) => {
        if (!window.THREE || !THREE.GLTFLoader) { reject(new Error('GLTFLoader indisponível')); return; }
        const timer = setTimeout(() => reject(new Error('Tempo esgotado ao carregar ' + url)), timeoutMs || 25000);
        new THREE.GLTFLoader().load(url,
          (gltf) => { clearTimeout(timer); resolve(gltf); },
          undefined,
          (err) => { clearTimeout(timer); reject(err instanceof Error ? err : new Error('Falha ao carregar ' + url)); });
      });
      return remember(key, p);
    },
    cached() { return Array.from(cache.keys()); }
  };
})();
