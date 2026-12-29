// exercise.js — 長者體操（試作，2026-12-11；docs/長者體操_規劃.md v2.5）
//
// 程式只有這一份；每個動作是「資料」：moves/*.json（scripts/exercise_moves.py 從動作腳本產生，
// 內容是一個循環的火柴人關節點、片段表、比對哪些關節、出處）。每週加動作＝加資料，不改程式（規劃 E0）。
//
// 流程：開鏡頭 → MediaPipe 在這台裝置上抓 33 個關節點和人形遮罩（影像不錄、不上傳）
//   → 校正：長輩先擺好起始姿勢不動 1.5 秒，記下「自己的原位」和軀幹長
//   → 教練（火柴人）照軌跡做；長輩的目標外框＝自己的原位＋教練的位移（照軀幹長縮放，所以胖瘦高矮都不影響）
//   → 「停住」時比對：指定關節往目標方向走了一半以上（往旁邊偏不多），停 0.5 秒就算做到；沒做到教練等一下再繼續。
// 鏡像：長輩畫面和教練都左右翻過來顯示（像照鏡子），腳本裡的「左」＝本人的左邊。
// 教練影片（12-12）：工作室照同一份軌跡做的店長示範片（media/index.json；綠幕已換成素色背景，頭尾淡接）。
//   一格對一格跟著時間軸播：放慢就放慢、教練等人就暫停；影片還沒載好或載不到就畫火柴人。
// 去背第二版（12-12）：cutout.js（前後格平滑、骨架範圍、彩色修邊，在顯示晶片上算）；沒有 WebGL2 的裝置用第一版。
//   ?seg=名稱 可以換方法比較（PRESETS）；?debug 時畫面上有按鈕可以直接切換。
// 背景音樂（12-13）：工作室作的 120 拍原創曲（media/bgm.json），音樂在播時時間軸跟著音樂的時鐘走，每個動作都在拍點上開始。
// 每週新動作（12-13，規劃 G2）：moves/index.json 的 launch 日期到了才出現在選單，7 天內標 NEW；?preview 全部顯示。
// 遊戲（12-13，規劃 H）：game.js（第一個「拍泡泡」）；鏡頭、校正、去背、音樂、語音和做操共用。
//   遠近（12-13）：開始前「雙手往兩邊打開」量手臂長，泡泡有近有遠，前面的大泡泡要手往前伸（updateGameHands 估）。
// 選教練（12-25 John：「新版的店長和 m01 都很好，讓使用者切換好了。如果有多模特的動作讓使用者切」）：
//   media/index.json 的 coaches 是每位教練拍過哪些動作；兩位以上拍過的動作，選單上可以選教練（記在這台裝置），
//   只有一位拍過的就用那一位。AI 生成的人物（ai）在畫面下方標出來。最上層的 moves＝第一位，給快取裡的舊版程式用。
import { FilesetResolver, PoseLandmarker } from "./vendor/tasks-vision-1.3.0/vision_bundle.mjs";
import { Cutout, PRESETS, SEG_DEFAULT } from "./cutout.js?v=20261225a";
import { GAMES as GAMES1, LEG_GAMES, MORE_GAMES, MIX_GAMES, Bubbles, Steps, Rope, Dodge, popSound, stepSound, cueSound, whooshSound, handDepth, armsOut }
  from "./game.js?v=20261225a";
const GAMES = { ...GAMES1, ...LEG_GAMES, ...MORE_GAMES, ...MIX_GAMES };

const $ = (id) => document.getElementById(id);
const DEBUG = new URLSearchParams(location.search).has("debug");
const SIM = new URLSearchParams(location.search).has("sim");       // 測試用：不開鏡頭，程式自己扮演跟著做的長輩（隔一回只做到四成）
const PREVIEW = new URLSearchParams(location.search).has("preview");   // 審核用：還沒到上架日的動作、組合操也顯示
const MEDIA_SET = (() => {                // 測試用：?media=名稱 讀 media/名稱.json；?media=none 只用火柴人
  const m = new URLSearchParams(location.search).get("media");
  return m && /^[a-z0-9-]{1,40}$/.test(m) ? m : "index";
})();
let SEG = (() => {                       // 測試用：?seg=名稱（見 cutout.js 的 PRESETS）
  const m = new URLSearchParams(location.search).get("seg");
  return m && Object.hasOwn(PRESETS, m) ? m : SEG_DEFAULT;
})();
const ACK_KEY = "y1-ex-ack";
const TIME_KEY = "y1-ex-time";   // 每個動作做多久（John 12-14）：回數 ×1／×2／×3＝約 30 秒／1 分鐘／1 分半，記在這台裝置
const TIME_MULTS = [1, 2, 3];
const COACH_KEY = "y1-ex-coach";  // 選哪位教練（12-25），記在這台裝置；沒選過＝第一位
// 姿勢（12-14 加 sitstand：坐著開始、中間會站起來，例如站坐慢動作；鏡頭要拍到全身，椅子在身後）
const POSTURE_TEXT = { seated: "坐著做", standing: "站著做（扶椅背）", sitstand: "坐著開始，會站起來" };
const postureText = (p) => POSTURE_TEXT[p] || POSTURE_TEXT.standing;
const PROG_OK = 0.55;        // 往目標走了 55% 以上
const PERP_OK = 0.6;         // 往旁邊偏離不超過 0.6 個軀幹長
const HOLD_OK = 0.5;         // 到位停 0.5 秒算一次
const WAIT_MAX = 5;          // 沒跟上時教練最多等 5 秒
const DET_INTERVAL = 33;     // 最多每秒 30 次辨識
const SLOW_RATE = 0.75;      // 放慢一點（12-13 起 0.7 → 0.75：配 90 拍的慢版音樂，動作才會在拍點上）

// MediaPipe 33 點 → 腳本的點名（neck 用兩肩中點）
const MP = { nose: 0, r_sho: 12, r_elb: 14, r_wri: 16, l_sho: 11, l_elb: 13, l_wri: 15, r_hip: 24, r_knee: 26, r_ank: 28,
  l_hip: 23, l_knee: 25, l_ank: 27, r_eye: 5, l_eye: 2, r_ear: 8, l_ear: 7, l_hand: 19, r_hand: 20 };   // hand＝食指（遊戲用）
const BONES = [["l_sho", "l_elb"], ["l_elb", "l_wri"], ["r_sho", "r_elb"], ["r_elb", "r_wri"],
  ["l_hip", "l_knee"], ["l_knee", "l_ank"], ["r_hip", "r_knee"], ["r_knee", "r_ank"]];
const PART = { l_wri: "左手", r_wri: "右手", l_elb: "左手", r_elb: "右手", l_knee: "左腳", r_knee: "右腳",
  l_ank: "左腳", r_ank: "右腳", l_hip: "身體", r_hip: "身體" };
const COL = { l: "#e67e22", r: "#2e86de", body: "#34495e", outline: "rgba(255,255,255,.55)", ok: "rgba(46,204,113,.85)" };

const S = {
  moves: [], move: null, track: null, idx: {}, restF: 0, trackTorso: 1, bounds: null,
  stream: null, landmarker: null, loading: null, delegate: "",
  opt: { slow: false, cut: true, voice: true, bgm: false }, noCam: false,
  PW: 320, PH: 180, FW: 640, FH: 360, lastVT: -1, lastDet: 0, detTimes: [], slowSince: 0, dark: false, lastLuma: 0,
  det: null, hist: [], rest: null, torso: 0, maskReady: false, maskOk: false, badMask: 0, switching: false,
  phase: "idle", run: null, msg: { text: "", good: false, until: 0 }, raf: 0,
  coaches: [], coach: "", cv: { info: null, coach: null, bg: "#f1e9db", sampled: false },
  cut: null, cutStep: 0, game: null,
};

// ── 畫面切換 ─────────────────────────────────────────────────
function show(id) {
  for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== id;
}

function caption(text, { good = false, hold = 0 } = {}) {
  S.msg = { text, good, until: hold ? performance.now() + hold * 1000 : 0 };
  const el = $("st-msg");
  el.textContent = text || "";
  el.classList.toggle("good", !!good);
}

function softCaption(text) {             // 不蓋掉還在顯示期限內的「很好！」或提示
  if (performance.now() < S.msg.until) return;
  if (S.msg.text !== text) caption(text);
}

// ── 語音（瀏覽器內建的中文語音；之後換成工作室的店長口令錄音） ─────────
let zhVoice = null;
function pickVoice() {
  if (!window.speechSynthesis) return;
  const vs = speechSynthesis.getVoices();
  zhVoice = vs.find((v) => /zh[-_]TW/i.test(v.lang)) || vs.find((v) => /^zh/i.test(v.lang)) || null;
}
if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function say(text) {
  if (!S.opt.voice || !text || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = zhVoice ? zhVoice.lang : "zh-TW";
  if (zhVoice) u.voice = zhVoice;
  u.rate = 0.9;
  if (text.trim()) {                          // 口令出來時背景音樂壓低，說完再回來
    const id = ++BGM.speak;
    const back = () => { if (BGM.speak === id) { clearTimeout(BGM.duckTimer); bgmDuck(false); } };
    bgmDuck(true);
    u.onend = u.onerror = () => setTimeout(back, 200);
    clearTimeout(BGM.duckTimer);
    BGM.duckTimer = setTimeout(back, 2000 + text.length * 400);   // 有些瀏覽器不一定會通知說完了
  }
  speechSynthesis.speak(u);
}

// ── 背景音樂（12-13，John 選第 3 首「熱帶浩室」）──────────────────────
// 工作室自己作的 120 拍原創曲：media/bgm.json 指到兩個檔（正常版、放慢用的 90 拍慢版，音高一樣），
//   用 Web Audio 在 [loopStart, loopEnd] 之間無縫重複（studio/exercise_coach/bgm_loop_1213.py 做的接縫）。
// 對拍：教練每段動作的長度都是半拍（0.5 秒）的倍數。音樂在播時，時間軸改跟著音樂的時鐘走：
//   倒數完剛好是樂句開頭（runAt），之後每個動作都在拍點上開始；教練等長輩等完，等到下一拍才接上。
//   音樂位置 m 一律用「正常版的秒數」（慢版檔案秒數 × 0.75），所以一拍永遠是 0.5，時間軸 r.t 和 m 走一樣快。
// 音訊時鐘不走（裝置出問題、iPhone 被電話打斷）就改回畫面時鐘，只是不對拍，動作照常。
const BGM_VOL = 0.5, BGM_DUCK = 0.2;   // 音樂比口令小；說話時再壓低約 8dB
const BGM = { info: null, ctx: null, duck: null, buf: {}, loading: {}, cur: null, t0: 0, m0: 0, k: 1,
  speak: 0, duckTimer: 0, ducked: false, gen: 0, broken: false };

async function loadBgmInfo() {
  try {
    const r = await fetch("media/bgm.json", { cache: "no-cache" });
    if (r.ok) BGM.info = await r.json();
  } catch (e) { /* 沒有音樂就不放 */ }
  $("opt-bgm-l").hidden = !BGM.info;
}

function bgmUnlock() {                     // 要在按鈕裡做：手機要使用者按過才肯出聲
  try {
    if (!BGM.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (navigator.audioSession) { try { navigator.audioSession.type = "playback"; } catch (e) { /* 舊版 */ } }   // iPhone 靜音開關打開也聽得到
      BGM.ctx = new AC({ latencyHint: "playback" });
      BGM.duck = BGM.ctx.createGain();
      BGM.duck.gain.value = BGM_VOL;
      BGM.duck.connect(BGM.ctx.destination);
      BGM.sfx = BGM.ctx.createGain();          // 遊戲音效（不跟著口令壓低）
      BGM.sfx.gain.value = 0.6;
      BGM.sfx.connect(BGM.ctx.destination);
    }
    BGM.gen += 1;                            // 上一次「停完就休眠」的計時不要算到這一次
    if (BGM.ctx.state !== "running") BGM.ctx.resume().catch(() => {});
    const s = BGM.ctx.createBufferSource();  // iPhone：按鈕裡先播一小段無聲
    s.buffer = BGM.ctx.createBuffer(1, 1, 22050);
    s.connect(BGM.ctx.destination);
    s.start();
    return true;
  } catch (e) { console.warn(e); return false; }
}

function bgmVer() { return BGM.info && (S.opt.slow ? BGM.info.slow : BGM.info.normal); }

function bgmLoad() {                       // 下載＋解碼，同一個檔只做一次
  const v = bgmVer();
  if (!v || !BGM.ctx) return null;
  if (BGM.buf[v.src]) return Promise.resolve(BGM.buf[v.src]);
  if (!BGM.loading[v.src]) {
    BGM.loading[v.src] = fetch(v.src)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
      .then((ab) => new Promise((ok, bad) => BGM.ctx.decodeAudioData(ab, ok, bad)))
      .then((b) => (BGM.buf[v.src] = b))
      .catch((e) => { console.warn("背景音樂載不到", e); delete BGM.loading[v.src]; return null; });
  }
  return BGM.loading[v.src];
}

function audT(now) {                       // 畫面時間 now（performance.now）那一刻耳朵聽到的音訊時間
  const c = BGM.ctx;
  if (c.getOutputTimestamp) {
    const ts = c.getOutputTimestamp();
    if (ts.performanceTime > 0) return ts.contextTime + (now - ts.performanceTime) / 1000;
  }
  return c.currentTime - (c.outputLatency || c.baseLatency || 0) + (now - performance.now()) / 1000;
}

function bgmClock(now) {                   // 音樂現在的位置 m（正常版秒數，不繞回）；沒在播就是 null
  if (!BGM.cur || BGM.broken || BGM.ctx.state !== "running") return null;
  return BGM.m0 + (audT(now) - BGM.t0) * BGM.k;
}

function bgmPlay(now, m) {                 // 從位置 m 開始放，讓 now 那一刻剛好聽到 m（之後照常往前走）
  const v = bgmVer(), buf = v && BGM.buf[v.src], c = BGM.ctx;
  if (!buf || !c || c.state !== "running") return false;
  bgmStop(0);
  const ts = c.currentTime + 0.1, at = audT(now), Lf = v.loopEnd - v.loopStart;
  const m0 = m + (ts - at) * v.k;
  let off = m0 / v.k;                       // 檔案秒數；內容每 Lf 秒重複，繞進檔案裡
  while (off >= v.loopEnd) off -= Lf;
  while (off < 0) off += Lf;
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = buf;
  src.loop = true;
  src.loopStart = v.loopStart;
  src.loopEnd = v.loopEnd;
  g.gain.setValueAtTime(0, ts);
  g.gain.linearRampToValueAtTime(1, ts + 0.4);
  src.connect(g);
  g.connect(BGM.duck);
  src.start(ts, off);
  BGM.cur = { src, g };
  BGM.t0 = ts; BGM.m0 = m0; BGM.k = v.k;
  return true;
}

function bgmTryStart(now) {                // 倒數或做操中、音樂載好了還沒在播 → 從對拍的位置接進來
  const v = bgmVer();
  if (!S.opt.bgm || BGM.cur || BGM.broken || !v || !BGM.buf[v.src] || !S.run) return;
  const runAt = BGM.info.runAt;
  let m;
  if (S.phase === "countdown") m = runAt - Math.max(0, 3.2 - (now - S.run.t0) / 1000) * v.k;
  else if (S.phase === "run") m = runAt + S.run.t;
  else return;
  if (bgmPlay(now, m) && S.phase === "run") S.run.lastM = m;
}

function bgmStop(sec) {
  const cur = BGM.cur, c = BGM.ctx;
  BGM.cur = null;
  if (!cur) return;
  const t = c.currentTime, end = t + Math.max(0.02, sec);
  try {
    const g = cur.g.gain;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); }
    g.linearRampToValueAtTime(0, end);
    cur.src.stop(end + 0.05);
  } catch (e) { /* 已經停了 */ }
  const gen = BGM.gen;                      // 停完讓音訊休眠（省電）；中間又按了開始就不休眠
  setTimeout(() => { if (!BGM.cur && BGM.gen === gen && c.state === "running") c.suspend().catch(() => {}); }, sec * 1000 + 500);
}

