import * as C from "./const.js";
import { createState, step, power, idealPower, setupPossession, SHOTMOVES, TECH_USES, UNLIMITED } from "./sim.js";
import { createAI, think } from "./ai.js";
import { createInput } from "./input.js";
import { createView } from "./view.js";
import { createPeer, cleanCmd } from "./net.js";

const canvas = document.getElementById("c");
const $ = id => document.getElementById(id);
const view = createView(canvas), input = createInput(canvas);
let ME = 0;                             // 온라인 게스트는 1
let online = null;                      // 온라인 세션: { role:"host"|"guest", peer, ready:{me,opp}, remote:{cmd,fresh}, pendingEv:[] }
const MODE_NAME = { offense: "공격 연습", alternate: "1대1 대전" };
const OPP = () => (online ? "상대" : "AI");
let state = createState((Math.random() * 1e9) | 0, "offense"), ai = createAI(), running = false, hint = true, acc = 0, last = performance.now();
let msgT = 0, mode = "menu", gameMode = "offense", lastRole = "";
const bestOf = m => +(localStorage["bb1v1Best_" + m] || 0);

// 오디오
let ac; const beep = (f, d = 0.1, type = "sine", v = 0.12) => { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + d); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d); };
let capT = 0;
function caption(t, mine = true) { const c = $("caption"); c.textContent = t; c.className = mine ? "mine" : "foe"; c.style.opacity = 1; capT = 1.5; }
function say(t, c = "#fff") { const m = $("msg"); m.textContent = t; m.style.color = c; m.style.opacity = 1; msgT = 1.4; }
const fanfare = () => [660, 880, 1100].forEach((f, i) => setTimeout(() => beep(f, 0.12, "triangle"), i * 70));

function handleEvents() {
  for (const e of state.events) {
    const mine = e.who === ME;
    if (e.type === "shoot") beep(300, 0.08, "triangle");
    else if (e.type === "bounce") beep(110, 0.12, "sine", 0.2);
    else if (e.type === "dribble") beep(90, 0.07, "sine", 0.15);
    else if (e.type === "rim") beep(520, 0.09, "square", 0.08);
    else if (e.type === "board") beep(220, 0.1, "square", 0.1);
    else if (e.type === "move") { caption(mine ? e.name : `${OPP()} · ${e.name}`, mine); beep(e.move === 3 ? 240 : e.move === 2 ? 200 : e.move === "stepback" ? 170 : e.move === "fade" ? 150 : 280, 0.16, "sawtooth", 0.06); }
    else if (e.type === "denied") { if (mine) { say("이번 공격에서 이미 쓴 기술!", "#c8c8c8"); beep(120, 0.12, "square", 0.08); } }
    else if (e.type === "layup") beep(380, 0.1, "triangle");
    else if (e.type === "whiff") beep(260, 0.08, "sawtooth", 0.04);
    else if (e.type === "ankle") { say(mine ? "발목 꺾였다! 💥" : "발목 꺾기! 💥", mine ? "#ff7a6a" : "#ff9a4d"); beep(150, 0.25, "square", 0.12); }
    else if (e.type === "block") { say(mine ? "블락!" : "블락 당했다!", mine ? "#7dff9a" : "#ff7a6a"); beep(140, 0.2, "square", 0.15); }
    else if (e.type === "steal") { say(mine ? "스틸 성공!" : "스틸 당했다!", mine ? "#7dff9a" : "#ff7a6a"); beep(180, 0.2, "sawtooth", 0.15); }
    else if (e.type === "miss") { if (mine) say("아쉬워요!", "#ff7a6a"); else say(`${OPP()} 실패!`, "#7dff9a"); }
    else if (e.type === "score") {
      const kind = e.kind === "layup" ? "레이업!" : e.kind === "stepback" ? "스텝백!" : e.kind === "fade" ? "페이드어웨이!" : e.swish ? "SWISH!" : e.pts === 2 ? "외곽슛!" : "굿!";
      if (mine) { say(`${kind} +${e.pts}`, e.swish ? "#7dff9a" : "#ffd24a"); fanfare(); }
      else { say(`${OPP()} 득점 +${e.pts}`, "#ff7a6a"); beep(200, 0.3, "sawtooth", 0.1); }
    }
    else if (e.type === "over") endGame();
  }
  state.events.length = 0;
}

