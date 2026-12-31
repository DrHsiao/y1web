// street.js — 街景踏步（試作，2026-12-17；docs/街景環島_規劃.md）
//
// John 12-17：「這次已經可用了，完成後把視訊照到的人形輪廓放入，偵測前進、靠左、靠右的移動感應，試試看網頁app效果」
// John 12-17 又說：「不要提示坐著或站著扶椅，只要有肩和手的動作即可」→ 不分坐著站著、不用拍到腳，只看肩膀和兩隻手。
// - 前進：兩隻手輪流前後擺（像走路一樣），每換一邊算一步；擺得快影片放得快，停下來就慢慢停。
//   「換邊」看三樣加起來（右手往前為正）：右手比左手高多少（各自和自己的肩膀比，往旁邊彎腰不會算進去）、
//   右手比左手前面多少（姿勢模型的前後深度）、右肩比左肩前面多少（擺手時肩膀會跟著轉）。
//   扣掉慢慢變的部分（3 秒），超過門檻（最近擺幅的 3 成，至少 0.12 個肩寬）就算換到那一邊。兩手一起動（畫圈、舉高）不會換邊。
//   影片是等速的（每秒 1.34 公尺、30 格），所以走了幾公尺＝影片秒數 × 1.34。擺一下算 0.6 公尺。
// John 12-18：「前進的速度加快，身體晃動(有的時候照不到腳)和手部動作都可以驅動往前」
// - 前進改成三種動作都算，取最快的那一種（不會相加，邊踏步邊擺手不會變兩倍快）：
//   ① 手：每隻手各自看「比自己的肩膀高多少＋前面多少」，一上一下（或一前一後）算一步——兩手輪流擺、兩手一起擺、
//      畫圈、往旁邊伸都算（12-17 版只認兩手輪流擺）。
//   ② 身體左右晃：兩肩中間左右來回，一來一回算兩步（原地踏步時重心換腳，身體會往站著的那隻腳晃）。
//   ③ 肩膀一高一低、身體上下晃（上下只算往下那一下，踏一步只晃一次）。全部只看肩膀和手，拍不到腳也可以。
//   身體的三種要「來回」才算：換到一邊之前 2.5 秒內有從另一邊過來才算一下——身體往旁邊靠著（在轉方向）不會往前；
//   手每動一下都算（慢慢伸出去撐幾秒也算），手舉著不放只算一下。
//   步數＝步頻累加（三種取最快，所以不會重複算）。
// - 速度加快：踏一步 0.6 → 1.0 公尺、最快 1.6 → 2.5 倍速、跟上速度 0.5 → 0.4 秒。
// John 12-19：「左移和右移的動作造成一些使用者障疑。因為大腿膝蓋以下有時候無法照到，專注在肩膀、手部動作驅動前進。
//   晃動快就給稍快的速度，晃動慢就放慢，靜止就停下來。另右上再提供一個時度表，專業美觀一點。」
// - 拿掉靠左／靠右（身體往旁邊靠，畫面不再跟著移；12-18 版備份 street.js.bak-20261219-gauge）。鏡頭不用再往旁邊移，
//   所以也不用放大 1.14 倍藏邊：ZOOM 改回 1，看得到整張街景。
// - 前進只看肩膀和手（本來就沒有用到腳）：上面 ① 手、② 身體左右晃、③ 肩膀高低／上下晃。
// - 快慢跟得更緊：步頻只看最近 4 下（原本看 3.5 秒內全部），下一下比平常晚來就跟著變慢；
//   該來的下一下晚了 0.3 秒還沒來，0.5 秒內降到 0；減速 0.25 秒跟上（加速還是 0.4 秒）。不動大約 1～1.5 秒就停。
// - 右上角速度表（公里／小時，0～12）：指針、彩色刻度弧、數字，下面寫「停下來／慢走／散步／快走／小跑步」。
//   顯示的是影片真正的速度（倍速 × 每秒 1.34 公尺），和畫面上走的一致。
// - 畫面上的自己：用體操頁的去背（cutout.js），畫成人形輪廓（或真人去背），站在畫面下面中間；左右鏡像，所以就像從背後看自己。
// John 12-20：「彎路時人沒有固定在道路中間」
// - 畫面上的自己跟著路的中線走：每條路線事先從影片算好「路中間在哪」（ROUTES 的 road，每 0.5 秒一筆：
//   畫面下方 y＝0.80／0.90／0.98 三列的路中線，影片寬的比例；SegFormer 分出路面、直線擬合、平滑 1 秒，
//   工作室 studio/walk/roadtrack.py）。人形腰那一列（ROAD_ROW）對到路中間，慢慢跟過去（ROAD_FOLLOW），最多離畫面中間 ROAD_MAX。
//   墾丁＝兩邊路緣的中間（大約是黃線）；淡水是步道廣場，算可以走的地面的中間。
// John 12-21：「兩側也出現生意人或狗、貓的半身輪廓，玩家可以用手觸摸後移除。」
// - 路邊的朋友（street-pals.js）：走路時左下或右下角從畫面下緣冒出老闆、老闆娘、小狗、小貓的半身輪廓，一次一位，
//   照走的距離出現（第一位 10～14 公尺，之後每 16～26 公尺）。手往那一邊伸過去摸一下就開心地消失；沒摸到 9 秒後自己縮回去。
// - 手在畫面上的位置（handCursors）：手腕比兩肩中間往旁邊多少、往下多少（肩寬），放大成畫面上的位置——
//   往旁邊 1 個肩寬＝畫面寬的 REACH_X，和肩膀一樣高＝畫面高的 REACH_Y0，往下 1 個肩寬＝畫面高的 REACH_Y。
//   手垂著、前後擺（往旁邊約 0.6 個肩寬、往下 1.2～1.7）在畫面下緣中間附近，碰不到兩邊；手往旁邊伸到約 1.1～1.2 個肩寬
//   （比肩膀再往外半個肩寬以上，手機橫放 1.2、電腦 1.1）才碰得到，伸到 1.5 左右正中朋友。
//   左右鏡像（和人形一樣）：畫面左邊的朋友用左手摸。手腕出了鏡頭就用手肘往外延伸估。
// - 開始畫面可以關掉（「路邊的老闆、小狗、小貓」），音效跟著「語音和踏步聲」。
// John 12-22：「不要偷懶重複使用，預留選擇長度併接的區段（重點是重複區間的道路連貫，靜態圖片修圖完美）」
//   「重複的區段是預留的，除非玩家改變長度時才會有重複區段」「對，跟遊戲做一下同步」
// - 開始畫面選長度（LENS：半程／全程／約 2 倍／約 3 倍）。全程以下照順序走，不重複；半程走到一半就結束。
// - 比全程長：路線裡預留一段可以重複的區間（ROUTES 的 loop：影片 a 秒＝照片 A、b 秒＝照片 B），再事先做一支
//   「併接段」影片（loop.src，第一格就是照片 B、最後一格就是照片 A，中間是真的往前走、路連著的，接點的照片修好）。
//   走到 b 秒就換播併接段，播完接回 a 秒，多走幾趟才往終點走。兩支影片輪流當街景（S.cur），另一支先在旁邊載好、
//   跳好位置，換的那一格兩邊是同一張照片，看不出接回去。不是跳回去重播。
// - 走了幾公尺不再是「影片秒數 × 1.34」，改成累加（walkedM）：換影片時把走過的那段加進 S.mOff。
// - 還沒有併接段的路線（墾丁），比全程長的選項先不能選（寫「製作中」）。
// - 測試：?looptest 給沒有併接段的路線一段假的（同一支影片 100～106 秒當併接段，播完跳回 60 秒——
//   只用來試換影片的程式，接回去那裡會跳）。
// 測試：?sim 不開鏡頭（假人自己擺手：先普通、再快、再慢、停下來）；?debug 顯示數字；鍵盤 ↑／空白鍵＝踏一步。
//   ?sim=touch 假人看到朋友 0.8 秒後伸手去摸；電腦上也可以直接用滑鼠點朋友。
// 鏡頭影像只在這台裝置上處理，不錄影、不上傳。
import { FilesetResolver, PoseLandmarker } from "./vendor/tasks-vision-1.3.0/vision_bundle.mjs";
import { Cutout, PRESETS } from "./cutout.js?v=20261214z2";
import { stepSound, cueSound, popSound } from "./game.js?v=20261214z2";
import { Pals, PAL_NAME } from "./street-pals.js?v=20261221b";

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const DEBUG = Q.has("debug"), SIM = Q.has("sim");