function bgmDuck(on) {
  if (!BGM.duck || BGM.ducked === on) return;
  BGM.ducked = on;
  const g = BGM.duck.gain, t = BGM.ctx.currentTime;
  if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); }
  g.setTargetAtTime(on ? BGM_DUCK : BGM_VOL, t, on ? 0.06 : 0.3);
}

function bgmBeatErr(m) {                   // 測試用：動作的拍和音樂的拍差幾毫秒（−250～250）
  const x = (((m - BGM.info.runAt - S.run.t) % 0.5) + 0.5) % 0.5;
  return Math.round((x >= 0.25 ? x - 0.5 : x) * 1000);
}

// ── 動作清單 ─────────────────────────────────────────────────
function localDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
async function loadMenu() {
  loadBgmInfo();
  const r = await fetch("moves/index.json", { cache: "no-cache" });
  const idx = await r.json();
  S.moves = idx.moves;
  S.combos = idx.combos || [];
  S.coaches = [];
  if (MEDIA_SET !== "none") {
    try {
      const mr = await fetch(`media/${MEDIA_SET}.json`, { cache: "no-cache" });
      if (mr.ok) {
        const mj = await mr.json();      // 測試清單（?media=）是舊格式：只有 moves＝一位教練
        const list = Array.isArray(mj.coaches) && mj.coaches.length ? mj.coaches : [{ id: "coach", name: "教練", moves: mj.moves || {} }];
        S.coaches = list.filter((co) => co && co.id && co.moves);
      }
    } catch (e) { /* 沒有影片就用火柴人 */ }
  }
  S.coach = loadCoach();
  renderMenu();
}

// 時間長短：約幾秒 → 給長輩看的字（30 秒、1 分鐘、1 分半…）
function fmtSecs(s) {
  if (s < 45) return `${Math.max(10, Math.round(s / 10) * 10)} 秒`;
  const h = Math.round(s / 30);
  return `${Math.floor(h / 2)} 分${h % 2 ? "半" : "鐘"}`;
}
function loadMult() {
  try { const v = Number(localStorage.getItem(TIME_KEY)); return TIME_MULTS.includes(v) ? v : 1; } catch (e) { return 1; }
}
function loadCoach() {
  let v = "";
  try { v = localStorage.getItem(COACH_KEY) || ""; } catch (e) { /* 私密模式 */ }
  return S.coaches.some((co) => co.id === v) ? v : (S.coaches[0] ? S.coaches[0].id : "");
}
function setCoach(v) {
  S.coach = v;
  try { localStorage.setItem(COACH_KEY, v); } catch (e) { /* 私密模式 */ }
  renderMenu();
}
function coachesOf(id) { return S.coaches.filter((co) => co.moves[id]); }
function coachFor(id) {                  // 選的那位有拍這個動作就用她，沒有就用第一位有拍的
  const pick = S.coaches.find((co) => co.id === S.coach);
  return pick && pick.moves[id] ? pick : coachesOf(id)[0] || null;
}
function setMult(v) {
  S.mult = v;
  try { localStorage.setItem(TIME_KEY, String(v)); } catch (e) { /* 私密模式 */ }
  renderMenu();
}

// 選教練（12-25）：只有兩位以上教練拍過的動作才換；按鈕跟著 media/index.json 的 coaches 長出來
function renderCoachSel(multi) {
  const box = $("coachsel");               // 快取裡的舊 index.html 沒有這一區也不會壞
  if (!box) return;
  box.hidden = !multi.length;
  const row = $("coach-btns"), note = $("coach-note");
  row.textContent = "";
  for (const co of S.coaches.filter((x) => multi.some((m) => x.moves[m.id]))) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = co.name;
    const on = co.id === S.coach;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", () => setCoach(co.id));
    row.append(b);
  }
  const ai = S.coaches.filter((co) => co.ai).map((co) => co.name);
  note.textContent = `${multi.map((m) => `「${m.name}」`).join("")}可以換教練，其他動作只有一位教練。`
    + (ai.length ? `${ai.join("、")}是 AI 生成的人物。` : "");
}

function renderMenu() {
  const mult = S.mult;
  for (const b of document.querySelectorAll("#timesel button")) {
    const on = Number(b.dataset.mult) === mult;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  }
  const ul = $("moves");
  ul.textContent = "";
  // 每週上新動作（規劃 G2）：到上架日（長輩裝置的日期）才出現；上架 7 天內標 NEW、排在最前面
  const today = localDate(new Date());
  const first = S.moves.reduce((a, m) => (m.launch && m.launch < a ? m.launch : a), "9999");
  const isNew = (m) => m.launch && m.launch > first && m.launch <= today && daysBetween(m.launch, today) < 7;
  const shown = S.moves.filter((m) => PREVIEW || !m.launch || m.launch <= today);
  shown.sort((a, b) => Number(isNew(b)) - Number(isNew(a)));
  renderCoachSel(shown.filter((m) => coachesOf(m.id).length > 1));
  for (const m of shown) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.className = "move";
    const t = document.createElement("b");
    t.textContent = m.name;
    if (isNew(m) || (m.launch && m.launch > today)) {
      const tag = document.createElement("em");
      tag.className = "newtag";
      tag.textContent = m.launch > today ? `${m.launch.slice(5).replace("-", "/")} 上架` : "NEW";
      t.append(" ", tag);
    }
    const d = document.createElement("span");
    d.textContent = `${postureText(m.posture)}・${m.level}・`
      + (m.cycle ? `約 ${fmtSecs(m.cycle * m.reps * mult)}（${m.reps * mult} 回）` : `${m.reps * mult} 回`)
      + (coachesOf(m.id).length > 1 ? `・教練：${coachFor(m.id).name}` : "");
    const src = document.createElement("span");
    src.textContent = `動作參考：${m.source.org}〈${m.source.title}〉${m.source.item || ""}`;
    b.append(t, d, src);
    b.addEventListener("click", () => start(m.id));
    li.append(b);
    ul.append(li);
  }
  // 組合操（12-13 John：動作太簡單 → 連著做；12-14：約 3 個、1 分鐘內）：本週組合操只在那一週（launch～until）出現
  const byId = Object.fromEntries(S.moves.map((m) => [m.id, m]));
  const combos = S.combos.filter((c) => c.items.every((it) => byId[it.id])
    && (PREVIEW || (c.launch <= today && (!c.until || today <= c.until))));
  const cl = $("combos") || document.createElement("ul");      // 舊的 index.html（快取）沒有這一區也不會壞
  cl.textContent = "";
  for (const c of combos) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.className = "move combo";
    const t = document.createElement("b");
    t.textContent = c.name;
    if (c.launch > today || (PREVIEW && c.until)) {
      const tag = document.createElement("em");
      tag.className = "newtag";
      const md = (x) => x.slice(5).replace("-", "/");
      tag.textContent = c.launch > today ? `${md(c.launch)} 上架` : `到 ${md(c.until)}`;
      t.append(" ", tag);
    }
    const d = document.createElement("span");
    const secs = c.items.every((it) => byId[it.id].cycle)
      ? c.items.reduce((a, it) => a + byId[it.id].cycle * it.reps * mult, 0) + (c.gap || 4) * (c.items.length - 1)
      : c.secs * mult;
    d.textContent = `${postureText(c.posture)}・${c.items.length} 個動作・約 ${fmtSecs(secs)}`;
    const list = document.createElement("span");
    list.textContent = c.items.map((it) => byId[it.id].name + (isNew(byId[it.id]) ? "（新）" : "")).join(" → ");
    b.append(t, d, list);
    b.addEventListener("click", () => startCombo(c.id));
    li.append(b);
    cl.append(li);
  }
  for (const id of ["combos", "combos-h", "moves-h"]) if ($(id)) $(id).hidden = !combos.length;
  const gl = $("games");
  gl.textContent = "";
  for (const g of Object.values(GAMES)) {
    if (g.preview && !PREVIEW) continue;                     // 審核中的遊戲（12-14 踏步環島、坐著跳繩）
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.className = "move game";
    const t = document.createElement("b");
    t.textContent = g.name;
    if (g.preview) {
      const tag = document.createElement("em");
      tag.className = "newtag";
      tag.textContent = "審核中";
      t.append(" ", tag);
    }
    const d = document.createElement("span");
    d.textContent = `${g.stand ? "站著玩（一手扶椅背）" : "坐著玩"}・${g.fixed ? fmtSecs(g.secs) : `約 ${fmtSecs(g.secs * mult)}`}`
      + (g.stand ? "・鏡頭要拍到腳" : g.legs ? "・鏡頭要拍到膝蓋" : "");
    const h = document.createElement("span");
    h.textContent = g.hint || g.cue;
    b.append(t, d, h);
    b.addEventListener("click", () => startGame(g.id));
    li.append(b);
    gl.append(li);
  }
}

// ── 鏡頭和辨識 ───────────────────────────────────────────────
async function openCamera() {
  if (S.stream) return;
  if (!window.isSecureContext || !navigator.mediaDevices) throw new Error("要用 https 網址打開才能使用鏡頭");
  S.stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  const v = $("cam");
  v.srcObject = S.stream;
  await v.play();
  const vw = v.videoWidth || 640, vh = v.videoHeight || 480;
  S.PW = 320; S.PH = Math.round(320 * vh / vw);
  S.FW = Math.min(960, vw); S.FH = Math.round(S.FW * vh / vw);
  proc.width = S.PW; proc.height = S.PH;
  frame.width = S.FW; frame.height = S.FH;
}

function closeCamera() {
  if (S.stream) for (const t of S.stream.getTracks()) t.stop();
  S.stream = null;
  $("cam").srcObject = null;
}

let fileset = null;
// 姿勢模型：lite（5.8MB）；去背方法指定 full（9.4MB，手腳比較不會被切掉）時用大一號。不去背時一律 lite（比較快）
function poseModel() { return (S.opt.cut && PRESETS[SEG].pose) || "lite"; }

async function createLandmarker(delegate) {
  if (!fileset) fileset = await FilesetResolver.forVisionTasks(new URL("vendor/tasks-vision-1.3.0/wasm", location.href).href);
  const model = poseModel();
  const lm = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: new URL(`models/pose_landmarker_${model}.task`, location.href).href, delegate },
    runningMode: "VIDEO", numPoses: 1, outputSegmentationMasks: S.opt.cut && poseMaskNeeded(),
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  S.delegate = delegate; S.poseModel = model;
  return lm;
}

