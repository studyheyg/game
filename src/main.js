import * as C from "./const.js";
import { createState, step, power, idealPower } from "./sim.js";
import { createAI, think } from "./ai.js";
import { createInput } from "./input.js";
import { createView } from "./view.js";

const canvas = document.getElementById("c");
const $ = id => document.getElementById(id);
const view = createView(canvas), input = createInput(canvas);
let state = createState((Math.random() * 1e9) | 0), ai = createAI(), running = false, hint = true, acc = 0, last = performance.now();
const ME = 0;                           // 온라인에서는 자기 번호
let msgT = 0, best = +(localStorage.bb1v1Best || 0), mode = "menu";

// 오디오
let ac; const beep = (f, d = 0.1, type = "sine", v = 0.12) => { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + d); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d); };
function say(t, c = "#fff") { const m = $("msg"); m.textContent = t; m.style.color = c; m.style.opacity = 1; msgT = 1.4; }

function handleEvents() {
  for (const e of state.events) {
    if (e.type === "shoot") beep(300, 0.08, "triangle");
    else if (e.type === "bounce") beep(110, 0.12, "sine", 0.2);
    else if (e.type === "dribble") beep(90, 0.07, "sine", 0.15);
    else if (e.type === "rim") beep(520, 0.09, "square", 0.08);
    else if (e.type === "board") beep(220, 0.1, "square", 0.1);
    else if (e.type === "move") beep(e.move === 3 ? 240 : e.move === 2 ? 200 : 280, 0.14, "sawtooth", 0.05);
    else if (e.type === "ankle") { say("발목 꺾기! 💥", "#ff9a4d"); beep(150, 0.25, "square", 0.12); }
    else if (e.type === "layup") beep(380, 0.1, "triangle");
    else if (e.type === "stepback") beep(170, 0.16, "sawtooth", 0.06);
    else if (e.type === "block") { say("블락!", "#ff7a6a"); beep(140, 0.2, "square", 0.15); }
    else if (e.type === "score") { say(e.kind === "layup" ? `레이업! +${e.pts}` : e.kind === "stepback" ? `스텝백! +${e.pts}` : e.kind === "fade" ? `페이드어웨이! +${e.pts}` : e.swish ? `SWISH! +${e.pts}` : e.pts === 2 ? "외곽슛! +2" : "굿! +1", e.swish ? "#7dff9a" : "#ffd24a"); [660, 880, 1100].forEach((f, i) => setTimeout(() => beep(f, 0.12, "triangle"), i * 70)); }
    else if (e.type === "miss") say("아쉬워요!", "#ff7a6a");
    else if (e.type === "steal") { say("스틸 당했다!", "#ff7a6a"); beep(180, 0.2, "sawtooth", 0.15); }
    else if (e.type === "over") endGame();
  }
  state.events.length = 0;
}
function endGame() {
  mode = "over"; running = false; const sc = state.score[ME];
  if (sc > best) { best = sc; localStorage.bb1v1Best = best; }
  $("title").textContent = "경기 종료"; $("sub").innerHTML = `점수 <b>${sc}</b>점 (최고 ${best}점)<br>클릭해서 다시 시작`;
  $("overlay").style.display = "flex"; document.exitPointerLock && document.exitPointerLock();
}
function start() {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  if (mode !== "paused") { state = createState((Math.random() * 1e9) | 0); ai = createAI(); input.reset(); }
  mode = "play"; running = true; $("overlay").style.display = "none"; canvas.requestPointerLock && canvas.requestPointerLock();
}
$("overlay").addEventListener("mousedown", start);
document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement !== canvas && mode === "play") { mode = "paused"; running = false; $("title").textContent = "일시정지"; $("sub").textContent = "클릭해서 계속"; $("overlay").style.display = "flex"; }
});
addEventListener("keydown", e => { if (e.code === "KeyH") hint = !hint; });

function hud() {
  const p = state.players[ME], pw = p.charging ? power(p.chargeT) : 0;
  $("score").textContent = state.score[ME]; $("time").textContent = Math.ceil(state.timeLeft) + "초";
  $("time").style.color = state.timeLeft < 10 ? "#ff5a4a" : "#ffd24a";
  const dist = Math.hypot(p.x, C.RIM_Z - p.z); $("dist").textContent = `골대 ${dist.toFixed(1)}m ${dist > C.THREE_PT ? "(2점)" : "(1점)"}  |  최고 ${best}점`;
  $("fill").style.width = pw * 100 + "%";
  const ip = hint ? idealPower(state, ME) : null; $("ideal").style.display = ip === null ? "none" : "block"; if (ip !== null) $("ideal").style.left = ip * 100 + "%";
  if (msgT > 0) { msgT -= 1 / 60; if (msgT < 0.5) $("msg").style.opacity = msgT * 2; }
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
window.__bb = { idealPower: i => idealPower(state, i), pause: () => { running = false; }, get state() { return state; }, start: () => { start(); }, input, step: (n = 1) => { for (let i = 0; i < n; i++) step(state, [input.cmd(), think(ai, state, 1, C.FIXED_DT)], C.FIXED_DT); handleEvents(); } };