// 街景：淡水金色水岸 60 公尺（照片 40→49），原始照片 Mapillary adsa562（2018-03-17，CC BY-SA 4.0），依實景 AI 重建
// 12-18：換成修正版（補格程式修好、去晃動；舊檔 street-tamsui60-67e40248cb.mp4 留著）
// 12-19 John「解決那根柱子後，開始做淡水的完整版」：換成完整版 303 公尺（照片 10→55，3 分 46 秒；60 公尺版 street-tamsui60-73261ee38c.mp4 留著）
// 12-18 John「目前的街景踏步修正版可行，將墾丁的選項也加入」：路線可選；墾丁大街 248 公尺，Mapillary hcyen（2026-09-05），vp＝路的盡頭（行車記錄器拍的，比較低）
// 12-30 John「檢查通過就換上遊戲」：淡水換成 Blender 3D 版 v6（243 公尺，32 格／秒）。重複區段＝第 147.15～243.15 公尺，
//   兩頭的景物一模一樣，走到 b 直接接回去；併接段就用同一支影片的 109.813 秒起 3 秒（loop.src＝同一支）。
const ROUTES = {
  tamsui: { src: "media/street-tamsui243-b065fe8684.mp4", name: "淡水金色水岸", meters: 243, speed: 1.34, vp: [0.5, 0.34],
            loop: { a: 112.813, b: 181.455, src: "media/street-tamsui243-b065fe8684.mp4", off: 109.813, dur: 3, name: "樹蔭步道" },
            credit: "照片：Mapillary adsa562，CC BY-SA 4.0" },
  kenting: { src: "media/street-kenting248-ecc3d60993.mp4", name: "墾丁大街", meters: 248, speed: 1.34, vp: [0.52, 0.63],
             road: "media/street-kenting248-ecc3d60993-road.json",
             credit: "照片：Mapillary hcyen，CC BY-SA 4.0" },
  tamsui_ai: { src: "media/street-tamsui303-c4f8bb8ad7.mp4", name: "淡水金色水岸（舊版）", meters: 303, speed: 1.34, vp: [0.5, 0.42],
               credit: "照片：Mapillary adsa562，CC BY-SA 4.0" },          // 不放選單，網址 ?route=tamsui_ai
};
let ROUTE = ROUTES[Q.get("route")] || ROUTES.tamsui;
// 12-22 選長度：全程的幾倍。loop＝預留的重複區間 { a, b（主影片的秒數，a＝照片 A、b＝照片 B）, src（併接段影片）,
//   off（併接段在那支影片的第幾秒開始，預設 0）, dur（併接段幾秒）, name（這段路叫什麼）, road（併接段的路中線，可省略）}
const LENS = [0.5, 1, 2, 3];
if (Q.has("looptest")) for (const r of Object.values(ROUTES)) r.loop ||= { a: 60, b: 100, src: r.src, off: 100, dur: 6, name: "測試區段" };
function loopLen(r) { return r.loop ? (r.loop.b - r.loop.a + r.loop.dur) * r.speed : 0; }
// 選 k 倍要走多少、中間那段多走幾趟；做不到（沒有併接段）回 null
function planFor(r, k) {
  if (k < 1) return { total: Math.round(r.meters * k / 10) * 10, loops: 0 };
  if (k === 1) return { total: r.meters, loops: 0 };
  if (!r.loop) return null;
  const per = loopLen(r), loops = Math.max(1, Math.round(r.meters * (k - 1) / per));
  return { total: Math.round(r.meters + loops * per), loops };
}
const STRIDE = 1.0;                 // 原地踏一步算走幾公尺（12-18「前進的速度加快」：0.6 → 1.0）
const RATE_MAX = 2.5;               // 影片最快放幾倍（踏很快也不會衝太快；12-18：1.6 → 2.5）
const V_FOLLOW = 0.4;               // 速度多快跟上步頻（秒；12-18：0.5 → 0.4）
const OSC_GAP = 2.5;                // 換到一邊之前幾秒內有從另一邊過來，才算一下
const RATE_STOP = 0.1, RATE_GO = 0.16;   // 慢到這樣就停／快到這樣才走（中間不切換，不會一直停停走走）
const V_STOP = 0.25;                // 減速多快跟上（秒；12-19「靜止就停下來」：比加速快）
const ZOOM = 1;                     // 12-19 拿掉靠左右，不用再放大 1.14 倍藏邊
const GAUGE_MAX = 12;               // 速度表最大（公里／小時；最快 2.5 倍 × 1.34 公尺／秒 ≈ 12）
const ROAD_MAX = 0.2;               // 12-20 跟著路中線：最多離畫面中間多少（畫面寬的比例）
const ROAD_FOLLOW = 0.5;            // 跟上路中線的時間（秒）
const ROAD_ROW = 0.8;               // 人形的哪一列對到路中間（畫面高的比例；0.8＝腰附近，彎路時身體跟著前面的路）
const ME_H = 0.44;                  // 畫面上的自己（頭到腳）佔畫面高的比例
const BODY_U = 4.2;                 // 頭到腳大約幾個肩寬（只拍到上半身時，用肩寬估人多大）
const DET_INTERVAL = 33;            // 最多每秒 30 次辨識
const REACH_X = 0.23;               // 12-21 摸路邊的朋友：手往旁邊 1 個肩寬，畫面上移畫面寬的幾成（從畫面中間算）
const REACH_Y0 = 0.62, REACH_Y = 0.25;   // 手和肩膀一樣高＝畫面高的 0.62；往下 1 個肩寬＝往下畫面高的 0.25

const MP = { nose: 0, r_sho: 12, r_elb: 14, r_wri: 16, l_sho: 11, l_elb: 13, l_wri: 15, r_hip: 24, r_knee: 26, r_ank: 28,
  l_hip: 23, l_knee: 25, l_ank: 27 };

const S = {
  me: "outline", voice: true, phase: "idle",
  stream: null, landmarker: null, loading: null, fileset: null, delegate: null, cut: null, maskReady: false, maskOk: false, badMask: 0,
  PW: 320, PH: 180, lastDet: 0, lastVT: -1, det: null, detTimes: [], usedDet: -1,
  hist: [], rest: null, torso: 0, U: 0, Uw: 0.35, o: 1, body: null,
  src: null, srcCad: {}, stepAcc: 0, steps: 0, cad: 0, v: 0, gk: 0, gT: 0, gTxt: "", gZone: "",
  t0: 0, tWalk: 0, lastT: 0, hints: {}, msgUntil: 0, ac: null, roadDX: null, roadCX: 0.5,
  pals: null, palsOn: true, hc: {}, hands: [], gaugeB: null, palHint: {}, noHandT: 0,
  len: 1, plan: null, cur: null, loopsLeft: 0, loopN: 0, mOff: 0, seg0: 0, moving: false,   // 12-22 選長度、併接段
};

// ── 小工具 ─────────────────────────────────────────────
function show(id) { for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== id; }
function caption(text, secs = 0) { $("h-msg").textContent = text; S.msgUntil = secs ? performance.now() + secs * 1000 : 0; }
function softCaption(text) { if (performance.now() >= S.msgUntil) $("h-msg").textContent = text; }
function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.min(a[2], b[2])]; }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

let zhVoice = null;
function pickVoice() {
  if (!window.speechSynthesis) return;
  const vs = speechSynthesis.getVoices();
  zhVoice = vs.find((v) => /zh[-_]TW/i.test(v.lang)) || vs.find((v) => /^zh/i.test(v.lang)) || null;
}
if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function say(text) {
  if (!S.voice || !text || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = zhVoice ? zhVoice.lang : "zh-TW";
  if (zhVoice) u.voice = zhVoice;
  u.rate = 0.9;
  speechSynthesis.speak(u);
}

// ── 鏡頭、姿勢辨識、去背（和體操頁同一套）────────────────────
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
  proc.width = S.PW; proc.height = S.PH;
}

function closeCamera() {
  if (S.stream) for (const t of S.stream.getTracks()) t.stop();
  S.stream = null;
  $("cam").srcObject = null;
}

const needMask = () => S.me !== "none";

