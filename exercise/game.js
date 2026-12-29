// game.js — 體感小遊戲（2026-12-13 起；docs/長者體操_規劃.md H，John 12-13：「H3 先做拍泡泡」）
//
// 這裡只管遊戲本身（泡泡在哪裡冒出來、碰到了沒、難度、畫泡泡）；鏡頭、辨識、校正、去背、音樂、語音都用 exercise.js 的。
// 座標一律用辨識小圖（PW×PH）的像素、y 往下、沒鏡像；畫的時候由主程式給的 P() 換成畫面座標（含鏡像）。
//
// 安全原則（規劃 H1）：坐著玩；泡泡只出現在「自己伸手搆得到」的地方（不超過手臂長的 85%、不在頭上太高、不低於腰、
// 不跨過身體中線），慢、會自己調（連續很快拍到就稍微快一點，有泡泡飄走就變慢）；沒有失敗，泡泡飄走就算了，只稱讚。
//
// 遠近（John 12-13：「泡泡可以有遠近，計算手能構的到的距離」）：
// - 手搆得到的距離＝開始前「雙手往兩邊打開」量的肩膀到手掌長度（R，每邊各量）。
// - 旁邊的泡泡：在身體兩旁，離肩膀 40%（近，手彎著就碰到）到 85%（遠，手要打直）的 R。
// - 前面的泡泡：在身體前面、往鏡頭方向 R 的 50%～75%，要把手往前伸（往螢幕推）才碰得到。
//   近的東西看起來比較大，所以畫得比較大（照鏡頭透視算）；手前後伸多遠由主程式估（handDepth）。
//   估前後距離不如上下左右準，所以標準放寬，而且一直伸不到就自己放寬（ease）、少出一點。

// 12-14 John：「另外來思考跳繩、原地跑或走路有一些障礙之類的固定式遊戲。我們先擴充到3種」→ 加踏步環島（規劃 H2 第 2 個，
//   加上障礙物）和坐著跳繩。三個都坐著玩；踏步、跳繩只看膝蓋（看不到膝蓋就看腳踝）比坐好時高了多少，不用跳、不用站。
// 12-14 John 試過說明後：「拍泡泡也改成跟著選的時間，走路可以站著，障礙物不要太快即可」→ 拍泡泡也 30 秒起跳、
//   加「踏步環島（站著）」（站在椅子旁邊、一手扶椅背原地踏步），障礙物滾得慢一點、來得疏一點。
// secs：一局幾秒（John 12-14「每單位時間縮減至30秒」），選單的「每個動作做多久」會乘上去。
// kind：哪一種遊戲；spread：開始前要「雙手往兩邊打開」量手臂（拍泡泡的遠近用）；legs：要拍到膝蓋；
// stand：站著玩（扶椅背，要拍到腳踝）；preview：審核中，只在 ?preview 顯示
// GAMES 只放拍泡泡、欄位不少（desc）：舊版 exercise.js（瀏覽器快取）配到新的 game.js 也還是只看到拍泡泡。新的遊戲放 LEG_GAMES
export const GAMES = {
  bubbles: { id: "bubbles", kind: "bubbles", name: "拍泡泡", desc: "坐著玩・約 30 秒", secs: 30, spread: true, cue: "泡泡冒出來，用手碰一下就破",
    src: "遊戲｜試作版：坐著玩，泡泡只會出現在手搆得到的地方", hint: "泡泡冒出來，用手碰一下就破" },
};
export const LEG_GAMES = {
  walk: { id: "walk", kind: "walk", name: "踏步環島", secs: 30, legs: true, preview: true, cue: "坐著原地踏步；東西滾過來時，把腳抬高跨過去",
    src: "遊戲｜試作版：坐著原地踏步，鏡頭要拍到膝蓋；一步一步累積，從門市出發環島", hint: "坐著原地踏步，東西滾過來就把腳抬高跨過去" },
  "walk-stand": { id: "walk-stand", kind: "walk", name: "踏步環島（站著）", secs: 30, legs: true, stand: true, preview: true,
    cue: "一手扶好椅背，原地踏步；東西滾過來時，把腳抬高跨過去",
    src: "遊戲｜試作版：站在椅子旁邊、一手扶椅背原地踏步，不要跨出去；累了就坐下來玩坐著的", hint: "站在椅子旁邊、一手扶椅背，原地踏步跨過滾來的東西" },
  rope: { id: "rope", kind: "rope", name: "坐著跳繩", secs: 30, legs: true, preview: true, cue: "繩子轉到腳下的時候，抬一下腳跳過去",
    src: "遊戲｜試作版：坐著玩，不用真的跳；鏡頭要拍到膝蓋", hint: "繩子轉到腳下時，抬一下腳" },
};

// 12-14 John：「我想加一個用左右閃身的方式」→ 左閃右閃（坐著，上半身往旁邊彎閃過飛來的球）
export const MORE_GAMES = {
  dodge: { id: "dodge", kind: "dodge", name: "左閃右閃", secs: 30, preview: true, cue: "球飛過來時，照箭頭往左或往右閃",
    src: "遊戲｜試作版：坐著玩，上半身往旁邊彎一下就閃過（和「左右彎個腰」一樣，幅度看自己）",
    hint: "坐著玩，球飛過來時照箭頭把上半身往左或往右彎" },
};

// 12-14 晚 John：「站著的版本和踏步環島的版本都做出來實測」→ 左閃右閃（站著）、踏步環島＋閃樹枝（坐著、站著）。
// 另外放一個 export：瀏覽器快取的舊 exercise.js 不認得 branches、站著閃的腳步檢查，就不要讓它看到這三個。
// branches：踏步環島的路上除了地上滾來的東西，還有樹枝從上面盪過來，要往旁邊閃。
// 站著的安全做法（規劃 H8）：腳不動、只彎上半身；抬著一隻腳、腳往旁邊跨出去時閃的不算，並提醒「兩腳站穩」。
export const MIX_GAMES = {
  "dodge-stand": { id: "dodge-stand", kind: "dodge", name: "左閃右閃（站著）", secs: 30, stand: true, preview: true,
    cue: "一手扶好椅背，兩腳站穩；球飛過來時，上半身往箭頭那邊彎",
    src: "遊戲｜試作版：站在椅子旁邊、一手扶椅背，腳不動，上半身往旁邊彎一點就閃過；累了就坐下來玩坐著的",
    hint: "站著玩，腳不動，球飛過來時把上半身往左或往右彎" },
  "walk-dodge": { id: "walk-dodge", kind: "walk", name: "踏步環島＋閃樹枝", secs: 30, legs: true, branches: true, preview: true,
    cue: "坐著原地踏步；東西滾過來就把腳抬高，樹枝盪過來就往旁邊閃",
    src: "遊戲｜試作版：坐著原地踏步，鏡頭要拍到膝蓋；地上的東西抬腳跨過，上面的樹枝照箭頭閃",
    hint: "坐著原地踏步，地上的東西抬腳跨過，樹枝照箭頭往旁邊閃" },
  "walk-dodge-stand": { id: "walk-dodge-stand", kind: "walk", name: "踏步環島＋閃樹枝（站著）", secs: 30, legs: true, stand: true,
    branches: true, preview: true,
    cue: "一手扶好椅背原地踏步；樹枝來的時候先停下來、兩腳站穩，再往旁邊閃",
    src: "遊戲｜試作版：站在椅子旁邊、一手扶椅背原地踏步；閃樹枝時兩腳都要踩在地上（抬著腳閃不算）",
    hint: "站著原地踏步，樹枝來時先停下來站穩，再照箭頭往旁邊閃" },
};

const PALETTE = [[120, 200, 255], [255, 150, 200], [130, 230, 190], [255, 215, 110], [190, 160, 255]];
const FRONT_COL = [255, 170, 90];

export class Bubbles {
  // torso：軀幹長（小圖像素）；reach：{l, r} 肩膀到手掌的長度（小圖像素）；depth：能估手往前伸（有量過）才出前面的泡泡
  // focal：鏡頭焦距（小圖像素，算透視用）
  constructor({ torso, reach, PW, PH, depth = false, focal = 0, rnd = Math.random }) {
    this.torso = torso; this.R = { l: reach.l, r: reach.r }; this.PW = PW; this.PH = PH; this.rnd = rnd;
    this.focal = focal || 0.8 * PW;
    this.depth = depth;
    this.r = 0.32 * torso;                    // 泡泡半徑（旁邊的；前面的照透視放大）
    this.list = []; this.fx = []; this.score = 0; this.n = 0;
    this.gapBeats = 3;                        // 幾拍冒一個（一拍 0.5 秒）
    this.life = 4.5;                          // 泡泡停留幾秒
    this.maxLive = 2;
    this.next = 1.0;                          // 第一個泡泡在第 2 拍冒出來
    this.side = rnd() < 0.5 ? "l" : "r";
    this.quick = 0;                           // 連續很快拍到幾個
    this.sho = null;                          // 平滑過的兩肩位置
    this.frontShare = depth ? 0.25 : 0;       // 前面的泡泡佔幾成（會自己調）
    this.ease = 0;                            // 前面的泡泡放寬多少（一直伸不到就加）
    this.stats = { front: 0, frontHit: 0, side: 0, sideHit: 0 };
    this.hover = 0;                           // 手在前面泡泡上、但還不夠前面，已經幾秒（主程式用來提醒「再往前伸」）
    this.lastT = 0;
  }

