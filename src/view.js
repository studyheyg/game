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
function ballTexture() {
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128; const g = cv.getContext("2d");
  g.fillStyle = "#e0661c"; g.fillRect(0, 0, 256, 128); g.strokeStyle = "#241005"; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); g.moveTo(64, 0); g.lineTo(64, 128); g.moveTo(192, 0); g.lineTo(192, 128);
  g.moveTo(0, 0); g.bezierCurveTo(40, 40, 40, 90, 0, 128); g.moveTo(128, 0); g.bezierCurveTo(88, 40, 88, 90, 128, 128); g.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });

function makePlayer(color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.75, 16), mat(color)); body.position.y = 1.2;
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.85, 12), mat("#222")); legs.position.y = 0.43;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), mat("#c68a64")); head.position.y = 1.78;
  g.add(body, legs, head);
  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.3, 1.5, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.7, 8), mat("#c68a64")); arm.position.y = -0.3; pivot.add(arm);
    g.add(pivot); arms.push(pivot);
  }
  g.userData.arms = arms; return g;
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
  const mePlayers = [makePlayer("#2f6fdb"), makePlayer("#d9392b")]; mePlayers.forEach(p => scene.add(p));

  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  addEventListener("resize", resize); resize();

  // viewer: 이 화면을 보는 플레이어 index (온라인에선 자기 번호)
  return {
    render(s, viewer) {
      const me = s.players[viewer], other = s.players[1 - viewer], bob = Math.sin(s.t * 9) * Math.min(1, Math.hypot(me.vx, me.vz) / 4) * 0.025;
      camera.position.set(-me.x, C.EYE + bob, me.z); camera.rotation.set(me.pitch, Math.PI - me.yaw, 0);
      mePlayers[viewer].visible = false;
      const o = mePlayers[1 - viewer]; o.position.set(-other.x, 0, other.z); o.rotation.y = -other.yaw;
      const raise = s.players[s.offense === viewer ? viewer : 1 - viewer].charging ? 1 : 0;   // 슛 시도 시 수비 팔 올리기
      o.userData.arms.forEach(a => { a.rotation.x = (s.offense === viewer) ? -Math.PI * (0.2 + 0.7 * raise) : 0; });
      const b = s.ball; ballMesh.rotation.set(b.spin, 0, b.spin * 0.5);
      if (b.mode === "held" && b.holder === viewer) {
        // 뷰모델: 카메라 기준 위치에서 드리블 (시야 안에 보이도록 연출). 시뮬 위치는 판정용.
        camera.updateMatrixWorld();
        const h = Math.pow(Math.abs(Math.sin(Math.PI * b.dribPhase)), 0.8), ch = me.charging ? 1 : 0;
        const lp = new THREE.Vector3(0.3 - 0.22 * ch, -0.62 + 0.36 * h + 0.62 * ch, -0.75 + 0.2 * ch);
        ballMesh.position.copy(camera.localToWorld(lp)); shadow.visible = false;
      } else {
        ballMesh.position.set(-b.x, b.y, b.z); shadow.visible = true;
        shadow.position.set(-b.x, 0.03, b.z); const k = Math.max(0.3, 1 - b.y / 5); shadow.scale.set(k, k, k);
      }
      renderer.render(scene, camera);
    }
  };
}
