// CountryUniforms: lê data/countries.json e gera as texturas do uniforme (costas, peito, manga).
(function () {
  const NS = (window.PPChars = window.PPChars || {});
  const lin = (c) => new THREE.Color(c).convertSRGBToLinear();
  let byCode = {};

  function canvasTex(canvas) {
    const t = new THREE.CanvasTexture(canvas);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }

  // Desenha a bandeira (SVG do JSON) num canvas; a textura atualiza quando a imagem carrega.
  function flagTexture(flagBody) {
    const c = document.createElement('canvas'); c.width = 240; c.height = 160;
    const g = c.getContext('2d'); g.fillStyle = '#dddddd'; g.fillRect(0, 0, 240, 160);
    const t = canvasTex(c);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" width="240" height="160">' + (flagBody || '') + '</svg>';
    const img = new Image();
    img.onload = () => { g.drawImage(img, 0, 0, 240, 160); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 4; g.strokeRect(2, 2, 236, 156); t.needsUpdate = true; };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    return t;
  }

  // Costas: nome do jogador, número grande e nome do país.
  function backTexture(u, playerName) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const draw = (txt, y, size, maxW) => {
      g.font = '900 ' + size + 'px "Arial Black", Arial, sans-serif';
      g.lineWidth = size * 0.14; g.strokeStyle = u.secondary; g.strokeText(txt, 256, y, maxW);
      g.fillStyle = u.text; g.fillText(txt, 256, y, maxW);
    };
    const pn = String(playerName || '').toUpperCase();
    if (pn) draw(pn, 70, 64, 440);
    draw(String(u.number), 250, 230, 460);
    draw(u.backName || '', 438, 58, 440);
    return canvasTex(c);
  }

  NS.Uniforms = {
    async load() {
      const data = await NS.Assets.loadJSON('data/countries.json');
      byCode = {};
      for (const c of data.countries || []) if (c && c.code) byCode[c.code] = c;
      return byCode;
    },
    list() { return Object.values(byCode); },
    // País do JSON; se não existir, monta um uniforme a partir da cor e bandeira que o jogo já conhece.
    get(code, fallback) {
      if (byCode[code]) return byCode[code];
      const f = fallback || {};
      return { code, name: f.name || code, backName: String(f.name || code).toUpperCase(), number: 10,
        primary: f.color || '#888888', secondary: '#ffffff', text: '#ffffff', flag: f.flagBody || '' };
    },
    // Pinta os materiais do modelo (cada instância já tem materiais próprios).
    apply(root, u, slots) {
      const shirtKey = (slots && slots.shirt || '').toLowerCase();
      const trimKey = (slots && slots.trim || '').toLowerCase();
      root.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          const n = (m.name || '').toLowerCase();
          if (shirtKey && n.includes(shirtKey)) { m.color = lin(u.primary); m.roughness = 0.6; m.metalness = 0.05; }
          else if (trimKey && n.includes(trimKey)) { m.color = lin(u.secondary); m.roughness = 0.5; m.metalness = 0.1; }
        }
      });
    },
    textures(u, playerName) {
      return { back: backTexture(u, playerName), flag: flagTexture(u.flag) };
    }
  };
})();
