// Three.js 렌더링. 시뮬레이션 상태를 읽기만 한다. 시뮬 x → 화면 -x 로 매핑(왼손/오른손 좌표계 차이 보정).
import * as THREE from "three";
import * as C from "./const.js";

function courtTexture() {
  const ppm = 40, W = 28 * ppm, H = 34 * ppm, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d"), X = x => (x + 14) * ppm, Z = z => (z + 14) * ppm;
  g.fillStyle = "#2f1f12"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#c98a4b"; g.fillRect(X(-7.5), Z(0.6), 15 * ppm, 14 * ppm);
  g.strokeStyle = "rgba(90,52,16,.25)"; g.lineWidth = 1;
  for (let x = -7.5; x <= 7.5; x += 0.5) { g.beginPath(); g.moveTo(X(x), Z(0.6)); g.lineTo(X(x), Z(14.6)); g.stroke(); }
  g.fillStyle = "#a83a28"; g.fillRect(X(-2.45), Z(8.8), 4.9 * ppm, 5.8 * ppm);
  g.strokeStyle = "#fff"; g.lineWidth = 3;
  g.strokeRect(X(-7.5), Z(0.6), 15 * ppm, 14 * ppm); g.strokeRect(X(-2.45), Z(8.8), 4.9 * ppm, 5.8 * ppm);
  g.beginPath(); g.arc(X(0), Z(8.8), 1.8 * ppm, 0, 7); g.stroke();
  const phi = Math.asin(6.6 / C.THREE_PT);
  g.beginPath(); g.arc(X(0), Z(C.RIM_Z), C.THREE_PT * ppm, Math.PI / 2 - phi - Math.PI, Math.PI / 2 + phi - Math.PI, false);
  g.stroke();
  const zc = C.RIM_Z - C.THREE_PT * Math.cos(phi);
  [-6.6, 6.6].forEach(x => { g.beginPath(); g.moveTo(X(x), Z(zc)); g.lineTo(X(x), Z(14.6)); g.stroke(); });
  g.beginPath(); g.arc(X(0), Z(0.6), 1.8 * ppm, 0, Math.PI); g.stroke();
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function ballTexture(color = "#e0661c") {
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128; const g = cv.getContext("2d");
  g.fillStyle = color; g.fillRect(0, 0, 256, 128); g.strokeStyle = "#241005"; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); g.moveTo(64, 0); g.lineTo(64, 128); g.moveTo(192, 0); g.lineTo(192, 128);
  g.moveTo(0, 0); g.bezierCurveTo(40, 40, 40, 90, 0, 128); g.moveTo(128, 0); g.bezierCurveTo(88, 40, 88, 90, 128, 128); g.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });

const SKIN = "#c68a64";
function cyl(r0, r1, color) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, 1, 12), mat(color)); return m; }

// 전신 모델. own=true 이면 머리/팔은 숨김(1인칭에서는 별도의 팔 리그를 사용)
function makePlayer(color, own) {
  const g = new THREE.Group(), rig = new THREE.Group(); rig.position.z = -0.14; g.add(rig);   // 카메라가 가슴 앞에 오도록 몸을 살짝 뒤로
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 6, 14), mat(color)); torso.scale.z = 0.75; torso.position.y = 1.08;
  const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.26, 14), mat("#1c2230")); shorts.position.y = 0.86;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), mat(SKIN)); head.position.y = 1.78; head.visible = !own;
  rig.add(torso, shorts, head);
  const legs = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.1, 0.84, 0);
    const leg = cyl(0.085, 0.065, SKIN); leg.scale.y = 0.78; leg.position.y = -0.39;
    const sock = cyl(0.07, 0.07, "#f2f2f2"); sock.scale.y = 0.2; sock.position.y = -0.66;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.27), mat("#f5f5f5")); shoe.position.set(0, -0.8, 0.06);
    pivot.add(leg, sock, shoe); rig.add(pivot); legs.push(pivot);
  }
  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.3, 1.5, 0);
    const arm = cyl(0.06, 0.05, SKIN); arm.scale.y = 0.7; arm.position.y = -0.3; pivot.add(arm);
    pivot.visible = !own; rig.add(pivot); arms.push(pivot);
  }
  Object.assign(g.userData, { legs, arms, head, rig }); return g;
}

