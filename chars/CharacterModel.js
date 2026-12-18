// CharacterModel: cria uma cópia independente do personagem (esqueleto e materiais próprios),
// ajusta a altura e prende nome, número e bandeiras nos ossos certos.
(function () {
  const NS = (window.PPChars = window.PPChars || {});
  const V = new THREE.Vector3();

  function findBones(root) {
    const bones = {};
    root.traverse((o) => { if (o.isBone) bones[NS.normName(o.name)] = o; });
    return bones;
  }

  function attachPlate(bone, spec, texture) {
    if (!bone || !spec) return null;
    const mat = new THREE.MeshStandardMaterial({ map: texture, transparent: true, alphaTest: 0.05, roughness: 0.6,
      polygonOffset: true, polygonOffsetFactor: -2, depthWrite: true });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    plate.name = 'plate';
    if (spec.bg) {
      // Fundo opaco com a cor da camisa: cobre letras que já vêm pintadas na textura do modelo.
      const bg = new THREE.Mesh(new THREE.PlaneGeometry(spec.bgSize ? spec.bgSize[0] : 0.9, spec.bgSize ? spec.bgSize[1] : 0.95),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.bg).convertSRGBToLinear(), roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1 }));
      bg.position.z = -0.004; bg.name = 'plate-bg'; plate.add(bg);
    }
    bone.add(plate);
    // Compensa a escala do osso (modelos do Mixamo vêm em centímetros).
    bone.updateWorldMatrix(true, false);
    const s = bone.getWorldScale(V.set(1, 1, 1));
    const sx = s.x || 1, sy = s.y || 1, sz = s.z || 1;
    plate.position.set(spec.pos[0] / sx, spec.pos[1] / sy, spec.pos[2] / sz);
    const r = spec.rot || [0, 0, 0];
    plate.rotation.set(r[0] * Math.PI / 180, r[1] * Math.PI / 180, r[2] * Math.PI / 180);
    plate.scale.set(spec.size[0] / sx, spec.size[1] / sy, 1 / sz);
    if (spec.space === 'model') {
      // Posição e giro medidos no corpo (frente = +Z), não no osso: serve para esqueletos com eixos diferentes.
      const bw = new THREE.Vector3(), bq = new THREE.Quaternion();
      // Mede em relação à raiz do modelo (o boneco já pode estar virado para a mesa).
      let top = bone; while (top.parent) top = top.parent;
      top.updateMatrixWorld(true);
      bone.getWorldPosition(bw); bone.getWorldQuaternion(bq);
      const rq = top.getWorldQuaternion(new THREE.Quaternion());
      const want = bw.clone().add(new THREE.Vector3(spec.pos[0], spec.pos[1], spec.pos[2]).applyQuaternion(rq));
      const qdRoot = rq.clone();
      plate.position.copy(bone.worldToLocal(want));
      const qd = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * Math.PI / 180, r[1] * Math.PI / 180, r[2] * Math.PI / 180));
      plate.quaternion.copy(bq.invert().multiply(qdRoot).multiply(qd));
      const ws = bone.getWorldScale(new THREE.Vector3());
      plate.scale.set(spec.size[0] / ws.x, spec.size[1] / ws.y, 1 / ws.z);
    }
    return plate;
  }

  NS.Model = {
    // Carrega (com cache) e mede o modelo uma única vez.
    async prepare(key) {
      const man = await NS.Assets.manifest();
      const def = man.models[key || man.default];
      if (!def) throw new Error('Modelo não encontrado no characters.json: ' + key);
      // no artifact o modelo vem de /_blob/; fora dele (GitHub, servidor local) usa o arquivo em assets/
      let gltf;
      try { gltf = await NS.Assets.loadGLB(def.url); }
      catch (e) { if (!def.local) throw e; gltf = await NS.Assets.loadGLB(def.local); }
      if (!THREE.SkeletonUtils) throw new Error('SkeletonUtils indisponível');
      gltf.scene.updateMatrixWorld(true);
      // Mede pelos ossos: a caixa da malha com esqueleto não é confiável no r128.
      let lo = Infinity, hi = -Infinity;
      gltf.scene.traverse((o) => { if (o.isBone) { o.getWorldPosition(V); lo = Math.min(lo, V.y); hi = Math.max(hi, V.y); } });
      if (!isFinite(lo)) { const box = new THREE.Box3().setFromObject(gltf.scene); lo = box.min.y; hi = box.max.y; }
      const h = hi - lo;
      if (!(h > 0)) throw new Error('Modelo sem altura válida');
      return { key: key || man.default, def, gltf, scale: (def.height || 1.75) / h, minY: lo };
    },

    create(prep, uniform, playerName) {
      const wrap = new THREE.Group();
      const root = THREE.SkeletonUtils.clone(prep.gltf.scene);
      root.scale.multiplyScalar(prep.scale);
      root.position.y = -prep.minY * prep.scale;
      wrap.add(root);
      const owned = [];
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
        o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => owned.push(m));
      });
      NS.Uniforms.apply(root, uniform, prep.def.materials);

      const all = findBones(root);
      const bones = {};
      for (const [k, v] of Object.entries(prep.def.bones || {})) bones[k] = all[NS.normName(v)] || null;

      wrap.updateMatrixWorld(true);
      const tex = NS.Uniforms.textures(uniform, playerName);
      const at = prep.def.attach || {};
      const plates = [];
      const add = (spec, t) => { if (!spec) return; const p = attachPlate(all[NS.normName(spec.bone)], spec, t); if (p) { plates.push(p); owned.push(p.material); } };
      add(at.back, tex.back);
      add(at.chest, tex.flag);
      add(at.sleeve, tex.flag);

      return {
        wrap, root, bones, uniform, plates,
        dispose() {
          owned.forEach((m) => { if (m.map && m.map.isCanvasTexture) m.map.dispose(); m.dispose(); });
          plates.forEach((p) => p.geometry.dispose());
        }
      };
    }
  };
})();
