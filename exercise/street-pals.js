// street-pals.js — 街景踏步：路邊冒出來的老闆、老闆娘、小狗、小貓（2026-12-21）
//
// John 12-21：「兩側也出現生意人或狗、貓的半身輪廓，玩家可以用手觸摸後移除。」
// - 走路的時候，畫面左下角或右下角會從下緣冒出一位（老闆、老闆娘、小狗、小貓輪流），一次一位、左右隨機（不會連三次同一邊）。
//   第一位在走了 10～14 公尺出現，之後每走 16～26 公尺一位：照走的距離，停下來就不會一直冒出來；最後 10 公尺不出。
// - 樣子和畫面上的自己一樣是「輪廓」：白色的邊、淡淡的發光，裡面只有一點點白，不擋街景。
//   老闆、老闆娘舉手招呼，小狗搖尾巴、歪頭，小貓甩尾巴、眨眼。右邊的左右相反（舉的手、尾巴朝外）。
// - 摸：street.js 把兩隻手換成畫面上的位置（手往旁邊伸，圓圈就往那邊跑；只有朋友在的時候才畫出來），
//   圓圈碰到朋友停 0.12 秒就算摸到：冒出「汪！」「喵～」「歡迎光臨！」「謝謝光臨！」和愛心／星星，朋友變大、淡掉。
//   電腦或觸控螢幕上直接點它也可以。
// - 沒摸到也沒關係：9 秒後自己縮回去，不扣分。
// 右下角要讓開右上的速度表：朋友的高度＝min(畫面高 40%，速度表下面剩的空間，畫面寬 36%)，左右一樣大；
//   說的話（汪！）在頭上，會被速度表蓋住的話往左移。

export const PAL_NAME = { boss: "老闆", lady: "老闆娘", dog: "小狗", cat: "小貓" };
const KINDS = ["boss", "dog", "lady", "cat"];
const SAY = { boss: "歡迎光臨！", lady: "謝謝光臨！", dog: "汪！", cat: "喵～" };
const GLOW = { boss: "rgba(255,196,80,.95)", lady: "rgba(255,160,120,.95)", dog: "rgba(255,170,70,.95)", cat: "rgba(255,140,200,.95)" };

const FIRST = [10, 14];          // 第一位：走了幾公尺
const GAP = [16, 26];            // 之後每幾公尺一位
const END_M = 10;                // 最後幾公尺不出
const REST = 2;                  // 上一位走了以後至少隔幾秒
const LIFE = 9;                  // 沒摸到，幾秒後縮回去
const IN_T = 0.7, OUT_T = 0.55, POP_T = 0.9;
const DWELL = 0.12;              // 手的圓圈要碰到多久才算（秒；辨識偶爾跳一下不會算）
const FILL_A = 0.12, RING_A = 0.95;

// ── 造型：100 × 120 的格子，y＝120 是畫面最下面（半身：下面被畫面切掉）────────────────
// sil：外形（白邊就是這些形狀合起來的外框）；{d, w} 有 w 的是粗線（手臂、尾巴），沒有的是填滿的形狀
// det：裡面的線（眼睛、嘴巴、領帶…）；fill＝填滿的小點。g＝跟著哪一組動（head 歪頭、arm 招手、tail 尾巴），
// open／shut＝眼睛張開／閉上（眨眼時換）
const P = (d) => new Path2D(d);
const ell = (x, y, rx, ry) => { const p = new Path2D(); p.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); return p; };
const line = (x0, y0, x1, y1) => P(`M${x0} ${y0} L${x1} ${y1}`);
let ART = null;