function showOverlay(title, sub, buttons) {
  $("title").textContent = title; $("sub").innerHTML = sub; $("btns").style.display = buttons === true ? "flex" : "none"; $("btns2").style.display = buttons === "pause" || buttons === "ready" ? "flex" : "none";
  $("colors").style.display = buttons === true ? "flex" : "none"; $("online").style.display = "none"; $("overlay").style.display = "flex";
  $("b3").style.display = buttons === "ready" && online && online.ready.me ? "none" : ""; $("b4").style.display = online ? "none" : "";
  $("b3").textContent = buttons === "ready" ? "▶ 준비 완료" : "▶ 계속하기"; $("b5").textContent = online ? "🚪 나가기" : "🏠 메뉴로";
}
const MENU_SUB = "마우스: 시선 (360° 자유 회전) · WASD 이동 · Shift 달리기<br>공격: 클릭/스페이스 슛 · Q/E/R 드리블 · Z 스텝백 · X 페이드어웨이 (크로스오버 제외, 기술은 공격당 1회) · F/우클릭 레이업<br>수비: 클릭/스페이스 스틸 · F/우클릭 블락 점프<br>1대1 대전: 득점하면 계속 공격 · 실패하면 공격권이 넘어가요";
function endGame() {
  mode = "over"; running = false;
  const [a, b] = state.score, g = online ? "alternate" : gameMode;
  const mine = state.score[ME], theirs = state.score[1 - ME];
  if (!online && a > bestOf(gameMode)) localStorage["bb1v1Best_" + gameMode] = a;
  let res = `${MODE_NAME[gameMode]} — 점수 <b>${a}</b>점 (최고 ${bestOf(gameMode)}점)`;
  let title = "경기 종료";
  if (g === "alternate") { res = `나 <b>${mine}</b> : <b>${theirs}</b> ${OPP()}`; title = mine > theirs ? "🏆 승리!" : mine < theirs ? "패배…" : "무승부"; }
  document.exitPointerLock && document.exitPointerLock();
  if (online) { online.ready = { me: false, opp: false }; showOverlay(title, res + "<br>한 판 더 하려면 둘 다 준비 완료를 눌러요", "ready"); }
  else showOverlay(title, res + "<br>모드를 선택해 다시 시작", true);
}
function resume() { mode = "play"; running = true; $("overlay").style.display = "none"; canvas.requestPointerLock && canvas.requestPointerLock(); }
function start(m) {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  gameMode = m; state = createState((Math.random() * 1e9) | 0, gameMode); ai = createAI({ seed: (Math.random() * 1e9) | 0 }); input.reset(); lastRole = ""; acc = 0; last = performance.now();
  Object.assign(state.players[1], { ai: true, spd: 1.1 });   // AI: 달리기 제한 없음 + 이동 10% 빠름 → 돌파 억제
  resume();
}
function leaveOnline(msg) {
  if (online) { const o = online; online = null; ME = 0; try { o.peer.close(); } catch (e) { } }
  mode = "menu"; running = false; document.exitPointerLock && document.exitPointerLock();
  showOverlay("🏀 1인칭 1대1", (msg ? `<b style="color:#ffd24a">${msg}</b><br>` : "") + MENU_SUB, true);
}
$("b1").addEventListener("mousedown", e => { e.stopPropagation(); start("offense"); });
$("b2").addEventListener("mousedown", e => { e.stopPropagation(); start("alternate"); });
const colorBtns = [...document.querySelectorAll("#colors button")];
function setBall(c) { localStorage.bb1v1Ball = c; view.setBallColor(c); colorBtns.forEach(b => b.classList.toggle("sel", b.dataset.c === c)); }
colorBtns.forEach(b => b.addEventListener("mousedown", e => { e.stopPropagation(); setBall(b.dataset.c); }));
setBall(colorBtns.some(b => b.dataset.c === localStorage.bb1v1Ball) ? localStorage.bb1v1Ball : "#e0661c");
$("b3").addEventListener("mousedown", e => { e.stopPropagation(); if (online && mode !== "play") readyUp(); else resume(); });
$("b4").addEventListener("mousedown", e => { e.stopPropagation(); start(gameMode); });   // 같은 모드로 점수/시간/AI 전부 초기화
$("b5").addEventListener("mousedown", e => { e.stopPropagation(); online ? leaveOnline() : (mode = "menu", showOverlay("🏀 1인칭 1대1", MENU_SUB, true)); });

