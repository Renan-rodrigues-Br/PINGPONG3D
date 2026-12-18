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
  const dist = (a, b) => a.getWorldPosition(V2).distanceTo(b.getWorldPosition(T));

  NS.Controller = {
    create(prep, opts) {
      const u = NS.Uniforms.get(opts.code, opts.fallback);
      const inst = NS.Model.create(prep, u, opts.playerName);
      const anim = NS.Animations.create(inst, prep);
      opts.scene.add(inst.wrap);
      const root = inst.wrap;
      let lastX = null, lastZ = null, swing = 0, legs = null, bob = 0;
      // pose de descanso: volta a cada quadro (modelos sem animação não acumulam giros)
      const rest = []; inst.root.traverse((o) => { if (o.isBone) rest.push([o, o.quaternion.clone(), o.position.clone()]); });
      const CROUCH = 0.19, STANCE = 0.36;

      return {
        root, uniform: u,
        update(pd, side, dt) {
          const tx = pd.x - side * 0.3, tz = side * Math.max(1.37 + .3, side * (pd.z + side * 0.5)); // o corpo nunca entra na mesa: só o braço se estica
          if (lastX === null) { root.position.set(tx, 0, tz); lastX = tx; lastZ = tz; }
          root.position.x += (tx - root.position.x) * Math.min(1, dt * 15);
          root.position.z += (tz - root.position.z) * Math.min(1, dt * 9);
          root.rotation.y = side > 0 ? Math.PI : 0;
          const sp = Math.hypot(root.position.x - lastX, root.position.z - lastZ) / Math.max(dt, 1e-4);
          lastX = root.position.x; lastZ = root.position.z;
          anim.setMove(0);
          root.position.y = 0;
          for (const [bn, q, ps] of rest) { bn.quaternion.copy(q); bn.position.copy(ps); }
          anim.update(dt);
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
          if (legs) {
            root.position.y = -crouch; root.updateMatrixWorld(true);
            const step = Math.sin(bob * 2) * Math.min(0.05, sp * 0.03);
            for (const [up, low, ft, s] of [[b.leftUpLeg, b.leftLeg, b.leftFoot, -1], [b.rightUpLeg, b.rightLeg, b.rightFoot, 1]]) {
              TG.set(root.position.x, legs.ank + Math.max(0, s * step) * 0.6, root.position.z)
                .addScaledVector(RT, s * STANCE).addScaledVector(FW, (s < 0 ? 0.07 : -0.05) + s * step);
              PO.copy(FW).addScaledVector(RT, s * 0.55); PO.y += 0.1;
              legIK(up, low, ft, TG, PO.clone(), legs.L1, legs.L2);
            }
          }
          // tronco inclinado para frente e giro na raquetada
          const sw = Math.max(swing, pd.sw || 0);
          rotWorld(b.spine0 || b.spine, RT, -0.55);
          rotWorld(b.spine, UP, (side > 0 ? 1 : -1) * (0.08 - sw * 0.7));
          // braço livre na frente do corpo
          if (b.leftArm && b.leftForeArm && b.leftHand) {
            b.leftArm.getWorldPosition(T);
            TG.copy(T).addScaledVector(FW, 0.22).addScaledVector(RT, 0.08).add(V2.set(0, -0.22, 0));
            aim(b.leftArm, b.leftForeArm, TG, 0.85);
            TG.addScaledVector(FW, 0.2).addScaledVector(RT, 0.1).add(V2.set(0, 0.06, 0));
            aim(b.leftForeArm, b.leftHand, TG, 0.85);
          }
          // braço da raquete segue a raquete
          if (b.rightArm && b.rightForeArm && b.rightHand) {
            swing = Math.max(0, swing - dt * 4);
            T.set(pd.x, pd.y - 0.1, pd.z);
            aim(b.rightArm, b.rightForeArm, T, 0.9);
            aim(b.rightForeArm, b.rightHand, T, 0.9);
          }
          // cabeça acompanha a bola (se o jogo informar)
          if (b.head && opts.ball) { b.head.getWorldPosition(T); C.copy(opts.ball.position); rotWorld(b.head, RT, 0); }
        },
        // Eventos da partida: 'serve', 'hit' (vira forehand/backhand), 'celebrate', 'victory', 'defeat'.
        event(name, info) {
          if (name === 'hit') {
            const bx = info && typeof info.bx === 'number' ? info.bx : root.position.x;
            const side = root.rotation.y > 1 ? 1 : -1;
            name = (bx - root.position.x) * side >= 0 ? 'forehand' : 'backhand';
            swing = 1;
          }
          return anim.trigger(name);
        },
        dispose() { anim.stop(); opts.scene.remove(root); inst.dispose(); }
      };
    }
  };
})();