async function loadLandmarker() {
  if (S.landmarker && S.poseModel !== poseModel() && !S.switching) {      // 換了去背方法、要用另一個姿勢模型
    const old = S.landmarker;
    S.landmarker = null; S.loading = null;
    try { old.close(); } catch (e) { /* 不影響 */ }
  }
  if (S.landmarker) return;
  if (!S.loading) {
    S.loading = (async () => {
      const forceCpu = new URLSearchParams(location.search).has("cpu");
      try {
        S.landmarker = await createLandmarker(forceCpu ? "CPU" : "GPU");
      } catch (e) {
        console.warn("GPU 不能用，改用 CPU", e);
        S.landmarker = await createLandmarker("CPU");
      }
    })();
  }
  try { await S.loading; } catch (e) { S.loading = null; throw e; }
}

function poseMaskNeeded() { return !S.cut || S.cut.needsPoseMask; }

// 去背第二版：有 WebGL2 就用 cutout.js；載不到專門去背模型就改用姿勢模型的人形
async function prepareCut() {
  if (!S.cut) {
    try { S.cut = new Cutout(PRESETS[SEG]); }
    catch (e) { console.warn("這台裝置不能用 WebGL2，去背用第一版", e); S.cut = null; return; }
  }
  try { await S.cut.load(fileset, S.delegate || "GPU"); }
  catch (e) { console.warn("去背模型載不到，改用姿勢模型的人形", e); S.cut.o.src = "pose"; }
  S.cut.reset();
}

async function nextSeg() {                 // 除錯用：換下一種去背方法
  const names = Object.keys(PRESETS), btn = $("st-seg");
  SEG = names[(names.indexOf(SEG) + 1) % names.length];
  if (S.cut) S.cut.close();
  S.cut = null; S.maskReady = false; S.cutStep = 0;
  btn.textContent = `去背：${PRESETS[SEG].label}…`;
  await prepareCut();
  if (S.stream) await loadLandmarker();                                    // 大一號／一般姿勢模型要換的話在這裡換
  if (S.landmarker) await S.landmarker.setOptions({ outputSegmentationMasks: S.opt.cut && poseMaskNeeded() });
  btn.textContent = `去背：${PRESETS[SEG].label}`;
}

// 有些裝置（和沒有顯示卡的瀏覽器）用 GPU 時讀不回人形遮罩，遮罩全是 0：連續幾次都這樣就改用 CPU
function maskLooksBroken(f) {
  let mx = 0;
  for (let i = 0; i < f.length; i += 17) if (f[i] > mx) mx = f[i];
  return mx < 0.05;
}

function switchToCpu() {
  if (S.switching || S.delegate === "CPU") return;
  S.switching = true;
  const old = S.landmarker;
  S.landmarker = null;
  setTimeout(async () => {
    try { old.close(); } catch (e) { /* 不影響 */ }
    try { S.landmarker = await createLandmarker("CPU"); }
    catch (e) { console.warn("CPU 也不能用", e); }
    S.switching = false;
  }, 0);
}

const proc = document.createElement("canvas");    // 給辨識用的小圖（320 寬，遮罩也是這個大小）
const pctx = proc.getContext("2d", { willReadFrequently: true });
const frame = document.createElement("canvas");   // 和遮罩同一格的大圖（去背時顯示這張，人形和遮罩才對得齊）
const fctx = frame.getContext("2d");
const mask = document.createElement("canvas");
const mctx = mask.getContext("2d");
let maskData = null;

function detect(now) {
  const v = $("cam");
  if (!S.landmarker || !S.stream || v.readyState < 2 || v.currentTime === S.lastVT || now - S.lastDet < DET_INTERVAL) return;
  S.lastVT = v.currentTime;
  S.lastDet = now;
  pctx.drawImage(v, 0, 0, S.PW, S.PH);
  if (S.opt.cut && !S.cut) fctx.drawImage(v, 0, 0, S.FW, S.FH);
  S.landmarker.detectForVideo(proc, now, (res) => onResult(res, now));
  S.detTimes.push(now);
  while (S.detTimes.length && now - S.detTimes[0] > 1000) S.detTimes.shift();
}

function onResult(res, now) {
  const lm = res.landmarks && res.landmarks[0];
  if (lm) {
    const pts = {};
    for (const [n, i] of Object.entries(MP)) {
      const p = lm[i];
      const inside = p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 0.98;
      pts[n] = [p.x * S.PW, p.y * S.PH, inside ? (p.visibility ?? 1) : 0];
    }
    pts.neck = mid(pts.l_sho, pts.r_sho);
    S.det = { pts, t: now };
    const wl = res.worldLandmarks && res.worldLandmarks[0];      // 3D（公尺、以兩邊屁股中間為原點）：遊戲估手往前伸多遠用
    if (wl) { const w = {}; for (const [n, i] of Object.entries(MP)) w[n] = [wl[i].x, wl[i].y, wl[i].z]; S.det.world = w; }
  } else {
    S.det = null;
  }
  const m = res.segmentationMasks && res.segmentationMasks[0];
  if (S.opt.cut && m && S.delegate === "GPU" && !S.maskOk) {
    let bad = true;
    try { bad = maskLooksBroken(m.getAsFloat32Array()); } catch (e) { bad = true; }
    if (!bad) S.maskOk = true;
    else if (lm && ++S.badMask > 8) { switchToCpu(); return; }
    if (bad) return;
  }
  if (S.opt.cut && S.cut) {
    if (S.cut.lost) { S.cut = null; S.maskReady = false; return; }   // WebGL 被收回：改用第一版
    const v = $("cam");
    if (S.cut.update(v, v.videoWidth, v.videoHeight, now, lm || null, m || null)) S.maskReady = true;
    return;
  }
  if (S.opt.cut && m) {
    if (mask.width !== m.width || mask.height !== m.height || !maskData) {
      mask.width = m.width; mask.height = m.height;
      maskData = mctx.createImageData(m.width, m.height);
      maskData.data.fill(255);
    }
    const f = m.getAsFloat32Array();
    const d = maskData.data;
    for (let i = 0, j = 3; i < f.length; i++, j += 4) d[j] = f[i] * 255;
    mctx.putImageData(maskData, 0, 0);
    S.maskReady = true;
  }
}

function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.min(a[2], b[2])]; }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

function checkLight(now) {                // 太暗時提醒開燈（每 1.5 秒看一次）
  if (now - S.lastLuma < 1500 || !S.stream) return;
  S.lastLuma = now;
  const d = pctx.getImageData(0, 0, S.PW, S.PH).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 16) sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  S.dark = sum / (d.length / 16) < 55;
}

function checkSpeed(now) {                // 去背太吃力時一步一步減（規劃 A4）：先關修邊 → 改用姿勢模型的人形 → 不去背
  const fps = S.detTimes.length;
  if (!S.opt.cut || S.phase !== "run" || S.noCam) { S.slowSince = 0; return; }
  if (fps >= 7) { S.slowSince = 0; return; }
  if (!S.slowSince) S.slowSince = now;
  else if (now - S.slowSince > 4000) {
    S.slowSince = 0;
    if (S.cut && S.cut.o.refine) { S.cut.o.refine = false; S.cutStep = 1; return; }
    if (S.cut && S.cut.o.src !== "pose") {
      S.cut.o.src = "pose"; S.cutStep = 2;
      S.landmarker.setOptions({ outputSegmentationMasks: true });
      return;
    }
    S.opt.cut = false;
    $("opt-cut").checked = false;
    S.landmarker.setOptions({ outputSegmentationMasks: false });
    caption("這台裝置比較吃力，已改成不去背", { hold: 3 });
  }
}

// ── 動作 ─────────────────────────────────────────────────────
function srcText(meta) {
  return `動作參考：${meta.source.org}〈${meta.source.title}〉${meta.source.item || ""}｜試作版`
    + (!S.cv.info ? "，教練是火柴人，之後換成店長" : S.cv.coach && S.cv.coach.ai ? `｜教練是 AI 生成的人物` : "");
}

function startCombo(cid) {
  const def = S.combos.find((c) => c.id === cid);
  start(def.items[0].id, { def, i: 0, tracks: null, results: [] });
}

async function start(id, combo = null) {
  const meta = S.moves.find((m) => m.id === id);
  S.combo = combo;
  S.opt.slow = $("opt-slow").checked;
  S.opt.cut = $("opt-cut").checked;
  S.opt.voice = $("opt-voice").checked;
  bgmStop(0);
  BGM.broken = false;
  S.opt.bgm = !!BGM.info && $("opt-bgm").checked && bgmUnlock();
  if (S.opt.bgm) bgmLoad();                  // 鏡頭、辨識程式在準備的時候一起下載（約 1.6MB）
  say(" ");                                  // iPhone：第一次說話要在按鈕裡
  coachVideo(id);                            // 也在按鈕裡開始載影片（iPhone 要按過才肯載）
  S.track = null;
  S.phase = "loading";
  show("stage");
  resize();
  $("st-name").textContent = meta.name;
  $("st-count").textContent = "";
  $("st-src").textContent = srcText(meta);
  caption("準備中…");
  loop();
  try {
    if (combo) {                             // 組合操：一開始就把每個動作的資料都拿好，換動作時不用等
      combo.tracks = await Promise.all(combo.def.items.map(async (it) => {
        const r = await fetch(`moves/${it.id}.json`, { cache: "no-cache" });
        if (!r.ok) throw new Error(it.id);
        return Object.assign(await r.json(), { reps: it.reps * S.mult });
      }));
      setTrack(combo.tracks[0]);
    } else {
      const r = await fetch(`moves/${id}.json`, { cache: "no-cache" });
      const tr = await r.json();
      tr.reps *= S.mult;                     // 使用者選的長短（×1／×2／×3）
      setTrack(tr);
    }
  } catch (e) {
    caption("動作資料讀不到，請檢查網路");
    return;
  }
  S.noCam = false;
  if (SIM) { S.PW = 320; S.PH = 240; S.FW = 640; S.FH = 480; S.rest = null; S.hist = []; S.phase = "calibrate"; return; }
  try {
    caption("打開鏡頭…（第一次會問你可不可以用鏡頭，請按「允許」）");
    await openCamera();
    caption(`載入辨識程式…（第一次約 ${poseModel() === "full" ? 24 : 20}MB，請稍候）`);
    await loadLandmarker();
    if (S.opt.cut) await prepareCut();
    await S.landmarker.setOptions({ outputSegmentationMasks: S.opt.cut && poseMaskNeeded() });
  } catch (e) {
    console.warn(e);
    closeCamera();
    const why = e && e.name === "NotAllowedError" ? "沒有允許使用鏡頭" : (e && e.message) || "鏡頭打不開";
    if (window.inApp && window.inApp.app) {               // 12-18：在 LINE／FB 裡面打開的，鏡頭被擋 → 可以只跟教練做，或看怎麼換瀏覽器
      if (!confirm("在 App 裡面打開的網頁不能用鏡頭。\n\n按「確定」：不開鏡頭，只跟著教練做。\n按「取消」：看怎麼改用手機的瀏覽器打開。")) {
        backToMenu(); window.inApp.show(true); return;
      }
    } else if (!confirm(`${why}。\n\n要不開鏡頭，只跟著教練做嗎？`)) { backToMenu(); return; }
    S.noCam = true;
  }
  S.rest = null; S.hist = []; S.maskReady = false;
  if (S.noCam) beginCountdown(); else S.phase = "calibrate";
}

function setTrack(tr) {
  S.track = tr;
  S.idx = Object.fromEntries(tr.names.map((n, i) => [n, i]));
  S.restF = tr.segments[0].f0;
  const f = tr.frames[S.restF], I = S.idx;
  const sm = [(f[I.l_sho][0] + f[I.r_sho][0]) / 2, (f[I.l_sho][1] + f[I.r_sho][1]) / 2];
  const hm = [(f[I.l_hip][0] + f[I.r_hip][0]) / 2, (f[I.l_hip][1] + f[I.r_hip][1]) / 2];
  S.trackTorso = Math.hypot(sm[0] - hm[0], sm[1] - hm[1]);
  // 畫面上的腳可能比 0 低（腳往前伸，斜看下來會變低），地板線放在最低點
  let minX = -0.6, maxX = 0.6, minY = 0, maxY = 0;
  for (const fr of tr.frames) for (const p of fr) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  if (tr.chair && tr.chair.top) minX = Math.min(minX, tr.chair.top[0] - 0.5);
  S.bounds = { minX, maxX, minY: minY - 0.08, maxY: maxY + 0.25 };
}

function needPoints() {
  const need = new Set(["l_sho", "r_sho", "l_hip", "r_hip"]);
  for (const tr of S.combo ? S.combo.tracks : [S.track]) {      // 組合操：每個動作要看的點都要先看得到
    for (const s of tr.segments) if (s.compare) for (const n of s.compare.points) need.add(n);
    if (tr.posture !== "seated") { need.add("l_ank"); need.add("r_ank"); }   // 站著、會站起來的都要拍到腳
  }
  return [...need];
}

const GAME_NEED = ["l_sho", "r_sho", "l_hip", "r_hip", "l_elb", "r_elb", "l_wri", "r_wri"];
function gameNeed() {                        // 踏步、跳繩看膝蓋；站著的還要看到腳踝
  const c = S.game.cfg;
  return c.stand ? [...GAME_NEED, "l_knee", "r_knee", "l_ank", "r_ank"] : c.legs ? [...GAME_NEED, "l_knee", "r_knee"] : GAME_NEED;
}

