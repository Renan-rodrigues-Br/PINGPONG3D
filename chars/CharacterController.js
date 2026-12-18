// CharacterController: liga o personagem à partida. Segue a raquete, mistura animações
// e, por cima da animação, faz a postura de jogo: agachado, pernas abertas (IK de duas partes),
// tronco inclinado, giro do tronco na raquetada e braço livre na frente.
(function () {
  const NS = (window.PPChars = window.PPChars || {});
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), T = new THREE.Vector3();
  const Q = new THREE.Quaternion(), QW = new THREE.Quaternion(), QP = new THREE.Quaternion(), Q0 = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0), FW = new THREE.Vector3(), RT = new THREE.Vector3();
  const HP = new THREE.Vector3(), DIR = new THREE.Vector3(), PO = new THREE.Vector3(), KN = new THREE.Vector3(), FT = new THREE.Vector3(), TG = new THREE.Vector3(), V2 = new THREE.Vector3();

  // Gira o osso para que o filho aponte para o alvo (em espaço do mundo), com peso.
  function aim(bone, child, target, w) {
    if (!bone || !child || !bone.parent) return;
    bone.getWorldPosition(A); child.getWorldPosition(B);
    const cur = B.sub(A).normalize(), want = C.copy(target).sub(A).normalize();
    if (cur.lengthSq() < 1e-6 || want.lengthSq() < 1e-6) return;
    Q.setFromUnitVectors(cur, want);
    bone.getWorldQuaternion(QW);
    bone.parent.getWorldQuaternion(QP).invert();
    Q0.copy(bone.quaternion);
    bone.quaternion.copy(QP.multiply(Q.multiply(QW)));
    if (w < 1) bone.quaternion.copy(Q0.slerp(bone.quaternion, w));
    bone.updateMatrixWorld(true);
  }
  // Gira o osso em torno de um eixo do mundo.
  function rotWorld(bone, axis, ang) {
    if (!bone || !bone.parent || !ang) return;
    bone.getWorldQuaternion(QW); Q.setFromAxisAngle(axis, ang); QW.premultiply(Q);
    bone.parent.getWorldQuaternion(QP).invert(); bone.quaternion.copy(QP.multiply(QW)); bone.updateMatrixWorld(true);
  }
  // IK de duas partes (coxa e canela): joelho para frente e para fora.
  function legIK(up, low, foot, target, pole, L1, L2) {
    up.getWorldPosition(HP);
    DIR.copy(target).sub(HP); let L = DIR.length(); if (L < 1e-4) return;
    DIR.multiplyScalar(1 / L); L = Math.min(L, (L1 + L2) * 0.999);
    const a = (L1 * L1 - L2 * L2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    PO.copy(pole).addScaledVector(DIR, -pole.dot(DIR)).normalize();
    KN.copy(HP).addScaledVector(DIR, a).addScaledVector(PO, h);
    FT.copy(HP).addScaledVector(DIR, L);
    aim(up, low, KN, 1); aim(low, foot, FT, 1);
  }
  const PW = new THREE.Vector3(), HT = new THREE.Vector3();
  const dist = (a, b) => a.getWorldPosition(V2).distanceTo(b.getWorldPosition(T));

  NS.Controller = {
    create(prep, opts) {
      const u = NS.Uniforms.get(opts.code, opts.fallback);
      const inst = NS.Model.create(prep, u, opts.playerName);
      const anim = NS.Animations.create(inst, prep);
      opts.scene.add(inst.wrap);
      const root = inst.wrap;
      let arm = null, armPole = null, armT = null, lastX = null, lastZ = null, swing = 0, legs = null, bob = 0, bh = 0, bhOn = false;
      // pose de descanso: volta a cada quadro (modelos sem animação não acumulam giros)
      const rest = []; inst.root.traverse((o) => { if (o.isBone) rest.push([o, o.quaternion.clone(), o.position.clone()]); });
      const PZ = (prep.def && prep.def.pose) || {};
      // modelo com animações de captura (mocap): o corpo vem da animação, o código só guia o braço da raquete
      const MOCAP = !!(prep.def && prep.def.mocap) && anim.has('idle');
      // mão fechada no cabo: dobra os dedos da mão direita depois da animação
      const GRIP = prep.def && prep.def.grip, fingers = [];
      if (GRIP) inst.root.traverse((o) => { if (!o.isBone) return; const n = NS.normName(o.name);
        const m = n.match(/^righthand(index|middle|ring|pinky|thumb)([123])$/); if (!m) return;
        const ang = m[1] === 'thumb' ? (GRIP.thumb || [0, 0, 0])[+m[2] - 1] : GRIP.ang * [1, 1.1, .8][+m[2] - 1] * (m[1] === 'index' ? .75 : 1);
        fingers.push([o, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().fromArray(GRIP.axis), ang * Math.PI / 180)]); });
      const FREE = ['intro', 'taunt', 'celebrate', 'victory', 'defeat'];  // gestos em que o braço é livre
      let armW = 1, footY = 0;
      // pés no chão: ossos dos pés/dedos (a sola fica uns 4 cm abaixo deles)
      const feet = []; inst.root.traverse((o) => { if (o.isBone && /^(left|right)(foot|toebase)$/.test(NS.normName(o.name))) feet.push(o); });
      const SOLE = (prep.def && prep.def.sole) || 0;
      const CROUCH = PZ.crouch ?? 0.19, STANCE = PZ.stance ?? 0.36, LEAN = PZ.lean ?? -0.55, POLE = PZ.poleOut ?? 0.55;

      return {
        root, uniform: u, paddleInHand: !!(prep.def && prep.def.paddleInHand),
        busy() { const c = anim.current && anim.current(); return !!(c && c.w > .3); },
        update(pd, side, dt) {
          // forehand x backhand: com a raquete do lado esquerdo do corpo, o corpo passa para a direita dela
          const rel = pd.x * side;
          if (!bhOn && rel < -0.14) bhOn = true; else if (bhOn && rel > 0.02) bhOn = false;
          bh += ((bhOn ? 1 : 0) - bh) * Math.min(1, dt * 7);
          const tx = pd.x - side * (0.3 * (1 - bh) - 0.2 * bh), tz = side * Math.max(1.37 + .3, side * (pd.z + side * 0.5)); // o corpo nunca entra na mesa
          if (lastX === null) { root.position.set(tx, 0, tz); lastX = tx; lastZ = tz; }
          root.position.x += (tx - root.position.x) * Math.min(1, dt * 9);
          root.position.z += (tz - root.position.z) * Math.min(1, dt * 9);
          root.rotation.y = side > 0 ? Math.PI : 0;
          const sp = Math.hypot(root.position.x - lastX, root.position.z - lastZ) / Math.max(dt, 1e-4);
          lastX = root.position.x; lastZ = root.position.z;
          anim.setMove(MOCAP && anim.has('move') ? sp * .9 : 0);
          root.position.y = 0;
          for (const [bn, q, ps] of rest) { bn.quaternion.copy(q); bn.position.copy(ps); }
          anim.update(dt);
          for (const [b, q] of fingers) b.quaternion.multiply(q);
          if (MOCAP && SOLE && feet.length) {
            root.updateMatrixWorld(true); let lo = 1e9; for (const f of feet) lo = Math.min(lo, f.getWorldPosition(T).y);
            const jump = anim.current && anim.current(); const air = jump && jump.evt === 'celebrate' && jump.w > .3;
            let want = SOLE - (lo - root.position.y); if (air) want = Math.max(0, want);
            footY += (want - footY) * Math.min(1, dt * 14); root.position.y = footY;
          }
          root.updateMatrixWorld(true);
          const b = inst.bones;
          FW.set(0, 0, side > 0 ? -1 : 1); RT.crossVectors(FW, UP).normalize();
          // medidas das pernas (uma vez, de pé)
          if (!legs && b.leftUpLeg && b.leftLeg && b.leftFoot && b.rightUpLeg && b.rightLeg && b.rightFoot) {
            legs = { L1: dist(b.leftUpLeg, b.leftLeg), L2: dist(b.leftLeg, b.leftFoot), ank: b.leftFoot.getWorldPosition(T).y - root.position.y };
          }
          // postura de jogo: abaixa o corpo e planta os pés afastados no chão
          bob += dt * (2 + sp * 3);
          const crouch = CROUCH + Math.sin(bob) * 0.008 + Math.min(0.04, sp * 0.02);
          if (legs && !MOCAP) {
            root.position.y = -crouch; root.updateMatrixWorld(true);
            const step = Math.sin(bob * 2) * Math.min(0.05, sp * 0.03);
            for (const [up, low, ft, s] of [[b.leftUpLeg, b.leftLeg, b.leftFoot, -1], [b.rightUpLeg, b.rightLeg, b.rightFoot, 1]]) {
              TG.set(root.position.x, legs.ank + Math.max(0, s * step) * 0.6, root.position.z)
                .addScaledVector(RT, s * STANCE).addScaledVector(FW, (s < 0 ? 0.07 : -0.05) + s * step);
              PO.copy(FW).addScaledVector(RT, s * POLE); PO.y += 0.1;
              legIK(up, low, ft, TG, PO.clone(), legs.L1, legs.L2);
            }
          }
          // tronco inclinado para frente e giro na raquetada
          const sw = Math.max(swing, pd.sw || 0);
          // inclinação e giro repartidos entre as vértebras: a cintura não afina
          const tw = (side > 0 ? 1 : -1) * ((0.08 - sw * 0.7) * (1 - bh) + (-0.38 + sw * 0.8) * bh);
          if (MOCAP) { /* tronco vem da animação */ }
          else if (b.spineMid) {
            rotWorld(b.spine0, RT, LEAN * 0.6); rotWorld(b.spineMid, RT, LEAN * 0.4);
            rotWorld(b.spine0, UP, tw * 0.25); rotWorld(b.spineMid, UP, tw * 0.35); rotWorld(b.spine, UP, tw * 0.4);
          } else {
            rotWorld(b.spine0 || b.spine, RT, LEAN);
            rotWorld(b.spine, UP, tw);
          }
          // braço livre na frente do corpo
          if (!MOCAP && b.leftArm && b.leftForeArm && b.leftHand) {
            b.leftArm.getWorldPosition(T);
            TG.copy(T).addScaledVector(FW, 0.22).addScaledVector(RT, 0.08 - bh * 0.12).add(V2.set(0, -0.22, 0));
            aim(b.leftArm, b.leftForeArm, TG, 0.85);
            TG.addScaledVector(FW, 0.2).addScaledVector(RT, 0.1).add(V2.set(0, 0.06, 0));
            aim(b.leftForeArm, b.leftHand, TG, 0.85);
          }
          // braço da raquete segue a raquete
          if (b.rightArm && b.rightForeArm && b.rightHand) {
            swing = Math.max(0, swing - dt * 4);
            if (!arm) arm = { L1: dist(b.rightArm, b.rightForeArm), L2: dist(b.rightForeArm, b.rightHand) };
            const cur = anim.current && anim.current();
            const free = cur && FREE.includes(cur.evt) ? cur.w : 0;
            // durante o golpe o braço segue mais a animação (o balanço aparece); fora dele, vai até a raquete
            const stroke = cur && ['forehand', 'backhand', 'smash', 'serve'].includes(cur.evt) ? cur.w : 0;
            armW += ((1 - free) * (1 - stroke * .6) - armW) * Math.min(1, dt * 10);
            // punho no cabo da raquete (o jogo informa o ponto); senão, logo abaixo do centro dela
            if (pd.grip) T.copy(pd.grip); else T.set(pd.x, pd.y - 0.17, pd.z);
            if (MOCAP) T.y = Math.max(T.y + .12, 1.0);
            // cotovelo para baixo e para fora do corpo
            // cotovelo para trás, um pouco para fora e para baixo: essa direção quase nunca fica alinhada
            // com o braço, então o cotovelo não fica pulando de um lado para o outro (era o tremor)
            PW.copy(FW).multiplyScalar(-1).addScaledVector(RT, 0.35).add(V2.set(0, -0.45, 0)).normalize();
            if (!armPole) armPole = PW.clone(); else armPole.lerp(PW, Math.min(1, dt * 10)).normalize();
            HT.copy(T); if (!armT) armT = HT.clone(); else armT.lerp(HT, Math.min(1, dt * 30));
            if (armW > .02) {
              const q1 = b.rightArm.quaternion.clone(), q2 = b.rightForeArm.quaternion.clone();
              legIK(b.rightArm, b.rightForeArm, b.rightHand, armT, armPole, arm.L1, arm.L2);
              if (armW < .98) { b.rightArm.quaternion.slerpQuaternions(q1, b.rightArm.quaternion.clone(), armW); b.rightForeArm.quaternion.slerpQuaternions(q2, b.rightForeArm.quaternion.clone(), armW); }
            }
          }
          if (window.__ppdbg && side > 0 && b.hips) { b.hips.getWorldQuaternion(QW); const e = new THREE.Euler().setFromQuaternion(QW, 'YXZ'); window.__ppdbg.push([+dt.toFixed(3), +root.position.x.toFixed(3), +e.y.toFixed(3), +e.x.toFixed(3), +b.hips.getWorldPosition(T).y.toFixed(3), +bh.toFixed(2)]); }
          // cabeça acompanha a bola (se o jogo informar)
          if (b.head && opts.ball) { b.head.getWorldPosition(T); C.copy(opts.ball.position); rotWorld(b.head, RT, 0); }
        },
        // Eventos da partida: 'serve', 'hit' (vira forehand/backhand), 'celebrate', 'victory', 'defeat'.
        event(name, info) {
          if (name === 'hit') {
            const bx = info && typeof info.bx === 'number' ? info.bx : root.position.x;
            const side = root.rotation.y > 1 ? 1 : -1;
            name = (bx - root.position.x) * side >= 0 ? 'forehand' : 'backhand';
            if (info && info.k === 2 && anim.has('smash')) name = 'smash';
            swing = 1;
          }
          if (name === 'celebrate' && anim.has('taunt') && Math.random() < .35) name = 'taunt';
          if (name === 'victory' && !anim.has('victory') && anim.has('celebrate')) name = 'celebrate';
          return anim.trigger(name, info && info.lead);
        },
        dispose() { anim.stop(); opts.scene.remove(root); inst.dispose(); }
      };
    }
  };
})();