  // 每格呼叫：t＝遊戲時間（秒，跟著音樂的拍子走）、pts＝這一格的關節點（可能是 null）、
  // hands＝{l:[x,y,z], r:[x,y,z]}（可能缺；z＝手往前伸了 R 的幾成，估不到是 null）
  step(t, pts, hands) {
    const dt = Math.max(0, Math.min(0.1, t - this.lastT));
    this.lastT = t;
    if (pts && pts.l_sho[2] >= 0.5 && pts.r_sho[2] >= 0.5) {
      const k = this.sho ? 0.25 : 1;
      const s = this.sho || { l: [...pts.l_sho], r: [...pts.r_sho] };
      for (const side of ["l", "r"]) {
        s[side][0] += (pts[side + "_sho"][0] - s[side][0]) * k;
        s[side][1] += (pts[side + "_sho"][1] - s[side][1]) * k;
      }
      this.sho = s;
      this.nose = pts.nose && pts.nose[2] >= 0.5 ? pts.nose : null;
    }
    const pops = [];
    this.hover = 0;
    for (const b of this.list) {
      if (b.gone) continue;
      b.press = 0;
      if (t < b.t0 + 0.25) continue;                       // 剛冒出來的先不算（避免一冒出來就被手碰到）
      for (const side of ["l", "r"]) {
        const h = hands[side];
        if (!h || Math.hypot(h[0] - b.x, h[1] - b.y) >= this.r * b.s + 0.14 * this.torso) continue;
        // 12-13 晚用「手往前伸」測試片量過：雙手放大腿時估出來 0.40～0.46，手打直往前 0.83～0.91（lite 模型）→ 最少要 0.5
        const need = b.z ? Math.max(0.5, b.need - this.ease) : 0;
        if (b.z && h[2] != null && h[2] < need) {          // 位置對了，但手還不夠前面
          b.press = Math.max(b.press, Math.min(1, Math.max(0, h[2] - 0.3) / (need - 0.3)));   // 從手放大腿的程度（約 0.3～0.45）開始算
          b.hover += dt;
          this.hover = Math.max(this.hover, b.hover);
          continue;
        }
        b.gone = true; this.score += 1;
        if (b.z) { this.stats.frontHit += 1; this.frontShare = Math.min(0.4, this.frontShare + 0.05); }
        else this.stats.sideHit += 1;
        const fast = t - b.t0 < b.life * 0.45;
        this.quick = fast ? this.quick + 1 : 0;
        if (this.quick >= 4) { this.quick = 0; this.gapBeats = Math.max(2, this.gapBeats - 1); this.life = Math.max(2.5, this.life - 0.4); this.maxLive = 3; }
        this.fx.push({ x: b.x, y: b.y, s: b.s, t0: t, col: b.col, n: this.score });
        pops.push({ x: b.x, y: b.y, side, n: this.score, front: !!b.z });
        break;
      }
      if (!b.gone && t > b.t0 + b.life) {                  // 飄走了：不扣分，只把速度放慢一點
        b.gone = true;
        this.quick = 0;
        this.gapBeats = Math.min(5, this.gapBeats + 1); this.life = Math.min(7, this.life + 0.5); this.maxLive = 2;
        if (b.z) {
          this.frontShare = Math.max(0.1, this.frontShare - 0.05);
          if (b.hover > 0.6) this.ease = Math.min(0.25, this.ease + 0.08);   // 有在伸、只是不夠：放寬
        }
      }
    }
    this.list = this.list.filter((b) => !b.gone);
    this.fx = this.fx.filter((f) => t - f.t0 < 0.9);
    if (t >= this.next) {
      if (this.list.length < this.maxLive && this.sho) this.spawn(t, hands);
      this.next += this.gapBeats * 0.5;
      if (this.next <= t) this.next = Math.ceil(t * 2) / 2 + 0.5;
    }
    return pops;
  }

  out(side) {                                 // 這一邊的「往外」是小圖的 +x 還是 -x
    const o = Math.sign(this.sho.l[0] - this.sho.r[0]) || 1;
    return side === "l" ? o : -o;
  }

  // 旁邊的泡泡：以肩膀為中心，往外側 th 度（0°＝手垂下、90°＝平舉往外、180°＝舉過頭），R 的 d 倍遠
  spot(side, th, d) {
    const a = (th * Math.PI) / 180, sh = this.sho[side], R = this.R[side];
    return [sh[0] + this.out(side) * Math.sin(a) * d * R, sh[1] + Math.cos(a) * d * R];
  }

  // 前面的泡泡：az＝從正旁邊（0°）轉向正前方（90°）、el＝往上幾度、R 的 d 倍遠 → 小圖上的位置（照透視）、往前幾成、放大幾倍
  spot3(side, az, el, d) {
    const A = (az * Math.PI) / 180, E = (el * Math.PI) / 180, sh = this.sho[side], R = this.R[side];
    const lat = d * R * Math.cos(E) * Math.cos(A), up = d * R * Math.sin(E), fwd = d * R * Math.cos(E) * Math.sin(A);
    const m = 1 / Math.max(0.5, 1 - fwd / this.focal);     // 離鏡頭近 → 看起來大、離畫面中心遠一點
    const cx = this.PW / 2, cy = this.PH / 2, px = sh[0] + this.out(side) * lat, py = sh[1] - up;
    return { p: [cx + (px - cx) * m, cy + (py - cy) * m], plane: [px, py], z: fwd / R, m };
  }

  ok(p, hands, s = 1) {
    const r = this.r * s, m = r + 3;
    if (p[0] < m || p[0] > this.PW - m || p[1] < m || p[1] > this.PH - m) return false;      // 在畫面裡
    if (this.nose && Math.hypot(p[0] - this.nose[0], p[1] - this.nose[1]) < r + 0.45 * this.torso) return false;   // 不擋臉
    for (const b of this.list) if (Math.hypot(p[0] - b.x, p[1] - b.y) < 1.15 * (r + this.r * b.s)) return false;   // 不疊在一起
    for (const h of Object.values(hands)) if (h && Math.hypot(p[0] - h[0], p[1] - h[1]) < 1.6 * r + 0.3 * this.torso) return false;  // 不冒在手上
    return true;
  }

  spawn(t, hands) {
    if (this.rnd() < 0.75) this.side = this.side === "l" ? "r" : "l";   // 大多左右輪流，兩隻手都要動
    const front = this.depth && this.rnd() < this.frontShare;
    for (let i = 0; i < 24; i++) {
      const side = i < 16 ? this.side : (this.side === "l" ? "r" : "l");
      let b;
      if (front) {
        const q = this.spot3(side, 55 + this.rnd() * 20, -15 + this.rnd() * 35, 0.72 + this.rnd() * 0.16);
        b = { x: q.p[0], y: q.p[1], px: q.plane[0], py: q.plane[1], z: q.z, need: Math.min(0.75, q.z - 0.1), s: q.m * 1.1 };   // 泡泡 0.55～0.85 → 要 0.5～0.75
      } else {
        const d = 0.4 + this.rnd() * 0.45, p = this.spot(side, 50 + this.rnd() * 115, d);   // 近（手彎著）到遠（手打直）
        b = { x: p[0], y: p[1], px: p[0], py: p[1], z: 0, need: 0, s: 1, d };
      }
      if (!this.ok([b.x, b.y], hands, b.s)) continue;
      this.n += 1;
      Object.assign(b, { t0: t, side, col: b.z ? FRONT_COL : PALETTE[this.n % PALETTE.length], ph: this.rnd() * 6.28,
        life: this.life + (b.z ? 1 : 0), hover: 0, press: 0 });
      this.list.push(b);
      this.stats[b.z ? "front" : "side"] += 1;
      return b;
    }
    return null;
  }

  // 有多少比例的位置在畫面裡（校正時看，太少就請長輩坐遠一點）
  roomFraction(pts) {
    this.sho = { l: [...pts.l_sho], r: [...pts.r_sho] };
    let n = 0, ok = 0;
    for (const side of ["l", "r"]) for (let th = 50; th <= 165; th += 23) for (const d of [0.4, 0.85]) {
      const p = this.spot(side, th, d), m = this.r + 3;
      n += 1;
      if (p[0] >= m && p[0] <= this.PW - m && p[1] >= m && p[1] <= this.PH - m) ok += 1;
    }
    this.sho = null;
    return ok / n;
  }

