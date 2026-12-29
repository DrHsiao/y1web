#!/usr/bin/env python3
"""
it_banners.py — 產生「軟體開發」頁（/it-service，12-11 由「資訊服務」改名）每個項目的橫幅（John 2026-12-09：「每個項目都生成橫幅，用科技感的介面和專業的手法呈現」）。

畫面全部用 HTML／SVG 自己畫，再用無頭 Chromium 截圖轉 WebP：中文字不會寫錯、沒有客戶資料和客戶畫面、沒有素材授權問題。
介面內容都是虛構的，圖上有「示意畫面」。每張兩個尺寸：電腦 1200×540、手機 720×520（都存 2 倍）。
重做：venv/bin/python scripts/it_banners.py [代碼…]   → static/img/it/<代碼>.webp、<代碼>-m.webp（做完要重啟 y1web）
"""
from __future__ import annotations

import math
import random
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "static" / "img" / "it"
CHROME = next(iter(sorted(Path("/root/.cache/ms-playwright").glob("chromium_headless_shell-*/*/chrome-headless-shell"))), "chromium")
SIZES = {"": (1200, 540), "-m": (720, 520)}

BASE = """
*{box-sizing:border-box;margin:0;padding:0}
:root{--c:#59c8ff;--c2:#2b7fd6;--gold:#f4c14a;--ok:#43d9a0;--ink:#eef6ff;--mut:#9db6d3;--ln:rgba(140,200,255,.2);--b0:#050d1c;--b1:#0b2446;--b2:#12407a}
body.gov{--c:#63dcd8;--c2:#2593a0;--b0:#04111a;--b1:#08303e;--b2:#0d5260;--ln:rgba(140,235,235,.2)}
html,body{overflow:hidden}
body{position:relative;background:var(--b0);color:var(--ink);font:400 15px/1.5 "Noto Sans CJK TC",sans-serif}
.mono{font-family:"DejaVu Sans Mono","Noto Sans Mono CJK TC",monospace}
.bg,.bg i{position:absolute;inset:0}
.bg .glow{background:radial-gradient(620px 420px at var(--gx) 42%,var(--b2),transparent 72%),radial-gradient(900px 600px at var(--gx) 60%,var(--b1),transparent 75%)}
.bg .floor{inset:auto -40% -6% -40%;height:56%;background-image:linear-gradient(var(--ln) 1px,transparent 1px),linear-gradient(90deg,var(--ln) 1px,transparent 1px);background-size:54px 54px;
 transform:perspective(520px) rotateX(64deg);transform-origin:50% 100%;-webkit-mask-image:linear-gradient(transparent 5%,#000 75%);opacity:.75}
.bg .dots{background-image:radial-gradient(rgba(170,215,255,.32) 1px,transparent 1.4px);background-size:26px 26px;-webkit-mask-image:radial-gradient(420px 300px at var(--gx) 30%,#000,transparent);opacity:.5}
.stage{position:absolute;width:680px;height:500px;top:20px;left:var(--sx)}
.abs{position:absolute}
.win{position:absolute;border-radius:14px;border:1px solid rgba(150,210,255,.34);background:linear-gradient(155deg,rgba(28,62,108,.96),rgba(9,24,48,.97) 70%);
 box-shadow:0 44px 70px -18px rgba(0,0,0,.75),0 0 60px -12px var(--c2),inset 0 1px 0 rgba(255,255,255,.28);overflow:hidden}
.gov .win{background:linear-gradient(155deg,rgba(18,78,92,.96),rgba(6,28,38,.97) 70%)}
.bar{height:34px;display:flex;align-items:center;gap:7px;padding:0 14px;border-bottom:1px solid var(--ln);color:var(--mut);font-size:13px;background:rgba(255,255,255,.03)}
.bar b{width:9px;height:9px;border-radius:50%;background:rgba(170,210,250,.35)} .bar span{margin-left:8px}
.pill{display:inline-flex;align-items:center;gap:6px;padding:3px 12px;border-radius:99px;font-size:13px;font-weight:700;white-space:nowrap}
.p-ok{background:rgba(67,217,160,.16);color:#8df0c9}.p-go{background:var(--gold);color:#1c1503}.p-w{background:rgba(244,193,74,.18);color:#ffdc8a;border:1px solid rgba(244,193,74,.6)}
.p-c{background:rgba(89,200,255,.16);color:#bfe9ff}
.mut{color:var(--mut)} .sm{font-size:13px}
.note{position:absolute;right:16px;bottom:10px;font-size:12px;color:rgba(200,220,240,.62);letter-spacing:.08em}
.flip .note{right:auto;left:16px} .m .note{right:14px;left:auto}
svg{position:absolute;overflow:visible}
"""


def squiggle(rnd, x, y, w, amp=5):
    """看不出內容的手寫筆跡。"""
    d, cx = f"M{x} {y}", x
    while cx < x + w:
        s = rnd.uniform(7, 13)
        d += f" q{s / 2:.1f} {rnd.uniform(-amp * 2, -amp):.1f} {s:.1f} {rnd.uniform(-2, 2):.1f} t{s * .5:.1f} {rnd.uniform(-1, 3):.1f}"
        cx += s * 1.5
    return f'<path d="{d}" fill="none" stroke="#23407a" stroke-width="2" stroke-linecap="round"/>'


def crm():
    r = random.Random(4)
    rows = ["姓名", "電話", "生日", "地址", "備註"]
    paper = "".join(f'<text x="24" y="{92 + i * 52}" font-size="15" fill="#56606e">{t}</text><path d="M70 {98 + i * 52}H236" stroke="#b9c0ca"/>'
                    + squiggle(r, 78, 92 + i * 52, 120 if i != 4 else 70) for i, t in enumerate(rows))
    boxes = "".join(f'<rect x="70" y="{70 + i * 52}" width="168" height="32" rx="4" fill="{"rgba(244,193,74,.2)" if i == 3 else "rgba(40,150,230,.10)"}" stroke="{"#d99a00" if i == 3 else "#2a9be6"}" stroke-width="1.6"/>' for i in range(4))
    field = lambda k, v, warn=False: (f'<div style="display:flex;align-items:center;gap:12px;height:46px;padding:0 14px;margin-bottom:9px;border-radius:8px;'
        f'background:{"rgba(244,193,74,.16)" if warn else "rgba(255,255,255,.05)"};border:1px solid {"rgba(244,193,74,.75)" if warn else "var(--ln)"}">'
        f'<span class="mut sm" style="width:34px">{k}</span><span style="flex:1;font-size:17px;font-weight:700">{v}</span>'
        f'<span class="pill {"p-w" if warn else "p-ok"}">{"請確認" if warn else "✓"}</span></div>')
    links = "".join(f'<path d="M232 {y1} C300 {y1},290 {y2},344 {y2}" fill="none" stroke="{c}" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/><circle cx="344" cy="{y2}" r="4" fill="{c}"/>'
                    for y1, y2, c in ((142, 122, "#59c8ff"), (190, 177, "#59c8ff"), (238, 232, "#59c8ff"), (288, 287, "#f4c14a")))
    return f"""
<div class="abs" style="left:6px;top:46px;width:262px;height:356px;border-radius:5px;background:linear-gradient(170deg,#fdfdfb,#dfe5ec);transform:perspective(1300px) rotateY(16deg) rotateZ(-3deg);box-shadow:0 40px 60px -14px rgba(0,0,0,.8)">
 <svg width="262" height="356" font-family="Noto Sans CJK TC"><text x="24" y="44" font-size="19" font-weight="700" fill="#2b3440">客戶資料表</text>{paper}{boxes}
 <defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#33b4ff" stop-opacity="0"/><stop offset="1" stop-color="#33b4ff" stop-opacity=".42"/></linearGradient></defs>
 <rect x="-12" y="186" width="286" height="76" fill="url(#s)"/><path d="M-16 262H278" stroke="#1ea7ff" stroke-width="3"/></svg></div>
<svg width="680" height="500">{links}</svg>
<div class="win" style="left:340px;top:30px;width:334px;height:330px"><div class="bar"><b></b><b></b><b></b><span>客戶建檔</span></div>
 <div style="padding:18px 16px">{field("姓名", "王小明")}{field("電話", "0900-000-000")}{field("生日", "民國 50 年 3 月 8 日")}{field("地址", "示範路 1？號", True)}
 <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:6px"><span class="pill p-go" style="padding:6px 22px;font-size:15px">存檔</span></div></div></div>
<div class="win" style="left:236px;top:382px;width:400px;height:88px;display:flex;align-items:center;gap:16px;padding:0 18px">
 <div style="width:54px;height:58px;border-radius:9px;background:#f3f7fc;color:#12305a;text-align:center;overflow:hidden"><div style="background:var(--gold);font-size:12px;font-weight:700;line-height:19px">12 月</div><div style="font-size:26px;font-weight:700;line-height:38px">16</div></div>
 <div style="flex:1"><div style="font-size:18px;font-weight:700">回訪電話：王小明</div><div class="mut sm">自動排進行事曆</div></div><span class="pill p-c">提醒已開</span></div>"""