// 1인칭 팔 (2본 IK). 카메라의 자식으로 붙여 카메라 좌표계(x 오른쪽, y 위, -z 전방)에서 계산
const L1 = 0.5, L2 = 0.48;
function makeArm() {
  const g = new THREE.Group();
  const upper = cyl(0.05, 0.042, SKIN), fore = cyl(0.042, 0.035, SKIN), band = cyl(0.046, 0.046, "#f2f2f2");
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 10), mat(SKIN)); hand.scale.set(1, 0.55, 1.25);
  g.add(upper, fore, band, hand); g.userData = { upper, fore, band, hand }; return g;
}
const _y = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
function segment(m, a, b, frac = 1) {
  const v = new THREE.Vector3().subVectors(b, a), len = v.length() || 1e-4;
  m.position.copy(a).addScaledVector(v, 0.5 * frac); m.scale.y = len * frac; m.quaternion.copy(_q.setFromUnitVectors(_y, v.normalize()));
}
function poseArm(arm, shoulder, target, pole) {
  const u = arm.userData, v = new THREE.Vector3().subVectors(target, shoulder);
  let d = THREE.MathUtils.clamp(v.length(), 0.25, L1 + L2 - 0.01); const dir = v.normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const pp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = shoulder.clone().addScaledVector(dir, a).addScaledVector(pp, h), hand = shoulder.clone().addScaledVector(dir, d);
  segment(u.upper, shoulder, elbow); segment(u.fore, elbow, hand);
  segment(u.band, hand.clone().addScaledVector(elbow.clone().sub(hand).normalize(), 0.09), hand.clone().addScaledVector(elbow.clone().sub(hand).normalize(), 0.05));
  u.hand.position.copy(hand); u.hand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
}
const sstep = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// 몸 기준 좌표(bx 오른쪽, by 높이, bz 앞) → 화면(three) 월드 좌표
const bodyToThree = (p, bx, by, bz) => {
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  return new THREE.Vector3(-(p.x + rx * bx + fx * bz), by, p.z + rz * bx + fz * bz);
};
// 비트윈 더 레그: ① 제자리 준비(공을 낮게 튀김) ② 다리 사이 바닥으로 내리침 ③ 가랑이 밑으로 뒤로 통과 ④ 반대편에서 올라와 반대 손으로
function betweenPath(u, h0) {
  if (u < 0.28) { const a = u / 0.28; return [0.32 * h0, 0.62 - 0.5 * Math.sin(Math.PI * a), 0.55]; }
  if (u < 0.45) { const a = (u - 0.28) / 0.17; return [0.32 * h0 * (1 - a), 0.62 - 0.5 * a, 0.55 - 0.55 * a]; }
  if (u < 0.62) { const a = (u - 0.45) / 0.17; return [0, 0.12 + 0.4 * a, 0 - 0.5 * a]; }
  const a = (u - 0.62) / 0.38; return [-0.32 * h0 * sstep(a * 1.6), 0.52 + 0.35 * Math.sin(Math.PI * a), -0.5 + 1.05 * sstep(a)];
}
function betweenLegs(p, u, h0) {
  const [bx, by, bz] = betweenPath(u, h0), ball = bodyToThree(p, bx, by, bz), above = bodyToThree(p, bx, by + 0.17, bz);
  const rest = side => bodyToThree(p, 0.3 * side, 0.95, 0.4), behind = bodyToThree(p, -0.3 * h0, 0.6, -0.3);
  const push = u < 0.45 ? above : above.clone().lerp(rest(h0), sstep((u - 0.45) / 0.2));                      // 공을 내리친 손
  const recv = u < 0.38 ? rest(-h0) : u < 0.6 ? rest(-h0).lerp(behind, sstep((u - 0.38) / 0.15)) : behind.clone().lerp(above, sstep((u - 0.6) / 0.12)); // 뒤에서 받는 손
  return h0 > 0 ? { ball, hr: push, hl: recv } : { ball, hr: recv, hl: push };
}
// 비하인드 백: ① 공을 골반 쪽으로 당기며 멈칫(텀) ② 몸 옆→등 뒤 ③ 반대편 앞에서 나타남. 몸 둘레를 도는 타원 궤적(몸 기준 좌표)
function behindBody(u, h0) {
  if (u < 0.3) { const a = sstep(u / 0.3); return [0.34 * h0, 1.0 - 0.1 * a, 0.38 - 0.05 * a]; }
  const a = (u - 0.3) / 0.7, phi = 0.6 + (2 * Math.PI - 1.2) * sstep(a);
  return [h0 * 0.5 * Math.sin(phi), 0.95 + 0.12 * Math.sin(Math.PI * a), 0.55 * Math.cos(phi) - 0.14];
}
// 비트윈 더 레그/비하인드 백을 쓰는 "텀" 동안 카메라가 잠깐 3인칭으로 빠졌다가 돌아오는 정도 (0~1)
function moveTP(p) {
  let u = null;
  if (p.move && (p.move.type === 2 || p.move.type === 3)) u = p.move.t / p.move.dur;
  else if (p.shotMove) u = p.shotMove.t / p.shotMove.dur;                  // 스텝백/페이드어웨이도 동일
  if (u === null) return 0;
  u = Math.min(1, u); return sstep((u - 0.04) / 0.16) * (1 - sstep((u - 0.8) / 0.2));
}

