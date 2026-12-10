// 온라인 대전: WebRTC DataChannel(P2P). 서버 없이 "코드 교환"(복사/붙여넣기)으로 연결한다.
// 호스트가 시뮬레이션을 돌리고(권위), 게스트는 입력(cmd)만 보내고 스냅샷을 받아 그린다.
const ICE = { iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] };

const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function enc(obj) {                       // JSON → (가능하면 deflate) → base64. 맨 앞 글자: Z=압축, P=평문
  const json = JSON.stringify(obj);
  try {
    const cs = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return "Z" + b64(new Uint8Array(await new Response(cs).arrayBuffer()));
  } catch { return "P" + b64(new TextEncoder().encode(json)); }
}
async function dec(code) {
  const s = String(code).replace(/\s+/g, ""); if (s.length < 10) throw new Error("코드가 비어있어요");
  const bytes = unb64(s.slice(1));
  if (s[0] === "Z") { const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")); return JSON.parse(await new Response(ds).text()); }
  return JSON.parse(new TextDecoder().decode(bytes));
}
const gathered = (pc, ms = 4000) => new Promise(res => {   // ICE 후보 수집이 끝나면(또는 시간 초과) 코드를 확정
  if (pc.iceGatheringState === "complete") return res();
  const h = () => { if (pc.iceGatheringState === "complete") done(); }, done = () => { pc.removeEventListener("icegatheringstatechange", h); res(); };
  pc.addEventListener("icegatheringstatechange", h); setTimeout(done, ms);
});

// 상대가 보낸 입력을 안전한 값으로 정리(NaN/이상값 방지)
const num = (v, lo, hi, d = 0) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
export function cleanCmd(c) {
  c = c || {};
  return { mx: num(c.mx, -1, 1), mz: num(c.mz, -1, 1), aim: num(c.aim, -7, 7), pitch: num(c.pitch, -1.1, 1.2, 0.12), fire: !!c.fire, sprint: !!c.sprint,
    move: num(c.move | 0, 0, 3), layup: !!c.layup, stepback: !!c.stepback, fade: !!c.fade, steal: !!c.steal, block: !!c.block };
}

// role: "host" | "guest". h = { onopen, onmessage(obj), onclose }
export function createPeer(role, h) {
  const pc = new RTCPeerConnection(ICE); let dc = null, closed = false;
  const fire = () => { if (!closed) { closed = true; h.onclose && h.onclose(); } };
  const wire = ch => {
    dc = ch;
    ch.onopen = () => h.onopen && h.onopen();
    ch.onmessage = e => { try { h.onmessage(JSON.parse(e.data)); } catch (err) { /* 잘못된 메시지는 무시 */ } };
    ch.onclose = fire;
  };
  pc.onconnectionstatechange = () => { if (pc.connectionState === "failed" || pc.connectionState === "closed") fire(); };
  if (role === "host") wire(pc.createDataChannel("g")); else pc.ondatachannel = e => wire(e.channel);
  return {
    async makeOffer() { await pc.setLocalDescription(await pc.createOffer()); await gathered(pc); return enc(pc.localDescription); },
    async acceptAnswer(code) { await pc.setRemoteDescription(await dec(code)); },
    async join(code) { await pc.setRemoteDescription(await dec(code)); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc); return enc(pc.localDescription); },
    send(obj) { if (dc && dc.readyState === "open") dc.send(JSON.stringify(obj)); },
    get open() { return !!dc && dc.readyState === "open"; },
    close() { closed = true; try { dc && dc.close(); } catch (e) { } pc.close(); }
  };
}