  // P(x, y)→畫面座標；u＝小圖 1 像素在畫面上幾像素
  draw(c, t, P, u) {
    const order = [...this.list].sort((a, b) => a.z - b.z);    // 前面的泡泡畫在上面
    for (const b of order) {
      const age = t - b.t0, left = b.life - age;
      const grow = age < 0.35 ? easeBack(age / 0.35) : 1;
      const fade = left < 0.8 ? Math.max(0, left / 0.8) : 1;
      const bob = Math.sin(t * 2.2 + b.ph) * 0.05 * this.torso;
      const [x, y] = P(b.x, b.y + bob - (1 - fade) * 0.3 * this.torso);
      const R = Math.max(0, this.r * b.s * u * grow * (0.85 + 0.15 * fade));   // 剛冒出來那一格會算出 -0.00000…
      if (R <= 1) continue;
      if (b.z) {                                                  // 前面的：底下一圈影子，看起來浮在前面
        c.save();
        c.globalAlpha = 0.25 * fade;
        c.fillStyle = "#000";
        c.beginPath(); c.ellipse(x + R * 0.12, y + R * 0.18, R * 1.02, R * 1.02, 0, 0, Math.PI * 2); c.fill();
        c.restore();
      }
      bubble(c, x, y, R, b.col, fade);
      if (b.z && b.press > 0) {                                   // 手在上面了：外圈一點一點填滿，提醒再往前
        c.save();
        c.lineWidth = Math.max(4, R * 0.16); c.lineCap = "round";
        c.strokeStyle = "rgba(255,255,255,.55)";
        c.beginPath(); c.arc(x, y, R * 1.18, 0, Math.PI * 2); c.stroke();
        c.strokeStyle = "#ffd400";
        c.beginPath(); c.arc(x, y, R * 1.18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, b.press)); c.stroke();
        c.restore();
      }
    }
    for (const f of this.fx) {
      const k = (t - f.t0) / 0.9, [x, y] = P(f.x, f.y), R = this.r * f.s * u;
      c.save();
      c.globalAlpha = Math.max(0, 1 - k);
      c.strokeStyle = `rgb(${f.col.join(",")})`;
      c.lineWidth = Math.max(2, R * 0.12);
      c.beginPath(); c.arc(x, y, R * (1 + k * 0.9), 0, Math.PI * 2); c.stroke();            // 一圈往外散
      c.fillStyle = `rgb(${f.col.join(",")})`;
      for (let i = 0; i < 8; i++) {                                                         // 小水珠往外飛
        const a = (i / 8) * Math.PI * 2 + f.n, rr = R * (0.6 + k * 1.4);
        c.beginPath(); c.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, Math.max(2, R * 0.1 * (1 - k)), 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = "#fff"; c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = Math.max(2, R * 0.06);
      c.font = `800 ${Math.round(R * 0.8)}px sans-serif`; c.textAlign = "center";
      c.strokeText("+1", x, y - R * (0.4 + k)); c.fillText("+1", x, y - R * (0.4 + k));
      c.restore();
    }
  }
}

function easeBack(k) { const s = 1.7; k -= 1; return k * k * ((s + 1) * k + s) + 1; }

function bubble(c, x, y, R, col, alpha) {
  if (R <= 1) return;
  c.save();
  c.globalAlpha = alpha;
  const g = c.createRadialGradient(x - R * 0.3, y - R * 0.35, R * 0.1, x, y, R);
  g.addColorStop(0, "rgba(255,255,255,.85)");
  g.addColorStop(0.35, `rgba(${col.join(",")},.28)`);
  g.addColorStop(0.85, `rgba(${col.join(",")},.45)`);
  g.addColorStop(1, `rgba(${col.join(",")},.9)`);
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
  c.lineWidth = Math.max(2, R * 0.07);
  c.strokeStyle = "rgba(255,255,255,.9)";
  c.stroke();
  c.fillStyle = "rgba(255,255,255,.9)";                       // 亮點
  c.beginPath(); c.ellipse(x - R * 0.38, y - R * 0.42, R * 0.2, R * 0.12, -0.6, 0, Math.PI * 2); c.fill();
  c.restore();
}

// ── 手往前伸多遠（給主程式用）──────────────────────────────────────
// 兩種估法平均：① 手臂在畫面上變短多少（打直平舉時量過真的長度，往鏡頭伸時畫面上會變短）；
// ② 辨識程式自己估的 3D 座標（world landmarks，公尺）。①在手臂幾乎平貼畫面時很不穩，②整體偏差大，兩個一起用。
// cal：{u, f}＝打直平舉量的上臂、前臂在小圖上的長度；uw、fw＝同時量的 3D 長度（公尺，可能沒有）
// sc：現在的大小比例（人往前、往後坐會變大變小；用肩寬比）
// 回傳往前伸了「肩膀到手掌」的幾成（0＝和肩膀一樣平面，1＝整隻手往前打直），估不到是 null
export function handDepth(pts, world, side, cal, sc) {
  const S = pts[side + "_sho"], E = pts[side + "_elb"], W = pts[side + "_wri"];
  if (!S || !E || !W || E[2] < 0.3 || W[2] < 0.3) return null;
  const Lu = cal.u * sc, Lf = cal.f * sc;
  const u2 = Math.hypot(E[0] - S[0], E[1] - S[1]), f2 = Math.hypot(W[0] - E[0], W[1] - E[1]);
  const fu = Math.sqrt(Math.max(0, Lu * Lu - u2 * u2)), ff = Math.sqrt(Math.max(0, Lf * Lf - f2 * f2));
  let su = 1, sf = 1, zm = null;
  if (world) {
    const Sw = world[side + "_sho"], Ew = world[side + "_elb"], Ww = world[side + "_wri"];
    if (Ew[2] - Sw[2] > 0.05) su = -1;                         // 手肘明顯在肩膀後面（z 越小越靠近鏡頭）
    if (Ww[2] - Ew[2] > 0.05) sf = -1;
    if (cal.uw && cal.fw) {
      const hz = Ww[2] + 0.3 * (Ww[2] - Ew[2]);
      zm = -(hz - Sw[2]) / (cal.uw + 1.3 * cal.fw);
    }
  }
  const zf = (su * fu + sf * 1.3 * ff) / (Lu + 1.3 * Lf);
  const z = zm == null ? zf : 0.5 * zf + 0.5 * zm;
  return Math.max(-0.6, Math.min(1.2, z));
}

// 「雙手往兩邊打開」做好了沒：兩隻手都看得到、手肘打直、手大致往旁邊（不是往下垂、往前）。手臂貼著畫面時量到的長度才是真的
export function armsOut(pts) {
  const o = Math.sign(pts.l_sho[0] - pts.r_sho[0]) || 1, res = {};
  for (const side of ["l", "r"]) {
    const S = pts[side + "_sho"], E = pts[side + "_elb"], W = pts[side + "_wri"];
    if (S[2] < 0.5 || E[2] < 0.5 || W[2] < 0.5) return null;
    const u = Math.hypot(E[0] - S[0], E[1] - S[1]), f = Math.hypot(W[0] - E[0], W[1] - E[1]);
    const dx = (W[0] - S[0]) * (side === "l" ? o : -o), reach = Math.hypot(W[0] - S[0], W[1] - S[1]);
    if (reach < 0.9 * (u + f) || dx < 0.6 * (u + f)) return null;     // 手打直；往上、往下斜 50 度以內都算
    res[side] = { u, f };
  }
  return res;
}

// 拍破的聲音：跟著背景音樂的調（第 3 首 D 大調）用五聲音階，一個比一個高，聽起來像在彈琴
const NOTES = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98];   // D5 E5 F#5 A5 B5 D6 E6 F#6
export function popSound(ac, dest, n, big = false) {
  if (!ac || ac.state !== "running") return;
  const t = ac.currentTime + 0.005, f = NOTES[(n - 1) % NOTES.length] / (big ? 2 : 1);   // 前面的泡泡低八度、比較「大顆」
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(f * 1.5, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 0.5 : 0.35));
  o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + 0.55);
  const len = Math.round(ac.sampleRate * 0.03), nb = ac.createBuffer(1, len, ac.sampleRate), d = nb.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;      // 「啵」的一下
  const ns = ac.createBufferSource(), ng = ac.createGain(), hp = ac.createBiquadFilter();
  hp.type = "highpass"; hp.frequency.value = big ? 900 : 1500;
  ns.buffer = nb; ng.gain.value = 0.35;
  ns.connect(hp); hp.connect(ng); ng.connect(dest);
  ns.start(t);
}