function calibrate(now) {
  const startCue = S.game ? (S.game.cfg.stand ? "站在椅子旁邊，一手扶椅背，站好" : S.game.cfg.legs ? "坐好，兩腳踩地" : "坐好，雙手放大腿")
    : S.track.segments[0].cue || "擺好準備姿勢";
  const need = S.game ? gameNeed() : needPoints();
  const det = S.det;
  if (!det) { S.hist = []; softCaption((S.game ? !S.game.cfg.stand : S.track.posture !== "standing") ? "看不到人，請坐到鏡頭前面" : "看不到人，請站到鏡頭前面"); return; }
  const missing = need.filter((n) => !(det.pts[n] && det.pts[n][2] >= 0.5));
  if (missing.length) {
    S.hist = [];
    if (missing.some((n) => /knee|ank/.test(n))) softCaption("看不到腳，請把裝置放遠一點，或往後退一點");
    else if (missing.some((n) => /wri|elb/.test(n))) softCaption("看不到手，請移到畫面中間");
    else softCaption("請讓上半身都在畫面裡");
    return;
  }
  const torso = dist(mid(det.pts.l_sho, det.pts.r_sho), mid(det.pts.l_hip, det.pts.r_hip));
  if (torso < 0.07 * S.PH) { S.hist = []; softCaption("離鏡頭太遠了，請靠近一點"); return; }
  if (torso > 0.5 * S.PH) { S.hist = []; softCaption("太靠近了，請把裝置放遠一點"); return; }
  S.hist.push(det);
  while (S.hist.length && now - S.hist[0].t > 1500) S.hist.shift();
  const steady = S.hist.length >= 6 && now - S.hist[0].t > 1200 && need.every((n) => {
    const xs = S.hist.map((h) => h.pts[n]);
    const mx = xs.reduce((a, p) => a + p[0], 0) / xs.length, my = xs.reduce((a, p) => a + p[1], 0) / xs.length;
    return xs.every((p) => Math.hypot(p[0] - mx, p[1] - my) < 0.06 * torso);
  });
  softCaption(`${startCue}，不要動…${S.dark ? "（光線有點暗，開燈會更準）" : ""}`);
  if (!steady) return;
  const rest = {};
  for (const n of [...Object.keys(MP), "neck"]) {
    if (!S.hist.every((h) => h.pts[n])) continue;            // 測試用假長輩沒有食指的點
    const xs = S.hist.map((h) => h.pts[n]);
    rest[n] = [xs.reduce((a, p) => a + p[0], 0) / xs.length, xs.reduce((a, p) => a + p[1], 0) / xs.length, 1];
  }
  S.rest = rest;
  S.torso = dist(mid(rest.l_sho, rest.r_sho), mid(rest.l_hip, rest.r_hip));
  const off = S.game ? gameRoomCheck() : roomCheck();
  if (off) { S.rest = null; S.hist = []; caption(off, { hold: 2 }); return; }
  if (S.game && S.game.cfg.spread) beginSpread(now); else beginCountdown();
}

// 動作做到最大時（例如雙手舉高），手腳會不會跑出畫面？會的話先請長輩調整位置
function roomCheck() {
  if (!S.combo) return roomCheck1();
  const cur = S.track;                       // 組合操：每個動作都檢查一次
  for (const tr of S.combo.tracks) {
    setTrack(tr);
    const off = roomCheck1();
    if (off) { setTrack(cur); return off; }
  }
  setTrack(cur);
  return "";
}

function roomCheck1() {
  const mx = 0.03 * S.PW, my = 0.03 * S.PH;
  for (const seg of S.track.segments) {
    if (!seg.compare) continue;
    const tgt = userTarget(seg.f1);
    for (const n of seg.compare.points) {
      const [x, y] = tgt[n];
      if (y < my) return "做動作時手會超出畫面上面：請把裝置放遠一點，或放高一點";
      if (y > S.PH - my) return "做動作時腳會超出畫面下面：請把裝置放遠一點，或放低一點";
      if (x < mx || x > S.PW - mx) return "做動作時會超出畫面旁邊：請移到畫面中間";
    }
  }
  return "";
}

function beginCountdown() {
  S.phase = "countdown";
  S.run = { t0: performance.now() };
  caption("準備好了！", { good: true, hold: 1 });
  say("準備，三、二、一，開始");
  bgmTryStart(performance.now());            // 有音樂：倒數完（3.2 秒後）剛好是樂句開頭
}

function countdown(now) {
  const m = bgmClock(now);
  const left = m !== null ? (BGM.info.runAt - m) / BGM.k : 3.2 - (now - S.run.t0) / 1000;
  const big = $("st-big");
  big.hidden = left <= 0;
  big.textContent = String(Math.max(1, Math.ceil(left)));
  if (left > 0) return;
  S.phase = "run";
  if (S.game) { startGamePlay(now, m); return; }
  S.run = { cycle: 0, t: m !== null ? m - BGM.info.runAt : 0, last: now, lastM: m, stall: 0,
    seg: -1, hold: null, wait: null, ok: 0, holds: 0 };
  updateCount();
}

function judged() { return S.track.segments.some((s) => s.type === "hold" && s.compare); }   // 畫圈這種鏡頭不判斷

function updateCount() {
  const r = S.run, reps = S.track.reps, c = S.combo;
  $("st-count").textContent = (c ? `動作 ${c.i + 1}/${c.tracks.length}｜` : "")
    + `第 ${Math.min(r.cycle + 1, reps)} / ${reps} 回` + (S.noCam || !judged() ? "" : `｜做到 ${r.ok} 次`);
}

// 組合操：一個動作做完，空 COMBO 的 gap 秒（8 拍）換下一個。時間軸接著走（變成負的，到 0 開始），所以還是踩在拍子上
function comboNext(over) {
  const c = S.combo, r = S.run;
  c.results.push({ name: S.track.name, reps: S.track.reps, ok: r.ok, holds: r.holds, judged: judged() });
  c.i += 1;
  const tr = c.tracks[c.i];
  setTrack(tr);
  coachVideo(tr.id);
  S.run = { cycle: 0, t: over - (c.def.gap || 4), last: r.last, lastM: r.lastM, stall: 0,
    seg: -1, hold: null, wait: null, ok: 0, holds: 0 };
  $("st-name").textContent = tr.name;
  $("st-src").textContent = srcText(S.moves.find((m) => m.id === tr.id) || tr);
  updateCount();
  const last = c.i === c.tracks.length - 1;
  caption(`${last ? "最後一個" : "下一個"}：${tr.name}`, { hold: 3 });
  say(`${last ? "最後一個" : "下一個"}，${tr.name}`);
}

function clockStep(r, now, rate) {             // 這一格時間軸要走多少：有音樂跟著音樂的時鐘走，沒有就用畫面時間
  const real = Math.min(0.1, (now - r.last) / 1000);
  r.last = now;
  let dt = real * rate;
  const m = bgmClock(now);
  if (m !== null) {
    if (r.lastM != null) {
      const d = m - r.lastM;
      if (d > 0) { dt = Math.min(1, d); r.stall = 0; }
      else if ((r.stall += real) > 0.4) { BGM.broken = true; console.warn("音訊時鐘不走，改用畫面時鐘"); }
      else dt = 0;
    }
    r.lastM = m;
  } else r.lastM = null;
  return { real, dt, m };
}

function advance(now) {
  const r = S.run, tr = S.track;
  const n = tr.frames.length;
  const ck = clockStep(r, now, S.opt.slow ? SLOW_RATE : 1);
  const real = ck.real, m = ck.m;
  let dt = ck.dt;
  if (r.wait) {                                   // 教練在「停住」最後一格等長輩
    const w = r.wait;
    w.elapsed += real;
    if (!w.go) {
      if (r.hold && r.hold.ok) { if ((w.afterOk += real) > 0.6) w.go = true; }
      else if (w.elapsed > WAIT_MAX) { caption("沒關係，我們繼續", { hold: 1.5 }); w.go = true; }
      if (w.go && m !== null) {                   // 有音樂：等到下一拍再接上
        const x = (((m - BGM.info.runAt - r.t) % 0.5) + 0.5) % 0.5;
        w.until = x > 0 ? m + 0.5 - x : m;
      }
    }
    if (!w.go || (m !== null && w.until != null && m < w.until)) return Math.min(n - 1, Math.floor(r.t * tr.fps));
    dt = m !== null && w.until != null ? m - w.until : 0;   // 過了拍點的那一點點補上
    r.wait = null;
  }
  r.t += dt;
  if (r.t < 0) return S.restF;                    // 組合操換動作的空檔：教練停在準備姿勢
  let f = Math.floor(r.t * tr.fps);
  if (f >= n) {
    r.cycle += 1;
    if (r.cycle >= tr.reps) {
      if (S.combo && S.combo.i + 1 < S.combo.tracks.length) { comboNext(r.t - n / tr.fps); return S.restF; }
      finish();
      return n - 1;
    }
    r.t -= n / tr.fps;
    f = Math.max(0, Math.floor(r.t * tr.fps));
    r.seg = -1;
    updateCount();
  }
  const si = tr.segments.findIndex((s) => f >= s.f0 && f <= s.f1);
  if (si !== r.seg) {
    const prev = tr.segments[r.seg];
    if (prev && prev.type === "hold" && r.hold && !r.hold.ok && !S.noCam && !r.hold.waited) {
      r.hold.waited = true;                       // 停住結束還沒做到：教練等一下，給提示
      r.wait = { elapsed: 0, afterOk: 0 };
      r.t = (prev.f1 + 0.5) / tr.fps;
      caption(prev.compare.hint, { hold: 2.5 });
      say(prev.compare.hint);
      return prev.f1;
    }
    r.seg = si;
    const seg = tr.segments[si];
    if (seg.type === "hold") { r.hold = { seg, ok: false, okTime: 0 }; r.holds += 1; }
    else r.hold = null;
    if (seg.cue) { softCaption(seg.cue); say(seg.cue); }
  }
  return f;
}

function judge(now, dt) {
  const r = S.run;
  const h = r && r.hold;
  if (!h || h.ok || S.noCam || !S.rest) return null;
  const ev = evaluate(h.seg);
  if (!ev) return null;
  h.okTime = ev.all ? h.okTime + dt : 0;
  if (h.okTime >= HOLD_OK) {
    h.ok = true;
    r.ok += 1;
    updateCount();
    caption("很好！", { good: true, hold: 1.2 });
    say("很好");
  }
  return ev;
}

// 比對（規劃 C2）：目標＝自己的原位＋教練的位移×（自己的軀幹長／教練的軀幹長）
function userTarget(fi) {
  const tf = S.track.frames[fi], rf = S.track.frames[S.restF], s = S.torso / S.trackTorso, out = {};
  for (const [n, i] of Object.entries(S.idx)) {
    const r = S.rest[n] || S.rest.neck;
    out[n] = [r[0] + (tf[i][0] - rf[i][0]) * s, r[1] - (tf[i][1] - rf[i][1]) * s];
  }
  return out;
}

function evaluate(seg) {
  if (!S.det) return { all: false, pts: {} };
  const tgt = userTarget(seg.f1);
  const pts = {};
  let all = true;
  for (const n of seg.compare.points) {
    const p = S.det.pts[n], r = S.rest[n], D = [tgt[n][0] - r[0], tgt[n][1] - r[1]];
    if (!p || p[2] < 0.3) { pts[n] = { prog: 0, ok: false, miss: true }; all = false; continue; }
    const u = [p[0] - r[0], p[1] - r[1]];
    const dd = D[0] * D[0] + D[1] * D[1];
    let prog, perp;
    if (dd < (0.12 * S.torso) ** 2) { prog = Math.hypot(u[0], u[1]) < 0.4 * S.torso ? 1 : 0; perp = 0; }
    else {
      prog = (u[0] * D[0] + u[1] * D[1]) / dd;
      const c = Math.max(0, Math.min(1, prog));
      perp = Math.hypot(u[0] - D[0] * c, u[1] - D[1] * c) / S.torso;
    }
    const ok = prog >= PROG_OK && perp <= PERP_OK;
    pts[n] = { prog, perp, ok };
    if (!ok) all = false;
  }
  return { all, pts };
}

function finish() {
  S.phase = "done";
  cvid.pause();
  bgmStop(2.5);
  $("dn-again").textContent = "再做一次";
  const r = S.run, tr = S.track;
  closeCamera();
  say("做完了，很棒");
  $("dn-title").textContent = "做完了！";
  $("dn-text").textContent = S.noCam || !judged()
    ? `「${tr.name}」做了 ${tr.reps} 回。`
    : `「${tr.name}」做了 ${tr.reps} 回，鏡頭看到你做到 ${r.ok} 次（共 ${r.holds} 次）。`;
  if (S.combo) {
    const c = S.combo;
    c.results.push({ name: tr.name, reps: tr.reps, ok: r.ok, holds: r.holds, judged: judged() });
    $("dn-title").textContent = "整套做完了！";
    $("dn-text").textContent = `「${c.def.name}」${c.results.length} 個動作都做完了：`
      + c.results.map((x) => `${x.name} ${x.reps} 回` + (S.noCam || !x.judged ? "" : `（做到 ${x.ok} 次）`)).join("、") + "。";
  }
  show("done");
}

function backToMenu() {
  S.phase = "idle";
  cvid.pause();
  cancelAnimationFrame(S.raf);
  S.raf = 0;
  closeCamera();
  if (window.speechSynthesis) speechSynthesis.cancel();
  bgmStop(0.3);
  bgmDuck(false);
  $("st-big").hidden = true;
  S.game = null;
  S.combo = null;
  show("menu");
}