// ───────── 온라인 대전 (호스트 = 시뮬레이션 권위, 게스트 = 입력 전송 + 스냅샷 렌더) ─────────
const setStatus = t => { $("ol_status").textContent = t; };
function showOnlinePanel(step) {                                   // step: choose | host | join
  mode = "menu"; $("title").textContent = "🌐 온라인 대전";
  $("sub").innerHTML = "서버 없이 친구와 직접 연결해요. 한 명이 방을 만들고, 서로 코드를 주고받으면 돼요.";
  $("btns").style.display = $("btns2").style.display = $("colors").style.display = "none"; $("online").style.display = "block"; $("overlay").style.display = "flex";
  $("ol_choose").style.display = step === "choose" ? "block" : "none"; $("ol_host_ui").style.display = step === "host" ? "block" : "none"; $("ol_join_ui").style.display = step === "join" ? "block" : "none";
  $("ol_leave").style.display = step === "choose" ? "none" : "inline-block"; setStatus("");
}
function newSession(role) {
  if (online) { try { online.peer.close(); } catch (e) { } }
  const s = { role, ready: { me: false, opp: false }, remote: { cmd: cleanCmd(), fresh: false, t: 0 }, pendingEv: [], lastSend: 0, sticky: null, lastCmd: null };
  s.peer = createPeer(role, {
    onopen() { setStatus("✅ 연결됨!"); lobby(); },
    onmessage: msg => onNet(msg),
    onclose() { if (online === s) leaveOnline("상대와 연결이 끊겼어요"); }
  });
  online = s; return s;
}
function lobby() {                                                 // 연결 직후/한 판 끝난 뒤: 둘 다 '준비 완료'를 눌러야 시작
  mode = "lobby"; running = false; online.ready = { me: false, opp: false }; ME = online.role === "host" ? 0 : 1;
  showOverlay("🌐 연결 완료!", `나: <b>${ME === 0 ? "호스트 (1P)" : "참가자 (2P)"}</b><br>준비되면 버튼을 눌러요. 둘 다 누르면 시작해요.`, "ready");
}
function readyUp() {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  online.ready.me = true; $("b3").style.display = "none"; $("sub").innerHTML += "<br>⏳ 상대를 기다리는 중…";
  if (online.role === "guest") online.peer.send({ t: "ready" }); else tryBegin();
}
function tryBegin() {                                              // 호스트 전용
  if (!(online && online.role === "host" && online.ready.me && online.ready.opp)) return;
  gameMode = "alternate"; state = createState((Math.random() * 1e9) | 0, "alternate"); input.reset(); lastRole = ""; acc = 0; last = performance.now(); online.remote = { cmd: cleanCmd(), fresh: false, t: 0 };
  online.peer.send({ t: "start" }); resume();
}
function onNet(msg) {
  if (!online) return;
  if (online.role === "host") {
    if (msg.t === "c") { const c = cleanCmd(msg.c), r = online.remote; if (r.fresh) { for (const k of ["fire", "layup", "stepback", "fade", "steal", "block", "sprint"]) c[k] = c[k] || r.cmd[k]; c.move = c.move || r.cmd.move; } r.cmd = c; r.fresh = true; r.t = performance.now(); }
    else if (msg.t === "ready") { online.ready.opp = true; tryBegin(); }
  } else {
    if (msg.t === "start") { gameMode = "alternate"; state = createState(1, "alternate"); input.reset(); lastRole = ""; online.sticky = online.lastCmd = null; acc = 0; last = performance.now(); resume(); }
    else if (msg.t === "s") { const ev = msg.ev || []; Object.assign(state, msg.s); state.events.push(...ev); }
  }
}
function hostSend(now) {                                           // 스냅샷은 ~60Hz, 이벤트는 모아서 같이 전송
  if (now - online.lastSend < 15) return;
  online.lastSend = now;
  const { events, rnd, ...snap } = state;
  online.peer.send({ t: "s", s: snap, ev: online.pendingEv }); online.pendingEv = [];
}
const FLAGS = ["fire", "layup", "stepback", "fade", "steal", "block", "sprint"];
function stick(c) {                                                // 전송 주기 사이에 눌렸다 떼진 입력도 놓치지 않도록 누적
  const o = online; o.lastCmd = c; if (!o.sticky) { o.sticky = { ...c }; return; }
  const s = o.sticky; for (const k of FLAGS) s[k] = s[k] || c[k]; s.move = c.move || s.move; s.mx = c.mx; s.mz = c.mz; s.aim = c.aim; s.pitch = c.pitch;
}
function guestTick(now) {
  while (acc >= C.FIXED_DT) { acc -= C.FIXED_DT; stick(input.cmd()); }
  if (online.sticky && now - online.lastSend >= 15) { online.lastSend = now; online.peer.send({ t: "c", c: online.sticky }); online.sticky = null; }
  // 시선은 내 입력으로 바로 반영(네트워크 지연 없이), 나머지는 호스트 상태 그대로
  const p = state.players[ME], c = online.lastCmd;
  if (c && !p.layup) { const base = p.yaw - p.aim; p.aim = c.aim; p.yaw = base + c.aim; p.pitch = c.pitch; }
}
canvas.addEventListener("mousedown", () => { if (online && mode === "play" && document.pointerLockElement !== canvas) canvas.requestPointerLock(); });
const copyText = async (id, btn) => { const el = $(id); el.select(); try { await navigator.clipboard.writeText(el.value); } catch (e) { document.execCommand("copy"); } const t = btn.textContent; btn.textContent = "✅ 복사됨"; setTimeout(() => (btn.textContent = t), 1200); };
$("b6").addEventListener("mousedown", e => { e.stopPropagation(); showOnlinePanel("choose"); });
$("ol_back").addEventListener("mousedown", e => { e.stopPropagation(); mode = "menu"; showOverlay("🏀 1인칭 1대1", MENU_SUB, true); });
$("ol_leave").addEventListener("mousedown", e => { e.stopPropagation(); leaveOnline(); });
$("ol_host").addEventListener("mousedown", async e => {
  e.stopPropagation(); showOnlinePanel("host"); $("ol_offer").value = ""; $("ol_ans").value = ""; setStatus("코드를 만드는 중… (몇 초 걸려요)");
  try { const s = newSession("host"); $("ol_offer").value = await s.peer.makeOffer(); setStatus("코드를 상대에게 보내고, 상대의 답장 코드를 ②에 붙여넣으세요."); } catch (err) { setStatus("오류: " + err.message); }
});
$("ol_connect").addEventListener("mousedown", async e => {
  e.stopPropagation(); if (!online) return; setStatus("연결 중…");
  try { await online.peer.acceptAnswer($("ol_ans").value); setStatus("연결 중… (잠시만요)"); } catch (err) { setStatus("코드가 올바르지 않아요: " + err.message); }
});
$("ol_join").addEventListener("mousedown", e => { e.stopPropagation(); showOnlinePanel("join"); $("ol_offer_in").value = ""; $("ol_answer").value = ""; });
$("ol_mk").addEventListener("mousedown", async e => {
  e.stopPropagation(); setStatus("답장 코드를 만드는 중… (몇 초 걸려요)");
  try { const s = newSession("guest"); $("ol_answer").value = await s.peer.join($("ol_offer_in").value); setStatus("답장 코드를 호스트에게 보내세요. 호스트가 연결하면 자동으로 이어져요."); } catch (err) { setStatus("코드가 올바르지 않아요: " + err.message); online = null; }
});
$("ol_copy1").addEventListener("mousedown", e => { e.stopPropagation(); copyText("ol_offer", e.currentTarget); });
$("ol_copy2").addEventListener("mousedown", e => { e.stopPropagation(); copyText("ol_answer", e.currentTarget); });
document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement !== canvas && mode === "play") {
    if (online) showOverlay("일시정지", "온라인 대전은 멈추지 않고 계속 진행돼요. 돌아오려면 계속하기!", "pause");   // 상대가 기다리지 않도록 시뮬레이션은 유지
    else { mode = "paused"; running = false; showOverlay("일시정지", "계속하거나 처음부터 다시 시작할 수 있어요", "pause"); }
  }
});
addEventListener("keydown", e => { if (e.code === "KeyH") hint = !hint; });
showOverlay("🏀 1인칭 1대1", MENU_SUB, true);