function buildArt() {
  const boss = {
    piv: { head: [42, 50], arm: [84, 64.5] },
    sil: [
      { d: P("M42 51 C34 51 22 54 15 59 C9 63 7 71 6 120 L78 120 C77 71 75 63 69 59 C62 54 50 51 42 51 Z") },
      { d: P("M36.5 41 L36.5 55 L47.5 55 L47.5 41 Z") },
      { d: ell(42, 31, 12.5, 15.5), g: "head" },
      { d: ell(29.7, 32.5, 2.7, 4.4), g: "head" }, { d: ell(54.3, 32.5, 2.7, 4.4), g: "head" },
      { d: P("M29.3 31 C28 18 34.5 12.4 42.5 12.6 C50.5 12.8 56 18.5 54.7 30 C53.5 26 51 23.6 47.5 22.6 C43 24.5 35.5 24.5 31.5 26.5 C30.4 27.8 29.7 29.3 29.3 31 Z"), g: "head" },
      { d: line(66, 60, 84, 64.5), w: 12 },
      { d: line(84, 64.5, 84, 39), w: 9.5, g: "arm" },
      { d: ell(84, 31.5, 6.2, 8), g: "arm" },
      { d: line(79, 34, 75.5, 28.5), w: 4, g: "arm" },
    ],
    det: [
      { d: P("M29.8 30 C31.5 26 36 24.6 41 24.4 C44.2 24.2 46.4 23.4 47.6 22.6 C51 23.6 53.4 26 54.3 29.5"), g: "head" },
      { d: P("M47.6 22.6 C46.5 18.5 44 16 40 14.6"), g: "head" },
      { d: P("M34.3 27.4 Q37 25.9 39.7 27.2 M44.3 27.2 Q47 25.9 49.7 27.4"), g: "head" },
      { d: ell(37.2, 31.6, 1.55, 1.55), fill: 1, g: "head", open: 1 }, { d: ell(46.8, 31.6, 1.55, 1.55), fill: 1, g: "head", open: 1 },
      { d: P("M35.6 31.8 Q37.2 33 38.8 31.8 M45.2 31.8 Q46.8 33 48.4 31.8"), g: "head", shut: 1 },
      { d: P("M42.2 32.6 Q40.6 36.2 42.8 36.8"), g: "head" },
      { d: P("M37.6 39.6 Q42 43.8 46.4 39.6"), g: "head" },
      { d: P("M36.5 52.8 L42 60.5 L47.5 52.8") },
      { d: P("M32.5 55.8 L42 81 L51.5 55.8") },
      { d: P("M40.2 56.2 L43.8 56.2 L43.3 59 L40.7 59 Z M40.7 59 L39.3 72.5 L42 76.5 L44.7 72.5 L43.3 59") },
      { d: ell(42, 88, 1.25, 1.25), fill: 1 }, { d: ell(42, 99, 1.25, 1.25), fill: 1 },
      { d: P("M15.6 67 C14.2 83 14.6 101 15.6 120") },
      { d: P("M53 70.5 L60.5 69.8") },
      { d: P("M79.5 45 L88.5 45"), g: "arm" },
      { d: P("M81.6 24.5 L81.6 28.5 M84 23.6 L84 28 M86.4 24.5 L86.4 28.5"), g: "arm" },
    ],
  };
  const lady = {
    piv: { head: [42, 51], arm: [79, 66] },
    sil: [
      { d: P("M42 52 C35 52 25 55 19 59.5 C13 63.5 11 71 10 120 L74 120 C73 71 71 63.5 65 59.5 C59 55 49 52 42 52 Z") },
      { d: P("M37 42 L37 56 L47 56 L47 42 Z") },
      { d: ell(42, 32.5, 12, 15), g: "head" },
      { d: P("M28.8 33 C27.8 20.5 34 16 42 16 C50 16 56.2 20.5 55.2 33 C53.4 26.5 48.5 23.6 42 23.6 C35.5 23.6 30.6 26.5 28.8 33 Z"), g: "head" },
      { d: ell(42, 13.2, 6.6, 6.6), g: "head" },
      { d: line(62, 61, 79, 66), w: 10.5 },
      { d: line(79, 66, 79, 42), w: 8.5, g: "arm" },
      { d: ell(79, 35, 5.6, 7.3), g: "arm" },
      { d: line(74.6, 37.5, 71.6, 32.5), w: 3.6, g: "arm" },
    ],
    det: [
      { d: P("M29.4 32 C31.6 26.6 36.4 23.8 42 23.8 C47.6 23.8 52.4 26.6 54.6 32"), g: "head" },
      { d: P("M37.6 18 Q42 20.2 46.4 18"), g: "head" },
      { d: P("M34.8 28.6 Q37.3 27.4 39.8 28.4 M44.2 28.4 Q46.7 27.4 49.2 28.6"), g: "head" },
      { d: ell(37.4, 32.8, 1.45, 1.45), fill: 1, g: "head", open: 1 }, { d: ell(46.6, 32.8, 1.45, 1.45), fill: 1, g: "head", open: 1 },
      { d: P("M35.6 31.9 L34.5 31 M48.4 31.9 L49.5 31"), g: "head", open: 1 },
      { d: P("M35.8 33 Q37.4 34.2 39 33 M45 33 Q46.6 34.2 48.2 33"), g: "head", shut: 1 },
      { d: P("M42.2 34 Q40.8 37.2 42.7 37.7"), g: "head" },
      { d: P("M38.2 40.6 Q42 44.2 45.8 40.6"), g: "head" },
      { d: ell(29.9, 39.4, 1.2, 1.2), fill: 1, g: "head" }, { d: ell(54.1, 39.4, 1.2, 1.2), fill: 1, g: "head" },
      { d: P("M36.8 54 Q39 60 42 57 Q45 60 47.2 54") },
      { d: P("M31.5 76 Q42 78.5 52.5 76 M32.2 76 L35.6 57 M51.8 76 L48.4 57 M31.5 76 L29.6 120 M52.5 76 L54.4 120") },
      { d: P("M35.8 95 L48.2 95 L47.6 103.5 Q42 106.5 36.4 103.5 Z") },
      { d: P("M19.6 67 C18.3 83 18.6 101 19.6 120") },
      { d: P("M75 47.5 L83 47.5"), g: "arm" },
      { d: P("M77 29 L77 32.6 M79 28.2 L79 32.2 M81 29 L81 32.6"), g: "arm" },
    ],
  };
  const dog = {
    piv: { head: [50, 56], tail: [79, 112] },
    sil: [
      { d: P("M79 112 C86 108 90 100 91 91"), w: 8, g: "tail" },
      { d: P("M33 50 C30 66 24 86 17 120 L83 120 C76 86 70 66 67 50 Z") },
      { d: ell(50, 36.5, 21, 18.5), g: "head" },
      { d: ell(50, 50, 12.5, 9.5), g: "head" },
      { d: P("M33.5 21.5 C24.5 20.5 16 29.5 15.5 45 C15 56.5 21.5 61.5 27 55 C31 50 32.5 39.5 34.8 29 Z"), g: "head" },
      { d: P("M66.5 21.5 C75.5 20.5 84 29.5 84.5 45 C85 56.5 78.5 61.5 73 55 C69 50 67.5 39.5 65.2 29 Z"), g: "head" },
    ],
    det: [
      { d: P("M30.5 29.5 C25.5 35 22.6 43 23.4 51.5 M69.5 29.5 C74.5 35 77.4 43 76.6 51.5"), g: "head" },
      { d: P("M38.5 29 Q41 27.6 43.5 28.6 M56.5 28.6 Q59 27.6 61.5 29"), g: "head" },
      { d: ell(41.5, 35, 2.7, 2.7), fill: 1, g: "head", open: 1 }, { d: ell(58.5, 35, 2.7, 2.7), fill: 1, g: "head", open: 1 },
      { d: P("M38.5 35.5 Q41.5 37.8 44.5 35.5 M55.5 35.5 Q58.5 37.8 61.5 35.5"), g: "head", shut: 1 },
      { d: ell(50, 45.3, 4.7, 3.3), fill: 1, g: "head" },
      { d: P("M50 48.6 L50 52.4 M43.6 51.6 Q46.8 55.6 50 52.4 Q53.2 55.6 56.4 51.6"), g: "head" },
      { d: P("M47.3 54.6 Q47.1 61.4 50 61.6 Q52.9 61.4 52.7 54.6 M50 56 L50 59.6"), g: "head" },
      { d: P("M33.8 62.6 Q50 70.8 66.2 62.6 M33.3 67 Q50 75.2 66.7 67") },
      { d: ell(50, 75.8, 3, 3) },
      { d: P("M44 87.5 Q47 91 50 87.5 Q53 91 56 87.5") },
      { d: P("M39 98 C39.6 107 39.2 114 38.6 120 M61 98 C60.4 107 60.8 114 61.4 120") },
    ],
  };
  const cat = {
    piv: { head: [50, 55], tail: [74, 114] },
    sil: [
      { d: P("M74 114 C88 112 95 101 90.5 89 C87.5 81.5 89.5 75 95 73.5"), w: 7, g: "tail" },
      { d: P("M36 51 C32 70 27 92 23 120 L77 120 C73 92 68 70 64 51 Z") },
      { d: P("M29.6 40 C29 28.5 38.5 22 50 22 C61.5 22 71 28.5 70.4 40 C72.2 47.5 65.5 55.5 50 55.8 C34.5 55.5 27.8 47.5 29.6 40 Z"), g: "head" },
      { d: P("M31.6 31.5 L30.2 11.6 Q30.8 9 33.4 10.6 L45.5 23.6 Z"), g: "head" },
      { d: P("M68.4 31.5 L69.8 11.6 Q69.2 9 66.6 10.6 L54.5 23.6 Z"), g: "head" },
    ],
    det: [
      { d: P("M33.8 27 L33.4 16.4 L41.2 24.4 M66.2 27 L66.6 16.4 L58.8 24.4"), g: "head" },
      { d: ell(42, 37.6, 2.5, 3.3), fill: 1, g: "head", open: 1 }, { d: ell(58, 37.6, 2.5, 3.3), fill: 1, g: "head", open: 1 },
      { d: P("M39.3 38 Q42 40.2 44.7 38 M55.3 38 Q58 40.2 60.7 38"), g: "head", shut: 1 },
      { d: P("M47.7 43.4 L52.3 43.4 L50 46.2 Z"), fill: 1, g: "head" },
      { d: P("M50 46.2 L50 47.8 Q47.6 51.2 45 48.7 M50 47.8 Q52.4 51.2 55 48.7"), g: "head" },
      { d: P("M40.5 45.6 L26.5 42.4 M40.5 47.9 L25.6 48.3 M41 50.1 L27.4 53.8 M59.5 45.6 L73.5 42.4 M59.5 47.9 L74.4 48.3 M59 50.1 L72.6 53.8"), g: "head" },
      { d: P("M45 70 Q50 75 55 70 M46.4 76.5 Q50 80 53.6 76.5") },
      { d: P("M41 97 C41.5 106 41.1 114 40.6 120 M59 97 C58.5 106 58.9 114 59.4 120") },
    ],
  };
  return { boss, lady, dog, cat };
}