// 測試用的假長輩：照教練的軌跡、慢 0.6 秒，身體比教練大 1.1 倍；第 2、4… 回只做到四成（測提示和等待）
function simDetect(now) {
  if (now - S.lastDet < 66) return;
  S.lastDet = now;
  const tr = S.track, sc = 45, cx = S.PW / 2, cy = S.PH * 0.8;
  let f = S.restF, amp = 1;
  if (S.phase === "run" && S.run) {
    f = Math.max(0, Math.floor((S.run.t - 0.6) * tr.fps));
    if (S.run.cycle % 2 === 1) amp = 0.4;
  }
  const rf = tr.frames[S.restF], cf = tr.frames[Math.min(f, tr.frames.length - 1)], pts = {};
  for (const n of Object.keys(MP)) {
    if (!(n in S.idx)) continue;
    const i = S.idx[n], x = rf[i][0] + (cf[i][0] - rf[i][0]) * amp, y = rf[i][1] + (cf[i][1] - rf[i][1]) * amp;
    pts[n] = [cx + x * sc * 1.1 + (Math.random() - 0.5), cy - y * sc * 1.1 + (Math.random() - 0.5), 0.9];
  }
  pts.neck = mid(pts.l_sho, pts.r_sho);
  S.det = { pts, t: now };
  S.detTimes.push(now);
  while (S.detTimes.length && now - S.detTimes[0] > 1000) S.detTimes.shift();
}

// ── 畫面 ─────────────────────────────────────────────────────
const view = $("view");
const ctx = view.getContext("2d");
const layer = document.createElement("canvas");
const lctx = layer.getContext("2d");
let W = 0, H = 0, DPR = 1, L = null;

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = view.clientWidth; H = view.clientHeight;
  view.width = Math.round(W * DPR); view.height = Math.round(H * DPR);
  const land = W >= H * 1.1;
  L = S.game ? { land, coach: null, user: { x: 0, y: 0, w: W, h: H } } : land
    ? { land, coach: { x: 0, y: 0, w: W * 0.42, h: H }, user: { x: W * 0.42, y: 0, w: W * 0.58, h: H } }
    : { land, coach: { x: 0, y: 0, w: W, h: H * 0.42 }, user: { x: 0, y: H * 0.42, w: W, h: H * 0.58 } };
}
window.addEventListener("resize", () => { if (S.phase !== "idle") resize(); });

function videoRect() {                    // 長輩畫面放進右邊（或下面）的區塊，保持比例
  const u = L.user, ar = S.FW / S.FH;
  let w = u.w, h = u.w / ar;
  if (h > u.h) { h = u.h; w = h * ar; }
  return { x: u.x + (u.w - w) / 2, y: u.y + (u.h - h) / 2, w, h };
}

function toScreen(p, vr) {                // 辨識小圖的座標 → 畫面（左右鏡像）
  return [vr.x + vr.w - p[0] * vr.w / S.PW, vr.y + p[1] * vr.h / S.PH];
}

function background(r) {
  const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  if (S.game) { g.addColorStop(0, "#bfe6ff"); g.addColorStop(0.8, "#eaf7ff"); g.addColorStop(0.8, "#cfe9c5"); g.addColorStop(1, "#b5dca8"); }   // 遊戲：天空和草地
  else { g.addColorStop(0, "#fdf6e9"); g.addColorStop(0.78, "#efe3cf"); g.addColorStop(0.78, "#c9b18f"); g.addColorStop(1, "#b89c77"); }
  ctx.fillStyle = g;
  ctx.fillRect(r.x, r.y, r.w, r.h);
}

function capsule(c, a, b, w, color) {
  c.strokeStyle = color; c.lineWidth = w; c.lineCap = "round";
  c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
}

function drawFigure(c, P, unit, { outline = false, okSet = null } = {}) {
  // P(name) → 畫面座標；unit＝一個軀幹長幾像素
  const body = outline ? COL.outline : COL.body;
  const limb = (n) => outline ? (okSet && okSet.has(n) ? COL.ok : COL.outline) : (n[0] === "l" ? COL.l : COL.r);
  const w = unit * (outline ? 0.30 : 0.17);
  c.fillStyle = body;
  c.beginPath();
  const q = ["l_sho", "r_sho", "r_hip", "l_hip"].map(P);
  c.moveTo(q[0][0], q[0][1]); for (const p of q.slice(1)) c.lineTo(p[0], p[1]); c.closePath();
  if (outline) { c.lineWidth = w * 0.6; c.strokeStyle = body; c.lineJoin = "round"; c.stroke(); } else c.fill();
  for (const [a, b] of BONES) capsule(c, P(a), P(b), w, limb(b));
  const nose = P("nose"), neck = P("neck");
  const hx = nose[0] + (nose[0] - neck[0]) * 0.15, hy = nose[1] + (nose[1] - neck[1]) * 0.25;
  capsule(c, neck, [hx, hy], w * 0.8, body);
  c.beginPath(); c.arc(hx, hy, unit * 0.2, 0, Math.PI * 2);
  if (outline) { c.lineWidth = w * 0.5; c.strokeStyle = body; c.stroke(); } else { c.fillStyle = "#f2d2b6"; c.fill(); }
}

function drawChair(c, seatY, x0, x1, backTop, floorY, unit) {
  c.fillStyle = "#8d6e63";
  c.fillRect(x0 + (x1 - x0) * 0.08, backTop, (x1 - x0) * 0.84, seatY - backTop);        // 椅背
  c.fillStyle = "#6d4c41";
  c.fillRect(x0, seatY, x1 - x0, unit * 0.1);                                            // 椅面
  c.fillRect(x0 + unit * 0.03, seatY, unit * 0.07, floorY - seatY);                      // 椅腳
  c.fillRect(x1 - unit * 0.10, seatY, unit * 0.07, floorY - seatY);
}

// ── 教練影片 ─────────────────────────────────────────────────
const cvid = $("coach-vid");
function coachVideo(id) {
  const co = coachFor(id), m = co ? co.moves[id] : null;
  const cv = { info: m, coach: co, bg: (m && m.bg) || "#f1e9db", sampled: false };
  S.cv = cv;
  cvid.pause();
  if (!m) { cvid.removeAttribute("src"); cvid.load(); return; }
  cvid.muted = true;
  cvid.playbackRate = 1;
  cvid.src = m.src;
  cvid.addEventListener("error", () => { if (S.cv === cv) cv.info = null; }, { once: true });   // 載不到 → 火柴人
  cvid.play().then(() => { if (S.phase !== "run") cvid.pause(); }).catch(() => {});
}

function coachVideoReady() { return S.cv.info && cvid.readyState >= 2 && cvid.videoWidth > 0; }

function syncCoachVideo(fi) {               // 影片跟著時間軸：差太多就跳過去；教練在等人時停在那一格
  const tr = S.track, fps = S.cv.info.fps || tr.fps, dur = tr.frames.length / fps;
  const running = S.phase === "run" && S.run && !S.run.wait && S.run.t >= 0;   // 組合操換動作的空檔（t<0）停在第 0 格
  const want = running ? S.run.t : (fi + 0.5) / fps;
  const d = Math.abs(cvid.currentTime - want);
  if (running) {
    const rate = S.opt.slow ? SLOW_RATE : 1;
    if (cvid.playbackRate !== rate) cvid.playbackRate = rate;
    if (d > 0.25 && d < dur - 0.25 && !cvid.seeking) cvid.currentTime = want;   // 接近頭尾交界的不算差（影片自己會繞回去）
    if (cvid.paused) cvid.play().catch(() => {});
  } else {
    if (!cvid.paused) cvid.pause();
    if (d > 0.07 && !cvid.seeking) cvid.currentTime = want;
  }
}

function drawCoachVideo(r) {
  const vw = cvid.videoWidth, vh = cvid.videoHeight;
  if (!S.cv.sampled) {                       // 教練區底色＝影片左上角的顏色（壓縮後會差一點點，取樣才不會看到方框）
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(cvid, 2, 2, 12, 12, 0, 0, 1, 1);
      const p = x.getImageData(0, 0, 1, 1).data;
      S.cv.bg = `rgb(${p[0]},${p[1]},${p[2]})`;
    } catch (e) { /* 用預設底色 */ }
    S.cv.sampled = true;
  }
  ctx.fillStyle = S.cv.bg;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const bottom = r.y + r.h * (L.land ? 0.93 : 0.99);
  const top = r.y + (L.land ? 36 : 46);       // 讓出上面的標題列，舉高的手和頭才不會被蓋到
  const s = Math.min(r.w / vw, (bottom - top) / vh);
  const w = vw * s, h = vh * s, x = r.x + (r.w - w) / 2, y = bottom - h;
  ctx.save();
  ctx.translate(x + w, y);
  ctx.scale(-1, 1);                          // 鏡像，像照鏡子（和長輩畫面一樣）
  ctx.drawImage(cvid, 0, 0, w, h);
  ctx.restore();
}

function drawCoach(fi) {
  const r = L.coach, tr = S.track, b = S.bounds, f = tr.frames[fi];
  if (coachVideoReady()) {
    syncCoachVideo(fi);
    drawCoachVideo(r);
    const co = S.cv.coach;                   // 12-25：寫教練的名字；AI 生成的人物要標出來
    ctx.fillStyle = "rgba(0,0,0,.45)";
    ctx.font = `700 ${Math.max(14, Math.min(r.w, r.h) * 0.045)}px sans-serif`;
    ctx.fillText(co ? (co.ai ? `${co.name}（AI 生成）` : co.name) : "教練", r.x + 14, r.y + r.h - (L.land ? 44 : 12));
    return;
  }
  if (S.cv.info && cvid.paused === false && S.phase !== "run") cvid.pause();
  background(r);
  const floorY = r.y + r.h * (L.land ? 0.9 : 0.94);
  const unit = Math.min(r.w * 0.86 / (b.maxX - b.minX), (floorY - r.y - r.h * 0.12) / (b.maxY - b.minY));
  const cx = r.x + r.w / 2 + (b.maxX + b.minX) / 2 * unit;                  // 整個動作範圍置中
  const X = (x) => cx - x * unit, Y = (y) => floorY - (y - b.minY) * unit;   // x 取負號：鏡像，像照鏡子
  if (tr.chair.seat) {
    const s = tr.chair.seat;
    drawChair(ctx, Y(s), X(0.5), X(-0.5), Y(s + 1.05), Y(0), unit);
  } else if (tr.chair.top) {
    const t = tr.chair.top;
    drawChair(ctx, Y(0.93), X(t[0] + 0.32), X(t[0] - 0.32), Y(t[1]), Y(0), unit);
  }
  const P = (n) => n === "neck" ? [X(f[S.idx.neck][0]), Y(f[S.idx.neck][1])] : [X(f[S.idx[n]][0]), Y(f[S.idx[n]][1])];
  drawFigure(ctx, P, unit);
  ctx.fillStyle = "rgba(0,0,0,.45)";
  ctx.font = `700 ${Math.max(14, unit * 0.16)}px sans-serif`;
  ctx.fillText("教練", r.x + 14, r.y + r.h - (L.land ? 44 : 12));
}

