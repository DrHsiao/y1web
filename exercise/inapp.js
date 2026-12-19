// 12-18：從 LINE、Facebook、Instagram、Messenger、Threads 的聊天或貼文點開時，App 內建的瀏覽器不讓網頁用鏡頭。
//   LINE：網址加 openExternalBrowser=1，LINE 會自己改用手機的瀏覽器打開（LINE 官方提供的參數）→ 一打開就自動換。
//   Facebook 一家（FB、IG、Messenger、Threads）：沒有官方的方法。
//     Android：intent:// 網址叫 Chrome 打開（要按一下）；iPhone：教他按右上角「⋯」→「在外部瀏覽器中開啟」，或試 x-safari-https://。
//   鏡頭打不開時，exercise.js／street.js 會呼叫 window.inApp.show() 再提醒一次。
(function () {
  const ua = navigator.userAgent || "";
  const app = /\bLine\/\d/i.test(ua) ? "line"
    : /Instagram/i.test(ua) ? "ig"
    : /Barcelona/i.test(ua) ? "threads"
    : /Messenger|Orca-Android/i.test(ua) ? "messenger"
    : /FBAN|FBAV|FB_IAB|FB4A|FBIOS/i.test(ua) ? "fb" : null;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const NAME = { line: "LINE", ig: "Instagram", threads: "Threads", messenger: "Messenger", fb: "Facebook" };
  const url = new URL(location.href);
  const KEY = "openExternalBrowser";

  if (!app) {                                            // 已經在一般瀏覽器：把 LINE 用的參數拿掉，網址比較乾淨
    if (url.searchParams.has(KEY)) { url.searchParams.delete(KEY); history.replaceState(null, "", url.href); }
    window.inApp = { app: null, show() {} };
    return;
  }

  const css = document.createElement("link");             // 網站的 CSP 只准同網域的樣式檔
  css.rel = "stylesheet"; css.href = new URL("inapp.css?v=20261218a", document.currentScript ? document.currentScript.src : location.href).href;
  document.head.append(css);

  const lineUrl = (() => { const u = new URL(url.href); u.searchParams.set(KEY, "1"); return u.href; })();
  const triedLine = app === "line" && url.searchParams.has(KEY);
  if (app === "line" && !triedLine) { location.replace(lineUrl); }   // LINE 會接手、改用手機瀏覽器開

  const clean = (() => { const u = new URL(url.href); u.searchParams.delete(KEY); return u.href; })();
  const noScheme = clean.replace(/^https?:\/\//, "");
  const chromeIntent = `intent://${noScheme}#Intent;scheme=https;package=com.android.chrome;end`;

  function steps() {
    if (app === "line") return ios
      ? ["點畫面右下角的「分享」或右上角的「⋯」", "選「用 Safari 開啟」或「以預設瀏覽器開啟」"]
      : ["點畫面右上角的「⋮」", "選「以其他應用程式開啟」或「以預設瀏覽器開啟」"];
    return ios
      ? ["點畫面右上角的「⋯」", "選「在外部瀏覽器中開啟」（或「以 Safari 開啟」）"]
      : ["點畫面右上角的「⋮」", "選「在外部瀏覽器中開啟」（或「以 Chrome 開啟」）"];
  }

  let box = null;
  function show(reason) {
    if (box) { box.hidden = false; return; }
    box = document.createElement("div");
    box.id = "inapp";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const s = steps();
    const top = !(app === "line" && ios);                 // 選單在右上角時，畫一個箭頭指過去
    box.innerHTML = `${top ? '<div class="arrow" aria-hidden="true">↗</div>' : ""}<div class="card">
<h2>請用手機的瀏覽器打開</h2>
<p>${reason ? "鏡頭打不開。" : ""}在 ${NAME[app]} 裡面打開的網頁不能用鏡頭，請改用 ${ios ? "Safari" : "Chrome"} 打開這一頁。</p>
<div class="btns"></div>
<p><b>${app === "line" && triedLine ? "沒有自動換過去的話" : "或是自己換"}：</b></p>
<ol>${s.map((t) => `<li>${t}</li>`).join("")}</ol>
<button type="button" class="alt" data-copy>複製網址（到 ${ios ? "Safari" : "Chrome"} 貼上）</button>
<p class="ok" aria-live="polite"></p>
<button type="button" class="skip">先在這裡試試看</button></div>`;
    const btns = box.querySelector(".btns");
    const link = (href, text, cls) => { const a = document.createElement("a"); a.href = href; a.textContent = text; a.className = cls; btns.append(a); };
    if (app === "line") link(lineUrl, `用 ${ios ? "Safari" : "瀏覽器"} 打開`, "go");
    else if (!ios) link(chromeIntent, "用 Chrome 打開", "go");
    else link(`x-safari-${clean}`, "試試直接用 Safari 打開", "go");
    box.querySelector("[data-copy]").addEventListener("click", async () => {
      const ok = box.querySelector(".ok");
      try { await navigator.clipboard.writeText(clean); ok.textContent = "已複製。打開瀏覽器，在網址列貼上就可以。"; }
      catch (e) {
        const t = document.createElement("textarea"); t.value = clean; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;left:-9999px";
        document.body.append(t); t.select(); t.setSelectionRange(0, clean.length);
        let done = false; try { done = document.execCommand("copy"); } catch (e2) { done = false; }
        t.remove();
        ok.textContent = done ? "已複製。打開瀏覽器，在網址列貼上就可以。" : `請記下網址：${clean}`;
      }
    });
    box.querySelector(".skip").addEventListener("click", () => { box.hidden = true; });
    document.body.append(box);
  }

  window.inApp = { app, show };
  const ready = () => {
    if (app === "line" && !triedLine) setTimeout(() => show(), 1500);   // LINE 沒接手（舊版）才會看到
    else show();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready); else ready();
})();