// 這一格的動作：歪頭、招手、尾巴（弧度）、眨眼
function anim(p, t) {
  const a = t - p.t0, s = p.seed;
  const blink = ((a + s) % 3.7) < 0.14;
  if (p.kind === "dog") return { head: 0.08 * Math.sin(2 * Math.PI * 0.45 * a + s), tail: 0.42 * Math.sin(2 * Math.PI * 3.2 * a), blink };
  if (p.kind === "cat") return { head: 0.06 * Math.sin(2 * Math.PI * 0.35 * a + s), tail: 0.2 * Math.sin(2 * Math.PI * 0.75 * a), blink };
  return { head: 0.04 * Math.sin(2 * Math.PI * 0.4 * a + s), arm: 0.3 * Math.sin(2 * Math.PI * 1.5 * a), blink };
}

// 畫一位到小畫布：F＝整個外形（填滿，淡淡疊上去用），R＝外框＋裡面的線。sd＝小畫布每格幾點，e＝外框粗細（點）
const PAD_X = 8, PAD_T = 6, BOX_W = 100 + 2 * PAD_X, BOX_H = 120 + PAD_T;
function renderArt(kind, a, F, R, sd, e) {
  const art = (ART ||= buildArt())[kind];
  const cw = Math.ceil(BOX_W * sd), ch = Math.ceil(BOX_H * sd);
  for (const c of [F, R]) if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const f = F.getContext("2d"), r = R.getContext("2d");
  const base = (x) => { x.setTransform(sd, 0, 0, sd, PAD_X * sd, PAD_T * sd); };
  const grp = (x, g) => {
    base(x);
    const ang = g && a[g];
    if (!ang) return;
    const [px, py] = art.piv[g];
    x.translate(px, py); x.rotate(ang); x.translate(-px, -py);
  };
  for (const x of [f, r]) {
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cw, ch);
    x.globalCompositeOperation = "source-over";
    x.fillStyle = "#fff"; x.strokeStyle = "#fff"; x.lineCap = "round"; x.lineJoin = "round";
  }
  const eu = e / sd;                                     // 外框粗細（格）
  for (const s of art.sil) {                             // 外形：F 填滿；R 先描粗邊
    grp(f, s.g); grp(r, s.g);
    if (s.w) { f.lineWidth = s.w; f.stroke(s.d); r.lineWidth = s.w + 2 * eu; r.stroke(s.d); }
    else { f.fill(s.d); r.lineWidth = 2 * eu; r.stroke(s.d); }
  }
  r.globalCompositeOperation = "destination-out";        // 再把裡面挖掉：只剩外面那一半的邊，重疊的地方不會有線
  for (const s of art.sil) {
    grp(r, s.g);
    if (s.w) { r.lineWidth = s.w; r.stroke(s.d); } else r.fill(s.d);
  }
  r.globalCompositeOperation = "source-over";
  r.lineWidth = 0.85 * eu;
  for (const d of art.det) {
    if ((d.open && a.blink) || (d.shut && !a.blink)) continue;
    grp(r, d.g);
    if (d.fill) r.fill(d.d); else r.stroke(d.d);
  }
}