// ── 踏步、跳繩共用：腳抬多高 ───────────────────────────────────────
// 12-14 John 實機：「腳沒動也算越過障礙」。用店長示範片每一格量過（MediaPipe lite、full 都量）：
// - 舊的算法（膝蓋比髖高了多少）在腳沒動、上半身在動的片子（左右彎腰、往旁邊伸手、微蹲）會跳到 0.16～0.20 個軀幹長
//   （上半身一動，辨識出來的髖就跟著跑），超過跨過去的標準（最低 0.15），所以腳沒動也算跨過。
// - 改成「這隻腳比另一隻腳高了多少」（減掉坐好時的差）：上半身怎麼動、人前後挪，兩隻腳一起變，會抵掉。
//   膝蓋和腳踝都看得到時，兩個都要比另一隻高（取小的）。腳沒動的片子最多 0.06～0.08，真的抬腳 0.6 以上。
// - 所以兩隻腳一起抬不算（坐著兩腳一起抬對腰也比較吃力，口令都是「抬一隻腳」）。
// 回傳 {l, r}（軀幹長），看不到兩個膝蓋就是 null。
export function legLifts(pts, rest, torso) {
  const ok = (n) => pts[n] && pts[n][2] >= 0.5 && rest[n];
  if (!ok("l_knee") || !ok("r_knee")) return null;
  const up = (n) => (rest[n][1] - pts[n][1]) / torso;           // 比坐好時高了多少（畫面 y 往下）
  const k = { l: up("l_knee"), r: up("r_knee") };
  const a = ok("l_ank") && ok("r_ank") ? { l: up("l_ank"), r: up("r_ank") } : null;
  const out = {};
  for (const [s, o] of [["l", "r"], ["r", "l"]]) out[s] = a ? Math.min(k[s] - k[o], a[s] - a[o]) : k[s] - k[o];
  return out;
}

// 兩隻腳：平滑過的高度；抬起來／放下有高低兩條線（不會一直跳）；記下每一次「抬腳」什麼時候抬起來、最高抬到多少。
// 判斷跨過、跳過都要「那時候才抬起來的」：一直抬著不放不算。
class Legs {
  constructor(upTh = 0.12, downTh = 0.06) {
    this.upTh = upTh; this.downTh = downTh;
    this.v = { l: null, r: null }; this.up = { l: false, r: false }; this.cur = { l: null, r: null }; this.lifts = [];
  }
  update(t, pts, rest, torso) {
    const steps = [], raw = pts && rest ? legLifts(pts, rest, torso) : null;
    if (raw) for (const s of ["l", "r"]) {
      this.v[s] = this.v[s] == null ? raw[s] : this.v[s] + (raw[s] - this.v[s]) * 0.55;
      const v = this.v[s];
      if (!this.up[s] && v > this.upTh) { this.up[s] = true; this.cur[s] = { side: s, t0: t, t1: null, peak: v }; this.lifts.push(this.cur[s]); }
      else if (this.up[s]) {
        const L = this.cur[s];
        L.peak = Math.max(L.peak, v);
        if (v < this.downTh) { this.up[s] = false; L.t1 = t; this.cur[s] = null; steps.push({ side: s, peak: L.peak, t0: L.t0 }); }
      }
    }
    this.lifts = this.lifts.filter((L) => L.t1 == null || t - L.t1 < 4);
    return steps;
  }
  // from 以後才抬起來、而且 [w0, w1] 這段時間有抬著的那幾次裡，抬最高的一次（沒有就是 null）
  best(from, w0, w1) {
    let m = null;
    for (const L of this.lifts) if (L.t0 >= from && L.t0 <= w1 && (L.t1 == null || L.t1 >= w0) && (!m || L.peak > m.peak)) m = L;
    return m;
  }
}

// 腳在畫面上的位置（小圖座標）：兩腳踝中間；看不到腳踝就用膝蓋往下 0.85 個軀幹長
function feetAt(pts, rest, torso) {
  const P = pts || rest, a = P.l_ank, b = P.r_ank;
  if (a && b && (a[2] ?? 1) >= 0.4 && (b[2] ?? 1) >= 0.4) return [(a[0] + b[0]) / 2, Math.max(a[1], b[1])];
  const k1 = P.l_knee, k2 = P.r_knee;
  return [(k1[0] + k2[0]) / 2, (k1[1] + k2[1]) / 2 + 0.85 * torso];
}

function bump(t, c, w) { const x = (t - c) / w; return Math.abs(x) < 1 ? 0.5 + 0.5 * Math.cos(Math.PI * x) : 0; }   // 測試用的抬腳曲線

// ── 踏步環島（規劃 H2 第 2 個；John 12-14「原地跑或走路有一些障礙」）─────────────────────
// 坐著原地踏步：每抬一次腳算一步，一步一步累積成「環島」（從門市出發，記在這台裝置）。
// 每隔幾拍有一個東西（水窪、小石頭、落葉）從畫面右邊沿著地上滾過來，剛好在拍子上滾到腳邊；那時把腳抬高一點就「跨過去」。
// 沒跨過也沒關係（不扣分），只是下一個慢一點來、標準放低一點；連續跨過就來快一點。
export const ROUTE = ["門市", "基隆", "宜蘭", "花蓮", "台東", "屏東", "高雄", "台南", "嘉義", "彰化", "台中", "苗栗", "新竹", "桃園", "門市"];
export const STEPS_PER_STOP = 300;             // 一站幾步（一局 30 秒約 40～60 步，大約一週到下一站）
const OBST = [
  { kind: "puddle", name: "水窪", col: [90, 160, 230] },
  { kind: "stone", name: "小石頭", col: [150, 150, 150] },
  { kind: "leaves", name: "落葉", col: [214, 130, 50] },
];

// 障礙物（John 12-14「障礙物不要太快即可」）：從腳邊往外 4 個軀幹長的地方慢慢滾過來，一律 4 秒到腳邊（每秒約一個軀幹長，
// 不管螢幕多寬都一樣慢）；4.5 秒來一個，連續跨過 3 個最多變成 3.5 秒一個（站著的最多 4 秒一個），不會再更快。
const ROLL_SECS = 4, ROLL_DIST = 4;

// ＋閃樹枝（branches，12-14 晚）：每個「關卡」不是地上滾來的東西，就是上面盪過來的樹枝（第 1 個一定是地上的、第 2 個是樹枝，
// 之後隨機，同一種最多連續 2 個）。樹枝和東西一樣 4 秒才到、一樣的間隔；閃的判斷用左閃右閃那一套（Dodge）。
// 站著的：閃的那一下兩腳都要踩在地上才算（抬著一隻腳往旁邊彎最容易跌倒），語音說「先站穩，往左閃」。
export class Steps {
  constructor({ torso, rest, PW, PH, rnd = Math.random, total = 0, stand = false, branches = false }) {
    this.torso = torso; this.rest = rest; this.PW = PW; this.PH = PH; this.rnd = rnd; this.stand = stand;
    this.legs = new Legs();
    this.steps = 0; this.score = 0; this.total0 = total;
    this.dodge = branches ? new Dodge({ torso, rest, PW, PH, rnd, stand, auto: false, fly: ROLL_SECS, sprite: "branch" }) : null;
    this.kinds = [];                           // 前面幾個關卡是地上的（g）還是樹枝（b）
    this.obs = []; this.fx = [];
    this.gapBeats = 9;                         // 幾拍來一個東西（4.5 秒）
    this.minGap = stand ? 8 : 7;
    this.travel = ROLL_SECS;                   // 滾到腳邊幾秒（0.5 的倍數：滾到腳邊剛好在拍子上）
    this.next = 1.0;                           // 第一個東西 1 秒時出現（5 秒滾到腳邊）
    this.misses = 0;
    this.high = 0.22;                          // 跨過去要抬多高（軀幹長；會依長輩平常踏步的高度調）
    this.peaks = []; this.tas = [];            // tas：最近幾個東西滾到腳邊的時間
    this.streak = 0;
    this.stats = { obs: 0, cleared: 0, branches: 0, dodged: 0 };
    this.lastStepT = -9; this.scroll = 0; this.lastT = 0;
  }

  nextKind() {                                 // ＋閃樹枝：這一個是地上的（g）還是樹枝（b）
    const k = this.kinds, n = k.length;
    let kind = n === 0 ? "g" : n === 1 ? "b" : this.rnd() < 0.5 ? "b" : "g";
    if (n >= 2 && k[n - 1] === kind && k[n - 2] === kind) kind = kind === "g" ? "b" : "g";
    k.push(kind);
    return kind;
  }

  // 過了一關（跨過或閃過）／沒過：連續過 3 關就來快一點，沒過就慢一點
  passed() { this.score += 1; this.streak += 1; if (this.streak >= 3) { this.streak = 0; this.gapBeats = Math.max(this.minGap, this.gapBeats - 1); } }
  failed() { this.streak = 0; this.gapBeats = Math.min(11, this.gapBeats + 1); }

  get total() { return this.total0 + this.steps; }