def web():
    cells = "".join(f'<span class="mut sm" style="text-align:center">{d}</span>' for d in "日一二三四五六") + "<i></i><i></i>"
    for d in range(1, 32):
        sun, sel, opened = (d + 1) % 7 == 0, d == 16, 10 <= d <= 23
        st = ("background:var(--gold);color:#1c1503;font-weight:700;box-shadow:0 0 22px rgba(244,193,74,.6)" if sel else
              "background:rgba(89,200,255,.13);border:1px solid rgba(89,200,255,.35)" if opened and not sun else "color:rgba(157,182,211,.42)")
        cells += f'<span style="height:33px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:15px;{st}">{d}</span>'
    slots = "".join(f'<span style="flex:1;padding:7px 0;border-radius:7px;text-align:center;font-size:15px;{"background:var(--gold);color:#1c1503;font-weight:700" if t == "10:00" else "border:1px solid var(--ln);background:rgba(255,255,255,.04)"}">{t}</span>'
                    for t in ("09:00", "10:00", "11:00", "14:00"))
    return f"""
<div class="win" style="left:0;top:34px;width:520px;height:428px;transform:perspective(1500px) rotateY(13deg) rotateX(3deg)">
 <div class="bar"><b></b><b></b><b></b><span class="mono" style="flex:1;padding:3px 14px;border-radius:99px;background:rgba(0,0,0,.28)">https://www.example.com/booking</span></div>
 <div style="width:428px;padding:15px 0 0 20px"><div style="display:flex;justify-content:space-between;margin-bottom:8px"><b style="font-size:18px">選擇日期</b><span class="mut">2026 年 12 月</span></div>
 <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">{cells}</div>
 <div style="display:flex;gap:7px;margin-top:12px">{slots}</div><span class="pill p-go" style="display:flex;justify-content:center;padding:8px 0;margin-top:10px;border-radius:7px;font-size:16px">送出預約</span></div></div>
<div class="abs" style="left:444px;top:64px;width:214px;height:412px;border-radius:34px;padding:9px;background:linear-gradient(150deg,#5d7595,#111d31 40%,#34465f);box-shadow:0 50px 70px -16px rgba(0,0,0,.85),0 0 70px -14px #2b7fd6;transform:perspective(1500px) rotateY(-9deg)">
 <div style="position:relative;height:100%;border-radius:26px;background:linear-gradient(#17375f,#0c1c36);padding:40px 13px 0;overflow:hidden"><i class="abs" style="left:66px;top:10px;width:64px;height:15px;border-radius:9px;background:#050b16"></i>
 <div style="font-weight:700;font-size:16px;margin-bottom:14px;text-align:center">門市官方帳號</div>
 <div style="background:#f5f8fc;color:#16263d;border-radius:4px 16px 16px 16px;padding:13px 14px;font-size:15px"><b style="color:#0853a5">預約提醒</b><br>明天 <b>10:00</b> 到店<br>期待您的光臨</div>
 <div style="margin:20px 0 0 60px;background:#7fe0a5;color:#0e2c1c;border-radius:16px 4px 16px 16px;padding:9px 13px;font-size:15px">好，謝謝！</div></div></div>"""


def ai():
    r = random.Random(8)
    wave = "".join(f'<rect x="{i * 6.1:.1f}" y="{20 - h / 2:.1f}" width="3" height="{h:.1f}" rx="1.5" fill="{"#f4c14a" if i < 17 else "rgba(157,182,211,.5)"}"/>'
                   for i in range(38) for h in [6 + 28 * abs(math.sin(i * .42)) * r.uniform(.5, 1)])
    bub = lambda t, me=False: (f'<div style="display:flex;justify-content:{"flex-start" if me else "flex-end"};margin-bottom:13px"><span style="max-width:270px;padding:10px 15px;font-size:17px;'
                               + ('border-radius:4px 16px 16px 16px;background:rgba(255,255,255,.11)' if me else 'border-radius:16px 4px 16px 16px;background:linear-gradient(135deg,#2f8fe6,#1b62b8)') + f'">{t}</span></div>')
    return f"""
<svg width="680" height="500"><g fill="none" stroke="#59c8ff"><circle cx="208" cy="236" r="232" opacity=".16"/><circle cx="208" cy="236" r="272" opacity=".1" stroke-dasharray="3 9"/></g></svg>
<div class="win" style="left:10px;top:22px;width:390px;height:430px;transform:perspective(1500px) rotateY(9deg)">
 <div style="display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--ln);background:rgba(255,255,255,.04)">
 <div style="width:42px;height:42px;border-radius:13px;background:linear-gradient(135deg,#7fd6ff,#1d62bd);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:17px">AI</div>
 <div style="flex:1"><b style="font-size:18px">門市客服</b><div class="sm" style="color:#8df0c9">● 自動回覆中</div></div><span class="mono" style="font-size:22px;color:#bfe9ff">21:47</span></div>
 <div style="padding:18px">{bub("請問明天有開嗎？", True)}{bub("有的，明天 09:00 到 18:00 營業，需要幫您預約嗎？")}{bub("可以算便宜一點嗎？", True)}
 <div style="display:flex;align-items:center;gap:12px;padding:12px 15px;border-radius:11px;background:rgba(244,193,74,.14);border:1px solid rgba(244,193,74,.65)"><svg style="position:static" width="26" height="26" fill="none" stroke="#f4c14a" stroke-width="2.2"><circle cx="13" cy="9" r="5"/><path d="M4 24c0-10 18-10 18 0"/></svg>
 <div><b style="font-size:16px;color:#ffe2a0">議價問題，轉給專人處理</b><div class="mut sm">AI 不回答這一類</div></div></div></div></div>
<div class="win" style="left:420px;top:62px;width:250px;height:290px;transform:perspective(1300px) rotateY(-11deg)"><div class="bar"><span style="margin:0">貼文草稿</span></div>
 <svg style="position:static;display:block" width="250" height="122" viewBox="0 0 250 122" preserveAspectRatio="none"><defs><linearGradient id="k" x2="0" y2="1"><stop stop-color="#ffd98a"/><stop offset="1" stop-color="#f7a868"/></linearGradient></defs><rect width="250" height="122" fill="url(#k)"/><circle cx="182" cy="46" r="20" fill="#fff4d2"/><path d="M0 92Q60 44 124 84T250 70V122H0Z" fill="#4b8f8a"/><path d="M0 108Q80 74 150 102T250 96V122H0Z" fill="#285f6b"/><path d="M62 98V72l20-15 20 15v26z" fill="#fff0da"/><path d="M57 75l25-20 25 20" fill="none" stroke="#b4513c" stroke-width="5"/><rect x="76" y="80" width="12" height="18" fill="#b4513c"/></svg>
 <div style="padding:13px 16px"><b style="font-size:16px">天冷了，陪家人聊聊天</b><i style="display:block;height:7px;width:92%;border-radius:4px;background:rgba(157,182,211,.3);margin:10px 0 7px"></i><i style="display:block;height:7px;width:64%;border-radius:4px;background:rgba(157,182,211,.3)"></i>
 <div style="display:flex;gap:8px;margin-top:15px"><span class="pill p-c" style="padding:5px 16px">修改</span><span class="pill p-go" style="padding:5px 20px">發佈</span></div></div></div>
<div class="win" style="left:352px;top:376px;width:312px;height:92px;padding:13px 18px"><div style="display:flex;justify-content:space-between"><b>短影音配音</b><span class="mono sm mut">0:24</span></div><svg style="position:static;margin-top:5px" width="240" height="40">{wave}</svg></div>"""