const ease = {
  back: (k) => { const c = 1.6; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; },
  out: (k) => 1 - (1 - k) ** 3,
  inn: (k) => k ** 3,
};

// 手的圓圈：深色半透明底、白邊、白色小手；碰到朋友時變黃
export function drawHand(c, x, y, r, mirror, hot, alpha) {
  if (alpha <= 0.01) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2);
  c.fillStyle = hot ? "rgba(255,196,0,.8)" : "rgba(16,32,56,.45)"; c.fill();
  c.lineWidth = Math.max(2, r * 0.12); c.strokeStyle = hot ? "#ffe066" : "rgba(255,255,255,.95)";
  c.shadowColor = "rgba(0,0,0,.5)"; c.shadowBlur = r * 0.5; c.stroke(); c.shadowBlur = 0;
  c.scale((mirror ? -1 : 1) * r / 10, r / 10);
  c.fillStyle = "#fff"; c.strokeStyle = "#fff"; c.lineCap = "round";
  c.beginPath(); c.ellipse(0, 2.3, 3.7, 3.5, 0, 0, Math.PI * 2); c.fill();
  c.lineWidth = 1.8;
  c.beginPath();
  c.moveTo(-2.7, 0.2); c.lineTo(-3, -4.2); c.moveTo(-0.9, -0.4); c.lineTo(-1, -5.8);
  c.moveTo(0.9, -0.4); c.lineTo(1, -5.7); c.moveTo(2.7, 0.2); c.lineTo(2.9, -4.1);
  c.stroke();
  c.lineWidth = 2; c.beginPath(); c.moveTo(3, 2.8); c.lineTo(5.6, 0.4); c.stroke();
  c.restore();
}