  step(t, pts) {
    const dt = Math.max(0, Math.min(0.1, t - this.lastT));
    this.lastT = t;
    const ev = [];
    for (const s of this.legs.update(t, pts, this.rest, this.torso)) {
      this.steps += 1; this.lastStepT = t;
      // 平常踏步抬多高：跨障礙那幾下（東西滾到腳邊前後）不算，不然越用力跨、標準就越高
      if (!this.tas.some((ta) => Math.abs(s.t0 - ta) < 1.6)) { this.peaks.push(s.peak); if (this.peaks.length > 6) this.peaks.shift(); }
      ev.push({ kind: "step", side: s.side, n: this.steps });
    }
    // 跨過去的標準：平常踏步最高點（中位數）的 1.3 倍，最多 0.4；最少 0.16（腳沒動時量到的最多 0.08，留一倍）
    const med = this.peaks.length >= 3 ? [...this.peaks].sort((a, b) => a - b)[this.peaks.length >> 1] : 0.17;
    this.high = Math.max(0.16, Math.min(0.4, 1.3 * med) - this.ease());
    // 有在踏步，路就往後跑（畫面上的虛線往左移）
    if (t - this.lastStepT < 1.2) this.scroll += dt;
    // 東西出現：滾到腳邊的時間剛好在拍子上（＋閃樹枝：這一關也可能是樹枝）
    if (t >= this.next) {
      if (this.dodge && this.nextKind() === "b") {
        const side = this.dodge.add(this.next, this.next + this.travel);
        this.stats.branches += 1;
        ev.push({ kind: "ball", side, branch: true });
      } else {
        const o = OBST[Math.floor(this.rnd() * OBST.length)];
        this.obs.push({ ...o, t0: this.next, ta: this.next + this.travel, done: false, ok: false, ph: this.rnd() * 6, ticked: false });
        this.tas.push(this.next + this.travel); if (this.tas.length > 4) this.tas.shift();
        this.stats.obs += 1;
      }
      this.next += this.gapBeats * 0.5;
    }
    if (this.dodge) {                          // 樹枝：閃過、沒閃過、快到了（叮）、腳沒站穩
      for (const e of this.dodge.step(t, pts)) {
        if (e.kind === "hit") { this.stats.dodged += 1; this.passed(); ev.push({ kind: "hit", n: this.score, name: "樹枝", dodge: true }); }
        else if (e.kind === "miss") { this.failed(); ev.push({ kind: "miss", name: "樹枝" }); }
        else if (e.kind === "soon") ev.push({ kind: "soon", name: "樹枝" });
        else if (e.kind === "feet") ev.push(e);
      }
    }
    for (const o of this.obs) {
      if (o.done) continue;
      if (!o.ticked && t >= o.ta - 1) { o.ticked = true; ev.push({ kind: "soon", name: o.name }); }
      if (t >= o.ta - 0.9 && t <= o.ta + 0.6) {
        const L = this.legs.best(o.ta - 1.6, o.ta - 0.9, t);     // 東西快到時才抬起來的那一下
        if (L && L.peak >= this.high) {
          o.done = true; o.ok = true; o.side = L.side; o.tok = t;
          this.stats.cleared += 1; this.misses = 0; this.passed();
          ev.push({ kind: "hit", n: this.score, name: o.name });
        }
      } else if (t > o.ta + 0.6) {
        o.done = true; o.tok = t;
        this.misses = (this.misses || 0) + 1; this.failed();
        ev.push({ kind: "miss", name: o.name });
      }
    }
    this.obs = this.obs.filter((o) => !o.done || t - o.tok < 1.2);
    return ev;
  }

  ease() { return Math.min(0.06, 0.02 * (this.misses || 0)); }

  stop() {                                     // 環島：現在在哪兩站中間、還差幾步
    const i = Math.floor(this.total / STEPS_PER_STOP), k = i % (ROUTE.length - 1);
    return { from: ROUTE[k], to: ROUTE[k + 1], left: STEPS_PER_STOP - (this.total % STEPS_PER_STOP), frac: (this.total % STEPS_PER_STOP) / STEPS_PER_STOP, laps: Math.floor(i / (ROUTE.length - 1)) };
  }

  // 測試用（?sim）：假長輩每拍輪流抬一次腳（約 0.15），東西滾到腳邊前抬高（0.3，八成五做得到）
  simLift(t) {
    const out = { l: 0, r: 0 }, beat = Math.floor(t * 2);
    const side = beat % 2 ? "l" : "r";
    // ＋閃樹枝：樹枝來的時候先停下來（站好）再閃，閃完再繼續踏
    const pause = this.dodge && this.dodge.balls.some((b) => t > b.t0 + 0.6 && t < b.ta + 0.6);
    if (!pause) out[side] = 0.18 * bump(t, beat / 2 + 0.25, 0.22);
    for (const o of this.obs) {
      if (o.simSkip === undefined) o.simSkip = this.rnd() < 0.15;
      if (!o.simSkip) out.l = Math.max(out.l, 0.3 * bump(t, o.ta - 0.15, 0.35));
    }
    return out;
  }

  simLean(t) { return this.dodge ? this.dodge.simLean(t) : 0; }

  // 畫：腳邊一條路（虛線跟著踏步往左跑），東西從右邊沿著路滾到腳邊；上面一條環島進度
  draw(c, t, P, u, view) {
    const f = feetAt(null, this.rest, this.torso), T = this.torso * u, roadH = 0.55 * T, x0 = view.x, x1 = view.x + view.w;
    let [fx, fy] = P(f[0], f[1] + 0.12 * this.torso);
    fy = Math.min(fy, view.y + view.h - roadH / 2 - 34);         // 腳在畫面最下面時，路往上挪（不被切掉、不蓋到出處小字）
    c.save();
    c.fillStyle = "rgba(120,110,95,.55)";
    c.fillRect(x0, fy - roadH / 2, x1 - x0, roadH);
    c.strokeStyle = "rgba(255,255,255,.8)"; c.lineWidth = Math.max(3, T * 0.05); c.setLineDash([T * 0.35, T * 0.3]);
    c.lineDashOffset = this.scroll * T * 1.6;
    c.beginPath(); c.moveTo(x0, fy); c.lineTo(x1, fy); c.stroke();
    c.setLineDash([]);
    // 腳邊的圈：東西快到的時候亮起來
    const soon = this.obs.some((o) => !o.done && o.ta - t < 1.0 && o.ta - t > -0.6);
    c.strokeStyle = soon ? "#ffd400" : "rgba(255,255,255,.6)"; c.lineWidth = Math.max(4, T * 0.07);
    c.beginPath(); c.ellipse(fx, fy, T * 0.55, roadH * 0.45, 0, 0, Math.PI * 2); c.stroke();
    if (soon) {
      c.font = `800 ${Math.round(T * 0.32)}px sans-serif`; c.textAlign = "center"; c.lineWidth = Math.max(3, T * 0.05);
      c.strokeStyle = "rgba(0,0,0,.5)"; c.fillStyle = "#fff";
      c.strokeText("腳抬高！", fx, fy - roadH * 0.75); c.fillText("腳抬高！", fx, fy - roadH * 0.75);
    }
    for (const o of this.obs) {
      const k = Math.min(1.3, (t - o.t0) / (o.ta - o.t0));        // 0＝出發的地方，1＝腳邊
      const sx = Math.min(x1 + T * 0.6, fx + ROLL_DIST * T);
      let x = sx + (fx - sx) * k, y = fy, a = Math.min(1, (t - o.t0) / 0.4);
      if (o.done && o.ok) { const q = (t - o.tok) / 1.2; y -= q * T * 1.2; a = 1 - q; }   // 跨過去：往上飄走
      else if (o.done) { a = Math.max(0, 1 - (t - o.tok) / 1.2); x = fx + (fx - x1) * 0.25 * (t - o.tok); }
      drawObstacle(c, o, x, y, T, a, t);
      if (o.done && o.ok) {
        c.globalAlpha = Math.max(0, a); c.font = `800 ${Math.round(T * 0.36)}px sans-serif`; c.textAlign = "center";
        c.fillStyle = "#fff"; c.strokeStyle = "rgba(0,0,0,.4)"; c.lineWidth = Math.max(2, T * 0.04);
        c.strokeText("+1", x, y - T * 0.45); c.fillText("+1", x, y - T * 0.45); c.globalAlpha = 1;
      }
    }
    // 環島進度（上面）
    const st = this.stop(), bw = Math.min(view.w - 48, 420), bx = view.x + 24, by = view.y + 112, bh = 16;
    c.fillStyle = "rgba(0,0,0,.45)"; c.fillRect(bx - 12, by - 32, bw + 24, bh + 44);
    c.fillStyle = "#fff"; c.font = `700 18px sans-serif`; c.textAlign = "left";
    c.fillText(`環島：${st.from} → ${st.to}`, bx, by - 10);
    c.textAlign = "right"; c.fillText(`還有 ${st.left} 步`, bx + bw, by - 10);
    c.fillStyle = "rgba(255,255,255,.3)"; c.fillRect(bx, by, bw, bh);
    c.fillStyle = "#7bd389"; c.fillRect(bx, by, bw * st.frac, bh);
    c.restore();
    if (this.dodge) this.dodge.draw(c, t, P, u, view);              // 樹枝、箭頭畫在最上面
  }
}