const HELP = {
  off: "마우스 조준 · WASD 이동 · Shift 달리기 · 클릭/스페이스 꾹 → 놓으면 슛 · H 힌트<br>Q 크로스오버 · E 비하인드 백 · R 비트윈 더 레그 · Z 스텝백 · X 페이드어웨이 (동작 후 슛 타임에 쏘기, 크로스오버 외 기술은 공격당 1회씩) · F/우클릭 레이업",
  def: "수비 중 — WASD 이동 · Shift 달리기<br>클릭/스페이스 스틸(손 뻗기, 성공 시 공격권) · F/우클릭 블락 점프 (슛 타이밍에 맞춰!)"
};
const TECHS = [1, 2, 3, "stepback", "fade"];
function hud() {
  const p = state.players[ME], alt = state.mode === "alternate", off = state.offense === ME;
  $("score").textContent = state.score[ME]; $("time").textContent = Math.ceil(state.timeLeft) + "초";
  $("sep").style.display = $("score2").style.display = alt ? "" : "none"; $("score2").textContent = state.score[1];
  $("time").style.color = state.timeLeft < 10 ? "#ff5a4a" : "#ffd24a";
  const role = off ? "off" : "def";
  if (role !== lastRole) { lastRole = role; $("help").innerHTML = HELP[role]; $("bar").style.display = off ? "block" : "none"; }
  $("role").textContent = alt ? (off ? "⚔ 공격" : "🛡 수비") : "공격 연습";
  $("role").style.color = off ? "#ffd24a" : "#7ab8ff";
  const dist = Math.hypot(p.x, C.RIM_Z - p.z); $("dist").textContent = `골대 ${dist.toFixed(1)}m ${dist > C.THREE_PT ? "(2점)" : "(1점)"}  |  최고 ${bestOf(gameMode)}점`;
  $("spr_f").style.width = (p.sprintLeft / 0.5 * 100) + "%"; $("spr_f").style.background = p.sprintOut ? "#c44" : "#7ab8ff";
  const pw = p.charging ? power(p.chargeT) : 0; $("fill").style.width = pw * 100 + "%";
  const ip = hint && off ? idealPower(state, ME) : null; $("ideal").style.display = ip === null ? "none" : "block"; if (ip !== null) $("ideal").style.left = ip * 100 + "%";
  if (msgT > 0) { msgT -= 1 / 60; if (msgT < 0.5) $("msg").style.opacity = msgT * 2; }
  if (capT > 0) { capT -= 1 / 60; if (capT < 0.4) $("caption").style.opacity = Math.max(0, capT / 0.4); }
  // 기술 사용 현황 / 슛 타임
  $("tech").style.display = off ? "flex" : "none";
  if (off) for (const k of TECHS) $("t_" + k).classList.toggle("used", !UNLIMITED[k] && p.used[k] >= TECH_USES);
  const sk = p.shotKind, spec = sk && SHOTMOVES[sk], win = off && spec && p.kindT > 0 && state.ball.mode === "held" && state.ball.holder === ME;
  $("shotwin").style.display = win ? "block" : "none";
  if (win) { $("shotwin_t").textContent = `${sk === "fade" ? "페이드어웨이" : "스텝백"} — 슛 타임!`; $("shotwin_f").style.width = Math.min(100, p.kindT / (spec.dur + spec.window) * 100) + "%"; }
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (running) {
    acc += dt;
    if (online && online.role === "guest") guestTick(now);          // 게스트: 시뮬레이션 없음 (입력 전송 + 스냅샷 렌더)
    else {
      while (acc >= C.FIXED_DT) {
        acc -= C.FIXED_DT;
        // 입력 → 명령 → 시뮬. 온라인 호스트는 cmds[1]을 상대(게스트) 입력으로 교체.
        const cmds = [input.cmd(), online ? (now - online.remote.t < 400 ? online.remote.cmd : cleanCmd()) : think(ai, state, 1, C.FIXED_DT)];
        step(state, cmds, C.FIXED_DT);
        if (online) { online.pendingEv.push(...state.events); online.remote.fresh = false; }
      }
    }
    handleEvents(); hud();
  }
  if (online && online.role === "host" && (running || online.pendingEv.length)) hostSend(now);   // 경기 종료 이벤트도 마지막으로 전달
  view.render(state, ME);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__bb = {
  get ME() { return ME; }, set ME(v) { ME = v; }, get online() { return online; },
  get state() { return state; }, input, idealPower: i => idealPower(state, i), pause: () => { running = false; },
  start: m => { mode = "menu"; start(m || "offense"); },
  newGame: (m, seed = 1) => { gameMode = m; state = createState(seed, m); ai = createAI({ seed }); Object.assign(state.players[1], { ai: true, spd: 1.1 }); },
  setup: o => setupPossession(state, o),
  step: (n = 1) => { for (let i = 0; i < n; i++) step(state, [input.cmd(), think(ai, state, 1, C.FIXED_DT)], C.FIXED_DT); handleEvents(); }
};
