// cutout.js — 長輩畫面去背（第二版，2026-12-12；docs/長者體操_規劃.md）
//
// 第一版的問題（John 12-12）：邊緣毛毛的、一直閃、手腳被切掉、背景沒去乾淨。
// 原因：人形是姿勢模型「順便」算的、只有 320 點寬，每一格各算各的，沒有修邊。
// 第二版分成幾步，每一步都能開關（網址加 ?seg=名稱 可以在手機上直接比較，見 PRESETS）：
//   src      人形從哪裡來：pose＝第一版（姿勢模型順便算的）；selfie＝專門去背的模型（Google 視訊會議換背景那一套，0.25MB）；
//            multi＝多類別去背模型（頭髮、皮膚、衣服分開認，16MB）
//   roi      先用姿勢模型找到人，把人那一塊從鏡頭原圖裁下來再去背：人站得遠、在畫面裡小也看得清楚
//   temporal 前後格接起來：沒在動的地方多平均幾格（不閃），有在動的地方直接用新的一格（不拖影）
//   guide    用骨架圈範圍：離身體太遠的「人形」當背景丟掉（沙發、櫃子、後面走過的人）
//   fill     手掌、腳掌附近被漏掉時用骨架補回來；"limbs"＝連手臂、腿的中心線也補（抬腿、揮手時最容易被切掉）
//   refine   彩色修邊（guided filter）：邊緣貼齊畫面上真正的邊（頭髮、手指、衣服）
//   bg       cut＝去背；blur＝背景模糊（像視訊會議：房間還在但糊掉，邊緣小瑕疵比較看不出來）
// 全部在 WebGL2（手機的顯示晶片）上算；影像不錄、不上傳。
import { ImageSegmenter } from "./vendor/tasks-vision-1.3.0/vision_bundle.mjs";

// 網址 ?seg=名稱 可以切換（測試、比較用）；label 是除錯畫面上顯示的名字；pose＝姿勢模型用哪一個（lite 5.8MB／full 9.4MB）
// 12-12 晚上用 14 段合成測試片（店長綠幕片貼到 12 種居家背景，含背光、深藍沙發、昏暗）逐格和標準答案比：
//   全解析度和標準答案比，第一版 → full：邊緣誤差 0.111→0.075（−32%）、閃爍 2.34→1.54（−34%）、人形吻合 0.960→0.967；
//   big（大一號姿勢模型）手腳細部漏掉再少一些（6.9%→5.8%，用 r3／0.0005 量的）。測試工具在工作階段暫存區，沒進官網。
//   專門去背模型（selfie、多類別、DeepLab）每一段都比姿勢模型差，只留 selfie 給實機比較用。
export const PRESETS = {
  full:   { label: "新版：平滑＋骨架範圍＋彩色修邊", pose: "lite", src: "pose", temporal: true, guide: true, refine: true },
  big:    { label: "新版＋大一號姿勢模型（多下載 4MB）", pose: "full", src: "pose", temporal: true, guide: true, refine: true },
  blur:   { label: "新版＋背景模糊", pose: "lite", src: "pose", temporal: true, guide: true, refine: true, bg: "blur" },
  smooth: { label: "只加前後格平滑和柔邊", pose: "lite", src: "pose", temporal: true, guide: false, refine: false },
  selfie: { label: "專門去背模型（裁切）", pose: "lite", src: "selfie", roi: true, temporal: true, guide: true, refine: true },
  v1:     { label: "第一版", pose: "lite", src: "pose", roi: false, temporal: false, guide: false, fill: false, refine: false, lo: 0, hi: 1 },
};
export const SEG_DEFAULT = "full";

const MODELS = { selfie: "models/selfie_segmenter.tflite", multi: "models/selfie_multiclass_256x256.tflite",
  deeplab: "models/deeplab_v3.tflite", land: "models/selfie_segmenter_landscape.tflite" };

