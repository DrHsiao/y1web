"""
web_apps.py — 「網頁 App」索引頁（/apps）的內容（John 2026-12-23）。

John 12-23：「在選單中的 share 群組中做一個連結，把目前的所有網頁 app 做一個索引頁，也方便我每次做測試。
  未完成的就標註『測試中』」
- 選單 Share 組（main._SM_SHARE）最後一項；頁面 templates/apps.html，樣式 static/css/apps.css。
- 每個 App：status＝LIVE（已上線）或 TESTING（測試中）；tests＝測試用網址（例如 ?preview、?sim）；
  files＝這個 App 的檔案，頁面上的「幾月幾日更新」取這些檔案最後修改的日期（每次改了就知道要再測哪一個）。
- note＝最近改了什麼、現在要測什麼；App 有新變化時順手更新這裡。
- 頁面 noindex、不放 sitemap（列了測試中的 App 和測試網址）。
- 沒列：補助小幫手的「申請流程漫畫」確認頁（/subsidy?preview=1）——John 12-23「選單不建連結，我用連結去確認」。
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from app import settings

LIVE = "已上線"
TESTING = "測試中"

APPS: List[Dict[str, Any]] = [
    {"key": "hearing-test", "title": "線上聽力測驗", "url": "/hearing-test", "icon": "headphones", "status": LIVE,
     "desc": "戴上耳機約 5 分鐘，左右耳各 7 個頻率，結果畫成估算聽力圖、可以列印；登入會員可以選擇存起來。僅供參考。",
     "files": ["templates/hearing_test.html", "static/js/hearing-test.js"]},
    {"key": "hearing-sim", "title": "聽損模擬", "url": "/hearing-sim", "icon": "waves", "status": LIVE,
     "desc": "戴上耳機，聽聽看聽力變差時，說話聲、門鈴、鳥叫、電器嗶聲會變成什麼樣子。",
     "files": ["templates/hearing_sim.html", "static/js/hearing-sim.js"]},
    {"key": "subsidy", "title": "補助小幫手", "url": "/subsidy", "icon": "clipboard", "status": LIVE,
     "desc": "回答幾個問題，看看可能適用哪些助聽器補助，並連到主管機關的官方說明。答案不會上傳。",
     "files": ["templates/subsidy.html", "static/js/subsidy.js"]},
    {"key": "booking", "title": "線上預約", "url": "/booking", "icon": "calendar", "status": LIVE,
     "desc": "選日期與時段，門市人員會打電話確認；行動不便的長輩可以改預約到府服務。",
     "files": ["templates/booking.html", "app/booking.py"],
     "tests": [("到府服務", "/home-visit")]},
    {"key": "member", "title": "會員中心", "url": "/member", "icon": "user", "status": LIVE,
     "desc": "用 LINE 或 Google 登入：集點、每日聽練連續天數、聽力測驗紀錄。",
     "files": ["templates/member_account.html", "templates/member_login.html", "app/member.py"],
     "tests": [("登入頁", "/member/login")]},
    {"key": "practice", "title": "每日聽練", "url": "/practice/", "icon": "volume", "status": TESTING,
     "desc": "每天 1～3 分鐘的聽覺小練習：在雜音裡聽數字、分辨高低音、數數有幾聲；練完打卡，累積連續天數。",
     "files": ["practice/index.html", "practice/practice.js", "practice/practice.css"]},
    {"key": "noise", "title": "噪音中聽數字", "url": "/hearing-test/noise", "icon": "headset", "status": TESTING,
     "desc": "戴上耳機，在雜音裡聽三個數字，了解在吵雜環境中聽話的情況，約 4 分鐘。還沒有判讀標準，結果只供參考。",
     "files": ["templates/noise_test.html", "static/js/noise-test.js"],
     "tests": [("門市校正模式", "/hearing-test/noise?pilot=1")]},
    {"key": "exercise", "title": "每日動一動（長者體操）", "url": "/exercise/", "icon": "users", "status": TESTING,
     "desc": "跟著教練做簡單的坐姿、站姿運動，鏡頭看動作、幫你數次數；還有拍泡泡小遊戲。鏡頭影像只在裝置上處理。",
     "note": "審核中的遊戲（踏步環島、坐著跳繩、左閃右閃、踏步環島＋閃樹枝，坐著／站著）和還沒上架的動作，要用「審核模式」才看得到。",
     "files": ["exercise/index.html", "exercise/exercise.js", "exercise/game.js", "exercise/exercise.css",
               "exercise/moves/index.json"],
     "tests": [("審核模式（全部動作和遊戲）", "/exercise/?preview")]},
    {"key": "street", "title": "街景踏步", "url": "/exercise/street.html", "icon": "pin", "status": TESTING,
     "desc": "兩隻手擺動、肩膀左右晃，就沿著街景往前走；擺得快走得快，停下來就停。路邊會冒出老闆、小狗、小貓，伸手摸一下。",
     "note": "路線：淡水金色水岸 243 公尺（12-30 換成 3D 版）、墾丁大街 248 公尺。可選長度：半程／全程；淡水可選約 2 倍、3 倍，墾丁等重複區段做好才能選。擎天崗製作中。",
     "files": ["exercise/street.html", "exercise/street.js", "exercise/street.css", "exercise/street-pals.js"],
     "tests": [("墾丁大街", "/exercise/street.html?route=kenting"),
               ("淡水舊版 303 公尺", "/exercise/street.html?route=tamsui_ai"),
               ("不開鏡頭（假人自己走）", "/exercise/street.html?sim"),
               ("顯示數字", "/exercise/street.html?debug")]},
]


def _updated(files: List[str]) -> Optional[datetime]:
    times = []
    for f in files:
        p = Path(settings.ROOT) / f
        try:
            times.append(p.stat().st_mtime)
        except OSError:
            continue
    return datetime.fromtimestamp(max(times)) if times else None


def apps() -> List[Dict[str, Any]]:
    """測試中的排前面（John 常要測的），同一組照最近更新排。"""
    out = []
    for a in APPS:
        b = dict(a)
        b["updated"] = _updated(a["files"])
        b["tests"] = a.get("tests", [])
        b["testing"] = a["status"] == TESTING
        out.append(b)
    out.sort(key=lambda b: (not b["testing"], -(b["updated"].timestamp() if b["updated"] else 0)))
    return out