function drawObstacle(c, o, x, y, T, a, t) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha = a;
  const [r, g, b] = o.col;
  if (o.kind === "puddle") {
    c.fillStyle = `rgba(${r},${g},${b},.85)`;
    c.beginPath(); c.ellipse(x, y + T * 0.05, T * 0.5, T * 0.17, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,.6)";
    c.beginPath(); c.ellipse(x - T * 0.15, y, T * 0.14, T * 0.04, 0, 0, Math.PI * 2); c.fill();
  } else if (o.kind === "stone") {
    const roll = (t - o.t0) * -4;
    c.translate(x, y - T * 0.12); c.rotate(roll);
    c.fillStyle = `rgb(${r},${g},${b})`;
    c.beginPath(); c.ellipse(0, 0, T * 0.24, T * 0.19, 0.3, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,.35)";
    c.beginPath(); c.ellipse(-T * 0.07, -T * 0.06, T * 0.07, T * 0.04, 0.3, 0, Math.PI * 2); c.fill();
  } else {
    for (let i = 0; i < 5; i++) {
      const ax = x + Math.cos(o.ph + i * 1.3) * T * 0.22, ay = y - T * 0.05 + Math.sin(o.ph + i * 2.1) * T * 0.06;
      c.fillStyle = i % 2 ? `rgb(${r},${g},${b})` : "rgb(190,90,40)";
      c.beginPath(); c.ellipse(ax, ay, T * 0.16, T * 0.07, o.ph + i, 0, Math.PI * 2); c.fill();
    }
  }
  c.restore();
}

// ── 坐著跳繩（John 12-14「跳繩」）────────────────────────────────────
// 繩子兩頭在自己的兩隻手上，跟著音樂的拍子轉：從頭上往前轉下來，到腳下的時候抬一下腳（哪一隻都可以）就算跳過。
// 不用真的跳、不用站。一圈 2 秒開始（一局 30 秒約 15 下），連續跳過 6 下轉快一點（1 秒），連續 2 下沒跳到就轉慢一點（3 秒）。
// 腳下的時間都在拍子上（一圈的一半是 0.5 秒的倍數）。要「抬起來」才算：一直抬著不放不算。
const ROPE_T = [3, 2, 1];                     // 一圈幾秒

export class Rope {
  constructor({ torso, rest, PW, PH, rnd = Math.random }) {
    this.torso = torso; this.rest = rest; this.PW = PW; this.PH = PH; this.rnd = rnd;
    this.legs = new Legs();
    this.level = 1; this.t0 = 3.0; this.T = ROPE_T[1];       // 3 秒才開始轉（先看說明；之前停在頭上），一圈 2 秒
    this.score = 0; this.streak = 0; this.best = 0; this.miss = 0;
    this.th = 0.12;                            // 抬多高算數（軀幹長；腳沒動時量到的最多 0.08）
    this.judged = -1;                          // 已經判過的那一圈
    this.fx = []; this.stats = { turns: 0, jumps: 0 };
    this.lastT = 0;
  }

  bottom() { return this.t0 + this.T / 2; }

  step(t, pts) {
    this.lastT = t;
    const ev = [];
    this.legs.upTh = this.th; this.legs.downTh = this.th * 0.5;
    this.legs.update(t, pts, this.rest, this.torso);
    const tb = this.bottom();
    if (this.judged !== this.t0 && t > tb + 0.35) {           // 這一圈過了腳下：看有沒有在那時候抬腳
      this.judged = this.t0; this.stats.turns += 1;
      const L = this.legs.best(tb - 1.0, tb - 0.45, tb + 0.35);  // 繩子快到腳下時才抬起來的那一下
      if (L) {
        this.score += 1; this.streak += 1; this.miss = 0; this.stats.jumps += 1;
        this.best = Math.max(this.best, this.streak);
        this.fx.push({ t0: t, n: this.score });
        ev.push({ kind: "hit", n: this.score, streak: this.streak });
        if (this.streak % 6 === 0 && this.level < ROPE_T.length - 1) { this.level += 1; ev.push({ kind: "faster" }); }
      } else {
        this.streak = 0; this.miss += 1;
        if (this.miss >= 2) {
          this.miss = 0;
          if (this.level > 0) { this.level -= 1; ev.push({ kind: "slower" }); }
          else this.th = Math.max(0.1, this.th - 0.01);       // 已經最慢：標準放低一點（不低於 0.1）
        }
        ev.push({ kind: "miss" });
      }
    }
    if (t >= this.t0 + this.T) { this.t0 += this.T; this.T = ROPE_T[this.level]; }   // 換速度只在頭上換，繩子不會跳
    this.fx = this.fx.filter((f) => t - f.t0 < 0.9);
    return ev;
  }

  // 測試用（?sim）：假長輩在繩子到腳下前 0.1 秒抬腳（左右輪流），八成五做得到
  simLift(t) {
    const out = { l: 0, r: 0 }, tb = this.bottom();
    if (this.simFor !== this.t0) { this.simFor = this.t0; this.simSkip = this.rnd() < 0.15; this.simSide = this.simSide === "l" ? "r" : "l"; }
    if (!this.simSkip) out[this.simSide] = 0.16 * bump(t, tb - 0.1, 0.3);
    return out;
  }

  draw(c, t, P, u, view, pts) {
    // 位置都用坐好時（校正）量的，繩子不會跟著辨識的雜訊抖
    const T = this.torso * u, R = this.rest, ok = (p) => p && (p[2] ?? 1) >= 0.3;
    const hip = [(R.l_hip[0] + R.r_hip[0]) / 2, (R.l_hip[1] + R.r_hip[1]) / 2];
    const o = Math.sign(R.l_hip[0] - R.r_hip[0]) || 1;
    const A = P(hip[0] + o * 0.8 * this.torso, hip[1]), B = P(hip[0] - o * 0.8 * this.torso, hip[1]);
    const f = feetAt(null, R, this.torso);
    let [fx, fy] = P(f[0], f[1] + 0.15 * this.torso);
    fy = Math.min(fy, view.y + view.h - T * 0.16 - 34);          // 腳在畫面最下面時，圈往上挪（不被切掉）
    const nose = ok(R.nose) ? P(R.nose[0], R.nose[1]) : [fx, fy - T * 2.6];
    const top = nose[1] - T * 0.75, bot = fy, cy = (top + bot) / 2, amp = (bot - top) / 2, cx = (A[0] + B[0]) / 2;
    const ph = t < this.t0 ? 0 : (2 * Math.PI * (t - this.t0)) / this.T;   // 0＝頭上，π＝腳下
    const my = cy - amp * Math.cos(ph), front = Math.sin(ph) > 0;   // 從頭上往前轉下來：前半圈在身體前面
    const mx = cx;
    const ctrl = [2 * mx - (A[0] + B[0]) / 2, 2 * my - (A[1] + B[1]) / 2];
    // 腳下的圈：繩子快到的時候亮起來、寫「抬腳！」
    const until = this.bottom() - t, soon = until < 0.7 && until > -0.3;
    c.save();
    c.strokeStyle = soon ? "#ffd400" : "rgba(255,255,255,.55)"; c.lineWidth = Math.max(4, T * 0.07);
    c.beginPath(); c.ellipse(fx, fy, T * 0.6, T * 0.16, 0, 0, Math.PI * 2); c.stroke();
    if (soon) {
      c.font = `800 ${Math.round(T * 0.34)}px sans-serif`; c.textAlign = "center"; c.lineWidth = Math.max(3, T * 0.05);
      c.strokeStyle = "rgba(0,0,0,.5)"; c.fillStyle = "#fff";
      c.strokeText("抬腳！", fx + T * 1.25, fy - T * 0.45); c.fillText("抬腳！", fx + T * 1.25, fy - T * 0.45);
    }
    c.globalAlpha = front ? 1 : 0.45;                            // 轉到身體後面：淡一點
    c.strokeStyle = "#e0457b"; c.lineWidth = Math.max(4, T * 0.08); c.lineCap = "round";
    c.beginPath(); c.moveTo(A[0], A[1]); c.quadraticCurveTo(ctrl[0], ctrl[1], B[0], B[1]); c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = "#8d5a3b";                                     // 握把
    for (const H of [A, B]) { c.beginPath(); c.ellipse(H[0], H[1], T * 0.07, T * 0.16, 0, 0, Math.PI * 2); c.fill(); }
    for (const fxo of this.fx) {
      const k = (t - fxo.t0) / 0.9;
      c.globalAlpha = Math.max(0, 1 - k); c.font = `800 ${Math.round(T * 0.4)}px sans-serif`; c.textAlign = "center";
      c.fillStyle = "#fff"; c.strokeStyle = "rgba(0,0,0,.4)"; c.lineWidth = Math.max(2, T * 0.04);
      c.strokeText(`${fxo.n}`, fx - T * 1.1, fy - T * (0.3 + k)); c.fillText(`${fxo.n}`, fx - T * 1.1, fy - T * (0.3 + k));
    }
    c.restore();
  }
}