// 이 화면의 플레이어가 보는 공/손 위치(카메라 좌표). 시뮬 상태에서 파생되는 연출 전용 값.
function viewmodel(s, viewer, skipMove = false) {
  const p = s.players[viewer], b = s.ball, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const out = { ball: null, hr: V(0.28, -0.5, -0.42), hl: V(-0.28, -0.5, -0.42), both: false };
  const holder = b.mode === "held" && b.holder === viewer;
  if (holder) {
    const bounce = Math.pow(Math.abs(Math.sin(Math.PI * b.dribPhase)), 0.8);
    let h = p.hand, bp;
    if (p.shotMove && !skipMove) {                                   // 스텝백/페이드어웨이: 3인칭 연출 → 시뮬의 공 위치를 그대로 사용
      out.world = true; out.restHands = true; out.ball = new THREE.Vector3(-b.x, b.y, b.z); return out;
    } else if (p.layup) {
      const u = Math.min(1, p.layup.t / 0.46);                       // 공을 위로 들어올림
      bp = V(0.12, -0.45 + 1.0 * sstep(u), -0.55 - 0.15 * u); out.both = true;
    } else if (p.charging) {
      bp = V(0.04, -0.15 + 0.3 * Math.min(1, (p.chargeT % 2 < 1 ? p.chargeT % 2 : 2 - p.chargeT % 2)), -0.55); out.both = true;
    } else if (p.move && !skipMove) {
      const m = p.move, u = Math.min(1, m.t / m.dur), h0 = m.sw ? -p.hand : p.hand, sn = Math.sin(Math.PI * u), cs = Math.cos(Math.PI * u);
      h = h0;
      if (m.type === 1) bp = V(0.3 * h0 * cs, -0.55 - 0.2 * sn, -0.75 + 0.25 * sn);               // 크로스오버: 몸 앞을 낮게 가로지름
      else if (m.type === 3) { const w = betweenLegs(p, u, h0); out.world = true; out.ball = w.ball; out.hr = w.hr; out.hl = w.hl; return out; }   // 비트윈 더 레그: 월드 기준 연출(다리 사이)
      else { out.world = true; out.restHands = true; out.ball = bodyToThree(p, ...behindBody(u, h0)); return out; }   // 비하인드 백: 월드 기준(3인칭 연출)
    } else bp = V(0.3 * h, -0.62 + 0.36 * bounce, -0.75);
    out.ball = bp;
    if (out.both) { out.hr = bp.clone().add(V(0.11, -0.02, 0.05)); out.hl = bp.clone().add(V(-0.11, -0.02, 0.05)); }
    else {
      const dh = bp.clone().add(V(0, 0.15, 0.02)); dh.z = Math.min(dh.z, -0.18);
      const off = V(-0.3 * h, -0.45, -0.42);
      if (h > 0) { out.hr = dh; out.hl = off; } else { out.hl = dh; out.hr = off; }
    }
  } else if (p.block) {                                              // 블락: 양손을 높이 뻗음
    const u = Math.min(1, p.block.t / 0.55), up = Math.sin(Math.PI * Math.min(1, u * 1.15));
    out.hr = V(0.17, -0.25 + 0.85 * up, -0.55); out.hl = V(-0.17, -0.25 + 0.85 * up, -0.55);
  } else if (p.steal) {                                              // 스틸: 한 손을 앞으로 휘두름
    const u = Math.min(1, p.steal.t / 0.4), up = Math.sin(Math.PI * u);
    out.hr = V(0.28 - 0.3 * up, -0.5 + 0.15 * up, -0.42 - 0.6 * up);
  } else if (p.release > 0) {                                        // 슛 직후 팔로스루
    const u = 1 - p.release / 0.5, up = Math.sin(Math.PI * Math.min(1, u * 1.1));
    out.hr = V(0.1, -0.15 + 0.5 * up, -0.65); out.hl = V(-0.12, -0.2 + 0.4 * up, -0.6);
  }
  return out;
}

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#10142a"); scene.fog = new THREE.Fog("#10142a", 25, 50);
  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 80); camera.rotation.order = "YXZ";
  scene.add(new THREE.HemisphereLight("#cfd8ff", "#443322", 1.1));
  const sun = new THREE.DirectionalLight("#fff", 1.6); sun.position.set(-4, 12, 4); scene.add(sun);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(28, 34), new THREE.MeshStandardMaterial({ map: courtTexture(), roughness: 0.55 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.02, 3); scene.add(floor);
  const room = new THREE.Mesh(new THREE.BoxGeometry(28, 9, 34), new THREE.MeshStandardMaterial({ color: "#2a3454", emissive: "#161c33", side: THREE.BackSide, roughness: 1 }));
  room.position.set(0, 4.5, 3); scene.add(room);
  const stripeMat = new THREE.MeshStandardMaterial({ color: "#c0392b", side: THREE.DoubleSide });
  [[0, 20, 28, 0], [0, -14, 28, 0], [-14, 3, 34, Math.PI / 2], [14, 3, 34, Math.PI / 2]].forEach(([x, z, w, ry]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.5), stripeMat); m.position.set(x, 2.25, z); m.rotation.y = ry; scene.add(m);
  });

  // 골대
  const hoop = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.25, 0.04), new THREE.MeshStandardMaterial({ color: "#dfe9f5", transparent: true, opacity: 0.55 }));
  board.position.set(0, 3.375, C.BOARD_Z);
  const sq = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.6, 0.45, 0.045)), new THREE.LineBasicMaterial({ color: "#e8472f" })); sq.position.set(0, 3.275, C.BOARD_Z);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(C.RIM_R, 0.014, 8, 40), mat("#ff6a1a")); rim.rotation.x = Math.PI / 2; rim.position.set(0, C.RIM_Y, C.RIM_Z);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.8, 12), mat("#555")); pole.position.set(0, 1.9, 16.5);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.1), mat("#666")); arm.position.set(0, 3.7, 14.95);
  const pts = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, b = (i + 1) / 12 * Math.PI * 2, r2 = C.RIM_R * 0.6, y2 = C.RIM_Y - 0.45;
    const top = [Math.cos(a) * C.RIM_R, C.RIM_Y, C.RIM_Z + Math.sin(a) * C.RIM_R];
    pts.push(...top, Math.cos(b) * r2, y2, C.RIM_Z + Math.sin(b) * r2);
    pts.push(Math.cos(b) * C.RIM_R, C.RIM_Y, C.RIM_Z + Math.sin(b) * C.RIM_R, Math.cos(a) * r2, y2, C.RIM_Z + Math.sin(a) * r2);
  }
  const ng = new THREE.BufferGeometry(); ng.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const net = new THREE.LineSegments(ng, new THREE.LineBasicMaterial({ color: "#f2f2f2" }));
  hoop.add(board, sq, rim, pole, arm, net); scene.add(hoop);

  // 공 + 그림자
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(C.BALL_R, 24, 16), new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.7 })); scene.add(ballMesh);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.14, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35 })); shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
  const bodies = [makePlayer("#2f6fdb", true), makePlayer("#d9392b", false)];   // [0]=파랑(나), [1]=빨강(상대). 시점 주인이면 own 처리
  bodies.forEach(m => scene.add(m));
  scene.add(camera);
  const arm1 = makeArm(), arm2 = makeArm(); camera.add(arm1, arm2);                // 오른팔, 왼팔
  const SH_R = new THREE.Vector3(0.24, -0.3, 0.04), SH_L = new THREE.Vector3(-0.24, -0.3, 0.04);
  const POLE_R = new THREE.Vector3(0.6, -1, 0.3), POLE_L = new THREE.Vector3(-0.6, -1, 0.3);

  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  addEventListener("resize", resize); resize();

  // 다리/몸 애니메이션: 이동 속도(앞뒤/좌우)에 따라 스윙, 드리블 기술/레이업/스턴 연출
  function animateBody(m, p, s) {
    const [lg, rg] = m.userData.legs, rig = m.userData.rig;
    const sp = Math.hypot(p.vx, p.vz), fwdV = p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw), sideV = p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw);
    const ph = s.t * (6 + sp * 1.2), amp = Math.min(1, sp / 4), af = Math.abs(fwdV) / (sp + 1e-3), as = Math.abs(sideV) / (sp + 1e-3);
    const sw = Math.sin(ph) * amp;
    lg.rotation.set(sw * 0.7 * af * Math.sign(fwdV || 1), 0, sw * 0.4 * as);
    rg.rotation.set(-sw * 0.7 * af * Math.sign(fwdV || 1), 0, sw * 0.4 * as);
    m.rotation.x = 0; rig.position.y = 0; rig.rotation.x = 0;
    if (p.move) {
      const u = Math.min(1, p.move.t / p.move.dur), sn = Math.sin(Math.PI * u), sg = p.move.sgn;
      if (p.move.type === 3) {                                                                     // 공이 지나가도록 다리를 앞뒤·좌우로 벌림
        const h0 = p.move.sw ? -p.hand : p.hand, sp = sstep((u - 0.1) / 0.15) * (1 - sstep((u - 0.75) / 0.2)), lead = h0 > 0 ? lg : rg, back = h0 > 0 ? rg : lg;
        lead.rotation.x = -0.5 * sp; back.rotation.x = 0.35 * sp; lg.rotation.z = -0.35 * sp; rg.rotation.z = 0.35 * sp;
      }
      else if (p.move.type === 1) { (sg > 0 ? rg : lg).rotation.z = 0.55 * sn * sg; (sg > 0 ? lg : rg).rotation.z = -0.2 * sn * sg; }
      else { lg.rotation.x = 0.5 * sn; rg.rotation.x = -0.5 * sn; }
      if (p.move.type !== 3) rig.rotation.z = -0.12 * sg * sn;
    }
    if (p.shotMove) {                                                                               // 준비 동작(텀) → 스텝백은 몸을 낮췄다 뒤로 / 페이드어웨이는 몸을 젖히고 무릎을 듦
      const sm = p.shotMove, u = Math.min(1, sm.t / sm.dur), pre = sstep(u / sm.delay) * (1 - sstep((u - sm.delay) / 0.4)), go = Math.sin(Math.PI * Math.min(1, Math.max(0, (u - sm.delay) / (1 - sm.delay))));
      if (sm.kind === "stepback") { m.rotation.x = 0.12 * pre; lg.rotation.x = 0.6 * go; rg.rotation.x = -0.6 * go; }
      else { m.rotation.x = -0.32 * sstep(u / 0.6); rg.rotation.x = -0.75 * sstep(u / 0.6); lg.rotation.x = 0.3 * sstep(u / 0.6); }
    }
    if (p.fade) { const sn = Math.sin(Math.PI * Math.min(1, p.fade.t / 0.5)); rg.rotation.x = -0.7 * sn; lg.rotation.x = 0.35 * sn; m.rotation.x = -0.28 * sn; }
    if (p.block) { const sn = Math.sin(Math.PI * Math.min(1, p.block.t / 0.55)); lg.rotation.x = 0.35 * sn; rg.rotation.x = 0.2 * sn; }
    if (p.layup && p.jumpY > 0) { rg.rotation.x = -1.25; lg.rotation.x = 0.3; }                   // 점프: 오른 무릎을 들어올림
    if (p.stun > 0) m.rotation.x = -0.4 * Math.min(1, p.stun * 4);                                // 발목 꺾여 뒤로 휘청
    m.position.y = p.jumpY;
  }
  function stance(m, p, foe, s) {                                                                  // 상대(AI) 팔 자세
    const [aR, aL] = m.userData.arms;
    const near = Math.hypot(p.x - foe.x, p.z - foe.z) < 3, shooting = foe.charging || (foe.layup && foe.jumpY > 0);
    let x = -Math.PI * 0.35, z = 0.5, xr = null;
    if (p.block) { x = -Math.PI * 0.97; z = 0.15; }                                               // 블락: 양팔 위로
    else if (p.charging || p.layup || p.release > 0 || p.fade) { x = -Math.PI * 0.85; z = 0.2; } // 슛 동작: 팔 위로
    else if (p.shotMove) { x = -Math.PI * 0.5; z = 0.3; }                                          // 슛 자세 준비: 공을 가슴 앞에
    else if (near && shooting) { x = -Math.PI * 0.9; z = 0.15; }                                  // 수비: 슛 방해
    else if (s.ball.mode === "held" && s.ball.holder === s.players.indexOf(p)) { x = -Math.PI * 0.25; z = 0.3; xr = -Math.PI * 0.5; }  // 드리블
    aR.rotation.x = xr ?? x; aR.rotation.z = z; aL.rotation.x = x; aL.rotation.z = -z;
    if (p.steal) { const u = Math.min(1, p.steal.t / 0.4); aR.rotation.x = -Math.PI * (0.35 + 0.15 * Math.sin(Math.PI * u)); aR.rotation.z = 0.5 - 0.5 * Math.sin(Math.PI * u); }
  }

  // viewer: 이 화면을 보는 플레이어 index (온라인에선 자기 번호)
  return {
    setBallColor(c) { const old = ballMesh.material.map; ballMesh.material.map = ballTexture(c); ballMesh.material.needsUpdate = true; old && old.dispose(); },
    render(s, viewer) {
      const me = s.players[viewer], other = s.players[1 - viewer], sp = Math.hypot(me.vx, me.vz);
      const bob = Math.sin(s.t * 9) * Math.min(1, sp / 4) * 0.025;
      let roll = 0, shift = 0, dip = 0, pitchAdd = 0;
      const tp = moveTP(me);
      if (me.move) {
        const mv = me.move, u = Math.min(1, mv.t / mv.dur), sn = Math.sin(Math.PI * u), sg = mv.sgn, h0 = mv.sw ? -me.hand : me.hand;
        roll = -sg * 0.07 * sn; shift = sg * 0.12 * sn; dip = -0.07 * sn;
        if (mv.type !== 1) { roll = 0; shift = 0; dip = 0; }               // 비하인드 백/비트윈 더 레그는 3인칭 카메라로 연출
      }
      if (me.block) { const sn = Math.sin(Math.PI * Math.min(1, me.block.t / 0.55)); pitchAdd = 0.12 * sn; }
      if (me.fade) { const u = Math.min(1, me.fade.t / 0.5), sn = Math.sin(Math.PI * u); pitchAdd = 0.22 * sn; roll = 0.04 * sn; }   // 뒤로 젖혀지는 시선
      camera.position.set(-me.x, C.EYE + bob + me.jumpY, me.z); camera.rotation.set(me.pitch + pitchAdd, Math.PI - me.yaw, roll);
      camera.translateX(-shift); camera.translateY(dip);                       // (x 미러링 때문에 부호 반전)
      if (tp > 0) {                                                            // 잠깐 3인칭: 플레이어 뒤쪽 위에서 몸 전체와 공의 이동을 보여줌
        const h0 = me.move ? (me.move.sw ? -me.hand : me.hand) : me.hand, fpPos = camera.position.clone(), fpQ = camera.quaternion.clone();
        camera.position.copy(bodyToThree(me, 1.2 * h0, 1.3, me.shotMove ? -2.7 : -2.3)); camera.lookAt(bodyToThree(me, 0, 0.8, 0.3));
        const tpPos = camera.position.clone(), tpQ = camera.quaternion.clone();
        camera.position.copy(fpPos).lerp(tpPos, tp); camera.quaternion.copy(fpQ).slerp(tpQ, tp);
      }
      camera.updateMatrixWorld(true);
      const showBody = tp > 0.5;                                               // 3인칭일 땐 머리/팔이 있는 전신, 1인칭 팔은 숨김
      arm1.visible = arm2.visible = !showBody;

      // 몸체: 내 몸은 머리/팔 없이(1인칭 팔은 별도), 아래를 보면 가슴/다리/신발이 보임
      const mine = bodies[viewer], theirs = bodies[1 - viewer];
      mine.userData.head.visible = showBody; mine.userData.arms.forEach(a => (a.visible = showBody));
      mine.position.set(-me.x, 0, me.z); mine.rotation.y = -me.yaw; animateBody(mine, me, s);
      if (showBody) {
        stance(mine, me, other, s);
        const mv = me.move, [aR, aL] = mine.userData.arms;
        if (mv) {
        const u = Math.min(1, mv.t / mv.dur), h0 = mv.sw ? -me.hand : me.hand, push = h0 > 0 ? aR : aL, recv = h0 > 0 ? aL : aR;
        if (mv.type === 3) { push.rotation.x = -0.4; recv.rotation.x = 0.3 + 0.6 * Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.35) / 0.35))); }   // 한 손으로 내리치고 반대 손은 뒤에서 받음
        else { const sw = Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.25) / 0.45))); push.rotation.x = -0.25 + 1.0 * sw; recv.rotation.x = -0.4 - 0.3 * sw; }  // 공을 든 팔이 등 뒤로
        }
      }
      theirs.userData.head.visible = true; theirs.userData.arms.forEach(a => (a.visible = true));
      theirs.position.set(-other.x, 0, other.z); theirs.rotation.y = -other.yaw; animateBody(theirs, other, s); stance(theirs, other, me, s);

      // 공 + 팔
      const b = s.ball, vm = viewmodel(s, viewer); ballMesh.rotation.set(b.spin, 0, b.spin * 0.5);
      if (vm.world) {                                                     // 월드 기준 연출. tp(3인칭 정도)만큼 기본 자세에서 블렌딩
        const rest = viewmodel(s, viewer, true), toL = v => camera.worldToLocal(v.clone());
        ballMesh.position.copy(camera.localToWorld(rest.ball.clone()).lerp(vm.ball, tp)); shadow.visible = false;
        if (vm.restHands) { vm.hr = rest.hr; vm.hl = rest.hl; }
        else { vm.hr = rest.hr.clone().lerp(toL(vm.hr), tp); vm.hl = rest.hl.clone().lerp(toL(vm.hl), tp); }
      } else if (vm.ball) { ballMesh.position.copy(camera.localToWorld(vm.ball.clone())); shadow.visible = false; }
      else {
        ballMesh.position.set(-b.x, b.y, b.z); shadow.visible = true;
        shadow.position.set(-b.x, 0.03, b.z); const k = Math.max(0.3, 1 - b.y / 5); shadow.scale.set(k, k, k);
      }
      poseArm(arm1, SH_R, vm.hr, POLE_R); poseArm(arm2, SH_L, vm.hl, POLE_L);
      renderer.render(scene, camera);
    }
  };
}