def aoi():
    r, pts = random.Random(21), []
    for _ in range(9000):
        x, y = r.uniform(40, 424), r.uniform(46, 420)
        if all((x - a) ** 2 + (y - b) ** 2 > 47 ** 2 for a, b, _ in pts):
            pts.append((x, y, r.uniform(0, 360)))
    pts.sort(key=lambda p: (int(p[1] // 64), p[0]))
    n, last = len(pts), len(pts) * 2 // 3
    g = badge = ""
    for i, (x, y, a) in enumerate(pts):
        fix = i == last
        g += (f'<g transform="translate({x:.0f} {y:.0f})"><g transform="rotate({a:.0f})"><path d="M5 -3.2H25M5 3.2H21" stroke="#d5dde6" stroke-width="1.7"/><path d="M6 -8H-6a8 8 0 0 0 0 16H6z" fill="url(#led)"/><rect x="4" y="-9" width="3.6" height="18" rx="1" fill="#c98a12"/><ellipse cx="-5" cy="-3" rx="5" ry="1.9" fill="#fff" opacity=".75"/></g>'
              + (f'<rect x="-25" y="-25" width="50" height="50" rx="4" fill="rgba(244,193,74,.16)" stroke="#f4c14a" stroke-width="2.4"/>' if fix else '<circle r="18.5" fill="none" stroke="#59c8ff" stroke-width="1.3" opacity=".85"/>')
              + "</g>")
        badge += (f'<g transform="translate({x + 13:.0f} {y - 15:.0f})"><circle r="9.5" fill="{"#f4c14a" if fix else "#0a5fb4"}" stroke="#fff" stroke-width="1"/><text y="3.8" text-anchor="middle" font-size="10.5" font-weight="700" fill="{"#1c1503" if fix else "#fff"}">{i + 1}</text></g>')
    br = "".join(f'<path d="M{x} {y + dy * 34}V{y}H{x + dx * 34}" fill="none" stroke="#bfe9ff" stroke-width="4"/>' for x, y, dx, dy in ((8, 8, 1, 1), (482, 8, -1, 1), (8, 456, 1, -1), (482, 456, -1, -1)))
    return f"""
<div class="abs" style="left:0;top:18px;width:490px;height:464px;border-radius:12px;box-shadow:0 44px 70px -18px rgba(0,0,0,.8),0 0 80px -16px #2b7fd6"><svg width="490" height="464" font-family="DejaVu Sans Mono">
 <defs><radialGradient id="led" cx=".3" cy=".35"><stop stop-color="#fff6cf"/><stop offset=".55" stop-color="#ffd24d"/><stop offset="1" stop-color="#d98f0c"/></radialGradient><radialGradient id="tray" r=".8"><stop stop-color="#2a5d92"/><stop offset="1" stop-color="#0d2747"/></radialGradient>
 <linearGradient id="sc" x2="0" y2="1"><stop stop-color="#59c8ff" stop-opacity="0"/><stop offset="1" stop-color="#59c8ff" stop-opacity=".28"/></linearGradient></defs>
 <rect width="490" height="464" rx="12" fill="url(#tray)" stroke="rgba(150,210,255,.4)"/><g stroke="rgba(160,215,255,.09)">{"".join(f'<path d="M{x} 0V464"/>' for x in range(35, 490, 35))}{"".join(f'<path d="M0 {y}H490"/>' for y in range(35, 464, 35))}</g><rect y="226" width="490" height="92" fill="url(#sc)"/><path d="M0 318H490" stroke="#9be0ff" stroke-width="2"/>{g}{badge}{br}</svg></div>
<div class="win" style="left:456px;top:74px;width:214px;height:192px;padding:18px 22px"><div class="mut" style="font-size:16px">這一盤共有</div><div class="mono" style="font-size:78px;line-height:1.12;font-weight:700;color:#fff;text-shadow:0 0 30px rgba(89,200,255,.8)">{n}<span style="font:700 24px 'Noto Sans CJK TC'"> 顆</span></div><div style="margin-top:10px"><span class="pill p-c">圓頭 LED</span></div></div>
<div class="win" style="left:476px;top:288px;width:194px;height:116px;padding:16px 18px"><span class="pill p-w">人工補上</span><div style="font-size:17px;font-weight:700;margin-top:10px">第 {last + 1} 號</div><div class="mut sm">畫框修正，自動記錄</div></div>"""


def data():
    r = random.Random(12)
    ys = [118 - i * 5.6 - 15 * math.sin(i * .9) - r.uniform(0, 10) for i in range(15)]
    P = [(i * 26.2, y) for i, y in enumerate(ys)]
    line = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in P)
    bars = "".join(f'<rect x="{i * 27}" y="{104 - h}" width="17" height="{h}" rx="4" fill="{"#59c8ff" if i == 5 else "#2b6cb0"}"/>' for i, h in enumerate((44, 58, 51, 72, 66, 92)))
    node = lambda x, t, s, c: (f'<g transform="translate({x} 34)"><circle r="20" fill="#0c2444" stroke="{c}" stroke-width="2.4"/><circle r="6.5" fill="{c}"/><text y="44" text-anchor="middle" font-size="16" font-weight="700" fill="#eef6ff">{t}</text><text y="64" text-anchor="middle" font-size="13" fill="#9db6d3">{s}</text></g>')
    return f"""
<div class="abs" style="inset:0;transform:perspective(1700px) rotateY(-13deg) rotateX(7deg) rotateZ(1deg)">
<div class="win" style="left:20px;top:6px;width:640px;height:126px"><svg style="left:74px;top:14px" width="500" height="100" font-family="Noto Sans CJK TC"><path d="M0 34H492" stroke="rgba(89,200,255,.5)" stroke-width="2" stroke-dasharray="3 7"/>{node(0, "收集", "18:00", "#59c8ff")}{node(164, "檢查", "18:20", "#f4c14a")}{node(328, "整理", "20:00", "#59c8ff")}{node(492, "日報", "07:00", "#43d9a0")}</svg></div>
<div class="win" style="left:20px;top:150px;width:416px;height:220px;padding:16px 20px"><div style="display:flex;justify-content:space-between"><b style="font-size:18px">每日處理筆數</b><span class="mut sm">近 15 天</span></div>
 <svg style="left:24px;top:68px" width="368" height="130"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#59c8ff" stop-opacity=".4"/><stop offset="1" stop-color="#59c8ff" stop-opacity="0"/></linearGradient></defs><g stroke="rgba(140,200,255,.14)"><path d="M0 4H368M0 46H368M0 88H368M0 130H368"/></g>
 <path d="{line} L{P[-1][0]} 130 L0 130Z" fill="url(#a)"/><path d="{line}" fill="none" stroke="#59c8ff" stroke-width="2.6" stroke-linejoin="round"/><circle cx="{P[-1][0]}" cy="{P[-1][1]:.1f}" r="6" fill="#fff" stroke="#59c8ff" stroke-width="3"/></svg></div>
<div class="win" style="left:452px;top:150px;width:208px;height:220px;padding:16px 20px"><b style="font-size:18px">各部門報表</b><svg style="left:24px;top:84px" width="160" height="106">{bars}<path d="M-4 105H162" stroke="rgba(157,182,211,.5)"/></svg></div>
<div class="win" style="left:20px;top:388px;width:208px;height:92px;padding:12px 20px"><div class="mut sm">今日資料</div><div class="mono" style="font-size:33px;font-weight:700;line-height:1.35">11<span class="mut" style="font-size:22px">／12</span></div></div></div>
<div class="win" style="left:262px;top:392px;width:404px;height:84px;display:flex;align-items:center;gap:16px;padding:0 20px;border-color:rgba(244,193,74,.75);box-shadow:0 34px 50px -14px rgba(0,0,0,.8),0 0 44px -10px rgba(244,193,74,.6)">
 <svg style="position:static;flex:none" width="38" height="38" fill="none" stroke="#f4c14a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M29 14a10 10 0 0 0-20 0c0 11-5 14-5 14h30s-5-3-5-14M22 33a3.4 3.4 0 0 1-6 0"/></svg><div><b style="font-size:18px">第 12 項資料還沒到</b><div class="mut">已通知負責人</div></div></div>"""


def pmis():
    rows = [("計畫 A", 0, 46, 100), ("計畫 B", 12, 50, 72), ("計畫 C", 26, 48, 50), ("計畫 D", 38, 44, 22), ("計畫 E", 58, 40, 0)]
    W = 474
    gantt = "".join(f'<text x="0" y="{26 + i * 39}" font-size="16" fill="#eef6ff">{t}</text><rect x="{74 + s * W / 100:.0f}" y="{11 + i * 39}" width="{w * W / 100:.0f}" height="20" rx="5" fill="rgba(99,220,216,.12)" stroke="rgba(99,220,216,.5)"/>'
                    + (f'<rect x="{74 + s * W / 100:.0f}" y="{11 + i * 39}" width="{w * W / 100 * d / 100:.0f}" height="20" rx="5" fill="#35b5b8"/>' if d else "") for i, (t, s, w, d) in enumerate(rows))
    months = "".join(f'<text x="{74 + i * W / 6 + W / 12:.0f}" y="-10" text-anchor="middle" font-size="13" fill="#9fc3c8">{m} 月</text><path d="M{74 + i * W / 6:.0f} 0V200" stroke="rgba(140,235,235,.12)"/>' for i, m in enumerate((1, 3, 5, 7, 9, 11)))
    tx = 74 + 50 * W / 100
    def step(t, s, state):
        c = {"ok": ("rgba(67,217,160,.16)", "rgba(67,217,160,.6)", "✓", "#43d9a0"), "now": ("rgba(244,193,74,.18)", "#f4c14a", "●", "#f4c14a"), "": ("rgba(255,255,255,.05)", "rgba(140,235,235,.25)", "○", "#9fc3c8")}[state]
        return f'<div style="flex:1;padding:11px 14px;border-radius:10px;background:{c[0]};border:1px solid {c[1]}"><b style="font-size:17px"><span style="color:{c[3]}">{c[2]}</span> {t}</b><div class="mut sm">{s}</div></div>'
    return f"""
<div class="win" style="left:24px;top:10px;width:606px;height:100px;padding:15px 16px;display:flex;gap:10px;align-items:center">{step("提案", "已送出", "ok")}{step("初審", "已通過", "ok")}{step("複審", "審查中", "now")}{step("核定", "等待", "")}</div>
<div class="win" style="left:0;top:128px;width:660px;height:268px;transform:perspective(1700px) rotateX(5deg)"><div class="bar" style="height:38px"><b style="background:none;width:auto;height:auto;font-size:17px;color:#eef6ff;border-radius:0">工程進度</b><span style="margin-left:auto">外框＝預定　填滿＝實際</span></div>
 <svg style="left:28px;top:70px" width="560" height="200" font-family="Noto Sans CJK TC">{months}{gantt}<path d="M{tx:.0f} -4V200" stroke="#f4c14a" stroke-width="2.4"/><g transform="translate({tx:.0f} -14)"><rect x="-21" y="-12" width="42" height="22" rx="11" fill="#f4c14a"/><text y="4.500" text-anchor="middle" font-size="13" font-weight="700" fill="#1c1503">今天</text></g></svg></div>
<div class="win" style="left:40px;top:410px;width:336px;height:78px;padding:12px 18px"><div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:16px">經費執行率</b><b class="mono" style="font-size:23px">62%</b></div><div style="height:10px;border-radius:6px;background:rgba(99,220,216,.16);margin-top:5px"><div style="width:62%;height:100%;border-radius:6px;background:#35b5b8"></div></div></div>
<div class="win" style="left:394px;top:410px;width:246px;height:78px;display:flex;align-items:center;gap:14px;padding:0 18px"><div style="width:40px;height:46px;border-radius:6px;background:#1f8f5a;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:21px">X</div><div><b style="font-size:16px">管考報表.xlsx</b><div class="mut sm">已匯出</div></div></div>"""


def cms():
    iso = "position:absolute;left:96px;top:128px;width:300px;height:236px;border-radius:10px;transform:rotateX(56deg) rotateZ(-40deg) translateZ({z}px);transform-style:preserve-3d;"
    glass = "background:linear-gradient(135deg,rgba(60,170,180,.38),rgba(12,60,76,.62));border:1.5px solid rgba(150,245,240,.6);box-shadow:-18px 22px 34px rgba(0,0,0,.4);padding:14px;"
    ln = lambda w, h=9, o=.4: f'<i style="display:block;width:{w}%;height:{h}px;border-radius:5px;background:rgba(220,250,250,{o});margin-bottom:9px"></i>'
    menu = "".join(f'<span style="flex:1;height:30px;border-radius:6px;background:{"#f4c14a" if i == 1 else "rgba(220,250,250,.26)"}"></span>' for i in range(4))
    news = "".join(f'<div style="flex:1;background:rgba(220,250,250,.14);border-radius:7px;padding:9px"><i style="display:block;height:62px;border-radius:5px;background:rgba(99,220,216,.5);margin-bottom:9px"></i>{ln(100)}{ln(66)}</div>' for _ in range(3))
    tag = lambda x, y, x2, t, s: (f'<g><path d="M{x} {y}H{x2}" stroke="rgba(190,250,245,.75)" stroke-width="1.5"/><circle cx="{x}" cy="{y}" r="4" fill="#bff8f2"/></g>', f'<div class="abs" style="left:{x2 + 8}px;top:{y - 15}px;font-size:19px;font-weight:700;white-space:nowrap">{t}<span class="mut sm" style="margin-left:8px;font-weight:400">{s}</span></div>')
    T = [tag(392, 66, 440, "選單", "自己調整"), tag(410, 148, 440, "輪播圖", "自己換圖")]
    return f"""
<div class="abs" style="inset:0;perspective:2600px;transform-style:preserve-3d">
 <div style="{iso.format(z=-70)}background:rgba(6,40,52,.85);border:1.5px solid rgba(99,220,216,.35);box-shadow:-24px 30px 60px rgba(0,0,0,.6)"></div>
 <div style="{iso.format(z=0)}{glass}"><div style="display:flex;gap:11px;margin-top:70px">{news}</div></div>
 <div style="{iso.format(z=100)}{glass}"><div style="height:124px;border-radius:8px;background:linear-gradient(120deg,#f6d27c,#58c9c2 55%,#1d7c93);margin-top:32px"></div></div>
 <div style="{iso.format(z=190)}{glass}"><div style="display:flex;gap:9px">{menu}</div></div></div>
<svg width="680" height="500">{"".join(t[0] for t in T)}</svg>{"".join(t[1] for t in T)}
<div class="win" style="left:374px;top:206px;width:296px;height:266px"><div class="bar"><b></b><b></b><b></b><span>編輯消息</span></div><div style="padding:15px 18px"><div class="mut sm">標題</div>
 <div style="height:42px;display:flex;align-items:center;padding:0 13px;border-radius:8px;border:1.5px solid var(--c);background:rgba(99,220,216,.1);font-size:17px;font-weight:700;margin:4px 0 13px">開放線上報名<i style="width:2px;height:21px;background:#fff;margin-left:3px"></i></div><div class="mut sm" style="margin-bottom:8px">內容</div>{ln(100, 8, .26)}{ln(88, 8, .26)}{ln(54, 8, .26)}
 <div style="display:flex;justify-content:flex-end;gap:9px;margin-top:12px"><span class="pill p-c" style="padding:6px 17px;font-size:15px">取消</span><span class="pill p-go" style="padding:6px 22px;font-size:15px">發布</span></div></div></div>"""


def guard():
    r, flows = random.Random(5), ""
    bad = {3, 9}
    for i in range(14):
        y = 20 + i * 21
        ty = 100 + i * 8.5
        c = "#f4c14a" if i in bad else "#63dcd8"
        flows += f'<path d="M0 {y}C150 {y},170 {ty:.0f},306 {ty:.0f}" fill="none" stroke="{c}" stroke-width="{2.6 if i in bad else 1.5}" opacity="{1 if i in bad else .55}"/><path d="M330 {ty:.0f}C410 {ty:.0f},420 {130 + i * 4:.0f},512 {130 + i * 4:.0f}" fill="none" stroke="{c}" stroke-width="{2.6 if i in bad else 1.5}" opacity="{.9 if i in bad else .5}"/>'
        for _ in range(2):
            t = r.uniform(.08, .5)
            x = 3 * (1 - t) ** 2 * t * 150 + 3 * (1 - t) * t * t * 170 + t ** 3 * 306
            yy = (1 - t) ** 3 * y + 3 * (1 - t) ** 2 * t * y + 3 * (1 - t) * t * t * ty + t ** 3 * ty
            flows += f'<circle cx="{x:.0f}" cy="{yy:.0f}" r="{4.5 if i in bad else 3}" fill="{c}"/>'
    rack = "".join(f'<g transform="translate(512 {88 + i * 40})"><rect width="136" height="33" rx="6" fill="#0d3c4b" stroke="rgba(150,245,240,.55)"/><circle cx="17" cy="16.500" r="4.500" fill="#43d9a0"/><path d="M34 16.500H92" stroke="rgba(190,250,245,.4)" stroke-width="4" stroke-dasharray="9 5"/><circle cx="118" cy="16.500" r="3" fill="#63dcd8"/></g>' for i in range(4))
    row = lambda t, ip, w, b=False: (f'<div style="display:grid;grid-template-columns:104px 168px 1fr auto;align-items:center;height:36px;padding:0 18px;font-size:15px;{"background:rgba(244,193,74,.13);" if b else ""}border-top:1px solid var(--ln)"><span class="mono mut">{t}</span><span class="mono">{ip}</span><span>{w}</span>'
                                     f'<span class="pill {"p-w" if b else "p-ok"}">{"已記錄" if b else "正常"}</span></div>')
    return f"""
<svg width="680" height="330" font-family="Noto Sans CJK TC"><defs><linearGradient id="gl" x2="1"><stop stop-color="#63dcd8" stop-opacity=".1"/><stop offset=".5" stop-color="#c9fffa" stop-opacity=".62"/><stop offset="1" stop-color="#63dcd8" stop-opacity=".1"/></linearGradient><filter id="b" x="-2" width="5" y="-.2" height="1.4"><feGaussianBlur stdDeviation="15"/></filter></defs>
 {flows}<rect x="300" y="40" width="36" height="256" fill="#63dcd8" opacity=".4" filter="url(#b)"/><rect x="302" y="36" width="32" height="264" rx="8" fill="url(#gl)" stroke="#c9fffa" stroke-width="1.6"/>
 <g transform="translate(318 168)"><circle r="33" fill="#06212c" stroke="#c9fffa" stroke-width="2"/><circle cx="-3" cy="-3" r="11" fill="none" stroke="#c9fffa" stroke-width="3"/><path d="M5 5l10 10" stroke="#c9fffa" stroke-width="3.6" stroke-linecap="round"/></g>
 <text x="318" y="24" text-anchor="middle" font-size="17" font-weight="700" fill="#eef6ff">逐一比對</text><text x="580" y="74" text-anchor="middle" font-size="17" font-weight="700" fill="#eef6ff">您的網站</text>{rack}</svg>
<div class="win" style="left:24px;top:322px;width:636px;height:158px"><div style="display:flex;justify-content:space-between;align-items:center;height:48px;padding:0 18px"><b style="font-size:17px">連線紀錄</b><span class="pill p-w">2 筆可疑</span></div>
 {row("14:02:07", "198.51.100.24", "瀏覽首頁")}{row("14:02:09", "203.0.113.77", "疑似資料庫注入", True)}{row("14:02:11", "203.0.113.80", "疑似試探系統檔案", True)}</div>"""


def school():
    cols = {"國": "#2f8f97", "數": "#2b6f9e", "英": "#3a7d5d", "自": "#7a6a2c", "體": "#5c5a94"}
    name = {"國": "國文", "數": "數學", "英": "英文", "自": "自然", "體": "體育"}
    plan = ["國數英國自", "國英數自數", "數體國英英", "英自 體國"]
    cells = '<i></i>' + "".join(f'<span class="mut" style="text-align:center">週{d}</span>' for d in "一二三四五")
    for i, row in enumerate(plan):
        cells += f'<span class="mut" style="text-align:center;line-height:48px">{i + 1}</span>'
        for c in row:
            cells += '<span style="border-radius:8px;border:1px dashed rgba(140,235,235,.3)"></span>' if c == " " else f'<span style="height:48px;line-height:48px;border-radius:8px;text-align:center;font-size:17px;font-weight:700;background:{cols[c]};box-shadow:inset 0 1px 0 rgba(255,255,255,.25)">{name[c]}</span>'
    mods = "".join(f'<div style="display:flex;align-items:center;gap:11px;height:46px;padding:0 15px;border-radius:9px;font-size:17px;font-weight:700;{"background:var(--gold);color:#1c1503" if i == 1 else "background:rgba(255,255,255,.06)"}"><i style="width:9px;height:9px;border-radius:3px;background:currentColor;opacity:.75"></i>{t}</div>' for i, t in enumerate(("學籍", "課務", "選課", "成績", "報表")))
    return f"""
<div class="win" style="left:118px;top:24px;width:552px;height:330px;transform:perspective(1600px) rotateY(10deg) rotateX(3deg)"><div class="bar" style="height:42px"><b style="background:none;width:auto;height:auto;border-radius:0;font-size:18px;color:#eef6ff">班級課表</b><span style="margin-left:auto">示範班級</span></div>
 <div style="display:grid;grid-template-columns:26px repeat(5,1fr);gap:8px;padding:12px 22px 0 60px">{cells}</div></div>
<div class="win" style="left:6px;top:62px;width:146px;height:300px;padding:14px 12px;display:grid;gap:9px;align-content:start">{mods}</div>
<div class="win" style="left:86px;top:384px;width:270px;height:94px;padding:14px 20px"><div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:17px">選課人數</b><b class="mono" style="font-size:22px">38<span class="mut" style="font-size:16px">／45</span></b></div><div style="height:10px;border-radius:6px;background:rgba(99,220,216,.16);margin-top:8px"><div style="width:84%;height:100%;border-radius:6px;background:#35b5b8"></div></div></div>
<div class="win" style="left:376px;top:374px;width:280px;height:104px;display:flex;align-items:center;gap:16px;padding:0 20px"><svg style="position:static;flex:none" width="46" height="56"><path d="M4 2h26l12 12v40H4z" fill="#f3f9fa"/><path d="M30 2v12h12" fill="#b9d6da"/><path d="M11 24h24M11 32h24M11 40h15" stroke="#5f8f97" stroke-width="3"/></svg><div><b style="font-size:17px">成績單</b><div class="mut">線上登錄，直接列印</div></div></div>"""


def scm():
    r = random.Random(7)
    def qr(n=21, c=5):
        cell = {(x, y) for x in range(n) for y in range(n) if r.random() < .47}
        for ox, oy in ((0, 0), (n - 7, 0), (0, n - 7)):
            for x in range(-1, 8):
                for y in range(-1, 8):
                    edge = max(abs(x - 3), abs(y - 3))
                    (cell.add if edge in (0, 1, 3) else cell.discard)((ox + x, oy + y))
        return "".join(f'<rect x="{x * c}" y="{y * c}" width="{c}" height="{c}"/>' for x, y in cell if 0 <= x < n and 0 <= y < n)
    row = lambda no, t, need, ans, st, cls: (f'<div style="display:grid;grid-template-columns:62px 1fr 62px 62px 92px;align-items:center;height:47px;padding:0 18px;border-top:1px solid var(--ln);font-size:16px;{"background:rgba(244,193,74,.12)" if cls == "p-w" else ""}">'
                                             f'<span class="mono mut">{no}</span><b>{t}</b><span class="mono">{need}</span><span class="mono">{ans}</span><span class="pill {cls}" style="justify-self:end">{st}</span></div>')
    step = lambda t, on: f'<div style="flex:1;display:flex;align-items:center;justify-content:center;height:46px;border-radius:9px;font-size:17px;font-weight:700;{"background:var(--gold);color:#1c1503" if on else "background:rgba(89,200,255,.13);border:1px solid rgba(89,200,255,.35)"}">{t}</div>'
    arrow = '<span style="color:#59c8ff;font-size:20px">›</span>'
    return f"""
<div class="win" style="left:0;top:22px;width:462px;height:284px;transform:perspective(1600px) rotateY(9deg)"><div class="bar" style="height:46px"><b style="background:none;width:auto;height:auto;border-radius:0;font-size:18px;color:#eef6ff">採購單交期</b><span style="margin-left:auto">供應商線上回覆</span></div>
 <div style="display:grid;grid-template-columns:62px 1fr 62px 62px 92px;height:38px;align-items:center;padding:0 18px" class="mut sm"><span>單號</span><span>品項</span><span>需求</span><span>回覆</span><span></span></div>
 {row("001", "零件 A", "12/15", "12/15", "準時", "p-ok")}{row("002", "零件 B", "12/16", "12/18", "晚 2 天", "p-w")}{row("003", "零件 C", "12/18", "12/17", "準時", "p-ok")}{row("004", "零件 D", "12/21", "—", "待回覆", "p-c")}</div>
<div class="abs" style="left:446px;top:54px;width:222px;height:316px;border-radius:6px;background:linear-gradient(170deg,#fff,#dde5ee);color:#1d2a3b;padding:20px 22px;transform:perspective(1400px) rotateY(-10deg) rotateZ(2deg);box-shadow:0 44px 64px -14px rgba(0,0,0,.85),0 0 60px -14px #2b7fd6">
 <b style="font-size:22px">繳貨單</b><div style="font-size:15px;margin:8px 0 14px;line-height:1.7;border-bottom:1px solid #b9c5d3;padding-bottom:10px">零件 A　200 件<br>繳貨日　12/15</div><svg style="position:static;display:block;margin:0 auto" width="125" height="125" viewBox="0 0 105 105" fill="#0d1b2e">{qr()}</svg></div>
<div class="win" style="left:28px;top:400px;width:630px;height:78px;display:flex;align-items:center;gap:10px;padding:0 16px">{step("採購單", 0)}{arrow}{step("回覆交期", 1)}{arrow}{step("繳貨單", 0)}{arrow}{step("貼標繳貨", 0)}</div>
<div class="win" style="left:60px;top:326px;width:330px;height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 18px"><b style="font-size:16px">模具修繕單</b><span class="pill p-c">修繕中</span></div>"""


def food():
    # 三個系列的顏色已用 dataviz 的 validate_palette.js 檢查（深色底）：相鄰色色盲可分
    col = ("#3987e5", "#d95926", "#199e70")
    dine = (3, 8, 12, 9, 8, 21, 42, 33, 14, 9, 11, 24, 44, 38, 22, 12, 6, 3)
    take = (4, 9, 11, 7, 6, 11, 17, 12, 7, 6, 8, 12, 16, 12, 8, 5, 3, 2)
    deli = (0, 2, 3, 3, 4, 8, 12, 9, 5, 4, 5, 10, 15, 13, 9, 6, 4, 2)
    k, X, bars = 2.05, 34, ""
    for i, v in enumerate(zip(dine, take, deli)):
        y = 170.0
        for j, n in enumerate(v):
            if n:
                h = n * k
                y -= h
                bars += f'<rect x="{i * X + 5}" y="{y:.1f}" width="22" height="{max(h - 2, 1):.1f}" rx="2" fill="{col[j]}"/>'
        bars += f'<text x="{i * X + 16}" y="190" text-anchor="middle" font-size="13" fill="{"#fff" if i == 6 else "#9db6d3"}">{i + 6}</text>'
    peak = dine[6] + take[6] + deli[6]
    shift = "".join(f'<rect x="{(a - 6) * X + 2}" y="{206 + n * 29}" width="{(b - a) * X - 4}" height="23" rx="6" fill="rgba(89,200,255,.2)" stroke="rgba(89,200,255,.55)"/><text x="{(a - 6) * X + 13}" y="{222.5 + n * 29}" font-size="14" font-weight="700" fill="#eef6ff">{t}</text>'
                    for n, a, b, t in ((0, 6, 15, "早班 3 人"), (0, 15, 24, "晚班 4 人"), (1, 11, 14, "午餐加 2 人"), (1, 17, 21, "晚餐加 2 人")))
    leg = "".join(f'<span style="display:inline-flex;align-items:center;gap:7px;margin-left:16px;font-size:15px;color:#dbe8f7"><i style="width:12px;height:12px;border-radius:3px;background:{c}"></i>{t}</span>' for c, t in zip(col, ("內用", "外帶", "外送")))
    mat = lambda t, n: f'<span style="display:flex;justify-content:space-between;font-size:16px;line-height:1.75"><span>{t}</span><b class="mono">{n}</b></span>'
    return f"""
<div class="win" style="left:0;top:10px;width:672px;height:350px"><div style="display:flex;align-items:center;height:54px;padding:0 24px"><b style="font-size:19px">明天每小時來客預估</b><span style="margin-left:auto">{leg}</span></div>
 <svg style="left:30px;top:64px" width="612" height="270" font-family="Noto Sans CJK TC"><path d="M0 170.500H612" stroke="rgba(157,182,211,.6)"/><path d="M0 67.500H612M0 118.500H612" stroke="rgba(140,200,255,.12)"/><rect x="{6 * X - 1}" y="4" width="34" height="194" rx="6" fill="rgba(244,193,74,.13)" stroke="rgba(244,193,74,.7)"/>{bars}{shift}</svg></div>
<div class="win" style="left:14px;top:378px;width:238px;height:104px;padding:14px 20px;border-color:rgba(244,193,74,.75)"><span style="font-size:16px">中午 12 點預估</span><div class="mono" style="font-size:42px;line-height:1.2;font-weight:700">{peak}<span style="font:700 19px 'Noto Sans CJK TC'"> 人</span></div></div>
<div class="win" style="left:268px;top:378px;width:158px;height:104px;padding:14px 18px"><span style="font-size:16px">天氣預報</span><div style="display:flex;align-items:center;gap:12px;margin-top:8px"><svg style="position:static" width="40" height="38"><path d="M11 24a8 8 0 0 1 1-16 11 11 0 0 1 20 3 7 7 0 0 1-1 13z" fill="#bfe0fb"/><path d="M13 29l-3 7M22 29l-3 7M31 29l-3 7" stroke="#59c8ff" stroke-width="3" stroke-linecap="round"/></svg><b style="font-size:21px">小雨</b></div></div>
<div class="win" style="left:442px;top:378px;width:224px;height:104px;padding:12px 20px"><span style="font-size:16px;font-weight:700">預計採購</span>{mat("食材 A", "12 kg")}{mat("食材 B", "8 箱")}</div>"""


def promo():
    # 示意數字要算得起來：60 瓶＋搭贈 12 瓶，(23,760＋600＋240＋600)÷(1−30%)÷60＝600，含稅 630
    inp = lambda t, v: f'<div style="display:flex;align-items:center;justify-content:space-between;height:37px;padding:0 13px;border-radius:8px;background:rgba(255,255,255,.07);font-size:16px"><span class="mut">{t}</span><b>{v}</b></div>'
    cost = lambda t, v: f'<div style="display:flex;justify-content:space-between;font-size:16px;line-height:1.85"><span class="mut">{t}</span><b class="mono">{v}</b></div>'
    step = lambda t, s: f'<div style="flex:1;text-align:center;height:46px;line-height:46px;border-radius:9px;font-size:16px;font-weight:700;{"background:var(--gold);color:#1c1503" if s == "now" else "background:rgba(67,217,160,.16);border:1px solid rgba(67,217,160,.5)" if s else "background:rgba(255,255,255,.05);border:1px solid var(--ln)"}">{"✓ " if s == "ok" else ""}{t}</div>'
    return f"""
<div class="win" style="left:0;top:30px;width:446px;height:338px"><div class="bar" style="height:46px"><b style="background:none;width:auto;height:auto;border-radius:0;font-size:18px;color:#eef6ff">促銷報價試算</b><span style="margin-left:auto">買五送一</span></div>
 <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;padding:16px 20px 12px"><div style="display:grid;gap:8px">{inp("數量", "60 瓶")}{inp("搭贈", "12 瓶")}{inp("寄庫", "2 個月")}{inp("毛利要求", "30%")}</div>
 <div>{cost("商品成本", "23,760")}{cost("寄庫費", "600")}{cost("運費", "240")}{cost("獎勵金", "600")}<div style="border-top:1px solid var(--ln);margin-top:6px;padding-top:4px">{cost("總成本", "25,200")}</div></div></div>
 <div style="display:flex;align-items:center;justify-content:space-between;margin:0 20px;padding:9px 18px;border-radius:11px;background:rgba(244,193,74,.15);border:1px solid rgba(244,193,74,.7)"><span style="font-size:17px;font-weight:700">每瓶最低賣價（含稅）</span><span><b class="mono" style="font-size:36px;line-height:1.2">630</b> 元</span></div></div>
<div class="abs" style="left:464px;top:34px;width:200px;height:330px;border-radius:6px;background:linear-gradient(170deg,#fffdf8,#e6dfd2);color:#33261c;padding:20px 18px;overflow:hidden;transform:perspective(1400px) rotateY(-11deg) rotateZ(2deg);box-shadow:0 44px 64px -14px rgba(0,0,0,.85),0 0 60px -14px #2b7fd6">
 <svg style="position:static;display:block;margin:0 auto 10px" width="120" height="160"><path d="M50 4h16v42c0 10 12 14 12 30v76a6 6 0 0 1-6 6H44a6 6 0 0 1-6-6V76c0-16 12-20 12-30z" fill="#47202c"/><rect x="50" y="4" width="16" height="22" rx="2" fill="#b58a3a"/><rect x="38" y="90" width="40" height="42" fill="#f7efe0"/><path d="M44 102h28M44 111h28M44 120h16" stroke="#a08a6a" stroke-width="2.500"/><circle cx="98" cy="48" r="17" fill="#d9a93a" stroke="#fff" stroke-width="2"/><text x="98" y="54" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">獎</text></svg>
 <b style="font-size:18px">示範酒款</b><div style="font-size:14px;line-height:1.7">產區・品種・建議搭配</div><i style="display:block;height:7px;border-radius:4px;background:#cfc4b1;margin-top:10px"></i><i style="display:block;width:64%;height:7px;border-radius:4px;background:#cfc4b1;margin-top:8px"></i>
 <b class="abs" style="left:22px;top:128px;font-size:62px;letter-spacing:.1em;color:rgba(90,90,90,.3);transform:rotate(-36deg)">預覽</b></div>
<div class="win" style="left:14px;top:402px;width:646px;height:78px;display:flex;align-items:center;gap:10px;padding:0 16px">{step("活動申請", "ok")}{step("主管審核", "ok")}{step("用酒結算", "now")}{step("結案報告", "")}</div>"""


def app():
    phone = lambda x, y, rot, body: (f'<div class="abs" style="left:{x}px;top:{y}px;width:232px;height:442px;border-radius:36px;padding:9px;background:linear-gradient(150deg,#5d7595,#111d31 40%,#34465f);box-shadow:0 50px 70px -16px rgba(0,0,0,.85),0 0 70px -14px #2b7fd6;transform:perspective(1500px) rotateY({rot}deg)">'
                                     f'<div style="position:relative;height:100%;border-radius:28px;background:linear-gradient(#17375f,#0c1c36);padding:40px 15px 0;overflow:hidden"><i class="abs" style="left:75px;top:11px;width:64px;height:15px;border-radius:9px;background:#050b16"></i>{body}</div></div>')
    book = lambda c, w=54, h=72: f'<i style="flex:none;width:{w}px;height:{h}px;border-radius:4px 8px 8px 4px;background:linear-gradient(90deg,rgba(0,0,0,.35) 9%,transparent 10%),{c};box-shadow:0 8px 14px rgba(0,0,0,.4)"></i>'
    line = lambda t, v: f'<div style="display:flex;justify-content:space-between;align-items:center;height:40px;padding:0 13px;margin-top:8px;border-radius:9px;background:rgba(255,255,255,.08);font-size:16px"><span class="mut">{t}</span><b>{v}</b></div>'
    who = "".join(f'<i style="width:30px;height:30px;border-radius:50%;margin-left:{-8 if i else 0}px;border:2px solid #12294a;background:{c}"></i>' for i, c in enumerate(("#59c8ff", "#f4c14a", "#43d9a0", "#b59cf0", "#ef8f6b")))
    a = f"""<b style="font-size:19px">書籍詢價</b><div style="display:flex;gap:13px;align-items:center;margin:13px 0 6px">{book("#3c93dc")}<div><b style="font-size:17px">示範教科書</b><div class="mut sm">第 3 版</div></div></div>{line("數量", "1 本")}{line("取書", "門市")}{line("狀態", "已報價")}<span class="pill p-go" style="display:flex;justify-content:center;margin-top:16px;padding:10px 0;border-radius:10px;font-size:17px">轉成訂單</span>"""
    b = f"""<b style="font-size:19px">我的團購</b><div style="display:flex;gap:13px;align-items:center;margin:13px 0 14px">{book("#c9803a")}<div><b style="font-size:17px">全班一起訂</b><div class="mut sm">團長：王同學</div></div></div><div style="display:flex">{who}</div><div style="margin:8px 0 6px;font-size:16px">已加入 <b class="mono" style="font-size:32px">32</b> 人</div><div style="height:10px;border-radius:6px;background:rgba(89,200,255,.16)"><div style="width:80%;height:100%;border-radius:6px;background:#3c93dc"></div></div><span class="pill p-go" style="display:flex;justify-content:center;margin-top:24px;padding:10px 0;border-radius:10px;font-size:17px">確認結團</span>"""
    return f"""{phone(92, 12, 10, a)}{phone(352, 34, -9, b)}
<div class="win" style="left:176px;top:392px;width:330px;height:84px;display:flex;align-items:center;gap:15px;padding:0 20px;border-color:rgba(244,193,74,.7)"><svg style="position:static;flex:none" width="38" height="38" fill="none" stroke="#f4c14a" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"><path d="M29 14a10 10 0 0 0-20 0c0 11-5 14-5 14h30s-5-3-5-14M22 33a3.400 3.400 0 0 1-6 0"/></svg><div><b style="font-size:18px">您訂的書到了</b><div class="mut">請到門市取書</div></div></div>"""


def slope():
    # 危險度照實際公式算得起來：((54＋81＋27)×1.1＋81＋27＋27＋18＋27)×1.0＝358 → 第 4 級（330 以上、未滿 440）
    lv = ("#12494f", "#1f7a7c", "#8a8a3c", "#e0a52e", "#ff7a45")
    ridge = "".join(f'<path d="M-10 {30 + i * 25}C70 {-18 + i * 26},130 {64 + i * 22},214 {20 + i * 25}S360 {-6 + i * 27},440 {38 + i * 22}" fill="none" stroke="rgba(150,245,240,{.34 if i % 4 == 0 else .16})" stroke-width="{1.8 if i % 4 == 0 else 1}"/>' for i in range(-2, 15))
    seg = (("M-8 292C40 280,62 250,98 238", 0, 34, 246), ("M98 238C136 226,150 250,186 236", 2, 142, 206), ("M186 236C228 220,214 170,250 150", 3, 196, 176), ("M250 150C284 132,300 150,330 128", 1, 284, 108), ("M330 128C362 104,380 76,430 70", 0, 346, 72))
    road = '<path d="M-8 292C40 280,62 250,98 238C136 226,150 250,186 236C228 220,214 170,250 150C284 132,300 150,330 128C362 104,380 76,430 70" fill="none" stroke="#04141a" stroke-width="20" stroke-linecap="round"/>'
    road += "".join(f'<path d="{d}" fill="none" stroke="{lv[n]}" stroke-width="12"/>' for d, n, _, _ in seg)
    road += "".join(f'<g transform="translate({x} {y})"><circle r="{19 if n == 3 else 14}" fill="{lv[n]}" stroke="#fff" stroke-width="{3 if n == 3 else 1.5}"/><text y="{7 if n == 3 else 5}" text-anchor="middle" font-size="{20 if n == 3 else 15}" font-weight="700" fill="{"#1c1503" if n == 3 else "#fff"}">{n + 1}</text></g>' for _, n, x, y in seg)
    fac = lambda t, v: (f'<div style="display:grid;grid-template-columns:72px repeat(4,1fr);gap:6px;align-items:center;height:37px;font-size:16px"><b>{t}</b>' + "".join(f'<span class="mono" style="height:28px;line-height:28px;border-radius:6px;text-align:center;font-size:15px;{"background:var(--gold);color:#1c1503;font-weight:700" if v == o else "background:rgba(255,255,255,.07);color:#9fc3c8"}">{o}</span>' for o in (3, 9, 27, 81)) + "</div>")
    scale = "".join(f'<span style="flex:1;height:30px;line-height:30px;text-align:center;font-weight:700;border-radius:6px;background:{c};{"color:#1c1503;outline:2.5px solid #fff" if i == 3 else "color:#fff" if i < 3 else "color:#1c1503"}">{i + 1}</span>' for i, c in enumerate(lv))
    return f"""
<div class="win" style="left:0;top:14px;width:424px;height:346px"><div class="bar" style="height:42px"><b style="background:none;width:auto;height:auto;border-radius:0;font-size:18px;color:#eef6ff">邊坡分級圖</b><span style="margin-left:auto">數字＝危險度等級</span></div><svg style="left:0;top:42px;overflow:hidden" width="424" height="304" font-family="Noto Sans CJK TC"><rect width="424" height="304" fill="#083039"/>{ridge}{road}</svg></div>
<div class="win" style="left:386px;top:48px;width:286px;height:336px;padding:16px 20px"><b style="font-size:18px">危險度評分</b><div style="margin:8px 0 10px">{fac("坡高", 27)}{fac("坡度", 81)}{fac("岩性", 81)}{fac("落石", 81)}</div>
 <div style="display:flex;align-items:baseline;justify-content:space-between;border-top:1px solid var(--ln);padding-top:6px"><span class="mono" style="font-size:40px;font-weight:700;line-height:1.2">358<span style="font:400 16px 'Noto Sans CJK TC'"> 分</span></span><b style="font-size:23px;color:#ffdc8a">第 4 級</b></div><div style="display:flex;gap:6px;margin-top:9px">{scale}</div></div>
<div class="win" style="left:20px;top:380px;width:334px;height:98px;display:flex;align-items:center;gap:16px;padding:0 20px"><svg style="position:static;flex:none" width="62" height="62"><rect x="18" y="2" width="30" height="58" rx="6" fill="#0a2a34" stroke="#bff8f2" stroke-width="2"/><rect x="22" y="9" width="22" height="30" fill="#35b5b8"/><path d="M22 39l8-13 6 8 4-5 4 10z" fill="#0d5260"/><circle cx="33" cy="49" r="4" fill="#f4c14a"/></svg><div><b style="font-size:18px">現場回傳檢測表</b><div class="mut">照片一起上傳</div></div></div>
<div class="win" style="left:370px;top:400px;width:300px;height:84px;display:flex;align-items:center;gap:15px;padding:0 20px"><div style="width:42px;height:48px;border-radius:6px;background:#2b62b8;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:21px">W</div><div><b style="font-size:17px">檢測報告.docx</b><div class="mut sm">圖號、表號自動編排</div></div></div>"""


def budget():
    row = lambda a, b, c, d: f'<div style="display:grid;grid-template-columns:1fr 92px 92px 108px;align-items:center;height:45px;padding:0 22px;border-top:1px solid var(--ln);font-size:17px"><b>{a}</b><span class="mono" style="text-align:right">{b}</span><span class="mono" style="text-align:right">{c}</span><b class="mono" style="text-align:right">{d}</b></div>'
    step = lambda t, s: f'<div style="flex:1;text-align:center"><i style="display:block;width:26px;height:26px;margin:0 auto 7px;border-radius:50%;border:3px solid {"#f4c14a" if s == "now" else "#43d9a0" if s else "rgba(140,235,235,.4)"};background:{"#f4c14a" if s == "now" else "#1b6f58" if s else "#06212c"};box-shadow:{"0 0 22px rgba(244,193,74,.7)" if s == "now" else "none"}"></i><b style="font-size:17px;{"" if s else "color:#9fc3c8"}">{t}</b></div>'
    return f"""
<div class="win" style="left:14px;top:12px;width:646px;height:98px;padding:19px 14px"><i class="abs" style="left:68px;right:68px;top:31px;height:2px;background:rgba(140,235,235,.35)"></i><div style="position:relative;display:flex">{step("預算", "ok")}{step("發包", "ok")}{step("契約", "ok")}{step("估驗", "now")}{step("結算", "")}{step("保固", "")}</div></div>
<div class="win" style="left:34px;top:130px;width:606px;height:262px;transform:perspective(1700px) rotateX(4deg)"><div class="bar" style="height:44px"><b style="background:none;width:auto;height:auto;border-radius:0;font-size:18px;color:#eef6ff">工程預算書</b><span style="margin-left:auto">示範工程</span></div>
 <div class="mut sm" style="display:grid;grid-template-columns:1fr 92px 92px 108px;height:34px;align-items:center;padding:0 22px;text-align:right"><span style="text-align:left">工項</span><span>數量</span><span>單價</span><span>複價</span></div>{row("土方開挖", "120", "250", "30,000")}{row("混凝土", "80", "2,900", "232,000")}{row("鋼筋", "6", "28,000", "168,000")}{row("合計", "", "", "430,000")}</div>
<div class="win" style="left:20px;top:408px;width:330px;height:76px;display:flex;align-items:center;gap:15px;padding:0 18px"><div style="width:58px;height:42px;border-radius:6px;background:#1f7a7c;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:17px" class="mono">XML</div><div><b style="font-size:17px">公共工程標單</b><div class="mut sm">直接匯入，不用重打</div></div></div>
<div class="win" style="left:366px;top:408px;width:294px;height:76px;padding:11px 18px"><div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:16px">累計估驗</b><b class="mono" style="font-size:20px">215,000</b></div><div style="height:10px;border-radius:6px;background:rgba(99,220,216,.16);margin-top:6px"><div style="width:50%;height:100%;border-radius:6px;background:#35b5b8"></div></div></div>"""


def card():
    wave = "".join(f'<path d="M{132 - r * .7:.0f} {176 - r * .5:.0f}A{r} {r} 0 0 1 {132 + r * .7:.0f} {176 - r * .5:.0f}" fill="none" stroke="#bff8f2" stroke-width="5" stroke-linecap="round" opacity="{o}"/>' for r, o in ((26, 1), (50, .7), (74, .4)))
    row = lambda t, n, s, ok=True: f'<div style="display:grid;grid-template-columns:76px 1fr auto;align-items:center;height:46px;padding:0 20px;border-top:1px solid var(--ln);font-size:17px"><span class="mono mut">{t}</span><b>{n}</b><span class="pill {"p-ok" if ok else "p-w"}">{s}</span></div>'
    dev = lambda t, ok=True: f'<div style="display:flex;align-items:center;gap:10px;font-size:16px;font-weight:700"><i style="width:12px;height:12px;border-radius:50%;background:{"#43d9a0" if ok else "#f4c14a"};box-shadow:0 0 12px {"#43d9a0" if ok else "#f4c14a"}"></i>{t}<span class="mut sm" style="font-weight:400">{"連線中" if ok else "已離線"}</span></div>'
    return f"""
<div class="abs" style="left:14px;top:20px;width:264px;height:392px;border-radius:26px;background:linear-gradient(155deg,#2a4650,#0a1a21 55%,#17303a);border:1px solid rgba(190,250,245,.4);box-shadow:0 46px 70px -16px rgba(0,0,0,.85),0 0 70px -14px #2593a0;transform:perspective(1400px) rotateY(13deg)">
 <div style="margin:24px 24px 0;height:84px;border-radius:10px;background:#0f5c58;border:2px solid #04141a;padding:11px 16px;color:#d9fff6"><b style="font-size:21px">王老師</b><div style="font-size:17px">07:52 刷卡成功</div></div><svg style="left:0;top:104px" width="264" height="200">{wave}<circle cx="132" cy="178" r="7" fill="#bff8f2"/></svg></div>
<div class="abs" style="left:96px;top:318px;width:232px;height:142px;border-radius:14px;background:linear-gradient(135deg,#fafdfd,#c7dfe2);color:#123840;padding:18px 20px;transform:rotate(-9deg);box-shadow:0 34px 50px -10px rgba(0,0,0,.8)"><b style="font-size:18px">識別證</b><div style="display:flex;gap:14px;margin-top:14px"><i style="width:46px;height:54px;border-radius:6px;background:#7fb4ba"></i><div style="flex:1;padding-top:8px"><i style="display:block;height:8px;border-radius:4px;background:#8fb3b8;margin-bottom:10px"></i><i style="display:block;width:60%;height:8px;border-radius:4px;background:#8fb3b8"></i></div></div></div>
<div class="win" style="left:322px;top:34px;width:346px;height:246px"><div style="display:flex;justify-content:space-between;align-items:center;height:60px;padding:0 20px"><b style="font-size:18px">最近刷卡</b><span class="mut">即時更新</span></div>{row("07:52", "王老師", "成功")}{row("07:51", "陳老師", "成功")}{row("07:49", "林老師", "成功")}{row("07:48", "查無此卡", "失敗", False)}</div>
<div class="win" style="left:356px;top:300px;width:312px;height:166px;padding:17px 22px;display:grid;align-content:space-between"><b style="font-size:18px">讀卡機</b>{dev("大門")}{dev("教學大樓")}{dev("圖書館", False)}</div>"""


def files():
    src = "".join(f'<g transform="translate(6 {30 + i * 82})"><rect width="150" height="58" rx="10" fill="#0d3c4b" stroke="rgba(150,245,240,.55)"/><text x="75" y="36" text-anchor="middle" font-size="18" font-weight="700" fill="#eef6ff">{t}</text></g><path d="M156 {59 + i * 82}C214 {59 + i * 82},210 148,262 148" fill="none" stroke="#63dcd8" stroke-width="2.4" stroke-dasharray="3 8" stroke-linecap="round"/>' for i, t in enumerate(("線上申辦", "服務櫃檯", "手機 App")))
    db = lambda x, y, t, s, c: f'<g transform="translate({x} {y})"><path d="M0 14V74c0 18 120 18 120 0V14" fill="#0b3442" stroke="{c}" stroke-width="2"/><ellipse cx="60" cy="14" rx="60" ry="14" fill="#14566a" stroke="{c}" stroke-width="2"/><text x="60" y="56" text-anchor="middle" font-size="18" font-weight="700" fill="#eef6ff">{t}</text><text x="60" y="110" text-anchor="middle" font-size="14" fill="#9fc3c8">{s}</text></g>'
    row = lambda t, s, a, f: f'<div style="display:grid;grid-template-columns:76px 120px 80px 1fr auto;align-items:center;height:38px;padding:0 20px;border-top:1px solid var(--ln);font-size:16px"><span class="mono mut">{t}</span><b>{s}</b><span>{a}</span><span class="mut">{f}</span><span class="pill p-ok">已記錄</span></div>'
    return f"""
<svg width="680" height="310" font-family="Noto Sans CJK TC"><defs><radialGradient id="v"><stop stop-color="#2aa6a8"/><stop offset="1" stop-color="#0a3340"/></radialGradient></defs>{src}<path d="M418 130C460 120,480 84,524 84M418 166C460 176,480 218,524 218" fill="none" stroke="#63dcd8" stroke-width="2.4" stroke-dasharray="3 8" stroke-linecap="round"/>
 <circle cx="340" cy="148" r="112" fill="none" stroke="#63dcd8" stroke-dasharray="2 10" stroke-width="2" opacity=".7"/><circle cx="340" cy="148" r="88" fill="url(#v)" stroke="#c9fffa" stroke-width="2"/><path d="M316 138v-16a24 24 0 0 1 48 0v16" fill="none" stroke="#fff" stroke-width="9"/><rect x="302" y="136" width="76" height="58" rx="10" fill="#f4c14a"/><circle cx="340" cy="160" r="7" fill="#3a2a03"/><path d="M340 162v15" stroke="#3a2a03" stroke-width="6" stroke-linecap="round"/><text x="340" y="292" text-anchor="middle" font-size="18" font-weight="700" fill="#eef6ff">檢查、加密</text>{db(528, 28, "主檔", "加密存放", "#c9fffa")}{db(528, 164, "副本", "第二份", "#7fb9bd")}</svg>
<div class="win" style="left:24px;top:318px;width:636px;height:164px"><div style="display:flex;align-items:center;height:48px;padding:0 20px"><b style="font-size:18px">存取紀錄</b></div>{row("10:21", "線上申辦", "上傳", "申請書.pdf")}{row("10:24", "服務櫃檯", "檢視", "申請書.pdf")}{row("10:30", "手機 App", "上傳", "現場照片.jpg")}</div>"""


# 代碼 → (場景, 政府機關組的青綠色, 介面放左邊)；大橫幅的左右和 app/it_service.py 的 flip 要一致
SCENES = {"food": (food, 0, 0), "aoi": (aoi, 0, 1), "crm": (crm, 0, 0), "web": (web, 0, 1), "ai": (ai, 0, 0), "scm": (scm, 0, 1), "promo": (promo, 0, 1), "app": (app, 0, 0), "data": (data, 0, 0),
          "slope": (slope, 1, 0), "pmis": (pmis, 1, 0), "budget": (budget, 1, 0), "school": (school, 1, 1), "card": (card, 1, 0), "cms": (cms, 1, 1), "files": (files, 1, 0), "guard": (guard, 1, 0)}


def render(key: str) -> None:
    fn, gov, flip = SCENES[key]
    for suffix, (w, h) in SIZES.items():
        m = suffix == "-m"
        sx = 20 if m else (16 if flip else w - 696)
        cls = " ".join(c for c, on in (("gov", gov), ("flip", flip), ("m", m)) if on)
        html = (f'<!doctype html><meta charset="utf-8"><style>{BASE}body{{width:{w}px;height:{h}px;--sx:{sx}px;--gx:{sx + 340}px}}.stage{{top:{(h - 500) // 2}px}}</style>'
                f'<body class="{cls}"><div class="bg"><i class="glow"></i><i class="floor"></i><i class="dots"></i></div><div class="stage">{fn()}</div><span class="note">示意畫面</span>')
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "p.html").write_text(html, "utf-8")
            subprocess.run([str(CHROME), "--no-sandbox", "--disable-gpu", "--hide-scrollbars", f"--window-size={w},{h}", "--force-device-scale-factor=2",
                            f"--screenshot={d}/p.png", f"file://{d}/p.html"], check=True, capture_output=True, timeout=90)
            out = OUT / f"{key}{suffix}.webp"
            Image.open(f"{d}/p.png").convert("RGB").save(out, "WEBP", quality=84, method=6)
            print(out.name, out.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for k in sys.argv[1:] or SCENES:
        render(k)