// 東西快到腳邊的提醒：輕輕的「叮」（A5，和背景音樂同調）
export function cueSound(ac, dest) {
  if (!ac || ac.state !== "running") return;
  const t = ac.currentTime + 0.005, o = ac.createOscillator(), g = ac.createGain();
  o.type = "sine"; o.frequency.value = 880;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.32);
}

// 踏步的聲音：很短的「咚」（低音，不吵）
export function stepSound(ac, dest) {
  if (!ac || ac.state !== "running") return;
  const t = ac.currentTime + 0.005, o = ac.createOscillator(), g = ac.createGain();
  o.type = "sine"; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(80, t + 0.08);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.15);
}


// ── 左閃右閃（John 12-14：「我想加一個用左右閃身的方式」）──────────────────────────
// 坐著玩：軟軟的球從遠處往頭飛過來（越來越大），旁邊有大箭頭、語音說「往左閃」或「往右閃」；球到的時候上半身往那邊彎，
// 就閃過了。動作和「左右彎個腰」（國健署 6 式坐姿訓練第二式）一樣是坐著往旁邊彎，幅度看自己。
// 判斷：上半身往旁邊彎了多少（軀幹長），和坐好時比。用店長示範片量過：左右彎腰 ±0.30～0.38、往旁邊伸手 ±0.14～0.18、
// 梳頭、畫圈這些不彎腰的 0.03 以下、坐著抬腿 0.12。標準從 0.18 開始，看長輩閃的時候平常彎多少調（6 成，0.14～0.25），
// 沒閃過就放低一點（最低 0.12）。一直歪著不算：球飛出來前後要回到中間過。
// 沒閃過不扣分，球輕輕「噗」一下就散了。速度照 John「障礙物不要太快」：球飛 3 秒才到，4.5 秒來一個，閃得好最多 3.5 秒一個。
//
// 12-14 晚（John：「站著的版本和踏步環島的版本都做出來實測」）改了三件事：
// 1. 「彎了多少」改成兩個都要到、取小的：①兩肩中間移了多少 ②兩肩中間比兩髖中間多移了多少。用新的站姿示範片量過：
//    站著把重心換到一隻腳（單腳站的預備），整個人跟著移，①到 0.17～0.19，②只有 0.01；坐著踏步晃 ①0.11 ②0.08～0.09；
//    真的往旁邊彎（左右彎個腰）兩個都是 0.30～0.38。所以整個人挪過去、重心換腳都不算，上半身彎才算。
// 2. 一聽到「往左閃」就彎、彎著等球到也算（以前要「球到前 2.4～0.8 秒還在中間」，飛 4 秒的樹枝一聽到就彎、彎著等會不算）：
//    球到前 1.5 秒到球到後 0.3 秒有彎到就算，只要球出來前 1 秒以後回到中間過。球到前 1 秒「叮」一聲。
// 3. 站著的（stand）：抬著一隻腳（膝蓋或腳踝比另一隻高 0.2 個軀幹長以上）或腳往旁邊跨出去（腳踝中間移 0.25 以上）時彎的不算，
//    提醒「兩腳站穩」。側抬腿示範片（腳往旁邊抬、上半身往另一邊歪 0.12～0.16）就是這種。站著的從 0.16 開始
//    （0.13～0.22），4 秒一個就不再快。
const BALL_COLS = [[255, 120, 120], [110, 180, 255], [255, 200, 80], [140, 220, 140]];

export class Dodge {
  // auto：自己出球（左閃右閃）；false：由踏步環島叫 add() 出樹枝。fly：飛幾秒才到。sprite："ball" 球、"branch" 樹枝
  constructor({ torso, rest, PW, PH, rnd = Math.random, stand = false, auto = true, fly = 3, sprite = "ball" }) {
    this.torso = torso; this.rest = rest; this.PW = PW; this.PH = PH; this.rnd = rnd;
    this.stand = stand; this.auto = auto; this.sprite = sprite;
    this.o = Math.sign(rest.l_sho[0] - rest.r_sho[0]) || 1;    // 長輩自己的左邊在小圖的 +x 還是 -x
    this.c0 = (rest.l_sho[0] + rest.r_sho[0]) / 2;
    this.h0 = rest.l_hip && rest.r_hip ? (rest.l_hip[0] + rest.r_hip[0]) / 2 : null;
    this.a0 = rest.l_ank && rest.r_ank ? (rest.l_ank[0] + rest.r_ank[0]) / 2 : null;
    this.head = rest.nose && rest.nose[2] >= 0.3 ? [rest.nose[0], rest.nose[1]] : [this.c0, (rest.l_sho[1] + rest.r_sho[1]) / 2 - 0.75 * torso];
    this.balls = []; this.score = 0; this.n = 0;
    this.gapBeats = 9; this.minGap = stand ? 8 : 7; this.fly = fly; this.next = 1.0;
    this.th = stand ? 0.16 : 0.18; this.thLo = stand ? 0.13 : 0.14; this.thHi = stand ? 0.22 : 0.25;
    this.peaks = []; this.streak = 0; this.misses = 0;
    this.side = rnd() < 0.5 ? "l" : "r";
    this.lean = 0; this.hist = []; this.unsteadyT = -9;
    this.stats = { balls: 0, dodged: 0, feet: 0 };
  }