async function createLandmarker(delegate) {
  if (!S.fileset) S.fileset = await FilesetResolver.forVisionTasks(new URL("vendor/tasks-vision-1.3.0/wasm", location.href).href);
  const lm = await PoseLandmarker.createFromOptions(S.fileset, {
    baseOptions: { modelAssetPath: new URL("models/pose_landmarker_lite.task", location.href).href, delegate },
    runningMode: "VIDEO", numPoses: 1, outputSegmentationMasks: needMask(),
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  S.delegate = delegate;
  return lm;
}

async function loadLandmarker() {
  if (S.landmarker) { await S.landmarker.setOptions({ outputSegmentationMasks: needMask() }); return; }
  if (!S.loading) {
    S.loading = (async () => {
      try { S.landmarker = await createLandmarker(Q.has("cpu") ? "CPU" : "GPU"); }
      catch (e) { console.warn("GPU 不能用，改用 CPU", e); S.landmarker = await createLandmarker("CPU"); }
    })();
  }
  try { await S.loading; } catch (e) { S.loading = null; throw e; }
}

function prepareCut() {
  if (!needMask() || S.cut) { if (S.cut) S.cut.reset(); return; }
  try { S.cut = new Cutout(PRESETS.full); }
  catch (e) { console.warn("這台裝置不能用 WebGL2，人形用簡單版", e); S.cut = null; }
}

// 有些裝置用 GPU 時讀不回人形遮罩（全是 0）：連續幾次都這樣就改用 CPU
function maskLooksBroken(f) { let mx = 0; for (let i = 0; i < f.length; i += 17) if (f[i] > mx) mx = f[i]; return mx < 0.05; }
function switchToCpu() {
  if (S.switching || S.delegate === "CPU") return;
  S.switching = true;
  const old = S.landmarker;
  S.landmarker = null;
  setTimeout(async () => {
    try { old.close(); } catch (e) { /* 不影響 */ }
    try { S.landmarker = await createLandmarker("CPU"); } catch (e) { console.warn("CPU 也不能用", e); }
    S.switching = false;
  }, 0);
}

const proc = document.createElement("canvas");   // 給辨識用的小圖（320 寬）
const pctx = proc.getContext("2d", { willReadFrequently: true });
const mask = document.createElement("canvas");   // 沒有 WebGL2 時的簡單人形
const mctx = mask.getContext("2d");
let maskData = null;

function detect(now) {
  const v = $("cam");
  if (!S.landmarker || !S.stream || v.readyState < 2 || v.currentTime === S.lastVT || now - S.lastDet < DET_INTERVAL) return;
  S.lastVT = v.currentTime; S.lastDet = now;
  pctx.drawImage(v, 0, 0, S.PW, S.PH);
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
    S.det = { pts, t: now };
    const wl = res.worldLandmarks && res.worldLandmarks[0];      // 3D（公尺）：手、肩膀往前往後多少
    if (wl) { const w = {}; for (const [n, i] of Object.entries(MP)) w[n] = [wl[i].x, wl[i].y, wl[i].z]; S.det.world = w; }
  } else S.det = null;
  const m = res.segmentationMasks && res.segmentationMasks[0];
  if (!needMask() || !m) return;
  if (S.delegate === "GPU" && !S.maskOk) {
    let bad = true;
    try { bad = maskLooksBroken(m.getAsFloat32Array()); } catch (e) { bad = true; }
    if (!bad) S.maskOk = true;
    else if (lm && ++S.badMask > 8) { switchToCpu(); return; }
    if (bad) return;
  }
  if (S.cut) {
    if (S.cut.lost) { S.cut = null; S.maskReady = false; return; }
    const v = $("cam");
    if (S.cut.update(v, v.videoWidth, v.videoHeight, now, lm || null, m)) S.maskReady = true;
    return;
  }
  if (mask.width !== m.width || mask.height !== m.height || !maskData) {      // 沒有 WebGL2：姿勢模型的人形直接用
    mask.width = m.width; mask.height = m.height;
    maskData = mctx.createImageData(m.width, m.height);
    maskData.data.fill(255);
  }
  const f = m.getAsFloat32Array(), d = maskData.data;
  for (let i = 0, j = 3; i < f.length; i++, j += 4) d[j] = f[i] * 255;
  mctx.putImageData(maskData, 0, 0);
  S.maskReady = true; S.maskVer = (S.maskVer || 0) + 1;
}

// ── 一來一回的偵測器（12-18：手、身體左右晃、肩膀一高一低、上下晃都用這一個）──────────────
//   訊號先稍微平滑（0.05 秒，去掉辨識的小抖動），再扣掉慢慢變的部分（base 秒：姿勢歪一邊、慢慢挪位置），
//   超過門檻（最近晃幅的 3 成，至少 min）就算換到那一邊。換邊之前 OSC_GAP 秒內有從另一邊過來才算一下：
//   第一下只是起頭；往旁邊靠著不動、手舉起來不放下，都只會換一次邊、不會一直算。
//   one＝只算往正的那一邊（上下晃：踏一步身體只上下一次，兩邊都算會變兩倍）。
//   any＝每換一次邊都算（手用：慢慢伸出去、撐幾秒再放下也算；手舉著不放只算一下，不會一直走）。
//   ⚠ 身體不能用 any：往旁邊靠著、姿勢歪一邊不動，不是在走。
const vis = (pts, n) => pts[n] && pts[n][2] >= 0.5;
class Osc {
  constructor(min, { rel = 0.3, base = 2, one = false, any = false, smooth = 0.05 } = {}) {
    Object.assign(this, { min, rel, baseT: base, one, any, smooth });
    this.s = null; this.base = 0; this.env = 0; this.side = 0; this.flipT = -99; this.lastT = 0; this.sig = 0; this.stepT = []; this.n = 0;
  }
  update(t, x) {
    if (x == null || !Number.isFinite(x)) return false;
    if (this.s == null) { this.s = this.base = x; this.lastT = t; return false; }
    const dt = clamp(t - this.lastT, 0, 0.2); this.lastT = t;
    this.s += (x - this.s) * (1 - Math.exp(-dt / this.smooth));
    this.base += (this.s - this.base) * (1 - Math.exp(-dt / this.baseT));
    const v = this.s - this.base; this.sig = v;
    this.env = Math.max(Math.abs(v), this.env * Math.exp(-dt / 2));
    const th = Math.max(this.min, this.rel * this.env);
    const d = v > th ? 1 : v < -th ? -1 : 0;
    if (!d || d === this.side) return false;
    const back = this.any || (this.side === -d && t - this.flipT <= OSC_GAP);
    this.side = d; this.flipT = t;
    if (!back || (this.one && d < 0)) return false;
    this.stepT.push(t); if (this.stepT.length > 8) this.stepT.shift();
    this.n += 1;
    return true;
  }
}
// 各種會讓人往前走的動作（數字的單位都是肩寬）
function makeSources() {
  return {
    lh: new Osc(0.12, { any: true }), rh: new Osc(0.12, { any: true }),   // 左手、右手：比自己的肩膀高多少＋前面多少
    sway: new Osc(0.05),                          // 身體左右晃：兩肩中間往旁邊
    roll: new Osc(0.07, { smooth: 0.1 }),         // 肩膀一高一低（兩個點相減，雜訊比較大：門檻高一點、平滑多一點）
    bob: new Osc(0.04, { one: true }),            // 身體上下晃（只算往下）
    key: new Osc(1),                              // 鍵盤 ↑（測試用，stepT 直接放）
  };
}
function handOf(pts, world, sd) {               // 這隻手比自己的肩膀高多少＋前面多少；手腕看不到用手肘
  if (!vis(pts, `${sd}_sho`)) return null;
  const hand = vis(pts, `${sd}_wri`) ? "wri" : vis(pts, `${sd}_elb`) ? "elb" : null;
  if (!hand) return null;
  let x = (pts[`${sd}_sho`][1] - pts[`${sd}_${hand}`][1]) / S.U;
  if (world && world[`${sd}_sho`]) x += 0.5 * (world[`${sd}_sho`][2] - world[`${sd}_${hand}`][2]) / S.Uw;   // z 越小越靠近鏡頭
  return x;
}
function feed(t, pts, world) {                   // 回傳這一次有幾種動作算了一下（只給除錯看）
  const src = S.src;
  let hit = 0;
  if (DEBUG) {                                    // ?debug：記下每次的原始訊號（測試程式讀 window.__street.trace）
    const sh = vis(pts, "l_sho") && vis(pts, "r_sho");
    (S.trace ||= []).push([+t.toFixed(3), handOf(pts, world, "l"), handOf(pts, world, "r"), sh ? leanOf(pts) : null,
      sh ? (pts.r_sho[1] - pts.l_sho[1]) / S.U : null, sh ? ((pts.l_sho[1] + pts.r_sho[1]) / 2) / S.U : null]);
    if (S.trace.length > 30000) S.trace.shift();
  }
  hit += src.lh.update(t, handOf(pts, world, "l"));
  hit += src.rh.update(t, handOf(pts, world, "r"));
  if (vis(pts, "l_sho") && vis(pts, "r_sho")) {
    hit += src.sway.update(t, leanOf(pts));
    hit += src.roll.update(t, (pts.r_sho[1] - pts.l_sho[1]) / S.U);
    hit += src.bob.update(t, ((pts.l_sho[1] + pts.r_sho[1]) / 2) / S.U);
  }
  return hit;
}

// 身體左右晃的訊號：兩肩中間比開始時往自己的左邊移多少（肩寬；12-19 起只拿來算往前，不再靠左右）
function leanOf(pts) {
  if (!pts || pts.l_sho[2] < 0.5 || pts.r_sho[2] < 0.5) return null;
  return (((pts.l_sho[0] + pts.r_sho[0]) / 2 - S.body.c0) * S.o) / S.U;
}

// ── 測試用假人（?sim）：兩手輪流擺，0～8 秒普通（每秒 1.6 下）、8～14 秒快（2.8 下）、14～18 秒慢（0.9 下）、18～21 秒停下來 ─────────
// 12-18 加：?sim=sway 手不動、身體左右晃（肩膀跟著一高一低、上下晃）；?sim=hands 兩手一起上下；?sim=still 不動；
//   ?noise=0.03 每個點加上隨機抖動（肩寬的比例，模擬辨識的雜訊）；?sway=0.1 晃多大（肩寬）
const SIMK = Q.get("sim") || "swing", NOISE = +(Q.get("noise") || 0), SWAY = +(Q.get("sway") || 0.1);
function simPts(t) {
  const T = 40, cx = S.PW / 2, y0 = S.PH * 0.12;
  const sec = S.phase === "walk" ? t - S.tWalk : -1;
  let sw = 0, both = 0, bs = 0;
  if (sec >= 0) {
    const f = sec < 8 ? 0.8 : sec < 14 ? 1.4 : 0.45;          // 一來一回幾次／秒（一來一回＝兩步）
    const dts = clamp(t - (S.simT ?? t), 0, 0.2); S.simT = t;
    S.simPh = (S.simPh || 0) + 2 * Math.PI * f * dts;         // 相位累加，換快慢時不會跳
    const ph = Math.sin(S.simPh);
    if (!(sec > 18 && sec < 21)) {
      if (SIMK === "swing" || SIMK === "touch") sw = ph; else if (SIMK === "sway") bs = ph; else if (SIMK === "hands") both = ph;
    }
  }
  const sx = -bs * SWAY * T;                                // 假人自己的左邊在小圖的 −x（l_sho 在左），往自己的左邊晃＝往 −x
  const tilt = 0.5 * SWAY * bs, bob = 0.5 * SWAY * Math.abs(bs);   // 往一邊晃：那邊的肩膀低一點、整個人低一點
  const nz = () => NOISE ? (Math.random() * 2 - 1) * NOISE * T : 0;
  const P = (x, y, k = 1) => [cx + x * T + sx * k + nz(), y0 + y * T + bob * T * k + nz(), 0.95];
  const pts = {
    nose: P(0, 0), l_sho: P(-0.5, 0.75 + tilt), r_sho: P(0.5, 0.75 - tilt),
    l_elb: P(-0.62, 1.3 + 0.12 * sw - 0.3 * both), r_elb: P(0.62, 1.3 - 0.12 * sw - 0.3 * both),
    l_wri: P(-0.6, 1.8 + 0.3 * sw - 0.6 * both), r_wri: P(0.6, 1.8 - 0.3 * sw - 0.6 * both), l_hip: P(-0.3, 1.75, 0.3), r_hip: P(0.3, 1.75, 0.3),
    l_knee: P(-0.3, 2.6, 0.1), r_knee: P(0.3, 2.6, 0.1), l_ank: P(-0.3, 3.4, 0), r_ank: P(0.3, 3.4, 0),
  };
  if (SIMK === "touch" && S.pals) {           // ?sim=touch：朋友出來 0.8 秒後，那一邊的手往旁邊伸過去（假人的左邊在小圖 −x，畫面鏡像：l 手＝畫面右邊）
    const q = S.pals.list.find((o) => o.st === "idle" && t - o.tS > 0.8);
    if (q) { const a = q.side > 0 ? "l" : "r", dir = q.side > 0 ? -1 : 1; pts[`${a}_elb`] = P(dir * 1.1, 0.85); pts[`${a}_wri`] = P(dir * 1.7, 1.0); }
  }
  const world = { l_sho: [0.18, -0.45, 0.03 * sw], r_sho: [-0.18, -0.45, -0.03 * sw],
    l_elb: [0.2, -0.2, 0.08 * sw], r_elb: [-0.2, -0.2, -0.08 * sw], l_wri: [0.2, 0, 0.15 * sw], r_wri: [-0.2, 0, -0.15 * sw] };
  return { pts, world };
}
function simDetect(now) {
  if (now - S.lastDet < 33) return;
  S.lastDet = now;
  const p = simPts(now / 1000);
  S.det = { pts: p.pts, world: p.world, t: now };
  S.detTimes.push(now);
  while (S.detTimes.length && now - S.detTimes[0] > 1000) S.detTimes.shift();
}

// ── 開始前：面向鏡頭、手放下不動 1.2 秒，記下平常的姿勢（12-18 起只要看得到兩邊肩膀；看得到手的話，手也要不動）─────────────
function calibrate(now) {
  const det = S.det;
  if (!det) { S.hist = []; softCaption("看不到人，請到鏡頭前面"); return; }
  if (!vis(det.pts, "l_sho") || !vis(det.pts, "r_sho")) { S.hist = []; softCaption("要看得到兩邊肩膀：請往後退一點，或把裝置放遠一點"); return; }
  const hand = vis(det.pts, "l_wri") && vis(det.pts, "r_wri") ? "wri" : vis(det.pts, "l_elb") && vis(det.pts, "r_elb") ? "elb" : null;
  const U = dist(det.pts.l_sho, det.pts.r_sho);
  if (U < 0.06 * S.PW) { S.hist = []; softCaption("離鏡頭太遠了，請靠近一點"); return; }
  if (U > 0.4 * S.PW) { S.hist = []; softCaption("太靠近了，請往後退一點"); return; }
  const cx = (det.pts.l_sho[0] + det.pts.r_sho[0]) / 2;
  if (cx < 0.22 * S.PW || cx > 0.78 * S.PW) { S.hist = []; softCaption("請移到畫面中間"); return; }
  S.hist.push(det);
  while (S.hist.length && now - S.hist[0].t > 1500) S.hist.shift();
  const need = hand ? ["l_sho", "r_sho", `l_${hand}`, `r_${hand}`] : ["l_sho", "r_sho"];
  const steady = S.hist.length >= 6 && now - S.hist[0].t > 1200 && need.every((n) => {
    const xs = S.hist.map((h) => h.pts[n]);
    if (xs.some((p) => p[2] < 0.5)) return false;
    const mx = xs.reduce((a, p) => a + p[0], 0) / xs.length, my = xs.reduce((a, p) => a + p[1], 0) / xs.length;
    return xs.every((p) => Math.hypot(p[0] - mx, p[1] - my) < 0.08 * U);
  });
  softCaption(hand ? "面向鏡頭，手放下，不要動…" : "面向鏡頭，不要動…");
  if (!steady) return;
  const rest = {};
  for (const n of Object.keys(MP)) {
    const xs = S.hist.map((h) => h.pts[n]);
    rest[n] = [xs.reduce((a, p) => a + p[0], 0) / xs.length, xs.reduce((a, p) => a + p[1], 0) / xs.length,
      xs.reduce((a, p) => a + p[2], 0) / xs.length];
  }
  S.rest = rest;
  S.U = dist(rest.l_sho, rest.r_sho);
  const ws = S.hist.filter((h) => h.world).map((h) => Math.hypot(...[0, 1, 2].map((i) => h.world.l_sho[i] - h.world.r_sho[i])));
  S.Uw = ws.length ? clamp(ws.reduce((a, b) => a + b, 0) / ws.length, 0.2, 0.6) : 0.35;
  const hips = rest.l_hip[2] >= 0.5 && rest.r_hip[2] >= 0.5;
  S.torso = hips ? dist(mid(rest.l_sho, rest.r_sho), mid(rest.l_hip, rest.r_hip)) : 1.35 * S.U;   // 假人、輪廓的粗細用
  S.o = Math.sign(rest.l_sho[0] - rest.r_sho[0]) || 1;          // 自己的左邊在小圖的 +x 還是 −x
  const ank = rest.l_ank[2] >= 0.5 && rest.r_ank[2] >= 0.5;
  S.body = { c0: (rest.l_sho[0] + rest.r_sho[0]) / 2, feet: ank ? Math.max(rest.l_ank[1], rest.r_ank[1]) + 0.1 * S.U : null };
  beginCountdown(now);
}

function beginCountdown(now) {
  S.phase = "count"; S.t0 = now;
  caption("準備好了！", 1);
  say("準備，三、二、一，手擺起來，開始走");
}

function countdown(now) {
  const left = 3.2 - (now - S.t0) / 1000, big = $("h-big");
  if (left > 0) { big.hidden = false; big.textContent = String(Math.ceil(left)); return; }
  big.hidden = true;
  beginWalk(now);
}

function beginWalk(now) {
  S.phase = "walk"; S.tWalk = now / 1000;
  S.src = makeSources(); S.srcCad = {}; S.stepAcc = 0; S.accT = 0; S.steps = 0; S.cad = 0; S.v = 0; S.hints = {}; S.simPh = 0; S.simT = null;
  S.pals = S.palsOn ? (S.pals || new Pals()) : null; if (S.pals) S.pals.reset();
  S.hc = {}; S.hands = []; S.palHint = {}; S.noHandT = 0;
  road.currentTime = 0; road.playbackRate = 1; road.pause();
  S.plan = planFor(ROUTE, S.len) || planFor(ROUTE, 1);
  S.cur = road; S.loopsLeft = S.plan.loops; S.loopN = 0; S.mOff = 0; S.seg0 = 0; S.moving = false;
  bridge.pause();
  if (S.loopsLeft) prepBridge();
  caption("兩隻手擺動、肩膀左右晃，就會往前走", 4);
}

// ── 12-22 選長度：預留的重複區間＋併接段 ─────────────────────
// 走了幾公尺：換影片之前走過的（S.mOff）＋這支影片從 S.seg0 秒走到現在
function walkedM() {
  if (!S.cur || !S.plan) return 0;
  return S.mOff + Math.max(0, S.cur.currentTime - S.seg0) * ROUTE.speed;
}
function prepBridge() {
  const L = ROUTE.loop;
  if (!L) return;
  if (bridge.dataset.src !== L.src) { bridge.src = L.src; bridge.dataset.src = L.src; bridge.load(); }
  bridge.muted = true; bridge.pause();
  bridge.currentTime = L.off || 0;                        // 先跳好：換過去那一格馬上有畫面
}
// 每一格看一下：主影片走到 b 秒（照片 B）→ 換播併接段；併接段播完（照片 A）→ 主影片已經先跳到 a 秒，接著走
function loopStep() {
  const L = ROUTE.loop;
  if (!L || S.cur === null) return;
  if (S.cur === road) {
    if (!S.loopsLeft || road.currentTime < L.b) return;
    const over = road.currentTime - L.b, b0 = L.off || 0;   // 這一格多走了一點點：併接段也從那一點點開始，路不會倒退
    S.mOff += (L.b - S.seg0) * ROUTE.speed; S.seg0 = b0;
    if (over > 0.04) bridge.currentTime = b0 + over;
    bridge.playbackRate = road.playbackRate;
    road.pause();
    S.cur = bridge;
    if (S.moving) bridge.play().catch(() => {});
    road.currentTime = L.a;                                 // 趁播併接段的時候先跳到區間開頭，等一下接回來不會卡
  } else {
    const end = (L.off || 0) + L.dur;
    if (!(bridge.ended || bridge.currentTime >= end - 0.02)) return;
    S.mOff += (end - S.seg0) * ROUTE.speed; S.seg0 = L.a;
    road.playbackRate = bridge.playbackRate;
    bridge.pause();
    S.cur = road;
    if (S.moving) road.play().catch(() => {});
    S.loopsLeft -= 1; S.loopN += 1;
    caption(`${L.name}，再走一趟（第 ${S.loopN + 1} 趟）`, 3);
    if (S.loopsLeft) bridge.currentTime = L.off || 0;      // 下一趟用的，先跳好
  }
}

// ── 走：肩膀、手的動作 → 速度（12-19 起不再靠左右）─────────────────────
// 12-18：步數不再是「換一次邊加一步」——手、身體晃好幾種一起算會重複——改成把步頻（取最快那一種）累加起來，
//        每滿一步加一、響一聲踏步聲。
function keyStep(t) {                 // 鍵盤 ↑／空白鍵（測試用）
  const k = S.src.key; k.stepT.push(t); if (k.stepT.length > 8) k.stepT.shift(); k.n += 1;
}

// 12-19：每秒幾步只看最近 4 下（放慢時跟得上）；離上一下越久，最多只能算「1.2 ÷ 隔了幾秒」（下一下晚來就跟著變慢）；
//        比平常的間隔晚 0.3 秒還沒來（不動了），0.5 秒內降到 0。（原本：3.5 秒內全部平均、晚 0.4 秒才開始、0.8 秒降到 0）
function cadence(t, stepT) {
  const rec = stepT.filter((x) => t - x < 3).slice(-4);
  if (!rec.length) return 0;
  const last = rec[rec.length - 1], gap = t - last;
  let c = rec.length >= 3 ? (rec.length - 1) / Math.max(0.2, last - rec[0]) : rec.length === 2 ? Math.min(1.2, 1 / Math.max(0.2, last - rec[0])) : 1.2;
  c = Math.min(c, 3.2);
  const late = gap - (1 / c + 0.3);
  c = Math.min(c, 1.2 / Math.max(gap, 0.05));
  return late <= 0 ? c : c * Math.max(0, 1 - late / 0.5);
}

function walk(t, dt) {
  const d = S.det;
  if (d && d.t !== S.usedDet) {
    S.usedDet = d.t;
    feed(t, d.pts, d.world);
  }
  // 速度：步頻（各種動作取最快的）× 步長，慢慢跟上（V_FOLLOW 秒）
  let cad = 0;
  for (const [k, o] of Object.entries(S.src)) { const c = cadence(t, o.stepT); S.srcCad[k] = c; if (c > cad) cad = c; }
  S.cad = cad;
  // ⚠ 累加步數用真的經過時間（最多 0.5 秒）——dt 為了畫面平順最多只給 0.1 秒，畫面卡的裝置會少算步數
  const real = clamp(t - (S.accT || t), 0, 0.5); S.accT = t;
  S.stepAcc += cad * real;
  while (S.stepAcc >= 1) { S.stepAcc -= 1; S.steps += 1; if (S.voice && S.ac) stepSound(S.ac, S.ac.destination); }
  const vT = S.cad * STRIDE;
  S.v += (vT - S.v) * (1 - Math.exp(-dt / (vT >= S.v ? V_FOLLOW : V_STOP)));
  const rate = S.v / ROUTE.speed, v = S.cur;
  // 12-22：要不要走（S.moving）和放哪一支影片分開記——換到併接段那一格，新的那支照樣接著放
  if (!S.moving) { if (rate >= RATE_GO) S.moving = true; } else if (rate < RATE_STOP) S.moving = false;
  if (S.moving) {
    const pr = clamp(rate, RATE_GO, RATE_MAX);
    if (v.paused) { if (!v.ended) { v.playbackRate = pr; v.play().catch(() => {}); } }
    else if (Math.abs(v.playbackRate - clamp(rate, RATE_STOP, RATE_MAX)) > 0.03) v.playbackRate = clamp(rate, RATE_STOP, RATE_MAX);
  } else if (!v.paused) v.pause();
  loopStep();
  const m = walkedM();
  // 12-21 路邊的朋友：兩隻手在畫面上的位置 → 碰到就算摸到
  if (S.pals) {
    S.hands = handCursors(dt);
    if (DEBUG) { (S.htrace ||= []).push([+t.toFixed(3), ...["l", "r"].map((k) => S.hc[k] ? [Math.round(S.hc[k].x), Math.round(S.hc[k].y)] : null)]); if (S.htrace.length > 30000) S.htrace.shift(); }
    for (const e of S.pals.update(t, dt, m, S.plan.total, palView(), S.hands)) onPal(e);
    S.noHandT = S.pals.armed() && !S.hands.length ? S.noHandT + dt : 0;
    if (S.noHandT > 3 && !S.palHint.cam) { S.palHint.cam = 1; caption("手要讓鏡頭拍得到", 4); }
  }
  // 提示
  const sec = t - S.tWalk;
  if (S.steps === 0 && sec > 5 && !S.hints.step) { S.hints.step = 1; caption("兩隻手擺動、肩膀左右晃，就會往前走", 4); say("兩隻手擺一擺，肩膀左右晃一晃，就會往前走"); }
  if (sec > 12 && S.steps > 8 && !S.hints.fast) { S.hints.fast = 1; caption("擺得快走得快，停下來就停", 4); }
  const atEnd = S.cur === road && !S.loopsLeft && (road.ended || (road.duration && road.currentTime >= road.duration - 0.05));
  if (atEnd || m >= S.plan.total - 0.05) finish(t);         // 半程：走到一半就結束
}

function finish(t) {
  if (S.phase !== "walk") return;
  S.phase = "done";
  road.pause(); bridge.pause(); S.moving = false;
  const secs = Math.round(t - S.tWalk), mm = Math.floor(secs / 60), ss = secs % 60;
  const more = S.loopN ? `（中間「${ROUTE.loop.name}」多走了 ${S.loopN} 趟）` : "";
  $("dn-text").textContent = `${ROUTE.name}走了 ${S.plan.total} 公尺${more}、踏了 ${S.steps} 步，用了 ${mm ? `${mm} 分 ` : ""}${ss} 秒。${palText()}`;
  say("走完了，很棒");
  show("done");
}

// ── 畫面：街景（WebGL；shift 是 12-18 靠左右用的，12-19 起一直是 0）＋自己的人形 ─────────────
const road = $("road");
const bridge = $("bridge");                // 12-22 併接段（選比全程長時才載）
const street = $("street"), fg = $("fg"), fctx = fg.getContext("2d");
let W = 0, H = 0, DPR = 1;

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
// 畫面上每一點：先照「蓋滿畫面再放大 ZOOM 倍」找到影片的位置 q，再往旁邊挪 shift × 近的程度。
// 近的程度＝離路的盡頭（消失點 uVP）多遠：地上越下面、兩旁越外面越近（透視：左右移動時東西移多少和距離成反比）。
const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uOut, uSrc, uVP; uniform float uZoom, uShift;
out vec4 o;
void main(){
  vec2 p = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y);
  float s = max(uOut.x / uSrc.x, uOut.y / uSrc.y) * uZoom;
  vec2 q = (p - 0.5 * uOut) / s / uSrc + 0.5;
  vec2 d = (q - uVP) / 0.5;
  float nearK = min(length(vec2(d.x, d.y * 1.2)), 1.6);
  q.x += uShift * nearK;
  o = vec4(texture(uTex, clamp(q, 0.001, 0.999)).rgb, 1.);
}`;

class RoadGL {
  constructor(cv) {
    const gl = cv.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false });
    if (!gl) throw new Error("沒有 WebGL2");
    this.gl = gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.p = p; this.u = {};
    for (const n of ["uTex", "uOut", "uSrc", "uVP", "uZoom", "uShift"]) this.u[n] = gl.getUniformLocation(p, n);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.has = false; this.lastT = -1;
  }
  get lost() { return this.gl.isContextLost(); }
  draw(video, shift) {
    const gl = this.gl;
    if (video.readyState >= 2 && video.videoWidth && (video.currentTime !== this.lastT || video !== this.lastV || !this.has)) {
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      this.has = true; this.lastT = video.currentTime; this.lastV = video; this.vw = video.videoWidth; this.vh = video.videoHeight;
    }
    gl.viewport(0, 0, street.width, street.height);
    if (!this.has) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    gl.useProgram(this.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(this.u.uTex, 0);
    gl.uniform2f(this.u.uOut, street.width, street.height); gl.uniform2f(this.u.uSrc, this.vw, this.vh);
    gl.uniform2f(this.u.uVP, ROUTE.vp[0], ROUTE.vp[1]); gl.uniform1f(this.u.uZoom, ZOOM); gl.uniform1f(this.u.uShift, shift);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

class Road2D {                           // 沒有 WebGL2：整張往旁邊挪（沒有近大遠小）
  constructor(cv) { this.c = cv.getContext("2d"); }
  get lost() { return false; }
  draw(video, shift) {
    const c = this.c, w = street.width, h = street.height;
    c.fillStyle = "#000"; c.fillRect(0, 0, w, h);
    if (video.readyState < 2 || !video.videoWidth) return;
    const s = Math.max(w / video.videoWidth, h / video.videoHeight) * ZOOM, dw = video.videoWidth * s, dh = video.videoHeight * s;
    c.drawImage(video, (w - dw) / 2 - shift * 0.8 * dw, (h - dh) / 2, dw, dh);
  }
}

let roadView = null;
function makeRoad() {
  try { roadView = new RoadGL(street); } catch (e) { console.warn("街景改用 2D", e); roadView = new Road2D(street); }
}

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = fg.clientWidth; H = fg.clientHeight;
  fg.width = Math.round(W * DPR); fg.height = Math.round(H * DPR);
  const k = Math.min(DPR, 1920 / Math.max(1, W));        // 街景最多畫 1920 寬（影片本身 1280）
  street.width = Math.round(W * k); street.height = Math.round(H * k);
  S.gaugeB = null;                                        // 速度表下緣要重量（路邊的朋友要讓開）
}
window.addEventListener("resize", () => { if (S.phase !== "idle") resize(); });

// 自己的人形：鏡頭小圖座標 → 畫面（左右鏡像；兩肩中間對到畫面中間，人的大小用肩寬估：頭到腳約 ME_H 個畫面高）
//   拍得到腳：腳對到畫面最下面；只拍到上半身（或坐著拍不到腳）：鏡頭畫面的下緣對到畫面最下面，上半身從下面「站」出來
function meMap() {
  const B = S.body, k = ME_H * H / (BODY_U * S.U) * (B.feet != null ? 1 : 1.35);   // 只有上半身：放大一點，比較看得清楚
  const y0 = B.feet != null ? H * 0.99 - B.feet * k : H - S.PH * k;
  return { k, x0: W / 2 + B.c0 * k + (S.roadDX || 0), y0, w: S.PW * k, h: S.PH * k };
}

// 12-20 路中線（ROUTES 的 road）：影片時間 t 秒、影片高度比例 vy → 路中間在影片寬的哪裡（0～1）
async function loadRoad(r) {
  if (r.loop) loadRoad(r.loop);                                      // 12-22 併接段自己的路中線（有的話）
  if (!r.road || r.roadData || r.roadLoading) return;
  r.roadLoading = true;
  try { r.roadData = await (await fetch(r.road)).json(); } catch (e) { console.warn("路中線載不到，人站中間", e); }
  r.roadLoading = false;
}
function roadCenter(d, t, vy) {
  if (!d || !d.c.length) return 0.5;
  const f = clamp(t / d.dt, 0, d.c.length - 1), i = Math.floor(f), w = f - i;
  const a = d.c[i], b = d.c[Math.min(i + 1, d.c.length - 1)], at = (j) => a[j] * (1 - w) + b[j] * w;
  const j = vy <= d.ys[1] ? 0 : 1;                                   // 三列之間線性內插（超出就延伸）
  return at(j) + (at(j + 1) - at(j)) * (vy - d.ys[j]) / (d.ys[j + 1] - d.ys[j]);
}
// 人形要往旁邊挪多少（畫面像素）：畫面 ROAD_ROW 那一列換成影片的高度比例（只用算好的三列之間，不往外延伸），查路中線。
//   用腰不用腳：腳下那一列常常只看得到一邊路緣，算出來會亂跳；腰那一列兩邊都看得到，彎路時也是身體要對著前面的路。
function followRoad(dt) {
  const v = S.cur || road, vw = v.videoWidth, vh = v.videoHeight, L = ROUTE.loop;
  // 12-22 併接段：用它自己的路中線；併接段放在主影片裡（同一支）就用主影片的；都沒有就站在原來的位置
  const d = v === road || (L && L.src === ROUTE.src) ? ROUTE.roadData : L && L.roadData;
  let target = v === road || d ? 0 : S.roadDX;
  if (vw && vh && d) {
    const s = Math.max(W / vw, H / vh) * ZOOM;
    const vy = clamp(0.5 + (H * ROAD_ROW - H / 2) / (vh * s), d.ys[0], d.ys[d.ys.length - 1]);
    S.roadCX = roadCenter(d, v.currentTime, vy);
    target = clamp((S.roadCX - 0.5) * vw * s, -ROAD_MAX * W, ROAD_MAX * W);
  }
  if (S.roadDX == null) S.roadDX = target;                           // 一開始直接站到路中間
  else S.roadDX += (target - S.roadDX) * (1 - Math.exp(-dt / ROAD_FOLLOW));
}

const sil = document.createElement("canvas"), sctx = sil.getContext("2d");
const wsil = document.createElement("canvas"), wctx = wsil.getContext("2d");
const ring = document.createElement("canvas"), rctx = ring.getContext("2d");
const simC = document.createElement("canvas"), simX = simC.getContext("2d");
let silKey = "";

function simFigure(pts, w, h) {          // ?sim：假人畫成實心的人形（測試輪廓用）
  if (simC.width !== w || simC.height !== h) { simC.width = w; simC.height = h; }
  const k = w / S.PW, T = S.torso * k, X = simX, P = (n) => [pts[n][0] * k, pts[n][1] * k];
  X.clearRect(0, 0, w, h);
  X.fillStyle = "#fff"; X.strokeStyle = "#fff"; X.lineCap = "round"; X.lineJoin = "round";
  const line = (a, b, wd) => { X.lineWidth = wd; X.beginPath(); X.moveTo(...P(a)); X.lineTo(...P(b)); X.stroke(); };
  X.beginPath(); X.moveTo(...P("l_sho")); X.lineTo(...P("r_sho")); X.lineTo(...P("r_hip")); X.lineTo(...P("l_hip")); X.closePath(); X.fill();
  line("l_sho", "r_sho", 0.3 * T); line("l_hip", "r_hip", 0.35 * T);
  for (const s of ["l", "r"]) { line(`${s}_sho`, `${s}_elb`, 0.24 * T); line(`${s}_elb`, `${s}_wri`, 0.2 * T);
    line(`${s}_hip`, `${s}_knee`, 0.32 * T); line(`${s}_knee`, `${s}_ank`, 0.24 * T); }
  const [nx, ny] = P("nose");
  X.beginPath(); X.ellipse(nx, ny - 0.08 * T, 0.26 * T, 0.32 * T, 0, 0, Math.PI * 2); X.fill();
  line("nose", "l_sho", 0.2 * T); line("nose", "r_sho", 0.2 * T);
  return simC;
}

function drawMe() {
  if (S.me === "none" || !S.body) return;
  const m = meMap();
  const rw = Math.max(2, Math.min(1280, Math.round(m.w * DPR))), rh = Math.max(2, Math.round(rw * S.PH / S.PW));
  let src = null, key = "";
  if (SIM) { if (S.det) { src = simFigure(S.det.pts, rw, rh); key = `s${S.det.t}`; } }
  else if (S.cut && S.maskReady) { S.cut.render(rw, rh); src = S.cut.canvas; key = `c${S.cut.ver}`; }
  else if (S.maskReady) { src = mask; key = `m${S.maskVer}`; }
  if (!src) return;
  fctx.save();
  fctx.translate(m.x0 * DPR, m.y0 * DPR); fctx.scale(-1, 1);
  const dw = m.w * DPR, dh = m.h * DPR;
  if (S.me === "real" && src !== mask) { fctx.drawImage(src, 0, 0, dw, dh); fctx.restore(); return; }
  // 人形輪廓：只畫一圈半透明的白邊（12-18 John：「人的輪廓太深，只要輪廓並且透明一點，不要填充把我們好不容易做出來的背景遮住」）
  //   以前：深色身體（不透明度 0.5）＋粗白邊 0.95 → 現在身體不填，邊細一點、不透明度 0.6
  key += `|${rw}x${rh}`;
  if (key !== silKey) {
    silKey = key;
    for (const c of [sil, wsil, ring]) if (c.width !== rw || c.height !== rh) { c.width = rw; c.height = rh; }
    for (const [x, col] of [[sctx, "#0d1b2e"], [wctx, "#ffffff"]]) {
      x.globalCompositeOperation = "source-over"; x.clearRect(0, 0, rw, rh);
      x.drawImage(src, 0, 0, rw, rh);
      x.globalCompositeOperation = "source-in"; x.fillStyle = col; x.fillRect(0, 0, rw, rh);
      x.globalCompositeOperation = "source-over";
    }
    const e = Math.max(1.5, rh * 0.005);
    rctx.globalCompositeOperation = "source-over"; rctx.clearRect(0, 0, rw, rh);
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; rctx.drawImage(wsil, Math.cos(a) * e, Math.sin(a) * e); }
    rctx.globalCompositeOperation = "destination-out"; rctx.drawImage(sil, 0, 0);
    rctx.globalCompositeOperation = "source-over";
  }
  fctx.globalAlpha = 0.6; fctx.shadowColor = "rgba(40,90,160,.55)"; fctx.shadowBlur = 4 * DPR;   // 淡淡的藍色暈，亮的背景上也看得到
  fctx.drawImage(ring, 0, 0, dw, dh);
  fctx.restore();
}

// 開始前（記姿勢時）：畫面中間放鏡頭的畫面（鏡像），長輩才知道自己有沒有在畫面裡
function drawPreview() {
  const v = $("cam");
  let src = null;
  if (SIM) { if (S.det) src = simFigure(S.det.pts, 640, Math.round(640 * S.PH / S.PW)); }
  else if (v.readyState >= 2 && v.videoWidth) src = v;
  if (!src) return;
  let h = H * 0.6, w = h * S.PW / S.PH;
  if (w > W * 0.8) { w = W * 0.8; h = w * S.PH / S.PW; }
  const x = (W - w) / 2, y = (H - h) / 2 + 10;
  fctx.save();
  fctx.fillStyle = "rgba(0,0,0,.55)"; fctx.fillRect(x * DPR, y * DPR, w * DPR, h * DPR);
  fctx.translate((x + w) * DPR, y * DPR); fctx.scale(-1, 1);
  fctx.drawImage(src, 0, 0, w * DPR, h * DPR);
  fctx.restore();
  fctx.strokeStyle = "rgba(255,255,255,.85)"; fctx.lineWidth = 3 * DPR;
  fctx.strokeRect(x * DPR, y * DPR, w * DPR, h * DPR);
}

// ── 右上角速度表（12-19）：指針、彩色刻度弧、數字、快慢的說法 ─────────────
const G = { cx: 100, cy: 96, r: 74, a0: -120, a1: 120 };
const ZONES = [[0.3, "停下來", "z0"], [4, "慢走", "z1"], [7, "散步", "z2"], [9.5, "快走", "z3"], [99, "小跑步", "z4"]];   // 公里／小時（普通擺手約 5～6）
function gPt(a, r) { const t = a * Math.PI / 180; return [G.cx + r * Math.sin(t), G.cy - r * Math.cos(t)]; }
function setupGauge() {
  const NS = "http://www.w3.org/2000/svg", el = (n, at, parent) => { const e = document.createElementNS(NS, n); for (const k in at) e.setAttribute(k, at[k]); parent.appendChild(e); return e; };
  const [x0, y0] = gPt(G.a0, G.r), [x1, y1] = gPt(G.a1, G.r);
  const arc = `M${x0.toFixed(1)} ${y0.toFixed(1)} A${G.r} ${G.r} 0 1 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  $("g-track").setAttribute("d", arc); $("g-val").setAttribute("d", arc);
  const ticks = $("g-ticks");
  for (let v = 0; v <= GAUGE_MAX; v += 1) {
    const a = G.a0 + (G.a1 - G.a0) * v / GAUGE_MAX, major = v % 2 === 0;
    const [ax, ay] = gPt(a, major ? 57 : 61), [bx, by] = gPt(a, 66);
    el("line", { x1: ax.toFixed(1), y1: ay.toFixed(1), x2: bx.toFixed(1), y2: by.toFixed(1), class: major ? "tk big" : "tk" }, ticks);
    if (major) { const [lx, ly] = gPt(a, 46); el("text", { x: lx.toFixed(1), y: (ly + 4).toFixed(1), class: "tl" }, ticks).textContent = v; }
  }
}
function gauge() {
  const box = $("h-gauge"), on = S.phase === "walk" || S.phase === "count";
  if (box.hidden === on) box.hidden = !on;
  if (!on) { S.gk = 0; S.gT = 0; return; }
  if (S.gaugeB == null) { const g = box.getBoundingClientRect(), f = fg.getBoundingClientRect(); S.gaugeB = g.bottom - f.top; S.gaugeL = g.left - f.left; }
  const now = performance.now() / 1000, dt = clamp(now - (S.gT || now), 0, 0.1); S.gT = now;
  const v = S.cur || road, kmh = S.phase === "walk" && !v.paused && !v.ended ? v.playbackRate * ROUTE.speed * 3.6 : 0;
  S.gk += (kmh - S.gk) * (1 - Math.exp(-dt / 0.2));            // 指針平順地轉過去
  const f = clamp(S.gk / GAUGE_MAX, 0, 1);
  $("g-needle").setAttribute("transform", `rotate(${(G.a0 + (G.a1 - G.a0) * f).toFixed(2)} ${G.cx} ${G.cy})`);
  $("g-val").setAttribute("stroke-dasharray", `${(f * 100).toFixed(2)} 100`);
  const txt = (S.gk < 0.05 ? 0 : S.gk).toFixed(1);
  if (txt !== S.gTxt) { S.gTxt = txt; $("g-num").textContent = txt; }
  const z = ZONES.find((zz) => S.gk < zz[0]);
  if (z[2] !== S.gZone) { S.gZone = z[2]; const zl = $("g-zone"); zl.textContent = z[1]; zl.className = `g-zone ${z[2]}`; }
}