function drawUser(fi, ev) {
  const r = L.user, vr = videoRect(), v = $("cam");
  const cut = S.opt.cut && S.maskReady && !S.noCam && !SIM;
  const blur = cut && S.cut && S.cut.o.bg === "blur";        // 背景模糊：真的房間（和椅子）還在，不畫假椅子
  if (cut || S.noCam) background(r); else { ctx.fillStyle = "#111"; ctx.fillRect(r.x, r.y, r.w, r.h); }
  if (S.noCam) {
    ctx.fillStyle = "rgba(0,0,0,.5)";
    ctx.font = "700 22px sans-serif";
    ctx.fillText("沒有開鏡頭：跟著教練做就好", r.x + 20, r.y + r.h / 2);
    return;
  }
  const unit = S.torso * vr.h / S.PH;
  if (cut && S.rest && !blur) userChair(vr, unit);
  if (layer.width !== Math.round(vr.w * DPR) || layer.height !== Math.round(vr.h * DPR)) {
    layer.width = Math.round(vr.w * DPR); layer.height = Math.round(vr.h * DPR);
  }
  if (SIM) { ctx.fillStyle = "#333"; ctx.fillRect(vr.x, vr.y, vr.w, vr.h); }
  else {
  lctx.save();
  lctx.clearRect(0, 0, layer.width, layer.height);
  lctx.translate(layer.width, 0); lctx.scale(-1, 1);
  lctx.globalCompositeOperation = "source-over";
  if (cut && S.cut) {
    S.cut.render(layer.width, layer.height);
    lctx.drawImage(S.cut.canvas, 0, 0, layer.width, layer.height);
  } else {
    lctx.drawImage(cut ? frame : v, 0, 0, layer.width, layer.height);
    if (cut) { lctx.globalCompositeOperation = "destination-in"; lctx.drawImage(mask, 0, 0, layer.width, layer.height); }
  }
  lctx.restore();
  ctx.drawImage(layer, vr.x, vr.y, vr.w, vr.h);
  }

  if (S.track && S.rest && (S.phase === "run" || S.phase === "countdown")) {      // 目標外框（規劃 C1）
    const seg = S.run && S.run.hold ? S.run.hold.seg : null;
    const tgt = userTarget(seg ? seg.f1 : fi);
    const okSet = new Set(ev ? Object.entries(ev.pts).filter(([, o]) => o.ok).map(([n]) => n) : []);
    if (S.run && S.run.hold && S.run.hold.ok) for (const n of seg.compare.points) okSet.add(n);
    const P = (n) => toScreen(tgt[n], vr);
    drawFigure(ctx, P, unit, { outline: true, okSet });
    if (seg) for (const n of seg.compare.points) {                  // 目標圈：把手（腳）放進圈圈裡
      const p = P(n);
      ctx.beginPath(); ctx.arc(p[0], p[1], unit * 0.22, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(3, unit * 0.05);
      ctx.strokeStyle = okSet.has(n) ? COL.ok : "rgba(255,215,0,.95)";
      ctx.stroke();
    }
  }
  if (DEBUG && S.det) {
    const P = (n) => toScreen(S.det.pts[n], vr);
    for (const [a, b] of BONES) capsule(ctx, P(a), P(b), 3, "#0ff");
  }
}

function userChair(vr, unit) {
  const R = S.rest, P = (p) => toScreen(p, vr);
  const hips = P(mid(R.l_hip, R.r_hip)), sho = P(mid(R.l_sho, R.r_sho));
  const ank = R.l_ank && R.r_ank ? P(mid(R.l_ank, R.r_ank)) : [hips[0], hips[1] + unit * 0.95];
  if (S.game ? !S.game.cfg.stand : S.track.posture !== "standing") {   // 坐著、站坐（椅子在身後）
    drawChair(ctx, hips[1] + unit * 0.12, hips[0] - unit * 0.55, hips[0] + unit * 0.55, sho[1] + unit * 0.15,
      Math.max(ank[1], hips[1] + unit * 0.5), unit);
  } else {
    const w = P(R.r_wri);                     // 站姿：椅子在右手底下（畫面上是鏡像）
    const cx = w[0] + unit * 0.2;
    drawChair(ctx, w[1] + unit * 0.5, cx - unit * 0.34, cx + unit * 0.34, w[1] + unit * 0.02, ank[1] + unit * 0.05, unit);
  }
}

let lastFrameT = 0;
function loop() {
  if (S.raf) return;
  const step = (now) => {
    S.raf = requestAnimationFrame(step);
    const dt = lastFrameT ? Math.min(0.1, (now - lastFrameT) / 1000) : 0;
    lastFrameT = now;
    if (S.game) { gameFrame(now); return; }
    if (!S.track) return;
    if (SIM) simDetect(now);
    else if (S.stream) { detect(now); checkLight(now); checkSpeed(now); }
    let fi = S.restF, ev = null;
    if (S.opt.bgm && !BGM.cur) bgmTryStart(now);
    if (S.phase === "calibrate") calibrate(now);
    else if (S.phase === "countdown") countdown(now);
    else if (S.phase === "run") {
      fi = advance(now);
      if (S.phase !== "run") return;
      ev = judge(now, dt);
      const h = S.run.hold, big = $("st-big");
      if (S.run.t < 0) { big.hidden = false; big.textContent = String(Math.max(1, Math.ceil(-S.run.t))); }
      else if (h && !h.ok && !S.run.wait) {
        const left = (h.seg.f1 + 1) / S.track.fps - S.run.t;
        big.hidden = false; big.textContent = String(Math.max(1, Math.ceil(left)));
      } else big.hidden = true;
      if (performance.now() >= S.msg.until && S.msg.good) caption("");
    }
    if (S.phase === "idle" || S.phase === "done") return;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawCoach(fi);
    drawUser(fi, ev);
    if (DEBUG) {
      const d = $("st-debug");
      d.hidden = false;
      d.textContent = [`辨識 ${S.delegate} ${S.poseModel || ""} ${S.detTimes.length} 次/秒`, `去背 ${S.opt.cut ? "開" : "關"}${S.dark ? "（暗）" : ""}`
        + (S.opt.cut ? (S.cut ? ` ${SEG}｜${S.cut.o.src}${S.cut.o.refine ? "＋修邊" : ""} ${S.cut.ms.toFixed(1)}ms${S.cutStep ? "（太慢已減）" : ""}` : " 第一版") : ""),
        `軀幹 ${S.torso.toFixed(1)}px`,
        ...(S.opt.bgm ? [(() => {
          const v = bgmVer(), m = bgmClock(now);
          if (!BGM.cur || m === null) return `音樂 ${BGM.broken ? "時鐘不走，已改畫面時鐘" : v && BGM.buf[v.src] ? "載好了" : "載入中"}（${BGM.ctx ? BGM.ctx.state : "-"}）`;
          const pos = (m / BGM.k - v.loopStart) % (v.loopEnd - v.loopStart) + v.loopStart;
          return `音樂 ${pos.toFixed(2)}s${BGM.k !== 1 ? " 慢版" : ""}${BGM.ducked ? " 壓低" : ""}`
            + (S.phase === "run" && S.run ? `｜拍差 ${bgmBeatErr(m)}ms${S.run.wait ? (S.run.wait.go ? " 等下一拍" : " 教練等人") : ""}` : "");
        })()] : []),
        ...(S.cv.info ? [`影片（${S.cv.coach ? S.cv.coach.id : "-"}） ${coachVideoReady() ? cvid.currentTime.toFixed(2) + "s" + (cvid.paused ? " 停" : "") + (cvid.playbackRate !== 1 ? ` ×${cvid.playbackRate}` : "") : "載入中"}｜時間軸 ${S.run && typeof S.run.t === "number" ? S.run.t.toFixed(2) + "s" : "-"}`] : []),
        ...(ev ? Object.entries(ev.pts).map(([n, o]) =>
          `${n} ${o.miss ? "看不到" : `${(o.prog * 100).toFixed(0)}% 偏${(o.perp || 0).toFixed(2)}`} ${o.ok ? "✓" : ""}`) : [])].join("\n");
    }
  };
  S.raf = requestAnimationFrame(step);
}

// ── 遊戲（規劃 H；12-13 第一個：拍泡泡）────────────────────────────
const PRAISE = ["很好", "好棒", "厲害", "繼續加油", "太棒了"];

async function startGame(id) {
  const cfg = GAMES[id];
  S.opt.slow = false;                        // 遊戲自己會調速度；音樂用正常版
  S.opt.cut = $("opt-cut").checked;
  S.opt.voice = $("opt-voice").checked;
  bgmStop(0);
  BGM.broken = false;
  const audio = bgmUnlock();                 // 音效也要用（就算不放音樂）
  S.opt.bgm = !!BGM.info && $("opt-bgm").checked && audio;
  if (S.opt.bgm) bgmLoad();
  say(" ");
  S.track = null;
  cvid.pause();
  S.cv = { info: null, bg: "#f1e9db", sampled: false };
  // cal：「雙手往兩邊打開」量的手臂長度（遠近用）；hz：兩手往前伸了幾成（平滑過）；sc：人變大變小的比例
  S.game = { cfg, secs: cfg.fixed ? cfg.secs : cfg.secs * S.mult, play: null, arm: 0, saidAt: 0, cal: null, depth: false, sc: 1,
    hz: { l: null, r: null }, hands: {}, handsT: 0, spread: null, hintAt: 0, frontSaid: false };
  S.phase = "loading";
  show("stage");
  resize();
  $("st-name").textContent = cfg.name;
  $("st-count").textContent = "";
  $("st-src").textContent = cfg.src;
  caption("準備中…");
  loop();
  S.noCam = false;
  S.rest = null; S.hist = []; S.maskReady = false; S.simHand = null;
  if (SIM) { S.PW = 320; S.PH = 240; S.FW = 640; S.FH = 480; S.phase = "calibrate"; return; }
  try {
    caption("打開鏡頭…（第一次會問你可不可以用鏡頭，請按「允許」）");
    await openCamera();
    caption(`載入辨識程式…（第一次約 ${poseModel() === "full" ? 24 : 20}MB，請稍候）`);
    await loadLandmarker();
    if (S.opt.cut) await prepareCut();
    await S.landmarker.setOptions({ outputSegmentationMasks: S.opt.cut && poseMaskNeeded() });
  } catch (e) {
    console.warn(e);
    closeCamera();
    const why = e && e.name === "NotAllowedError" ? "沒有允許使用鏡頭" : (e && e.message) || "鏡頭打不開";
    if (window.inApp && window.inApp.app) { window.inApp.show(true); backToMenu(); return; }   // 12-18：在 LINE／FB 裡面，教他換瀏覽器
    alert(`${why}。\n\n遊戲要用鏡頭看你的手，請允許使用鏡頭後再試一次。`);
    backToMenu();
    return;
  }
  if (!S.game || S.game.cfg !== cfg || S.phase !== "loading") return;   // 準備中按了結束
  S.phase = "calibrate";
}

function gameRoomCheck() {                  // 先粗估手臂長（雙手放大腿時的上臂），看「伸手搆得到」的地方大部分在畫面裡
  const R = S.rest, cfg = S.game.cfg;
  if (cfg.stand) {                           // 站著：頭、腳都要在畫面裡
    if (Math.max(R.l_ank[1], R.r_ank[1]) > 0.96 * S.PH) return "腳太靠近畫面下面：請把裝置放遠一點，或放低一點";
    if (R.nose && R.nose[1] < 0.06 * S.PH) return "頭太靠近畫面上面：請把裝置放遠一點，或放高一點";
  } else if (cfg.legs && Math.max(R.l_knee[1], R.r_knee[1]) > 0.94 * S.PH) {   // 踏步、跳繩：膝蓋不要貼著畫面下緣（抬腳時才看得到變化）
    return "腳太靠近畫面下面：請把裝置放遠一點，或放高一點";
  }
  if (cfg.kind === "dodge" || cfg.branches) { // 左閃右閃、閃樹枝：頭上要有空間（從上面飛來），兩邊彎過去還在畫面裡
    const c = (R.l_sho[0] + R.r_sho[0]) / 2;
    if (R.nose && R.nose[1] < 0.12 * S.PH) return "頭太靠近畫面上面：請把裝置放遠一點，或放高一點";
    if (c - 0.9 * S.torso < 0 || c + 0.9 * S.torso > S.PW) return `往旁邊彎會超出畫面：請${cfg.stand ? "站" : "坐"}到畫面中間`;
  }
  if (cfg.kind !== "bubbles") return "";
  const up = (dist(R.l_sho, R.l_elb) + dist(R.r_sho, R.r_elb)) / 2;
  S.game.arm = Math.max(0.95 * S.torso, Math.min(1.2 * S.torso, 1.9 * up));
  const b = new Bubbles({ torso: S.torso, reach: { l: S.game.arm, r: S.game.arm }, PW: S.PW, PH: S.PH });
  return b.roomFraction(R) < 0.6 ? "手伸出去會超出畫面：請把裝置放遠一點，或坐到畫面中間" : "";
}

// 「雙手往兩邊打開」：量手臂打直時上臂、前臂的長度（遠近要用），也確認手伸出去還在畫面裡。15 秒做不到就算了，只玩旁邊的泡泡
function beginSpread(now) {
  S.phase = "spread";
  S.game.spread = { t0: now, hist: [], done: 0 };
  caption("雙手往兩邊打開，像飛機一樣", { hold: 2.5 });
  say("雙手往兩邊打開，像飛機一樣");
}

function median(a) { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }

function spreadStep(now) {
  const G = S.game, sp = G.spread, det = S.det;
  if (sp.done) {                             // 量好了：等手放下來（最多 3 秒）再倒數
    const down = det && ["l", "r"].every((s) => det.pts[s + "_wri"][1] > det.pts[s + "_sho"][1] + 0.4 * S.torso);
    if (down || now - sp.done > 3000) beginCountdown();
    return;
  }
  if (now - sp.t0 > 15000) {
    G.cal = null; G.depth = false;
    caption("沒關係，我們開始玩", { hold: 1.5 });
    beginCountdown();
    return;
  }
  const a = det && armsOut(det.pts);
  if (!a) {
    sp.hist = [];
    if (performance.now() < S.msg.until) return;
    if (det && ["l_wri", "r_wri"].some((n) => det.pts[n][2] < 0.5)) softCaption("手伸到畫面外了：請把裝置放遠一點");
    else softCaption(now - sp.t0 > 7000 ? "手打直、往旁邊伸，舉不高也沒關係" : "雙手往兩邊打開，像飛機一樣，手打直");
    return;
  }
  sp.hist.push({ t: now, a, w: det.world || null, shoW: dist(det.pts.l_sho, det.pts.r_sho) });
  while (sp.hist.length && now - sp.hist[0].t > 1000) sp.hist.shift();
  softCaption("很好，停一下…");
  if (sp.hist.length < 5 || now - sp.hist[0].t < 600) return;
  const cal = { shoW: median(sp.hist.map((h) => h.shoW)) };
  const len3 = (w, a, b) => Math.hypot(w[a][0] - w[b][0], w[a][1] - w[b][1], w[a][2] - w[b][2]);
  const ws = sp.hist.filter((h) => h.w);
  for (const s of ["l", "r"]) {
    const u = median(sp.hist.map((h) => h.a[s].u)), f = median(sp.hist.map((h) => h.a[s].f));
    if (u < 0.35 * S.torso || u > 1.0 * S.torso || f < 0.3 * S.torso || f > 0.9 * S.torso) { sp.hist = []; return; }   // 量歪了，重量
    cal[s] = { u, f, u0: u, f0: f, ou: [], of: [],
      uw: ws.length ? median(ws.map((h) => len3(h.w, s + "_sho", s + "_elb"))) : 0,
      fw: ws.length ? median(ws.map((h) => len3(h.w, s + "_elb", s + "_wri"))) : 0 };
  }
  G.cal = cal; G.depth = true; G.sc = 1;
  sp.done = now;
  caption("很好！手放下來", { good: true, hold: 1.5 });
  say("很好，手放下來");
}

function drawSpreadGuide(vr, u) {           // 畫兩條往旁邊的手臂（半透明），長輩照著打開
  const p = S.det ? S.det.pts : S.rest, o = Math.sign(p.l_sho[0] - p.r_sho[0]) || 1, len = S.game.arm * 1.05;
  ctx.save();
  ctx.globalAlpha = 0.55 + 0.2 * Math.sin(performance.now() / 300);
  for (const s of ["l", "r"]) {
    const sh = p[s + "_sho"], a = toScreen(sh, vr), b = toScreen([sh[0] + (s === "l" ? o : -o) * len, sh[1]], vr);
    capsule(ctx, a, b, Math.max(10, 0.22 * S.torso * u), "rgba(255,255,255,.85)");
    ctx.beginPath(); ctx.arc(b[0], b[1], 0.25 * S.torso * u, 0, Math.PI * 2);
    ctx.strokeStyle = "#ffd400"; ctx.lineWidth = Math.max(3, 0.05 * S.torso * u); ctx.stroke();
  }
  ctx.restore();
}

function startGamePlay(now, m) {
  const G = S.game;
  S.run = { t: m !== null ? m - BGM.info.runAt : 0, last: now, lastM: m, stall: 0 };
  const id = G.cfg.kind;
  if (id === "walk") {
    let total = 0;
    try { total = Number(localStorage.getItem(WALK_KEY)) || 0; } catch (e) { /* 私密模式 */ }
    G.play = new Steps({ torso: S.torso, rest: S.rest, PW: S.PW, PH: S.PH, total, stand: !!G.cfg.stand, branches: !!G.cfg.branches });
  } else if (id === "rope") {
    G.play = new Rope({ torso: S.torso, rest: S.rest, PW: S.PW, PH: S.PH });
  } else if (id === "dodge") {
    G.play = new Dodge({ torso: S.torso, rest: S.rest, PW: S.PW, PH: S.PH, stand: !!G.cfg.stand });
  } else {
    const reach = G.cal ? { l: G.cal.l.u + 1.3 * G.cal.l.f, r: G.cal.r.u + 1.3 * G.cal.r.f } : { l: G.arm, r: G.arm };
    G.play = new Bubbles({ torso: S.torso, reach, PW: S.PW, PH: S.PH, depth: G.depth, focal: 0.8 * S.PW });
  }
  caption(G.cfg.cue, { hold: 3 });
  say(G.cfg.cue);
  updateGameCount();
}

// 兩隻手在哪裡：[x, y, z]。x、y＝手掌大約的位置（手腕和食指中間；看不到食指就從手腕順著前臂往外一點）；
// z＝往前伸了「肩膀到手掌」的幾成（遠近；沒量過或估不到是 null）。每次辨識結果只算一次
function updateGameHands() {
  const G = S.game;
  if (!S.det) { G.hands = {}; return G.hands; }
  if (G.handsT === S.det.t) return G.hands;
  G.handsT = S.det.t;
  const p = S.det.pts, out = {};
  if (G.cal && p.l_sho[2] >= 0.5 && p.r_sho[2] >= 0.5) {   // 人往前、往後坐會變大變小：用肩寬比，慢慢跟
    G.sc += (Math.max(0.85, Math.min(1.2, dist(p.l_sho, p.r_sho) / G.cal.shoW)) - G.sc) * 0.05;
  }
  for (const s of ["l", "r"]) {
    const w = p[s + "_wri"], e = p[s + "_elb"], h = p[s + "_hand"], sh = p[s + "_sho"];
    if (!w || w[2] < 0.3) { G.hz[s] = null; continue; }
    const xy = h && h[2] >= 0.3 ? [(w[0] + h[0]) / 2, (w[1] + h[1]) / 2]
      : e ? [w[0] + (w[0] - e[0]) * 0.3, w[1] + (w[1] - e[1]) * 0.3] : [w[0], w[1]];
    let z = null;
    if (G.depth && G.cal) {
      const c = G.cal[s];
      if (e && e[2] >= 0.6 && w[2] >= 0.6 && sh[2] >= 0.6) {   // 看到比平舉時還長：平舉時量短了，跟著調長（最近 5 次的中位數，最多加一成）
        c.ou.push(dist(sh, e) / G.sc); c.of.push(dist(e, w) / G.sc);
        if (c.ou.length > 5) { c.ou.shift(); c.of.shift(); }
        if (c.ou.length === 5) { c.u = Math.min(1.1 * c.u0, Math.max(c.u, median(c.ou))); c.f = Math.min(1.1 * c.f0, Math.max(c.f, median(c.of))); }
      }
      const raw = handDepth(p, S.det.world, s, c, G.sc);
      if (raw != null) z = G.hz[s] = G.hz[s] == null ? raw : G.hz[s] + (raw - G.hz[s]) * 0.5;
    }
    out[s] = [xy[0], xy[1], z];
  }
  G.hands = out;
  return out;
}

function updateGameCount() {
  const G = S.game, r = S.run, g = G.play, left = `還有 ${Math.max(0, Math.ceil(G.secs - r.t))} 秒`;
  const id = G.cfg.kind;
  $("st-count").textContent = id === "walk" && G.cfg.branches ? `踏了 ${g ? g.steps : 0} 步・跨過 ${g ? g.stats.cleared : 0}・閃過 ${g ? g.stats.dodged : 0}｜${left}`
    : id === "walk" ? `踏了 ${g ? g.steps : 0} 步・跨過 ${g ? g.score : 0} 個｜${left}`
    : id === "rope" ? `跳過 ${g ? g.score : 0} 下｜${left}`
    : id === "dodge" ? `閃過 ${g ? g.score : 0} 個｜${left}`
    : `拍到 ${g ? g.score : 0} 個｜${left}`;
}

const WALK_KEY = "y1-ex-walk-steps";         // 踏步環島：這台裝置累積走了幾步（環島走到哪裡）

function praise(now, n) {
  const G = S.game;
  if (now - G.saidAt <= 3000) return;
  G.saidAt = now;
  const w = PRAISE[n % PRAISE.length];
  caption(`${w}！`, { good: true, hold: 1.2 });
  say(w);
}

function legsRun(now) {                       // 踏步環島、坐著跳繩、左閃右閃
  const r = S.run, G = S.game, g = G.play;
  const ev = g.step(r.t, S.det && S.det.pts);
  for (const e of ev) {
    if (e.kind === "step") stepSound(BGM.ctx, BGM.sfx);
    else if (e.kind === "soon") cueSound(BGM.ctx, BGM.sfx);
    else if (e.kind === "ball") {             // 樹枝：坐著「樹枝，往左閃」；站著「先站穩，往左閃」（先停下來、兩腳踩地再閃）
      const dir = e.side === "l" ? "往左閃" : "往右閃";
      say(e.branch ? `${G.cfg.stand ? "先站穩" : "樹枝"}，${dir}` : dir);
    } else if (e.kind === "feet") {            // 站著：抬著腳、腳跨出去時彎的不算 → 提醒（8 秒最多一次）
      if (now - (G.feetAt || 0) > 8000) {
        G.feetAt = now; G.saidAt = now;
        caption("兩腳站穩，上半身彎就好", { hold: 2.5 });
        say("兩腳站穩，上半身彎就好");
      }
    } else if (e.kind === "hit") {
      if (G.cfg.kind === "dodge" || e.dodge) whooshSound(BGM.ctx, BGM.sfx); else popSound(BGM.ctx, BGM.sfx, e.n);
      if (G.cfg.kind === "rope" ? e.n % 5 === 0 : e.n % 3 === 0) praise(now, e.n);
    } else if (e.kind === "faster") { G.saidAt = now; caption("繩子轉快一點了", { hold: 1.5 }); say("轉快一點了"); }
    else if (e.kind === "slower") { G.saidAt = now; caption("轉慢一點，慢慢來", { hold: 1.5 }); say("慢慢來"); }
  }
  // 一開始講一次怎麼玩；一直沒抬腳（看得到膝蓋、10 秒沒踏步）提醒一次
  if (G.cfg.kind === "walk" && r.t > 10 && g.steps === 0 && !G.frontSaid) {
    G.frontSaid = true; G.saidAt = now;
    caption(G.cfg.stand ? "一手扶好椅背，左腳、右腳輪流抬起來" : "坐著原地踏步：左腳、右腳輪流抬起來", { hold: 3 });
    say("左腳、右腳輪流抬起來");
  }
  if (performance.now() >= S.msg.until && S.msg.text) caption("");
  updateGameCount();
  if (r.t >= G.secs) finishGame();
}

function gameRun(now) {
  const r = S.run, G = S.game, g = G.play;
  if (G.cfg.kind !== "bubbles") { r.t += clockStep(r, now, 1).dt; legsRun(now); return; }
  r.t += clockStep(r, now, 1).dt;
  const hands = updateGameHands();
  if (G.cal) for (const s of ["l", "r"]) g.R[s] = (G.cal[s].u + 1.3 * G.cal[s].f) * G.sc;
  const pops = g.step(r.t, S.det && S.det.pts, hands);
  for (const p of pops) {
    popSound(BGM.ctx, BGM.sfx, p.n, p.front);
    if (p.n % 5 === 0 && now - G.saidAt > 3000) {
      G.saidAt = now;
      caption(`${PRAISE[(p.n / 5 - 1) % PRAISE.length]}！`, { good: true, hold: 1.2 });
      say(PRAISE[(p.n / 5 - 1) % PRAISE.length]);
    }
  }
  // 前面的泡泡：第一次出現時講一次怎麼拍；手在泡泡上、但不夠前面，提醒「再往前伸」
  if (!G.frontSaid && g.list.some((b) => b.z)) {
    G.frontSaid = true; G.hintAt = now; G.saidAt = now;
    caption("橘色大泡泡在你前面：手往前伸，往螢幕推", { hold: 3 });
    say("橘色大泡泡在你前面，手往前伸");
  } else if (g.hover > 0.6 && now - G.hintAt > 5000) {
    G.hintAt = now;
    caption("手再往前伸一點", { hold: 1.5 });
    if (now - G.saidAt > 3000) { G.saidAt = now; say("手再往前伸一點"); }
  }
  if (performance.now() >= S.msg.until && S.msg.text) caption("");
  updateGameCount();
  if (r.t >= G.secs) finishGame();
}

function finishGame() {
  const G = S.game, id = G.cfg.id, g = G.play;
  if (G.cfg.kind !== "bubbles") { finishLegs(); return; }
  const n = g ? g.score : 0, key = `y1-ex-best-${id}`, f = g ? g.stats.frontHit : 0;
  S.phase = "done";
  closeCamera();
  bgmStop(2.5);
  let best = 0;
  try { best = Number(localStorage.getItem(key)) || 0; } catch (e) { /* 私密模式 */ }
  if (n > best) { try { localStorage.setItem(key, String(n)); } catch (e) { /* 私密模式 */ } }
  say(`時間到，拍到 ${n} 個泡泡，很棒`);
  $("dn-title").textContent = "時間到！";
  $("dn-text").textContent = `拍到 ${n} 個泡泡${f ? `（前面的大泡泡 ${f} 個）` : ""}！`
    + (best && n > best ? `新紀錄（以前最多 ${best} 個）` : best ? `你最多拍到 ${best} 個。` : "");
  $("dn-again").textContent = "再玩一次";
  show("done");
}

function finishLegs() {
  const G = S.game, id = G.cfg.kind, g = G.play, key = `y1-ex-best-${G.cfg.id}`;
  S.phase = "done";
  closeCamera();
  bgmStop(2.5);
  const n = g ? (id === "walk" ? g.steps : g.score) : 0;
  let best = 0;
  try { best = Number(localStorage.getItem(key)) || 0; } catch (e) { /* 私密模式 */ }
  if (n > best) { try { localStorage.setItem(key, String(n)); } catch (e) { /* 私密模式 */ } }
  const rec = best && n > best ? `新紀錄（以前最多 ${best}${id === "walk" ? " 步" : id === "dodge" ? " 個" : " 下"}）` : "";
  $("dn-title").textContent = "時間到！";
  if (id === "walk") {
    if (g) { try { localStorage.setItem(WALK_KEY, String(g.total)); } catch (e) { /* 私密模式 */ } }
    const st = g ? g.stop() : null;
    say(`時間到，踏了 ${n} 步，很棒`);
    const got = g ? [g.stats.cleared ? `跨過 ${g.stats.cleared} 個東西` : "", g.stats.dodged ? `閃過 ${g.stats.dodged} 根樹枝` : ""].filter(Boolean).join("、") : "";
    $("dn-text").textContent = `踏了 ${n} 步${got ? `，${got}` : ""}！${rec}`
      + (st ? `環島：從${st.from}往${st.to}，還有 ${st.left} 步到${st.to}。` : "");
  } else if (id === "dodge") {
    say(`時間到，閃過 ${n} 個，很棒`);
    $("dn-text").textContent = `閃過 ${n} 個${g ? `（一共飛來 ${g.stats.balls} 個）` : ""}！${rec}`;
  } else {
    say(`時間到，跳過 ${n} 下，很棒`);
    $("dn-text").textContent = `跳過 ${n} 下${g && g.best >= 3 ? `，最多連續 ${g.best} 下` : ""}！${rec}`;
  }
  $("dn-again").textContent = "再玩一次";
  show("done");
}

function gameFrame(now) {
  if (SIM) simGameDetect(now);
  else if (S.stream) { detect(now); checkLight(now); checkSpeed(now); }
  if (S.opt.bgm && !BGM.cur) bgmTryStart(now);
  if (S.phase === "calibrate") calibrate(now);
  else if (S.phase === "spread") spreadStep(now);
  else if (S.phase === "countdown") countdown(now);
  else if (S.phase === "run") gameRun(now);
  if (S.phase === "done" || S.phase === "idle") return;
  const G = S.game;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawUser(0, null);
  const vr = videoRect(), u = vr.h / S.PH, P = (x, y) => toScreen([x, y], vr);
  if (SIM && S.det) drawFigure(ctx, (n) => toScreen(S.det.pts[n], vr), S.torso * u || 40, { outline: true });   // 測試用：看得到假長輩
  if (S.phase === "spread" && G.spread && !G.spread.done) drawSpreadGuide(vr, u);
  if (S.phase === "run" && G.play) G.play.draw(ctx, S.run.t, P, u, { x: 0, y: 0, w: W, h: H }, S.det && S.det.pts);
  if (DEBUG) {
    const f2 = (v) => (v == null ? "-" : v.toFixed(2));
    for (const h of Object.values(G.hands)) {
      const [x, y] = P(h[0], h[1]);
      ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fillStyle = "#0ff"; ctx.fill();
      ctx.fillStyle = "#0ff"; ctx.font = "700 16px sans-serif"; ctx.fillText(`z ${f2(h[2])}`, x + 12, y - 8);
    }
    const d = $("st-debug"), g = G.play, m = bgmClock(now), c = G.cal;
    d.hidden = false;
    if (G.cfg.kind === "dodge") {
      d.textContent = [`辨識 ${S.delegate} ${S.detTimes.length} 次/秒｜軀幹 ${(S.torso || 0).toFixed(1)}px`,
        g ? `彎 ${f2(g.lean)}（往左是正的）｜要彎 ${g.th.toFixed(2)}｜閃過 ${g.stats.dodged}/${g.stats.balls}｜每 ${g.gapBeats} 拍${g.stand ? `｜站穩提醒 ${g.stats.feet}` : ""}` : "",
        `遊戲時間 ${S.run && typeof S.run.t === "number" ? S.run.t.toFixed(2) : "-"}s｜音樂 ${m === null ? "-" : m.toFixed(2)}`].join("\n");
      return;
    }
    if (G.cfg.legs) {
      const v = g ? g.legs.v : {};
      d.textContent = [`辨識 ${S.delegate} ${S.detTimes.length} 次/秒｜軀幹 ${(S.torso || 0).toFixed(1)}px`,
        `抬腳 左 ${f2(v.l)} 右 ${f2(v.r)}`,
        g && G.cfg.kind === "walk" ? `踏 ${g.steps} 步｜跨過 ${g.stats.cleared}/${g.stats.obs}｜要抬 ${g.high.toFixed(2)}｜每 ${g.gapBeats} 拍 滾 ${g.travel} 秒` : "",
        g && g.dodge ? `樹枝：彎 ${f2(g.dodge.lean)}（往左是正的）｜要彎 ${g.dodge.th.toFixed(2)}｜閃過 ${g.stats.dodged}/${g.stats.branches}｜站穩提醒 ${g.dodge.stats.feet}` : "",
        g && G.cfg.kind === "rope" ? `一圈 ${g.T} 秒｜跳過 ${g.stats.jumps}/${g.stats.turns}｜要抬 ${g.th.toFixed(2)}｜連續 ${g.streak}` : "",
        `遊戲時間 ${S.run && typeof S.run.t === "number" ? S.run.t.toFixed(2) : "-"}s｜音樂 ${m === null ? "-" : m.toFixed(2)}`].join("\n");
      return;
    }
    d.textContent = [`辨識 ${S.delegate} ${S.detTimes.length} 次/秒｜軀幹 ${(S.torso || 0).toFixed(1)}px 粗估手臂 ${G.arm.toFixed(1)}px`,
      c ? `遠近 ${G.depth ? "開" : "關"}｜上臂 ${c.l.u.toFixed(1)}/${c.r.u.toFixed(1)} 前臂 ${c.l.f.toFixed(1)}/${c.r.f.toFixed(1)}px｜3D ${c.l.uw.toFixed(2)}+${c.l.fw.toFixed(2)}m｜比例 ${G.sc.toFixed(2)}`
        : "遠近 關（還沒量手臂）",
      `往前 左 ${f2(G.hz.l)} 右 ${f2(G.hz.r)}`,
      g ? `泡泡 ${g.list.length} 個｜每 ${g.gapBeats} 拍｜停 ${g.life.toFixed(1)} 秒｜旁邊 ${g.stats.sideHit}/${g.stats.side}｜前面 ${g.stats.frontHit}/${g.stats.front}（佔 ${g.frontShare.toFixed(2)} 放寬 ${g.ease.toFixed(2)}）` : "",
      `遊戲時間 ${S.run && typeof S.run.t === "number" ? S.run.t.toFixed(2) : "-"}s｜音樂 ${m === null ? "-" : m.toFixed(2)}`].join("\n");
  }
}

// 測試用（?sim）：假長輩坐著，手臂用 3D 算（往前伸時畫面上的手臂會變短、也給 3D 座標），手會去碰最早冒出來的那個泡泡
// （慢 0.4 秒才開始動）；「雙手往兩邊打開」時把手打直往旁邊。
const SIM_MODE = new URLSearchParams(location.search).get("sim");
const SIM_FLAT = SIM_MODE === "flat";        // ?sim=flat：手只在平面上動，不往前伸（前面的泡泡應該拍不破）
const SIM_STIFF = SIM_MODE === "stiff";      // ?sim=stiff：手舉不起來（不做「雙手往兩邊打開」→ 15 秒後只玩旁邊的泡泡）
const SIM_BODY = { nose: [0, 1.42], l_eye: [0.07, 1.5], r_eye: [-0.07, 1.5], l_ear: [0.14, 1.45], r_ear: [-0.14, 1.45],
  l_sho: [0.36, 0.96], r_sho: [-0.36, 0.96], l_elb: [0.42, 0.45], r_elb: [-0.42, 0.45], l_wri: [0.3, 0.05], r_wri: [-0.3, 0.05],
  l_hip: [0.17, 0], r_hip: [-0.17, 0], l_knee: [0.2, -0.05], r_knee: [-0.2, -0.05], l_ank: [0.2, -0.9], r_ank: [-0.2, -0.9] };
const SIM_STAND = { ...SIM_BODY, l_knee: [0.18, -0.92], r_knee: [-0.18, -0.92], l_ank: [0.18, -1.82], r_ank: [-0.18, -1.82] };
function simGameDetect(now) {
  if (now - S.lastDet < 66) return;
  const sec = S.lastDet ? Math.min(0.2, (now - S.lastDet) / 1000) : 0;
  S.lastDet = now;
  const stand = S.game && S.game.cfg.stand;
  const sc = stand ? 40 : 48, cx = S.PW / 2, cy = S.PH * (stand ? 0.5 : 0.78), pts = {}, plane = {}, zf = {};
  const noise = () => (Math.random() - 0.5) * 0.6;
  for (const [n, v] of Object.entries(stand ? SIM_STAND : SIM_BODY)) { plane[n] = [cx + v[0] * sc, cy - v[1] * sc]; zf[n] = 0; }
  const G = S.game, g = G && G.play, F = 0.8 * S.PW, pc = [S.PW / 2, S.PH / 2];
  if (g && g.simLean && S.phase === "run") {               // 左閃右閃：上半身往旁邊移（長輩的左邊＝小圖 +x）
    const dx = g.simLean(S.run.t) * 0.96 * sc;
    for (const n of ["nose", "l_eye", "r_eye", "l_ear", "r_ear", "l_sho", "r_sho", "l_elb", "r_elb", "l_wri", "r_wri"]) plane[n][0] += dx;
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len = (a) => Math.hypot(a[0], a[1], a[2]);
  S.simHand = S.simHand || {};
  for (const s of ["l", "r"]) {
    const o = s === "l" ? 1 : -1, sh = [...plane[s + "_sho"], 0], el = [...plane[s + "_elb"], 0], wr = [...plane[s + "_wri"], 0];
    const Lu = len(sub(el, sh)), Lf = len(sub(wr, el)), Lh = Lu + 1.3 * Lf;
    const rest = add(wr, mul(sub(wr, el), 0.3));
    let target = rest;
    if (S.phase === "spread" && G.spread && !G.spread.done && !SIM_STIFF) target = [sh[0] + o * Lh * 0.995, sh[1], 0];
    if (g && g.list && S.phase === "run") {
      const mine = g.list.filter((b) => b.side === s && S.run.t - b.t0 > 0.4);
      if (mine.length) target = SIM_FLAT ? [mine[0].x, mine[0].y, 0] : [mine[0].px, mine[0].py, mine[0].z * g.R[s]];
    }
    let H = S.simHand[s] || rest;
    const dv = sub(target, H), dd = len(dv), sp = 1.8 * sc * sec;
    H = dd <= sp ? target : add(H, mul(dv, sp / dd));
    S.simHand[s] = H;
    // 兩節手臂的 3D 位置（手肘往下、往外、稍微往後彎）
    const a = Lu, b = 1.3 * Lf;
    let v = sub(H, sh), d = len(v);
    d = Math.max(0.3 * (a + b), Math.min(0.999 * (a + b), d || 1));
    const dir = mul(v, 1 / (len(v) || 1)), x = (a * a - b * b + d * d) / (2 * d), y = Math.sqrt(Math.max(0, a * a - x * x));
    let pole = [o * 0.4, 1, -0.3];
    pole = sub(pole, mul(dir, pole[0] * dir[0] + pole[1] * dir[1] + pole[2] * dir[2]));
    pole = mul(pole, 1 / (len(pole) || 1));
    const E = add(add(sh, mul(dir, x)), mul(pole, y)), Hc = add(sh, mul(dir, d)), Wr = add(E, mul(sub(Hc, E), 1 / 1.3));
    const Ix = sub(mul(Hc, 2), Wr);
    for (const [n, P3] of [[s + "_elb", E], [s + "_wri", Wr], [s + "_hand", Ix]]) { plane[n] = [P3[0], P3[1]]; zf[n] = P3[2]; }
  }
  if (g && g.simLift && S.phase === "run") {                // 踏步、跳繩：照遊戲給的高度抬腳（膝蓋、腳踝一起往上）
    const lift = g.simLift(S.run.t);
    for (const s of ["l", "r"]) for (const j of ["_knee", "_ank"]) plane[s + j][1] -= lift[s] * 0.96 * sc;
  }
  const k = 0.5 / (0.96 * sc), world = {};
  for (const n of Object.keys(plane)) {
    const m = 1 / (1 - zf[n] / F);                              // 往前伸的看起來大、離畫面中心遠一點（透視）
    pts[n] = [pc[0] + (plane[n][0] - pc[0]) * m + noise(), pc[1] + (plane[n][1] - pc[1]) * m + noise(), 0.9];
    world[n] = [(plane[n][0] - cx) * k, (plane[n][1] - cy) * k, -zf[n] * k];
  }
  pts.neck = mid(pts.l_sho, pts.r_sho);
  S.det = { pts, world, t: now };
  S.detTimes.push(now);
  while (S.detTimes.length && now - S.detTimes[0] > 1000) S.detTimes.shift();
}

// ── 開始 ─────────────────────────────────────────────────────
$("ack").addEventListener("click", () => {
  try { localStorage.setItem(ACK_KEY, "1"); } catch (e) { /* 私密模式 */ }
  show("menu");
});
$("st-exit").addEventListener("click", backToMenu);
if (DEBUG) {
  const b = $("st-seg");
  b.hidden = false;
  b.textContent = `去背：${PRESETS[SEG].label}`;
  b.addEventListener("click", () => { nextSeg().catch((e) => console.warn(e)); });
}
$("dn-menu").addEventListener("click", backToMenu);
$("dn-again").addEventListener("click", () => {
  const g = S.game && S.game.cfg.id, cid = S.combo && S.combo.def.id, id = S.track && S.track.id;
  backToMenu();
  if (g) startGame(g); else if (cid) startCombo(cid); else if (id) start(id);
});
document.addEventListener("visibilitychange", () => { if (document.hidden && S.phase !== "idle") backToMenu(); });

S.mult = loadMult();
for (const b of document.querySelectorAll("#timesel button")) b.addEventListener("click", () => setMult(Number(b.dataset.mult)));
loadMenu().catch(() => { $("moves").textContent = "動作清單讀不到，請檢查網路後重新整理。"; });
let acked = false;
try { acked = localStorage.getItem(ACK_KEY) === "1"; } catch (e) { /* 私密模式 */ }
show(acked ? "menu" : "intro");