const DEFAULTS = { src: "selfie", roi: true, temporal: true, guide: true, fill: false, refine: true,
  work: 640,          // 中間計算的解析度（長邊）
  kmin: 0.4,          // 沒在動的地方：新的一格佔 40%
  mo0: 0.03, mo1: 0.12, // 畫面亮度變化多少算「在動」
  m0: 0.22, m1: 0.45, // 離骨架（軀幹長的倍數）多遠開始淡掉、多遠完全丟掉
  r: 3, eps: 0.001,   // 修邊：視窗半徑（中間解析度的點）、平滑程度（12-12 實測：r6／0.004 會吃掉細的手臂；0.0005 暗處邊緣有鋸齒）
  lo: 0.2, hi: 0.8,   // 最後的邊緣：低於 lo 透明、高於 hi 不透明，中間柔和過渡（0.2～0.8 閃爍最少）
  fillw: 0.85,
  bg: "cut" };        // cut＝去背（透明）；blur＝背景模糊

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const FS_ACC = `#version 300 es
precision highp float;
uniform sampler2D uCam, uMask, uPrev;
uniform vec2 uSize; uniform vec4 uRoi;
uniform float uHasPrev, uKmin, uMo0, uMo1, uGuide, uFill, uM0, uM1, uFillW, uFlipMask;
uniform int uN; uniform vec4 uSeg[32]; uniform vec2 uRad[32];
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 m = (uv - uRoi.xy) / uRoi.zw;
  float raw = 0.;
  if (m.x >= 0. && m.y >= 0. && m.x <= 1. && m.y <= 1.) raw = texture(uMask, m).r;
  if (uGuide > .5 && uN > 0) {
    vec2 p = gl_FragCoord.xy;
    float dmin = 1e9, dfill = 1e9;
    for (int i = 0; i < 32; i++) {
      if (i >= uN) break;
      vec2 a = uSeg[i].xy, ba = uSeg[i].zw - a, pa = p - a;
      float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-3), 0., 1.);
      float d = length(pa - ba * h);
      dmin = min(dmin, d - uRad[i].x);
      if (uRad[i].y > 0.) dfill = min(dfill, d - uRad[i].y);
    }
    raw *= 1. - smoothstep(uM0, uM1, dmin);
    if (uFill > .5) raw = max(raw, uFillW * (1. - smoothstep(-1.5, 1.5, dfill)));
  }
  vec3 c = texture(uCam, uv).rgb;
  float g = dot(c, vec3(.299, .587, .114));
  float a = raw;
  if (uHasPrev > .5) {
    vec4 pr = texture(uPrev, uv);
    float k = mix(uKmin, 1., smoothstep(uMo0, uMo1, abs(g - pr.g)));
    a = mix(pr.r, raw, k);
  }
  o = vec4(a, g, 0., 1.);
}`;

const FS_GF1 = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; uniform int uR;
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize, st = vec2(1. / uSize.x, 0.);
  vec4 s = vec4(0.);
  for (int i = -16; i <= 16; i++) {
    if (i < -uR || i > uR) continue;
    vec2 t = texture(uTex, uv + st * float(i)).rg;   // r＝人形 p，g＝亮度 I
    s += vec4(t.g, t.r, t.g * t.r, t.g * t.g);
  }
  o = s / float(2 * uR + 1);
}`;

const FS_GF2 = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; uniform int uR; uniform float uEps;
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize, st = vec2(0., 1. / uSize.y);
  vec4 s = vec4(0.);
  for (int i = -16; i <= 16; i++) {
    if (i < -uR || i > uR) continue;
    s += texture(uTex, uv + st * float(i));
  }
  s /= float(2 * uR + 1);                      // 平均：I、p、Ip、II
  float A = (s.z - s.x * s.y) / (s.w - s.x * s.x + uEps);
  o = vec4(A, s.y - A * s.x, 0., 1.);
}`;