function hud() {
  const total = S.plan ? S.plan.total : ROUTE.meters, m = S.phase === "walk" || S.phase === "done" ? walkedM() : 0, v = S.cur || road;
  const got = S.pals ? S.pals.touched : 0;
  $("h-dist").textContent = `${Math.min(total, Math.round(m))} / ${total} 公尺・${S.steps} 步${got ? `・摸到 ${got}` : ""}`;
  $("h-bar").style.width = `${clamp(m / total, 0, 1) * 100}%`;
  gauge();
  if (DEBUG) {
    const dbg = $("h-dbg"); dbg.hidden = false;
    const src = S.src ? ["lh", "rh", "sway", "roll", "bob"].map((k) => `${{ lh: "左手", rh: "右手", sway: "左右", roll: "高低", bob: "上下" }[k]} ${S.src[k].n}・${(S.srcCad[k] || 0).toFixed(1)}`).join("  ") : "-";
    dbg.textContent = `辨識 ${S.detTimes.length}/秒 ${S.delegate || ""}\n步頻 ${S.cad.toFixed(2)} 步/秒  步數 ${S.steps}\n${src}\n` +
      `速度 ${S.v.toFixed(2)} m/s  倍速 ${v.paused ? "停" : v.playbackRate.toFixed(2)}\n` +
      `速度表 ${S.gk.toFixed(1)} 公里/時\n影片 ${v === road ? "主" : "併接"} ${v.currentTime.toFixed(2)} 秒  ${roadView instanceof RoadGL ? "GL" : "2D"}\n` +
      `長度 ${S.len} 倍 ${total} m  多走 ${S.loopN}／還有 ${S.loopsLeft} 趟  走了 ${m.toFixed(1)} m\n` +
      `路中線 ${ROUTE.roadData ? S.roadCX.toFixed(2) : "沒有"}  人往旁 ${Math.round(S.roadDX || 0)} px` +
      (S.pals ? `\n朋友 出現 ${S.pals.n}・摸到 ${S.pals.touched}・沒摸到 ${S.pals.missed}・下一位 ${S.pals.nextAt.toFixed(0)} m\n` +
        `手 ${S.hands.map((h) => `${h.sd}(${Math.round(h.x)},${Math.round(h.y)})`).join(" ") || "看不到"}` : "");
  }
}