function heart(c, x, y, s) {
  c.beginPath();
  c.moveTo(x, y + 0.35 * s);
  c.bezierCurveTo(x - 1.1 * s, y - 0.35 * s, x - 0.45 * s, y - 1.05 * s, x, y - 0.45 * s);
  c.bezierCurveTo(x + 0.45 * s, y - 1.05 * s, x + 1.1 * s, y - 0.35 * s, x, y + 0.35 * s);
  c.fill();
}
function star(c, x, y, s, rot) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? 0.42 * s : s, a = rot + (i * Math.PI) / 5;
    c.lineTo(x + rr * Math.sin(a), y - rr * Math.cos(a));
  }
  c.closePath(); c.fill();
}

export class Pals {
  constructor({ rnd = Math.random } = {}) {
    this.rnd = rnd; this.F = document.createElement("canvas"); this.R = document.createElement("canvas");
    this.reset();
  }
  reset() {
    this.list = []; this.fx = []; this.bag = []; this.sides = []; this.last = null; this.lastGone = -99;
    this.nextAt = FIRST[0] + this.rnd() * (FIRST[1] - FIRST[0]);
    this.n = 0; this.missed = 0; this.got = { boss: 0, lady: 0, dog: 0, cat: 0 };
    this.hands = []; this.handA = 0;
  }
  get touched() { return this.got.boss + this.got.lady + this.got.dog + this.got.cat; }
  // 朋友多大、站哪裡（CSS px）：view＝{W, H, top：右邊不能高過這裡（速度表下緣）, gl：速度表左緣}
  layout(v) {
    const h = Math.max(60, Math.min(0.4 * v.H, v.H - v.top - 10, 0.36 * v.W)), w = h * 100 / 120;
    const x = Math.max(0.13 * v.W, w / 2 + 6);
    return { h, w, xl: x, xr: v.W - x };
  }
  box(p, v) {
    const L = this.layout(v), cx = p.side < 0 ? L.xl : L.xr;
    return { x0: cx - L.w / 2, x1: cx + L.w / 2, y0: v.H - L.h, y1: v.H, cx, h: L.h };
  }
  handR(v) { return Math.max(16, Math.min(36, 0.055 * Math.min(v.W, v.H))); }
  touchable(p) { return p.st === "idle" || (p.st === "in" && p.age > IN_T * 0.5); }
  armed() { return this.list.some((p) => p.st === "in" || p.st === "idle"); }
  pickKind() {
    if (!this.bag.length) {
      const b = KINDS.slice();
      for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
      if (b[b.length - 1] === this.last) [b[0], b[b.length - 1]] = [b[b.length - 1], b[0]];
      this.bag = b;
    }
    return (this.last = this.bag.pop());
  }
  pickSide() {
    const s = this.sides;
    let side = this.rnd() < 0.5 ? -1 : 1;
    if (s.length >= 2 && s[s.length - 1] === s[s.length - 2]) side = -s[s.length - 1];
    s.push(side); if (s.length > 4) s.shift();
    return side;
  }
  // 每一格：m＝走了幾公尺、total＝全程；hands＝兩隻手在畫面上的位置 [{x, y, sd}]（CSS px）。回傳發生的事 [{type, pal, n}]
  update(t, dt, m, total, v, hands) {
    const ev = [];
    this.hands = hands || [];
    if (!this.list.length && m >= this.nextAt && m < total - END_M && t - this.lastGone > REST) {
      const p = { kind: this.pickKind(), side: this.pickSide(), t0: t, tS: t, st: "in", age: 0, dwell: 0, hot: false, seed: this.rnd() * 10 };
      this.list.push(p); this.n += 1;
      this.nextAt = m + GAP[0] + this.rnd() * (GAP[1] - GAP[0]);
      ev.push({ type: "spawn", pal: p, n: this.n });
    }
    const r = this.handR(v);
    for (const h of this.hands) if (h) h.hot = false;
    for (const p of this.list) {
      p.age = t - p.tS;
      if (p.st === "in" && p.age >= IN_T) { p.st = "idle"; p.tS = t; p.age = 0; }
      else if (p.st === "idle" && p.age >= LIFE) { p.st = "out"; p.tS = t; p.age = 0; this.missed += 1; ev.push({ type: "leave", pal: p, n: this.missed }); }
      else if ((p.st === "out" && p.age >= OUT_T) || (p.st === "pop" && p.age >= POP_T)) p.st = "gone";
      p.hot = false;
      if (!this.touchable(p)) continue;
      const b = this.box(p, v);
      for (const h of this.hands) if (h && h.x > b.x0 - r && h.x < b.x1 + r && h.y > b.y0 - r && h.y < b.y1 + r) { h.hot = true; p.hot = true; }
      p.dwell = p.hot ? p.dwell + dt : 0;
      if (p.dwell >= DWELL) { this.pop(p, t, v); ev.push({ type: "touch", pal: p, n: this.touched }); }
    }
    if (this.list.some((p) => p.st === "gone")) { this.lastGone = t; this.list = this.list.filter((p) => p.st !== "gone"); }
    this.fx = this.fx.filter((f) => t - f.t0 < f.life);
    this.handA += ((this.armed() ? 1 : 0) - this.handA) * (1 - Math.exp(-dt / 0.15));
    return ev;
  }
  // 直接點畫面（滑鼠、觸控）
  tap(x, y, t, v) {
    for (const p of this.list) {
      if (!this.touchable(p)) continue;
      const b = this.box(p, v);
      if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) { this.pop(p, t, v); return { type: "touch", pal: p, n: this.touched }; }
    }
    return null;
  }
  pop(p, t, v) {
    p.st = "pop"; p.tS = t; p.age = 0; p.hot = false;
    this.got[p.kind] += 1;
    const b = this.box(p, v), s = b.h / 120, flip = p.side > 0 ? -1 : 1;
    const hx = b.cx + ((p.kind === "boss" || p.kind === "lady" ? 42 : 50) - 50) * s * flip, hy = v.H - (120 - 30) * s;
    this.fx.push({ k: "say", text: SAY[p.kind], x: hx, y: v.H - b.h - 0.02 * v.H, t0: t, life: 1.5, side: p.side });
    const animal = p.kind === "dog" || p.kind === "cat";
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.36 + (this.rnd() - 0.5) * 0.5, sp = (0.3 + 0.7 * this.rnd()) * b.h;
      this.fx.push({ k: animal ? "heart" : "star", x: hx, y: hy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t0: t,
        life: 0.9 + 0.3 * this.rnd(), size: (0.05 + 0.03 * this.rnd()) * b.h, rot: this.rnd() * 6 });
    }
  }
  // 朋友（畫在自己的人形後面）
  drawPals(c, DPR, t, v) {
    for (const p of this.list) {
      const b = this.box(p, v), s = b.h / 120, age = t - p.tS;
      let y = 0, sc = 1, al = 1;
      if (p.st === "in") y = (1 - ease.back(Math.min(1, age / IN_T))) * b.h * 1.05;
      else if (p.st === "out") y = ease.inn(Math.min(1, age / OUT_T)) * b.h * 1.05;
      else if (p.st === "pop") { const k = Math.min(1, age / POP_T); sc = 1 + 0.16 * ease.out(k); al = 1 - k ** 1.4; y = -0.04 * b.h * k; }
      if (al <= 0.01) continue;
      if (p.hot) sc *= 1.04;
      const sd = Math.min(3.4, s * DPR), e = Math.max(2, 1.5 * sd);
      renderArt(p.kind, anim(p, t), this.F, this.R, sd, e);
      const k = (s * DPR) / sd * sc;
      c.save();
      c.translate(b.cx * DPR, (v.H + y) * DPR);
      c.scale(p.side > 0 ? -k : k, k);
      c.translate(-(50 + PAD_X) * sd, -(120 + PAD_T) * sd);
      c.globalAlpha = al * FILL_A * (p.hot ? 1.8 : 1); c.drawImage(this.F, 0, 0);
      c.globalAlpha = al * RING_A;
      c.shadowColor = "rgba(0,0,0,.55)"; c.shadowBlur = 3 * DPR; c.drawImage(this.R, 0, 0);       // 深色的影子：亮的背景上也看得清楚
      c.shadowColor = p.hot ? "rgba(255,230,90,1)" : GLOW[p.kind]; c.shadowBlur = (p.hot ? 14 : 8) * DPR; c.drawImage(this.R, 0, 0);
      c.restore();
    }
  }
  // 手的圓圈、愛心、星星、說的話（畫在最上面）
  drawTop(c, DPR, t, v) {
    if (this.handA > 0.01) {
      const r = this.handR(v);
      for (const h of this.hands) if (h && h.y < v.H + r) drawHand(c, h.x * DPR, h.y * DPR, r * DPR, h.sd === "l", h.hot && this.armed(), this.handA);
    }
    for (const f of this.fx) {
      const a = t - f.t0, k = a / f.life;
      c.save();
      if (f.k === "say") {
        const fs = Math.max(18, Math.min(40, 0.065 * v.H)) * DPR, x = f.x * DPR, y = (f.y - 0.06 * v.H * ease.out(Math.min(1, a / 0.6))) * DPR;
        c.globalAlpha = k < 0.7 ? Math.min(1, a / 0.15) : 1 - (k - 0.7) / 0.3;
        c.font = `800 ${fs}px system-ui, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
        const tw = c.measureText(f.text).width, pw = tw + fs * 0.9, ph = fs * 1.5;
        let bx = Math.max(4 * DPR, Math.min(v.W * DPR - pw - 4 * DPR, x - pw / 2));
        if (v.gl != null && y - ph / 2 < (v.top + 4) * DPR && bx + pw > (v.gl - 6) * DPR) bx = (v.gl - 6) * DPR - pw;   // 會被速度表蓋住：往左移
        c.fillStyle = "rgba(255,255,255,.94)"; c.shadowColor = "rgba(0,0,0,.35)"; c.shadowBlur = 8 * DPR;
        c.beginPath(); c.ellipse(bx + pw / 2, y, pw / 2, ph / 2, 0, 0, Math.PI * 2); c.fill();
        c.shadowBlur = 0; c.fillStyle = "#c2410c"; c.fillText(f.text, bx + pw / 2, y + fs * 0.04);
      } else {
        const x = (f.x + f.vx * a) * DPR, y = (f.y + f.vy * a + 0.6 * f.size * 12 * a * a) * DPR, s = f.size * DPR * (0.7 + 0.5 * Math.min(1, a / 0.2));
        c.globalAlpha = Math.max(0, 1 - k ** 2);
        c.shadowColor = "rgba(0,0,0,.35)"; c.shadowBlur = 4 * DPR;
        if (f.k === "heart") { c.fillStyle = "#ff5c8a"; heart(c, x, y, s); }
        else { c.fillStyle = "#ffd23f"; star(c, x, y, s, f.rot + a * 3); }
      }
      c.restore();
    }
  }
}