  leanOf(pts) {                               // 往自己的左邊彎是正的（軀幹長）
    if (!pts || pts.l_sho[2] < 0.5 || pts.r_sho[2] < 0.5) return null;
    const a = (((pts.l_sho[0] + pts.r_sho[0]) / 2 - this.c0) * this.o) / this.torso;
    if (this.h0 == null || !pts.l_hip || pts.l_hip[2] < 0.5 || pts.r_hip[2] < 0.5) return a;
    const r = a - (((pts.l_hip[0] + pts.r_hip[0]) / 2 - this.h0) * this.o) / this.torso;   // 減掉髖跟著移的
    return a * r <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(a), Math.abs(r));
  }

  // 站著：兩腳都踩著、沒往旁邊跨（看不到腳就當作有）。腳往後抬（單腳站）膝蓋幾乎不動、只有腳踝高，所以膝蓋、腳踝哪一個
  // 比另一隻高 0.2 以上都算抬著（示範片：腳沒動最多 0.14，抬腳 0.2～1.16）；腳往後抬時腳踝常被擋住，看得到三成就用。
  steady(pts) {
    const R = this.rest, T = this.torso, ok = (n) => pts[n] && pts[n][2] >= 0.3 && R[n];
    const up = (n) => (R[n][1] - pts[n][1]) / T;
    if (ok("l_knee") && ok("r_knee") && Math.abs(up("l_knee") - up("r_knee")) > 0.2) return false;
    if (ok("l_ank") && ok("r_ank")) {
      if (Math.abs(up("l_ank") - up("r_ank")) > 0.2) return false;
      if (this.a0 != null && Math.abs((pts.l_ank[0] + pts.r_ank[0]) / 2 - this.a0) / T > 0.25) return false;
    }
    return true;
  }

  add(t0, ta, side) {                         // 出一顆球（或一根樹枝）；沒指定哪邊就大多左右輪流
    if (!side) { if (this.n === 0 || this.rnd() < 0.75) this.side = this.side === "l" ? "r" : "l"; side = this.side; }
    this.n += 1;
    this.balls.push({ side, t0, ta, done: false, ok: false, ticked: false, feet: false,
      col: BALL_COLS[this.n % BALL_COLS.length], spin: this.rnd() * 6 });
    this.stats.balls += 1;
    return side;
  }

  step(t, pts) {
    const ev = [], raw = this.leanOf(pts);
    if (raw != null) this.lean += (raw - this.lean) * 0.5;
    this.hist.push([t, this.lean]);
    while (this.hist.length && t - this.hist[0][0] > 6) this.hist.shift();
    if (this.stand && pts && !this.steady(pts)) this.unsteadyT = t;
    if (this.auto && t >= this.next) {
      ev.push({ kind: "ball", side: this.add(this.next, this.next + this.fly) });
      this.next += this.gapBeats * 0.5;
    }
    for (const b of this.balls) {
      if (b.done) continue;
      const sg = b.side === "l" ? 1 : -1;
      if (!b.ticked && t >= b.ta - 1) { b.ticked = true; ev.push({ kind: "soon" }); }
      if (t >= b.ta - 1.5 && t <= b.ta + 0.3 && this.lean * sg >= this.th) {
        let low = 9;                                                       // 球出來前 1 秒以後有回到中間過
        for (const [ht, v] of this.hist) if (ht >= b.t0 - 1 && ht < t - 0.1) low = Math.min(low, v * sg);
        if (low < this.th * 0.6) {
          if (this.stand && t - this.unsteadyT < 0.5) {                     // 站著：抬著腳、腳跨出去時彎的不算
            if (!b.feet) { b.feet = true; this.stats.feet += 1; ev.push({ kind: "feet" }); }
          } else {
            b.done = true; b.ok = true; b.tok = t; b.peak = this.lean * sg;
            this.score += 1; this.stats.dodged += 1; this.streak += 1; this.misses = 0;
            this.peaks.push(b.peak); if (this.peaks.length > 6) this.peaks.shift();
            const med = [...this.peaks].sort((a, c) => a - c)[this.peaks.length >> 1];
            this.th = Math.max(this.thLo, Math.min(this.thHi, 0.6 * med));
            if (this.streak >= 3) { this.streak = 0; this.gapBeats = Math.max(this.minGap, this.gapBeats - 1); }
            ev.push({ kind: "hit", n: this.score });
            continue;
          }
        }
      }
      if (t > b.ta + 0.3) {
        b.done = true; b.tok = t;
        this.streak = 0; this.misses += 1;
        this.gapBeats = Math.min(11, this.gapBeats + 1);
        this.th = Math.max(0.12, this.th - 0.02);
        ev.push({ kind: "miss" });
      }
    }
    this.balls = this.balls.filter((b) => !b.done || t - b.tok < 1.2);
    return ev;
  }

  // 測試用（?sim）：假長輩一半一聽到就彎、彎著等球到（0.3 個軀幹長），一半等球快到才彎；八成五做得到
  simLean(t) {
    let v = 0;
    for (const b of this.balls) {
      if (b.simSkip === undefined) { b.simSkip = this.rnd() < 0.15; b.simEarly = this.rnd() < 0.5; }
      if (b.simSkip) continue;
      const sg = b.side === "l" ? 1 : -1;
      v += sg * 0.3 * (b.simEarly ? plateau(t, b.t0 + 0.9, b.ta + 0.1, 0.35) : bump(t, b.ta - 0.3, 0.7));
    }
    return v;
  }

  // 球（樹枝）從頭的斜上方遠處（箭頭的另一邊）飛過來、越來越大；閃過了就繼續往後飛走，沒閃過就「噗」一下散開（樹枝：擦過去、淡掉）
  draw(c, t, P, u, view) {
    const T = this.torso * u, H = this.head, branch = this.sprite === "branch";
    c.save();
    for (const b of this.balls) {
      const sg = b.side === "l" ? 1 : -1, away = -sg * this.o;            // 從長輩「另一邊」的上方來
      const from = [H[0] + away * 1.6 * this.torso, H[1] - 1.3 * this.torso], to = H;
      let k = (t - b.t0) / (b.ta - b.t0);
      if (b.done && !b.ok) k = Math.min(k, 1);
      const kk = k * k;                                                    // 越近越快（看起來像往自己飛過來）
      const x = from[0] + (to[0] - from[0]) * kk, y = from[1] + (to[1] - from[1]) * kk;
      const [sx, sy] = P(x, y);
      let R = T * (0.12 + 0.45 * Math.min(1.3, kk)), a = Math.min(1, (t - b.t0) / 0.3);
      if (b.done && b.ok) a *= Math.max(0, 1 - (t - b.tok) / 1.0);
      if (branch) {
        if (b.done && !b.ok) a *= Math.max(0, 1 - (t - b.tok) / 0.8);
        const [ax, ay] = P(from[0] + away * 1.2 * this.torso, from[1] - 1.4 * this.torso);   // 樹枝從更上面、更外面盪下來
        if (a > 0) drawBranch(c, sx, sy, R * 1.3, ax, ay, a, b.spin + Math.sin(t * 2.5 + b.spin) * 0.25);
      } else if (b.done && !b.ok) {                                        // 沒閃過：輕輕散開
        const q = Math.min(1, (t - b.tok) / 0.6);
        c.globalAlpha = (1 - q) * 0.9; c.strokeStyle = `rgb(${b.col.join(",")})`; c.lineWidth = Math.max(3, T * 0.06);
        c.beginPath(); c.arc(sx, sy, R * (1 + q), 0, Math.PI * 2); c.stroke();
        c.globalAlpha = 1;
        continue;
      } else if (a > 0) drawBall(c, sx, sy, R, b.col, a, b.spin + t * 3);
      if (b.done && b.ok) {                                                // +1 在閃過去的那一邊
        const [hx, hy] = P(H[0] + sg * this.o * 0.9 * this.torso, H[1] - 0.4 * this.torso), q = (t - b.tok) / 1.0;
        c.globalAlpha = Math.max(0, 1 - q); c.font = `800 ${Math.round(T * 0.42)}px sans-serif`; c.textAlign = "center";
        c.fillStyle = "#fff"; c.strokeStyle = "rgba(0,0,0,.4)"; c.lineWidth = Math.max(2, T * 0.04);
        c.strokeText("+1", hx, hy - q * T * 0.6); c.fillText("+1", hx, hy - q * T * 0.6); c.globalAlpha = 1;
      }
    }
    // 箭頭：還沒閃的那顆球，往要閃的那一邊（畫面是鏡子，長輩的左邊就在畫面左邊）
    const live = this.balls.find((b) => !b.done);
    if (live) {
      const sg = live.side === "l" ? 1 : -1;
      const [ax, ay] = P(H[0] + sg * this.o * 0.55 * this.torso, H[1]), [bx, by] = P(H[0] + sg * this.o * 1.6 * this.torso, H[1]);
      const soon = live.ta - t < 1.0, dir = Math.sign(bx - ax) || 1, w = Math.max(10, T * 0.22);
      c.globalAlpha = soon ? 1 : 0.75;
      c.fillStyle = soon ? "#ffd400" : "rgba(255,255,255,.9)"; c.strokeStyle = "rgba(0,0,0,.45)"; c.lineWidth = Math.max(2, T * 0.03);
      c.beginPath();
      c.moveTo(ax, ay - w / 2); c.lineTo(bx - dir * w * 1.4, ay - w / 2); c.lineTo(bx - dir * w * 1.4, ay - w * 1.2);
      c.lineTo(bx, by); c.lineTo(bx - dir * w * 1.4, ay + w * 1.2); c.lineTo(bx - dir * w * 1.4, ay + w / 2); c.lineTo(ax, ay + w / 2);
      c.closePath(); c.fill(); c.stroke();
      const label = live.side === "l" ? "往左閃" : "往右閃";
      c.font = `800 ${Math.round(T * 0.36)}px sans-serif`; c.textAlign = "center"; c.lineWidth = Math.max(3, T * 0.05);
      c.strokeStyle = "rgba(0,0,0,.5)"; c.fillStyle = "#fff";
      c.strokeText(label, (ax + bx) / 2, ay - w * 1.6); c.fillText(label, (ax + bx) / 2, ay - w * 1.6);
      c.globalAlpha = 1;
    }
    c.restore();
  }
}

function plateau(t, a, b, r) { return t < a || t > b + r ? 0 : t < a + r ? (t - a) / r : t > b ? 1 - (t - b) / r : 1; }   // 測試用：彎下去、停著、回來

// 樹枝：一根咖啡色的枝條從上面盪下來，尖端一叢葉子（x, y＝葉子中間；ax, ay＝枝條從哪裡來）
function drawBranch(c, x, y, R, ax, ay, alpha, sway) {
  if (R <= 1) return;
  c.save();
  c.globalAlpha = alpha;
  c.strokeStyle = "#7a4a26"; c.lineCap = "round"; c.lineWidth = Math.max(4, R * 0.22);
  c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo((ax + x) / 2, (ay + y) / 2 + R * 0.5, x, y); c.stroke();
  for (let i = 0; i < 8; i++) {
    const a = sway + i * 0.8, d = R * (0.25 + 0.06 * ((i * 7) % 10));
    c.fillStyle = i % 3 === 0 ? "#2f7d3a" : i % 3 === 1 ? "#4fa64a" : "#7cc46a";
    c.beginPath(); c.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, R * 0.42, R * 0.19, a, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

function drawBall(c, x, y, R, col, alpha, spin) {
  if (R <= 1) return;
  c.save();
  c.globalAlpha = alpha;
  const g = c.createRadialGradient(x - R * 0.35, y - R * 0.35, R * 0.1, x, y, R);
  g.addColorStop(0, "#fff"); g.addColorStop(0.3, `rgb(${col.join(",")})`); g.addColorStop(1, `rgb(${col.map((v) => Math.round(v * 0.7)).join(",")})`);
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
  c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = Math.max(2, R * 0.08);         // 軟球的縫線，跟著轉
  c.beginPath(); c.ellipse(x, y, R * 0.92, R * 0.35, spin, 0, Math.PI * 2); c.stroke();
  c.restore();
}

// 閃過的聲音：「咻」（一小段雜音，頻率往上掃）
export function whooshSound(ac, dest) {
  if (!ac || ac.state !== "running") return;
  const t = ac.currentTime + 0.005, len = Math.round(ac.sampleRate * 0.4), nb = ac.createBuffer(1, len, ac.sampleRate), d = nb.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / len);
  const ns = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
  bp.type = "bandpass"; bp.Q.value = 2; bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(2500, t + 0.35);
  g.gain.value = 0.5;
  ns.buffer = nb; ns.connect(bp); bp.connect(g); g.connect(dest); ns.start(t);
}
