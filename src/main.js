import * as C from "./const.js";
import { createState, step, power, idealPower, setupPossession, SHOTMOVES, TECH_USES, UNLIMITED } from "./sim.js";
import { createAI, think } from "./ai.js";
import { createInput } from "./input.js";
import { createView } from "./view.js";

const canvas = document.getElementById("c");
const $ = id => document.getElementById(id);
const view = createView(canvas), input = createInput(canvas);
const ME = 0;                           // 온라인에서는 자기 번호
const MODE_NAME = { offense: "공격 연습", alternate: "1대1 대전" };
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
    else if (e.type === "move") { caption(mine ? e.name : `AI · ${e.name}`, mine); beep(e.move === 3 ? 240 : e.move === 2 ? 200 : e.move === "stepback" ? 170 : e.move === "fade" ? 150 : 280, 0.16, "sawtooth", 0.06); }
    else if (e.type === "denied") { if (mine) { say("이번 공격에서 이미 쓴 기술!", "#c8c8c8"); beep(120, 0.12, "square", 0.08); } }
    else if (e.type === "layup") beep(380, 0.1, "triangle");
    else if (e.type === "whiff") beep(260, 0.08, "sawtooth", 0.04);
    else if (e.type === "ankle") { say(mine ? "발목 꺾였다! 💥" : "발목 꺾기! 💥", mine ? "#ff7a6a" : "#ff9a4d"); beep(150, 0.25, "square", 0.12); }
    else if (e.type === "block") { say(mine ? "블락!" : "블락 당했다!", mine ? "#7dff9a" : "#ff7a6a"); beep(140, 0.2, "square", 0.15); }
    else if (e.type === "steal") { say(mine ? "스틸 성공!" : "스틸 당했다!", mine ? "#7dff9a" : "#ff7a6a"); beep(180, 0.2, "sawtooth", 0.15); }
    else if (e.type === "miss") { if (mine) say("아쉬워요!", "#ff7a6a"); else say("AI 실패!", "#7dff9a"); }
    else if (e.type === "score") {
      const kind = e.kind === "layup" ? "레이업!" : e.kind === "stepback" ? "스텝백!" : e.kind === "fade" ? "페이드어웨이!" : e.swish ? "SWISH!" : e.pts === 2 ? "외곽슛!" : "굿!";
      if (mine) { say(`${kind} +${e.pts}`, e.swish ? "#7dff9a" : "#ffd24a"); fanfare(); }
      else { say(`AI 득점 +${e.pts}`, "#ff7a6a"); beep(200, 0.3, "sawtooth", 0.1); }
    }
    else if (e.type === "over") endGame();
  }
  state.events.length = 0;
}

function showOverlay(title, sub, buttons) {
  $("title").textContent = title; $("sub").innerHTML = sub; $("btns").style.display = buttons === true ? "flex" : "none"; $("btns2").style.display = buttons === "pause" ? "flex" : "none"; $("colors").style.display = buttons === true ? "flex" : "none"; $("overlay").style.display = "flex";
}
const MENU_SUB = "마우스: 시선 (360° 자유 회전) · WASD 이동 · Shift 달리기<br>공격: 클릭/스페이스 슛 · Q/E/R 드리블 · Z 스텝백 · X 페이드어웨이 (크로스오버 제외, 기술은 공격당 1회) · F/우클릭 레이업<br>수비: 클릭/스페이스 스틸 · F/우클릭 블락 점프";
function endGame() {
  mode = "over"; running = false;
  const [a, b] = state.score; if (a > bestOf(gameMode)) localStorage["bb1v1Best_" + gameMode] = a;
  let res = `${MODE_NAME[gameMode]} — 점수 <b>${a}</b>점 (최고 ${bestOf(gameMode)}점)`;
  let title = "경기 종료";
  if (gameMode === "alternate") { res = `나 <b>${a}</b> : <b>${b}</b> AI`; title = a > b ? "🏆 승리!" : a < b ? "패배…" : "무승부"; }
  showOverlay(title, res + "<br>모드를 선택해 다시 시작", true);
  document.exitPointerLock && document.exitPointerLock();
}
function start(m) {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  if (mode !== "paused") { gameMode = m; state = createState((Math.random() * 1e9) | 0, gameMode); ai = createAI({ seed: (Math.random() * 1e9) | 0 }); input.reset(); lastRole = ""; acc = 0; last = performance.now(); }
  mode = "play"; running = true; $("overlay").style.display = "none"; canvas.requestPointerLock && canvas.requestPointerLock();
}
$("b1").addEventListener("mousedown", e => { e.stopPropagation(); if (mode !== "paused") start("offense"); else start(); });
$("b2").addEventListener("mousedown", e => { e.stopPropagation(); if (mode !== "paused") start("alternate"); else start(); });
const colorBtns = [...document.querySelectorAll("#colors button")];
function setBall(c) { localStorage.bb1v1Ball = c; view.setBallColor(c); colorBtns.forEach(b => b.classList.toggle("sel", b.dataset.c === c)); }
colorBtns.forEach(b => b.addEventListener("mousedown", e => { e.stopPropagation(); setBall(b.dataset.c); }));
setBall(colorBtns.some(b => b.dataset.c === localStorage.bb1v1Ball) ? localStorage.bb1v1Ball : "#e0661c");
$("b3").addEventListener("mousedown", e => { e.stopPropagation(); start(); });
$("b4").addEventListener("mousedown", e => { e.stopPropagation(); mode = "restart"; start(gameMode); });   // 같은 모드로 점수/시간/AI 전부 초기화
$("b5").addEventListener("mousedown", e => { e.stopPropagation(); mode = "menu"; showOverlay("🏀 1인칭 1대1", MENU_SUB, true); });
document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement !== canvas && mode === "play") { mode = "paused"; running = false; showOverlay("일시정지", "계속하거나 처음부터 다시 시작할 수 있어요", "pause"); }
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
    while (acc >= C.FIXED_DT) {
      acc -= C.FIXED_DT;
      // 입력 → 명령 → 시뮬. 온라인에서는 cmds[1]을 상대 입력으로 교체.
      const cmds = [input.cmd(), think(ai, state, 1, C.FIXED_DT)];
      step(state, cmds, C.FIXED_DT);
    }
    handleEvents(); hud();
  }
  view.render(state, ME);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__bb = {
  get state() { return state; }, input, idealPower: i => idealPower(state, i), pause: () => { running = false; },
  start: m => { mode = "menu"; start(m || "offense"); },
  newGame: (m, seed = 1) => { gameMode = m; state = createState(seed, m); ai = createAI({ seed }); },
  setup: o => setupPossession(state, o),
  step: (n = 1) => { for (let i = 0; i < n; i++) step(state, [input.cmd(), think(ai, state, 1, C.FIXED_DT)], C.FIXED_DT); handleEvents(); }
};