function render(t) {
  if (roadView && roadView.lost) makeRoad();
  if (roadView) roadView.draw(S.cur || road, 0);           // 12-22 走到併接段時畫併接段那支                    // 12-19 拿掉靠左右：鏡頭不往旁邊移
  fctx.setTransform(1, 0, 0, 1, 0, 0);
  fctx.clearRect(0, 0, fg.width, fg.height);
  const pals = S.phase === "walk" && S.pals;
  if (pals) S.pals.drawPals(fctx, DPR, t, palView());     // 路邊的朋友在自己的人形後面
  if (S.phase === "walk" || S.phase === "count") drawMe();
  else if (S.phase === "calib") drawPreview();   // 校正時的預覽不跟路（還在擺位置）
  if (pals) S.pals.drawTop(fctx, DPR, t, palView());      // 手的圓圈、愛心、說的話在最上面
  hud();
}

// ── 12-21 路邊的朋友：手在畫面上的位置、出現／摸到時的聲音和提示 ─────────────
function palView() { return { W, H, top: S.gaugeB ?? 98 + 0.25 * H, gl: S.gaugeL ?? W - 200 }; }
function handCursors(dt) {
  const d = S.det, out = [];
  if (!d || !S.U || !vis(d.pts, "l_sho") || !vis(d.pts, "r_sho")) { S.hc = {}; return out; }
  const p = d.pts, cu = (p.l_sho[0] + p.r_sho[0]) / 2, cv = (p.l_sho[1] + p.r_sho[1]) / 2;
  for (const sd of ["l", "r"]) {
    let w = null;
    if (vis(p, `${sd}_wri`)) w = p[`${sd}_wri`];
    else if (vis(p, `${sd}_elb`)) {                          // 手腕出了鏡頭：從肩膀經過手肘再往外 0.9 倍
      const e = p[`${sd}_elb`], s = p[`${sd}_sho`];
      w = [e[0] + 0.9 * (e[0] - s[0]), e[1] + 0.9 * (e[1] - s[1])];
    }
    if (!w) { S.hc[sd] = null; continue; }
    const x = W / 2 - ((w[0] - cu) / S.U) * REACH_X * W, y = H * REACH_Y0 + ((w[1] - cv) / S.U) * REACH_Y * H;   // 左右鏡像
    const o = S.hc[sd];
    if (!o) S.hc[sd] = { x, y, sd };
    else { const k = 1 - Math.exp(-dt / 0.06); o.x += (x - o.x) * k; o.y += (y - o.y) * k; }
    out.push(S.hc[sd]);
  }
  return out;
}
function onPal(e) {
  const p = e.pal, name = PAL_NAME[p.kind], side = p.side < 0 ? "左" : "右", human = p.kind === "boss" || p.kind === "lady";
  const snd = S.voice && S.ac;
  if (e.type === "spawn") {
    if (snd) cueSound(S.ac, S.ac.destination);
    if (e.n <= 2 || S.palHint.miss) {                        // 前兩位、或上一位沒摸到：說怎麼摸
      S.palHint.miss = 0;
      // 字幕 10 個字以內：手機橫放時一行放得下、不會蓋到兩邊的朋友；第一位另外用說的（比較完整）
      caption(human ? `伸${side}手跟${name}擊掌` : `伸${side}手摸摸${name}`, 4);
      if (e.n === 1) say(human ? `${side}邊的${name}在招手，伸${side}手跟${p.kind === "lady" ? "她" : "他"}擊個掌` : `${side}邊有${name}，伸${side}手摸摸牠`);
    }
  } else if (e.type === "touch") {
    if (snd) popSound(S.ac, S.ac.destination, e.n);
    if (e.n === 1) { caption("摸到了！", 2); say("摸到了，很好"); }
  } else if (e.type === "leave") {
    if (!S.pals.touched && e.n <= 2) S.palHint.miss = 1;
  }
}
function palText() {
  const g = S.pals && S.pals.got;
  if (!g) return "";
  const parts = [], pets = [g.dog ? `${g.dog} 隻小狗` : "", g.cat ? `${g.cat} 隻小貓` : ""].filter(Boolean).join("、");
  if (pets) parts.push(`摸了 ${pets}`);
  if (g.boss + g.lady) parts.push(`跟${[g.boss ? "老闆" : "", g.lady ? "老闆娘" : ""].filter(Boolean).join("、")}擊掌 ${g.boss + g.lady} 次`);
  return parts.length ? `沿路${parts.join("，")}。` : "";
}