const FS_BOX = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize, uDir; uniform int uR;
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize, st = uDir / uSize;
  vec4 s = vec4(0.);
  for (int i = -16; i <= 16; i++) {
    if (i < -uR || i > uR) continue;
    s += texture(uTex, uv + st * float(i));
  }
  o = s / float(2 * uR + 1);
}`;

const FS_OUT = `#version 300 es
precision highp float;
uniform sampler2D uCam, uAcc, uAB;
uniform vec2 uOut; uniform float uRefine, uLo, uHi, uFlip, uBlur;
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy / uOut;
  if (uFlip > .5) uv.y = 1. - uv.y;
  vec3 c = texture(uCam, uv).rgb;
  float q = uRefine > .5 ? dot(texture(uAB, uv).rg, vec2(dot(c, vec3(.299, .587, .114)), 1.)) : texture(uAcc, uv).r;
  float a = uHi > uLo ? smoothstep(uLo, uHi, q) : clamp(q, 0., 1.);
  if (uBlur > 0.) {                            // 背景模糊（像視訊會議）：人清楚、房間糊掉變淡
    vec3 b = mix(textureLod(uCam, uv, uBlur).rgb, vec3(.945, .914, .859), .25);
    o = vec4(mix(b, c, a), 1.);
  } else o = vec4(c * a, a);
}`;

// 骨架膠囊：[點 A, 點 B, 半徑（軀幹長的倍數）, 補洞半徑, 四肢中心線半徑]；"ms"＝兩肩中點、"mh"＝兩髖中點、"me"＝兩耳中點、"top"＝頭頂
const CAPS = [
  ["me", "top", 0.30, 0], ["ms", "me", 0.16, 0], [11, 12, 0.15, 0], [23, 24, 0.18, 0], [11, 23, 0.18, 0], [12, 24, 0.18, 0],
  ["ms", "mh", 0.32, 0],
  [11, 13, 0.12, 0, 0.05], [13, 15, 0.11, 0, 0.045], [12, 14, 0.12, 0, 0.05], [14, 16, 0.11, 0, 0.045],
  [15, "lh", 0.10, 0.07], [16, "rh", 0.10, 0.07], [15, 21, 0.08, 0.05], [16, 22, 0.08, 0.05],
  [23, 25, 0.16, 0, 0.07], [25, 27, 0.15, 0, 0.06], [24, 26, 0.16, 0, 0.07], [26, 28, 0.15, 0, 0.06],
  [27, 29, 0.09, 0.06], [27, 31, 0.09, 0.06], [29, 31, 0.08, 0.05], [28, 30, 0.09, 0.06], [28, 32, 0.09, 0.06], [30, 32, 0.08, 0.05],
];

export class Cutout {
  constructor(opt = {}) {
    this.o = { ...DEFAULTS, ...opt };
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.canvas.height = 1;
    const gl = this.canvas.getContext("webgl2", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false,
      alpha: true, depth: false, stencil: false });
    if (!gl) throw new Error("沒有 WebGL2");
    this.gl = gl;
    this.half = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    if (!this.half) this.o.refine = false;
    this.seg = null; this.segBad = 0; this.segCpu = false;
    this.inC = document.createElement("canvas");
    this.inX = this.inC.getContext("2d");
    this.roiS = null; this.hasPrev = false; this.ready = false; this.u8 = null;
    this.W = 0; this.H = 0; this.AW = 0; this.AH = 0; this.ms = 0; this.ver = 0; this.rver = -1;
    this._init();
  }

  get needsPoseMask() { return this.o.src === "pose"; }
  get lost() { return this.gl.isContextLost(); }      // iPhone 切到背景久了會收回 WebGL

  async load(fileset, delegate) {
    if (this.o.src === "pose" || this.seg) return;
    const path = new URL(MODELS[this.o.src], location.href).href;
    const mk = (d) => ImageSegmenter.createFromOptions(fileset, { baseOptions: { modelAssetPath: path, delegate: d },
      runningMode: "VIDEO", outputCategoryMask: false, outputConfidenceMasks: true });
    try { this.seg = await mk(delegate); this.segCpu = delegate === "CPU"; }
    catch (e) { console.warn("去背模型 GPU 不能用，改用 CPU", e); this.seg = await mk("CPU"); this.segCpu = true; }
    this._mk = mk;
  }

  reset() { this.hasPrev = false; this.roiS = null; this.ready = false; }

  close() {
    try { if (this.seg) this.seg.close(); } catch (e) { /* 不影響 */ }
    this.seg = null;
    const lose = this.gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
  }

  // ── 每次辨識完呼叫：src＝鏡頭這一格（video／canvas／ImageBitmap），w×h＝它的大小；lm＝姿勢點（0～1）或 null；
  //    poseMask＝姿勢模型的人形（src＝pose 時用）。回傳 true＝這一格有新的去背結果。
  update(src, w, h, ts, lm, poseMask) {
    const t0 = performance.now();
    const gl = this.gl, o = this.o;
    if (!w || !h || gl.isContextLost()) return false;
    if (w !== this.W || h !== this.H) this._size(w, h);
    // 1. 人形
    let roi = [0, 0, 1, 1], got = false;
    if (o.src === "pose") {
      if (!poseMask) return false;
      got = this._mask(poseMask.getAsFloat32Array(), poseMask.width, poseMask.height, 1, 0);
    } else if (this.seg) {
      const box = o.roi && lm ? this._roi(lm) : null;
      const S = 256;
      if (box) {
        this.inC.width = S; this.inC.height = S;
        this._crop(src, box);
        roi = [box.x / w, box.y / h, box.s / w, box.s / h];
      } else {
        const k = S / Math.max(w, h);
        this.inC.width = Math.round(w * k); this.inC.height = Math.round(h * k);
        this.inX.drawImage(src, 0, 0, this.inC.width, this.inC.height);
      }
      this.seg.segmentForVideo(this.inC, ts, (r) => {
        const ms = r.confidenceMasks || [];
        if (!ms.length) return;
        const n = ms.length;
        // selfie：1 張（人）或 2 張（背景、人）；multi：6 張，第 0 張是背景；deeplab：21 類，第 15 類是人
        if (n === 6) got = this._mask(ms[0].getAsFloat32Array(), ms[0].width, ms[0].height, -1, 1);
        else if (n >= 21) got = this._mask(ms[15].getAsFloat32Array(), ms[15].width, ms[15].height, 1, 0);
        else { const m = ms[n === 2 ? 1 : 0]; got = this._mask(m.getAsFloat32Array(), m.width, m.height, 1, 0); }
      });
      if (got && lm && this.maxv < 0.05 && !this.segCpu && ++this.segBad > 8) this._segToCpu();   // 有人卻全空：GPU 讀不回
      if (!got) return false;
    } else return false;
    // 2. 骨架
    const caps = (o.guide || o.fill) && lm ? this._caps(lm) : null;
    // 3. 鏡頭畫面
    gl.bindTexture(gl.TEXTURE_2D, this.tCam);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    // 4. 平滑＋骨架範圍
    const [cur, prev] = this.flip ? [this.acc[1], this.acc[0]] : [this.acc[0], this.acc[1]];
    this._pass(this.pAcc, cur, this.AW, this.AH, (P) => {
      this._tex(P, "uCam", this.tCam, 0); this._tex(P, "uMask", this.tMask, 1); this._tex(P, "uPrev", prev.t, 2);
      gl.uniform2f(P.u.uSize, this.AW, this.AH); gl.uniform4f(P.u.uRoi, ...roi);
      gl.uniform1f(P.u.uHasPrev, o.temporal && this.hasPrev ? 1 : 0); gl.uniform1f(P.u.uKmin, o.kmin);
      gl.uniform1f(P.u.uMo0, o.mo0); gl.uniform1f(P.u.uMo1, o.mo1);
      gl.uniform1f(P.u.uGuide, o.guide && caps ? 1 : 0); gl.uniform1f(P.u.uFill, o.fill && caps ? 1 : 0);
      gl.uniform1f(P.u.uM0, o.m0 * (caps ? caps.T : 0)); gl.uniform1f(P.u.uM1, o.m1 * (caps ? caps.T : 0)); gl.uniform1f(P.u.uFillW, o.fillw);
      gl.uniform1i(P.u.uN, caps ? caps.n : 0);
      if (caps) { gl.uniform4fv(P.u["uSeg[0]"], caps.seg); gl.uniform2fv(P.u["uRad[0]"], caps.rad); }
    });
    this.flip = !this.flip; this.hasPrev = true; this.cur = cur;
    // 5. 修邊
    if (o.refine) {
      this._pass(this.pGf1, this.gf[0], this.AW, this.AH, (P) => {
        this._tex(P, "uTex", cur.t, 0); gl.uniform2f(P.u.uSize, this.AW, this.AH); gl.uniform1i(P.u.uR, o.r); });
      this._pass(this.pGf2, this.gf[1], this.AW, this.AH, (P) => {
        this._tex(P, "uTex", this.gf[0].t, 0); gl.uniform2f(P.u.uSize, this.AW, this.AH); gl.uniform1i(P.u.uR, o.r);
        gl.uniform1f(P.u.uEps, o.eps); });
      for (const [inp, out, d] of [[this.gf[1], this.gf[0], [1, 0]], [this.gf[0], this.gf[2], [0, 1]]]) {
        this._pass(this.pBox, out, this.AW, this.AH, (P) => {
          this._tex(P, "uTex", inp.t, 0); gl.uniform2f(P.u.uSize, this.AW, this.AH); gl.uniform2f(P.u.uDir, ...d);
          gl.uniform1i(P.u.uR, o.r); });
      }
    }
    this.ready = true; this.ver++;
    this.ms = performance.now() - t0;
    return true;
  }

  // 把最新的去背結果畫到 this.canvas（w×h，預乘 alpha）；之後用 drawImage 貼上去
  render(w, h) {
    if (!this.ready) return false;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; this.rver = -1; }
    if (this.rver !== this.ver) { this._out(null, w, h, 1); this.rver = this.ver; }   // 沒有新的一格就不重畫
    return true;
  }

  // 測試用：讀回 w×h 的 alpha（由上到下）
  readAlpha(w, h) {
    const gl = this.gl;
    this.alphaOnly = true;
    if (!this.rb || this.rb.w !== w || this.rb.h !== h) this.rb = this._fbo(w, h, false);
    this._out(this.rb, w, h, 0);
    const px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rb.f);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.alphaOnly = false;
    return px;
  }

  // ── 內部 ─────────────────────────────────────────────
  _init() {
    const gl = this.gl;
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const prog = (fs) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(t);
        gl.shaderSource(sh, s); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error("shader: " + gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      }
      gl.bindAttribLocation(p, 0, "p");
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("link: " + gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
        const nm = gl.getActiveUniform(p, i).name;
        u[nm] = gl.getUniformLocation(p, nm);
      }
      return { p, u };
    };
    this.pAcc = prog(FS_ACC); this.pGf1 = prog(FS_GF1); this.pGf2 = prog(FS_GF2); this.pBox = prog(FS_BOX); this.pOut = prog(FS_OUT);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.tCam = this._t(gl.LINEAR_MIPMAP_LINEAR);
    this.tMask = this._t(gl.LINEAR);
  }

  _t(minf) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minf);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  _fbo(w, h, half) {
    const gl = this.gl, t = this._t(gl.LINEAR);
    if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (half) { this.o.refine = false; this.half = false; return this._fbo(w, h, false); }
      throw new Error("framebuffer");
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { t, f, w, h };
  }

  _size(w, h) {
    this.W = w; this.H = h;
    const k = this.o.work / Math.max(w, h);
    this.AW = Math.round(w * k); this.AH = Math.round(h * k);
    this.acc = [this._fbo(this.AW, this.AH, false), this._fbo(this.AW, this.AH, false)];
    this.gf = this.o.refine ? [0, 1, 2].map(() => this._fbo(this.AW, this.AH, true)) : [];
    this.hasPrev = false; this.roiS = null;
  }

  _tex(P, name, t, unit) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(P.u[name], unit);
  }

  _pass(P, out, w, h, set) {
    const gl = this.gl;
    gl.useProgram(P.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.f : null);
    gl.viewport(0, 0, w, h);
    set(P);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _out(fb, w, h, flip) {
    const gl = this.gl, o = this.o, P = this.pOut;
    this._pass(P, fb, w, h, () => {
      this._tex(P, "uCam", this.tCam, 0); this._tex(P, "uAcc", this.cur.t, 1);
      this._tex(P, "uAB", o.refine ? this.gf[2].t : this.cur.t, 2);
      gl.uniform2f(P.u.uOut, w, h); gl.uniform1f(P.u.uRefine, o.refine ? 1 : 0);
      gl.uniform1f(P.u.uLo, o.lo); gl.uniform1f(P.u.uHi, o.hi); gl.uniform1f(P.u.uFlip, flip);
      gl.uniform1f(P.u.uBlur, o.bg === "blur" && !this.alphaOnly ? Math.log2(Math.max(this.W, this.H) / 48) : 0);
    });
  }

  _mask(f, mw, mh, sign, off) {        // 0～1 的人形 → R8 貼圖（sign −1：用「1－背景」）
    if (!this.u8 || this.u8.length !== f.length) this.u8 = new Uint8Array(f.length);
    const u = this.u8;
    let mx = 0;
    for (let i = 0; i < f.length; i++) {
      const v = off + sign * f[i];
      u[i] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255 + 0.5;
      if (v > mx) mx = v;
    }
    this.maxv = mx;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tMask);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, mw, mh, 0, gl.RED, gl.UNSIGNED_BYTE, u);
    return true;
  }

  _segToCpu() {
    if (this.switching) return;
    this.switching = true;
    const old = this.seg;
    this.seg = null;
    setTimeout(async () => {
      try { old.close(); } catch (e) { /* 不影響 */ }
      try { this.seg = await this._mk("CPU"); this.segCpu = true; } catch (e) { console.warn("去背模型 CPU 也不能用", e); }
      this.switching = false;
    }, 0);
  }

  _pts(lm, W, H) {                       // 姿勢點 → 像素；加上幾個中點
    const P = (i) => [lm[i].x * W, lm[i].y * H, lm[i].visibility ?? 1];
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.min(a[2], b[2])];
    const pt = {};
    for (let i = 0; i < 33; i++) pt[i] = P(i);
    pt.ms = mid(pt[11], pt[12]); pt.mh = mid(pt[23], pt[24]); pt.me = mid(pt[7], pt[8]);
    pt.lh = mid(pt[17], pt[19]); pt.rh = mid(pt[18], pt[20]);
    const T = Math.max(Math.hypot(pt.ms[0] - pt.mh[0], pt.ms[1] - pt.mh[1]), 1.2 * Math.hypot(pt[11][0] - pt[12][0], pt[11][1] - pt[12][1]), 4);
    const up = [pt.ms[0] - pt.mh[0], pt.ms[1] - pt.mh[1]], ul = Math.hypot(...up) || 1;
    pt.top = [pt.me[0] + up[0] / ul * 0.3 * T, pt.me[1] + up[1] / ul * 0.3 * T, pt.me[2]];
    return { pt, T };
  }

  _caps(lm) {
    const { pt, T } = this._pts(lm, this.AW, this.AH);
    const seg = new Float32Array(32 * 4), rad = new Float32Array(32 * 2);
    let n = 0;
    const inside = (p) => p[0] > -0.3 * this.AW && p[0] < 1.3 * this.AW && p[1] > -0.3 * this.AH && p[1] < 1.3 * this.AH;
    const limbs = this.o.fill === "limbs";
    for (const [a, b, r, f, core = 0] of CAPS) {
      const A = pt[a], B = pt[b];
      if (!inside(A) || !inside(B)) continue;
      // 貼圖的 y 和 gl_FragCoord 一樣由上往下數（見 FS_ACC：uv＝gl_FragCoord／大小，第 0 列＝畫面最上面）
      seg.set([A[0], A[1], B[0], B[1]], n * 4);
      const fr = f > 0 ? f : limbs ? core : 0;
      rad.set([r * T, fr > 0 && Math.min(A[2], B[2]) > 0.6 ? fr * T : 0], n * 2);
      n++;
    }
    return { seg, rad, n, T };
  }

  _roi(lm) {                             // 人在鏡頭原圖的範圍（正方形，前後格平滑）
    const { pt, T } = this._pts(lm, this.W, this.H);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < 33; i++) {
      const [x, y] = pt[i];
      if (x < -0.3 * this.W || x > 1.3 * this.W || y < -0.3 * this.H || y > 1.3 * this.H) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    y0 = Math.min(y0, pt.top[1]);
    x0 -= 0.4 * T; x1 += 0.4 * T; y0 -= 0.25 * T; y1 += 0.2 * T;
    const t = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s: Math.max(x1 - x0, y1 - y0) };
    const r = this.roiS;
    if (!r) this.roiS = t;
    else {
      r.cx += 0.5 * (t.cx - r.cx); r.cy += 0.5 * (t.cy - r.cy);
      r.s = Math.max(t.s, r.s + 0.3 * (t.s - r.s));          // 放大馬上放大，縮小慢慢縮
    }
    const s = this.roiS.s;
    return { x: this.roiS.cx - s / 2, y: this.roiS.cy - s / 2, s };
  }

  _crop(src, b) {                        // 原圖 (b.x, b.y, b.s, b.s) → 256×256；超出原圖的地方塗灰
    const S = this.inC.width, X = this.inX, k = S / b.s;
    X.fillStyle = "#808080";
    X.fillRect(0, 0, S, S);
    const sx = Math.max(0, b.x), sy = Math.max(0, b.y);
    const ex = Math.min(this.W, b.x + b.s), ey = Math.min(this.H, b.y + b.s);
    if (ex <= sx || ey <= sy) return;
    X.imageSmoothingQuality = "high";
    X.drawImage(src, sx, sy, ex - sx, ey - sy, (sx - b.x) * k, (sy - b.y) * k, (ex - sx) * k, (ey - sy) * k);
  }
}