function loop(now) {
  requestAnimationFrame(loop);
  if (S.phase === "idle" || S.phase === "done") return;
  const t = now / 1000, dt = clamp(t - (S.lastT || t), 0, 0.1);
  S.lastT = t;
  if (SIM) simDetect(now); else detect(now);
  if (S.phase === "calib") calibrate(now);
  else if (S.phase === "count") countdown(now);
  else if (S.phase === "walk") walk(t, dt);
  if (S.phase === "walk" || S.phase === "count") followRoad(dt);
  if (performance.now() >= S.msgUntil && S.msgUntil) { S.msgUntil = 0; if (S.phase === "walk") $("h-msg").textContent = ""; }
  render(t);
}

// ── 開始／結束 ─────────────────────────────────────────
async function start() {
  if (!S.ac) {                                              // 要在按鈕裡建：手機要使用者按過才肯出聲
    try { S.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { S.ac = null; }
  }
  if (S.ac && S.ac.state === "suspended") S.ac.resume().catch(() => {});
  if (road.dataset.route !== ROUTE.src) { road.src = ROUTE.src; road.dataset.route = ROUTE.src; road.load(); }
  road.muted = true;
  if ((planFor(ROUTE, S.len) || {}).loops) prepBridge();   // 12-22 選比全程長：併接段趁校正的時候先載
  show("stage");
  resize();
  if (!roadView) makeRoad();
  S.phase = "calib"; S.hist = []; S.rest = null; S.body = null; S.det = null; S.steps = 0; S.roadDX = null;
  loadRoad(ROUTE);
  caption("準備中…");
  if (SIM) { S.torso = 40; return; }
  try {
    caption("打開鏡頭…");
    await openCamera();
    caption("載入辨識程式（第一次比較久）…");
    await loadLandmarker();
    prepareCut();
    S.maskReady = false;
    caption("");
  } catch (e) {
    console.error(e);
    caption(`鏡頭打不開：${e.message || e}`);
    S.phase = "error";
    if (window.inApp && window.inApp.app) window.inApp.show(true);   // 12-18：在 LINE／FB 裡面打開的，教他換瀏覽器
  }
}

function stop() {
  S.phase = "idle";
  road.pause(); bridge.pause(); S.moving = false;
  closeCamera();
  if (window.speechSynthesis) speechSynthesis.cancel();
  $("h-big").hidden = true;
  show("intro");
}

function pick(attr, val) {
  for (const b of document.querySelectorAll(`[data-${attr}]`)) b.classList.toggle("on", b.dataset[attr] === val);
}
for (const b of document.querySelectorAll("[data-me]")) b.addEventListener("click", () => { S.me = b.dataset.me; pick("me", S.me); });
function setRoute(id) {
  ROUTE = ROUTES[id] || ROUTES.tamsui;
  loadRoad(ROUTE);
  pick("route", id);
  for (const el of document.querySelectorAll("[data-place]")) el.textContent = ROUTE.name;
  $("h-place").textContent = ROUTE.name;
  // 12-21 John「影片不要浮水印，乾淨一點」：畫面上的來源那一行拿掉，出處和授權只放在頁面下方的說明（data-for 那段）
  for (const el of document.querySelectorAll("[data-for]")) el.hidden = el.dataset.for !== id;
  lenUI();
}
// 12-22 長度按鈕：每條路線各自算公尺數、大約幾分鐘（每秒 1.34 公尺）；沒有併接段的路線，比全程長的先不能選
function lenUI() {
  if (!planFor(ROUTE, S.len)) S.len = 1;
  for (const b of document.querySelectorAll("[data-len]")) {
    const k = +b.dataset.len, pl = planFor(ROUTE, k);
    const m = pl ? pl.total : Math.round(ROUTE.meters * k / 10) * 10;
    b.disabled = !pl;
    const big = k === 1 ? "全程" : k < 1 ? "半程" : `約 ${k} 倍`;
    const sm1 = document.createElement("small"), sm2 = document.createElement("small");
    sm1.textContent = `${m} 公尺`; sm2.textContent = pl ? `約 ${Math.max(1, Math.round(m / ROUTE.speed / 60))} 分鐘` : "製作中";
    b.replaceChildren(big, document.createElement("br"), sm1, document.createElement("br"), sm2);
  }
  pick("len", String(S.len));
  const L = ROUTE.loop, note = $("len-note");
  note.textContent = L ? `選比全程長，中間「${L.name}」那段會多走幾趟，接回去的地方是事先做好的一段路，看不出接縫。`
    : "比全程長的，要等這條路線的「重複區段」做好才能選。";
}
for (const b of document.querySelectorAll("[data-route]")) b.addEventListener("click", () => setRoute(b.dataset.route));
for (const b of document.querySelectorAll("[data-len]")) b.addEventListener("click", () => { if (!b.disabled) { S.len = +b.dataset.len; lenUI(); } });
setRoute(Object.keys(ROUTES).find((k) => ROUTES[k] === ROUTE));
$("opt-voice").addEventListener("change", (e) => { S.voice = e.target.checked; });
$("opt-pals").addEventListener("change", (e) => { S.palsOn = e.target.checked; });
fg.addEventListener("pointerdown", (e) => {                 // 12-21 直接點路邊的朋友也算摸到（電腦、觸控螢幕）
  if (S.phase !== "walk" || !S.pals) return;
  const r = fg.getBoundingClientRect(), ev = S.pals.tap(e.clientX - r.left, e.clientY - r.top, performance.now() / 1000, palView());
  if (ev) onPal(ev);
});
$("go").addEventListener("click", start);
$("h-exit").addEventListener("click", stop);
$("dn-again").addEventListener("click", () => { show("stage"); S.phase = "calib"; S.hist = []; S.steps = 0; road.currentTime = 0; });
$("dn-back").addEventListener("click", stop);
road.addEventListener("ended", () => { if (S.cur === road && !S.loopsLeft) finish(performance.now() / 1000); });
document.addEventListener("visibilitychange", () => { if (document.hidden && S.phase === "walk") (S.cur || road).pause(); });

// 鍵盤（電腦上測試）：↑／空白鍵＝踏一步
window.addEventListener("keydown", (e) => {
  if (S.phase !== "walk") return;
  if (e.key === "ArrowUp" || e.key === " ") { keyStep(performance.now() / 1000); e.preventDefault(); }
});

setupGauge();
requestAnimationFrame(loop);
window.__street = S;                                         // 測試用
