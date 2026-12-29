#!/usr/bin/env python3
"""
exercise_moves.py — 長者體操（試作）：動作腳本 → 火柴人關節點軌跡（exercise/moves/*.json）

John 2026-12-11（docs/長者體操_規劃.md v2.5）：
  動作照權威機構的文字（國健署等），不自己編；文字先寫成「動作腳本」，程式畫成火柴人；
  網頁的教練動畫、人形外框、比對標準，以及之後給工作室生成店長影片的骨架影片，全部從這裡產生（同一個標準答案）。

做法：
- 一個簡單的 3D 骨架（單位＝軀幹長：骨盆中心到頸根＝1），用角度或「手要放到哪裡」（兩節手臂的反向運動學）擺姿勢；
- 關鍵姿勢之間用平滑曲線插值角度，每秒 16 格（和 Wan 2.2 一樣），投影成鏡頭從正前方稍微往下看的 2D；
- 每個動作只輸出「做一次」（一個循環）：網頁循環播放 reps 次，長輩沒跟上時在「停住」那段等他。
- 關節點順序照 OpenPose 18 點（工作室畫 DWPose 風格骨架影片用同一份）：
  nose, neck, r_sho, r_elb, r_wri, l_sho, l_elb, l_wri, r_hip, r_knee, r_ank, l_hip, l_knee, l_ank, r_eye, l_eye, r_ear, l_ear
  座標：x 往畫面右（＝本人的左邊，鏡頭面對本人、沒鏡像），y 往上。

用法：./venv/bin/python scripts/exercise_moves.py            寫出 exercise/moves/*.json 與 index.json（含組合操 combos）
      ./venv/bin/python scripts/exercise_moves.py --png DIR  另外畫每個動作的關鍵格（自己檢查用）
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "exercise" / "moves"

FPS = 16
PITCH = math.radians(15)          # 鏡頭在前方稍高、往下看 15 度：往鏡頭伸的大腿投影後會比髖低一點，和真實鏡頭一樣

# 身體比例（軀幹長＝1）
TORSO, NECK_NOSE, SHO_HALF, HIP_HALF = 1.0, 0.41, 0.36, 0.17
# 臉的點（相對脖子）。12-12：店長定裝照用 MediaPipe 量，正面平視時鼻子在肩線上方約 0.43 軀幹長、眼睛再高 0.08、耳朵在兩者中間；
# 原本的頭太低、耳朵比眼睛高，影片模型把它當成低頭，三支示範片店長都在看地上。
EYE_UP, EYE_HALF, EAR_UP, EAR_HALF = 0.075, 0.075, -0.015, 0.135   # 12-11 以前是 NECK_NOSE 0.30、0.06／0.06／0.03／0.13
OVERHEAD_UP = 0.92                # 雙手交握舉高時手的高度（脖子上方），和頭的比例分開，改頭不會改到動作
UPPER_ARM, FOREARM, THIGH, SHIN, ANKLE_H = 0.55, 0.50, 0.82, 0.85, 0.08
SEAT = ANKLE_H + SHIN                     # 坐姿：大腿水平、小腿垂直時的骨盆高度
STAND = ANKLE_H + SHIN + THIGH            # 站直的骨盆高度

NAMES = ["nose", "neck", "r_sho", "r_elb", "r_wri", "l_sho", "l_elb", "l_wri", "r_hip", "r_knee", "r_ank",
         "l_hip", "l_knee", "l_ank", "r_eye", "l_eye", "r_ear", "l_ear"]

Vec = Tuple[float, float, float]


# ── 小型向量工具（不用 numpy，官網的 venv 沒裝） ─────────────────────
def add(a: Vec, b: Vec) -> Vec: return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a: Vec, b: Vec) -> Vec: return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def mul(a: Vec, k: float) -> Vec: return (a[0] * k, a[1] * k, a[2] * k)
def dot(a: Vec, b: Vec) -> float: return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def norm(a: Vec) -> float: return math.sqrt(dot(a, a))
def unit(a: Vec) -> Vec:
    n = norm(a)
    return (0.0, 0.0, 0.0) if n == 0 else mul(a, 1 / n)
def lerp(a: Vec, b: Vec, t: float) -> Vec: return add(a, mul(sub(b, a), t))


def matmul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def apply(m, v: Vec) -> Vec:
    return (m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
            m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
            m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2])


def rotx(a):  # 正值：上方往 +z（往前、往鏡頭）倒
    c, s = math.cos(a), math.sin(a)
    return [[1, 0, 0], [0, c, -s], [0, s, c]]


def roty(a):
    c, s = math.cos(a), math.sin(a)
    return [[c, 0, s], [0, 1, 0], [-s, 0, c]]


def rotz(a):  # 正值：上方往 -x（本人的右邊）倒
    c, s = math.cos(a), math.sin(a)
    return [[c, -s, 0], [s, c, 0], [0, 0, 1]]


def limb_dir(elev_deg: float, plane_deg: float, side: int) -> Vec:
    """四肢方向（身體座標）：elev 0＝往下、90＝水平、180＝往上；plane 0＝往外側、90＝往前、180＝往內側、-90＝往後。"""
    th, ph = math.radians(elev_deg), math.radians(plane_deg)
    return (side * math.sin(th) * math.cos(ph), -math.cos(th), math.sin(th) * math.sin(ph))


def two_bone(root: Vec, target: Vec, a: float, b: float, pole: Vec) -> Tuple[Vec, Vec]:
    """兩節（上臂＋前臂）反向運動學：回 (手肘, 手腕)。pole＝手肘大概要往哪邊彎。"""
    d_vec = sub(target, root)
    d = max(abs(a - b) + 1e-3, min(a + b - 1e-3, norm(d_vec)))
    u = unit(d_vec)
    w = sub(pole, mul(u, dot(pole, u)))
    if norm(w) < 1e-6:
        w = (0.0, 0.0, 1.0)
    w = unit(w)
    cos_a = max(-1.0, min(1.0, (a * a + d * d - b * b) / (2 * a * d)))
    sin_a = math.sqrt(1 - cos_a * cos_a)
    elbow = add(root, add(mul(u, a * cos_a), mul(w, a * sin_a)))
    return elbow, add(root, mul(u, d))


def smooth(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


# ── 姿勢 ───────────────────────────────────────────────────────
# 一個姿勢＝dict：
#   mode: "seated" | "standing"
#   lean / bend / rot：軀幹往前傾、往本人左邊彎、往本人左邊轉（度）
#   seated 的腳：legs={"l": {"thigh": (elev, plane), "shin": (elev, plane)}, "r": {...}}
#   standing 的腳：knee_fwd（小腿往前傾）、hip_back（大腿往後傾）（度，兩腳一樣）
#     12-14 加（動作庫存的站姿動作）：rise（踮腳尖，整個人往上）、shift（骨盆往本人左邊移）、
#     step={"l": (往外, 往前)}（這隻腳踩到哪裡，腳重新算膝蓋）、free={"l": {"thigh": (elev, plane), "shin": (...), "w": 0～1}}（這隻腳抬起來）
#     站坐慢動作也用 standing：hip_back 90＝大腿水平、屁股在椅面上
#   手：arms={"l": {"target": 函式(body)->點, "pole": 向量}, "r": {...}}；target 依當下身體算（放大腿、扶椅背、舉過頭）
NUM_KEYS = ("lean", "bend", "rot", "knee_fwd", "hip_back", "rise", "shift")


def body_frame(p: Dict[str, Any]) -> Dict[str, Any]:
    """依姿勢算出骨盆、腳、軀幹（手臂另外算，因為手的目標會依身體決定）。"""
    b: Dict[str, Any] = {}
    if p["mode"] == "seated":
        pelvis = (0.0, SEAT, 0.0)
        for s, side in (("l", 1), ("r", -1)):
            hip = (side * HIP_HALF, SEAT, 0.0)
            leg = p["legs"][s]
            knee = add(hip, mul(limb_dir(*leg["thigh"], side), THIGH))
            ank = add(knee, mul(limb_dir(*leg["shin"], side), SHIN))
            b[s + "_hip"], b[s + "_knee"], b[s + "_ank"] = hip, knee, ank
    else:
        a, bb = math.radians(p.get("knee_fwd", 0)), math.radians(p.get("hip_back", 0))
        for s, side in (("l", 1), ("r", -1)):
            ank = (side * 0.20, ANKLE_H, 0.0)
            knee = add(ank, (side * -0.01, SHIN * math.cos(a), SHIN * math.sin(a)))
            hip = add(knee, (side * -0.02, THIGH * math.cos(bb), -THIGH * math.sin(bb)))
            b[s + "_hip"], b[s + "_knee"], b[s + "_ank"] = hip, knee, ank
        pelvis = mul(add(b["l_hip"], b["r_hip"]), 0.5)
        rise, shift = p.get("rise", 0), p.get("shift", 0)
        if rise or shift:                                # 踮腳尖：整個人往上；跨步：骨盆往旁邊移
            d = (shift, rise, 0.0)
            pelvis = add(pelvis, d)
            for s in ("l", "r"):
                b[s + "_hip"] = add(b[s + "_hip"], d)
                b[s + "_knee"], b[s + "_ank"] = add(b[s + "_knee"], (0.0, rise, 0.0)), add(b[s + "_ank"], (0.0, rise, 0.0))
        for s, side in (("l", 1), ("r", -1)):
            st = p.get("step", {}).get(s, (0.0, 0.0))
            if shift or any(abs(v) > 1e-9 for v in st):  # 腳踩的位置變了 → 從髖到腳踝重新算膝蓋（膝蓋往前彎）
                ank = (side * (0.20 + st[0]), ANKLE_H + rise, st[1])
                b[s + "_knee"], b[s + "_ank"] = two_bone(b[s + "_hip"], ank, THIGH, SHIN, (0.0, 0.0, 1.0))
            fr = p.get("free", {}).get(s)
            if fr and fr.get("w", 1) > 0:                # 這隻腳抬起來（側抬腿、單腳站）：從髖用角度算
                kf = add(b[s + "_hip"], mul(limb_dir(*fr["thigh"], side), THIGH))
                af = add(kf, mul(limb_dir(*fr["shin"], side), SHIN))
                w = fr.get("w", 1)
                b[s + "_knee"], b[s + "_ank"] = lerp(b[s + "_knee"], kf, w), lerp(b[s + "_ank"], af, w)
    rt = matmul(roty(math.radians(p.get("rot", 0))),
                matmul(rotz(-math.radians(p.get("bend", 0))), rotx(math.radians(p.get("lean", 0)))))
    neck = add(pelvis, apply(rt, (0, TORSO, 0)))
    b.update(pelvis=pelvis, neck=neck, rt=rt,
             l_sho=add(neck, apply(rt, (SHO_HALF, -0.04, 0))), r_sho=add(neck, apply(rt, (-SHO_HALF, -0.04, 0))),
             nose=add(neck, apply(rt, (0, NECK_NOSE, 0.10))),
             l_eye=add(neck, apply(rt, (EYE_HALF, NECK_NOSE + EYE_UP, 0.08))), r_eye=add(neck, apply(rt, (-EYE_HALF, NECK_NOSE + EYE_UP, 0.08))),
             l_ear=add(neck, apply(rt, (EAR_HALF, NECK_NOSE + EAR_UP, -0.02))), r_ear=add(neck, apply(rt, (-EAR_HALF, NECK_NOSE + EAR_UP, -0.02))))
    return b


# 手的目標（依當下的身體算）
def on_thigh(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """手放在大腿上（大腿中段、上面一點）。"""
    return lambda b: add(lerp(b[side + "_hip"], b[side + "_knee"], 0.55), (0.0, 0.07, 0.0))


def seat_edge(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """手抓椅面兩側（抬腿時穩住身體）。"""
    sgn = 1 if side == "l" else -1
    return lambda b: (sgn * 0.34, SEAT + 0.02, 0.18)


def overhead(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """雙手交握舉過頭（兩手在頭頂上方會合）。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b["neck"], apply(b["rt"], (sgn * 0.03, OVERHEAD_UP, 0.06)))


# 站姿：椅子放在本人的右邊，右手扶椅背。12-11 修：原本 (-0.78, 1.52) 太低太遠（肩到椅背 1.30＞手長 1.05），
# 站直時手碰不到、蹲下才碰到 → 改成一般餐椅椅背高（約 1.8 個軀幹長≈90 公分）、靠近一點、稍微在身體前面，站直時手肘微彎。
CHAIR_TOP: Vec = (-0.66, 1.80, 0.10)


def chair_back(_side: str) -> Callable[[Dict[str, Any]], Vec]:
    return lambda b: CHAIR_TOP


def on_waist(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """手叉腰。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b["pelvis"], apply(b["rt"], (sgn * 0.27, 0.22, 0.04)))


POLE_OUT = {"l": (1.0, -0.3, -0.6), "r": (-1.0, -0.3, -0.6)}       # 手肘往外、往後彎
POLE_DOWN = {"l": (0.4, -1.0, -0.3), "r": (-0.4, -1.0, -0.3)}      # 手肘往下
POLE_WIDE = {"l": (1.0, 0.1, -0.2), "r": (-1.0, 0.1, -0.2)}        # 手肘往外打開（梳頭）
POLE_BACK = {"l": (0.3, 0.0, -1.0), "r": (-0.3, 0.0, -1.0)}        # 手肘往後（手在身體兩側畫圈）


# 12-13 第 1、2 週的新動作（docs/長者體操_規劃.md G2）
def over_head_across(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """一手高舉過頭、往對側伸（左右彎個腰）：手在頭頂上方再往另一邊一點，手臂打直。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b["neck"], apply(b["rt"], (-sgn * 0.12, 0.98, 0.02)))


def on_head(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """雙手摸頭（梳梳頭）：手放頭頂兩側。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b["neck"], apply(b["rt"], (sgn * 0.13, NECK_NOSE + 0.24, -0.02)))


def reach_out(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """手往旁邊伸到最遠，和肩膀一樣高（大展伸手改成往旁邊，鏡頭才看得到）。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b[side + "_sho"], (sgn * 1.02, -0.02, 0.08))


CIRCLE_R = 0.18


def circle_at(side: str, phi: float) -> Callable[[Dict[str, Any]], Vec]:
    """雙手畫圈圈：拳頭在椅子兩側往前畫圈（上→前→下→後），像推輪椅。phi＝0 在最上面。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b[side + "_sho"], (sgn * 0.10, -0.80 + CIRCLE_R * math.cos(phi), 0.10 + CIRCLE_R * math.sin(phi)))


def arm(side: str, target: Callable, pole: Optional[Dict[str, Vec]] = None) -> Dict[str, Any]:
    return {"target": target(side), "pole": (pole or POLE_OUT)[side]}


def solve(p: Dict[str, Any], targets: Dict[str, Vec]) -> Dict[str, Vec]:
    """身體＋手 → 3D 關節點。targets：每隻手的目標點（已插值好的）。"""
    b = body_frame(p)
    for s in ("l", "r"):
        pole = apply(b["rt"], p["arms"][s]["pole"])
        b[s + "_elb"], b[s + "_wri"] = two_bone(b[s + "_sho"], targets[s], UPPER_ARM, FOREARM, pole)
    return b


def project(v: Vec) -> Tuple[float, float]:
    return (round(v[0], 4), round(v[1] * math.cos(PITCH) - v[2] * math.sin(PITCH), 4))


def interp_pose(a: Dict[str, Any], b: Dict[str, Any], t: float) -> Dict[str, Any]:
    p = dict(b)
    for k in NUM_KEYS:
        p[k] = a.get(k, 0) + (b.get(k, 0) - a.get(k, 0)) * t
    if a["mode"] == "seated" and b["mode"] == "seated":
        p["legs"] = {s: {seg: tuple(x + (y - x) * t for x, y in zip(a["legs"][s][seg], b["legs"][s][seg]))
                         for seg in ("thigh", "shin")} for s in ("l", "r")}
    if a["mode"] == "standing" and b["mode"] == "standing" and any(k in a or k in b for k in ("step", "free")):
        z = (0.0, 0.0)
        p["step"] = {s: tuple(x + (y - x) * t for x, y in zip(a.get("step", {}).get(s, z), b.get("step", {}).get(s, z)))
                     for s in ("l", "r")}
        fa, fb, free = a.get("free", {}), b.get("free", {}), {}
        for s in ("l", "r"):
            if s in fa or s in fb:                      # 沒抬的那一頭用同樣角度、w＝0（腳還在地上）
                A, B = fa.get(s) or dict(fb[s], w=0), fb.get(s) or dict(fa[s], w=0)
                free[s] = {k: tuple(x + (y - x) * t for x, y in zip(A[k], B[k])) for k in ("thigh", "shin")}
                free[s]["w"] = A.get("w", 1) + (B.get("w", 1) - A.get("w", 1)) * t
        p["free"] = free
    return p


# ── 動作腳本 ─────────────────────────────────────────────────────
HPA_SEATED = {"org": "衛生福利部國民健康署", "title": "長者坐著動，也能動得好！（6 式坐姿訓練）", "date": "2021-07-12",
              "url": "https://mohw.gov.tw/cp-2704-61959-1.html"}
HPA_DONGDONG = {"org": "衛生福利部國民健康署", "title": "長者「動動生活」運動手冊",
                "url": "https://www.mohw.gov.tw/fp-3569-38873-1.html"}

NIA_WTG = {"org": "美國國家衰老研究所（NIA）", "title": "Workout to Go（NIH Publication No. 11-4258，2015）",
           "url": "https://www.govinfo.gov/content/pkg/GOVPUB-HE20-PURL-gpo62941/pdf/GOVPUB-HE20-PURL-gpo62941.pdf"}

SEATED_LEGS = {"l": {"thigh": (90, 82), "shin": (0, 90)}, "r": {"thigh": (90, 82), "shin": (0, 90)}}


def seated(**kw) -> Dict[str, Any]:
    p = {"mode": "seated", "lean": 8, "legs": json.loads(json.dumps(SEATED_LEGS)),
         "arms": {"l": arm("l", on_thigh), "r": arm("r", on_thigh)}}
    p.update(kw)
    return p


def standing(**kw) -> Dict[str, Any]:
    p = {"mode": "standing", "lean": 0, "arms": {"l": arm("l", on_waist), "r": arm("r", chair_back, POLE_DOWN)}}
    p.update(kw)
    return p


def lift(side: str) -> Dict[str, Any]:
    legs = json.loads(json.dumps(SEATED_LEGS))
    legs[side] = {"thigh": (128, 85), "shin": (18, -90)}
    return seated(legs=legs, arms={"l": arm("l", seat_edge), "r": arm("r", seat_edge)})


SEATED_HANDS_ON_SEAT = seated(arms={"l": arm("l", seat_edge), "r": arm("r", seat_edge)})


def bend_up(side: str) -> Dict[str, Any]:
    """左右彎個腰：side 手舉高過頭，身體往另一邊彎 20 度；另一手留在大腿。"""
    other = "r" if side == "l" else "l"
    return seated(bend=-20 if side == "l" else 20,
                  arms={side: arm(side, over_head_across), other: arm(other, on_thigh)})


def reach(side: str) -> Dict[str, Any]:
    """大展伸手：side 手往旁邊伸到最遠，身體跟著往那邊伸 15 度；另一手留在大腿。"""
    other = "r" if side == "l" else "l"
    return seated(bend=15 if side == "l" else -15, arms={side: arm(side, reach_out), other: arm(other, on_thigh)})


def circles(phi: float) -> Dict[str, Any]:
    return seated(arms={s: {"target": circle_at(s, phi), "pole": POLE_BACK[s]} for s in ("l", "r")})


FISTS_AT_SIDES = circles(0.0)
COMB = seated(arms={"l": arm("l", on_head, POLE_WIDE), "r": arm("r", on_head, POLE_WIDE)})


# ── 12-14 動作庫存（第 3～11 週，John 12-14：「都可以加入庫存的運動，包含火柴人」）的姿勢 ──
def other(side: str) -> str:
    return "r" if side == "l" else "l"


def knee_out(side: str) -> Dict[str, Any]:
    """坐著伸直膝蓋：這隻腳往前伸直到和椅面差不多高；雙手扶椅面兩側。"""
    legs = json.loads(json.dumps(SEATED_LEGS))
    legs[side] = {"thigh": (96, 86), "shin": (80, 90)}
    return seated(legs=legs, arms={"l": arm("l", seat_edge), "r": arm("r", seat_edge)})


def reach_back(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """扭扭腰：手往身體旁邊、斜後方伸（像拿放在旁邊後面的衛生紙）。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b[side + "_sho"], apply(b["rt"], (sgn * 0.35, -0.75, -0.45)))


def twist(side: str) -> Dict[str, Any]:
    """扭扭腰：身體往 side 那邊轉 35 度、頭跟著；side 手往旁邊後面伸，另一手放到 side 那邊的大腿上。"""
    return seated(rot=35 if side == "l" else -35,
                  arms={side: arm(side, reach_back, POLE_DOWN), other(side): {"target": on_thigh(side), "pole": POLE_OUT[other(side)]}})


def behind_head(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """轉體抬個腿：雙手放頭後（手肘打開）。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b["neck"], apply(b["rt"], (sgn * 0.09, NECK_NOSE + 0.08, -0.14)))


HANDS_HEAD = seated(arms={"l": arm("l", behind_head, POLE_WIDE), "r": arm("r", behind_head, POLE_WIDE)})


def twist_knee(side: str) -> Dict[str, Any]:
    """轉體抬個腿（6 式 五）：身體轉向 side、稍微往前，抬高 side 的大腿，讓對側手肘靠近膝蓋。"""
    legs = json.loads(json.dumps(SEATED_LEGS))
    legs[side] = {"thigh": (130, 75), "shin": (20, -90)}
    return seated(rot=30 if side == "l" else -30, lean=18, legs=legs, arms=HANDS_HEAD["arms"])


def at_shoulder(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """雙手舉過頭的準備：手在肩膀旁邊、掌心朝前、手肘往下。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b[side + "_sho"], apply(b["rt"], (sgn * 0.10, 0.02, 0.10)))


def press_up(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """雙手舉過頭：手在頭上方、比肩膀寬一點，手肘微彎。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b["neck"], apply(b["rt"], (sgn * 0.30, 0.90, 0.06)))


SHOULDERS = seated(arms={s: arm(s, at_shoulder, POLE_DOWN) for s in ("l", "r")})
PRESSED = seated(arms={s: arm(s, press_up) for s in ("l", "r")})
LEGS_OUT = {s: {"thigh": (60, 86), "shin": (60, 88)} for s in ("l", "r")}       # 腳伸直、腳跟著地（腳踝運動）


def sit_front(**kw) -> Dict[str, Any]:
    """坐到椅子前半、雙手扶椅面，腳往前伸直（腳踝運動）。"""
    return seated(legs=json.loads(json.dumps(LEGS_OUT)), arms={"l": arm("l", seat_edge), "r": arm("r", seat_edge)}, **kw)


def high_up(side: str) -> Callable[[Dict[str, Any]], Vec]:
    """一手舉到最高（高處尋寶、高抬貴手）。"""
    sgn = 1 if side == "l" else -1
    return lambda b: add(b["neck"], apply(b["rt"], (sgn * 0.16, 1.02, 0.04)))


# 站坐慢動作、高抬貴手：用 standing 的骨架（腳踩地不動），hip_back 90＝屁股坐在椅面上；椅子畫在身後
ST_SIT = standing(knee_fwd=8, hip_back=90, lean=8, arms={"l": arm("l", on_thigh), "r": arm("r", on_thigh)})
ST_LEAN = standing(knee_fwd=14, hip_back=78, lean=34, arms={"l": arm("l", on_thigh), "r": arm("r", on_thigh)})
ST_UP = standing(arms={"l": arm("l", on_thigh), "r": arm("r", on_thigh)})
ST_REACH = standing(arms={"l": arm("l", on_thigh), "r": arm("r", high_up)})

SIDE_LEG = standing(knee_fwd=4, hip_back=4, free={"l": {"thigh": (28, 0), "shin": (28, 0), "w": 1}})
REACH_HIGH = standing(arms={"l": arm("l", high_up), "r": arm("r", chair_back, POLE_DOWN)})
ONE_LEG = standing(free={"l": {"thigh": (52, 90), "shin": (4, 90), "w": 1}})     # 腳離地約一個手掌（鏡頭看得到腳踝抬高）
TIPTOE = standing(rise=0.07)
SIDE_STEP = standing(knee_fwd=6, hip_back=6, shift=0.10, step={"l": (0.30, 0.0)})
DEEP_SQUAT = standing(knee_fwd=45, hip_back=58, lean=36)

# 每個片段：(到哪個姿勢, 秒數, 種類, 口令, 比對[, 選項])；種類 move＝動作中、hold＝停住（比對、數拍子、等長輩）、rest＝回原位
#   選項 {"path": 函式(t)→姿勢}：一段裡連續變化（畫圈），t 從 0 到 1 等速，結束時要等於「到哪個姿勢」
# 每段秒數都要是 0.5 的倍數（背景音樂 120 拍，一拍 0.5 秒，動作才會在拍點上開始；tests/test_exercise.py 會檢查）
# launch：哪一天起出現在選單（網頁照長輩裝置的日期顯示；?preview 全部顯示）；上架 7 天內標 NEW
# 回數不用寫：照 MOVE_SECS 自動算（做完整回，最接近 30 秒）；網頁上長輩可以選「每個動作 30 秒／1 分鐘／1 分半」（回數 ×1／×2／×3）
MOVE_SECS = 30.0          # John 12-14：每個動作縮到 30 秒左右
MOVES: List[Dict[str, Any]] = [
    {
        "id": "stretch-up", "name": "往上伸懶腰", "posture": "seated", "level": "基礎", "launch": "2026-12-11",
        "source": HPA_SEATED, "source_item": "一、往上伸懶腰",
        "howto": "坐穩、身體稍微前傾。雙手手指交握，慢慢往上舉過頭，掌心朝上，停住 3 秒，再慢慢放回大腿。肩膀會痛就不要舉太高。",
        "caution": "肩膀會痛的人，舉到不痛的高度就好。",
        "start": seated(),
        "segments": [
            (seated(), 1.0, "rest", "準備，雙手放大腿", None),
            (seated(arms={"l": arm("l", overhead), "r": arm("r", overhead)}), 2.5, "move", "雙手交握，慢慢往上舉", None),
            (seated(arms={"l": arm("l", overhead), "r": arm("r", overhead)}), 3.0, "hold", "停住",
             {"points": ["l_wri", "r_wri", "l_elb", "r_elb"], "hint": "雙手再往上伸一點"}),
            (seated(), 2.5, "move", "慢慢放下", None),
        ],
    },
    {
        "id": "knee-lift", "name": "坐姿抬起腿", "posture": "seated", "level": "基礎", "launch": "2026-12-11",
        "source": HPA_SEATED, "source_item": "四、坐姿抬起腿",
        "howto": "坐穩，雙手扶著椅面兩側。左腳膝蓋彎著慢慢抬起，停住 3 秒再放下；換右腳。身體保持挺直、不要往後倒。",
        "caution": "髖關節剛開過刀的人，先問醫師。",
        "start": SEATED_HANDS_ON_SEAT,
        "segments": [
            (SEATED_HANDS_ON_SEAT, 1.0, "rest", "雙手扶椅子兩邊", None),
            (lift("l"), 1.5, "move", "抬左腳", None),
            (lift("l"), 3.0, "hold", "停住",
             {"points": ["l_knee", "l_ank"], "hint": "左腳再抬高一點"}),
            (SEATED_HANDS_ON_SEAT, 1.5, "move", "放下", None),
            (SEATED_HANDS_ON_SEAT, 0.5, "rest", "", None),
            (lift("r"), 1.5, "move", "抬右腳", None),
            (lift("r"), 3.0, "hold", "停住",
             {"points": ["r_knee", "r_ank"], "hint": "右腳再抬高一點"}),
            (SEATED_HANDS_ON_SEAT, 1.5, "move", "放下", None),
        ],
    },
    {
        "id": "mini-squat", "name": "扶椅微蹲", "posture": "standing", "level": "基礎", "launch": "2026-12-11",
        "source": HPA_DONGDONG, "source_item": "微蹲（看電視時也可以做）",
        "howto": "站在穩固的椅子旁邊，右手扶椅背、左手叉腰。屁股往後、膝蓋微彎，慢慢蹲低一點，停住 3 秒，再慢慢站直。不用蹲很低。",
        "caution": "膝蓋會痛就蹲淺一點；頭暈就坐下休息。",
        "start": standing(),
        "segments": [
            (standing(), 1.0, "rest", "右手扶好椅背，站直", None),
            (standing(knee_fwd=30, hip_back=35, lean=25), 2.5, "move", "屁股往後，慢慢蹲低一點", None),
            (standing(knee_fwd=30, hip_back=35, lean=25), 3.0, "hold", "停住",
             {"points": ["l_hip", "r_hip"], "hint": "再蹲低一點點"}),
            (standing(), 2.5, "move", "慢慢站直", None),
        ],
    },
    # ── 第 1 週（12-21）：國健署 6 式 二、三 ──
    {
        "id": "side-bend", "name": "左右彎個腰", "posture": "seated", "level": "基礎", "launch": "2026-12-21",
        "source": HPA_SEATED, "source_item": "二、左右彎個腰",
        "howto": "坐穩、身體挺直。左手高舉過頭，身體慢慢往右邊彎，伸展左邊的腰，停住 3 秒，再慢慢回正、把手放下；換右手舉高、往左邊彎。",
        "caution": "腰背剛受過傷或開過刀的人，先問醫師；彎到覺得有點緊就好，屁股不要離開椅子。",
        "start": seated(),
        "segments": [
            (seated(), 1.0, "rest", "準備，雙手放大腿", None),
            (bend_up("l"), 2.0, "move", "左手舉高，往右邊彎", None),
            (bend_up("l"), 3.0, "hold", "停住",
             {"points": ["l_wri", "l_elb"], "hint": "左手再舉高一點，身體往右彎"}),
            (seated(), 2.0, "move", "慢慢回正", None),
            (seated(), 0.5, "rest", "", None),
            (bend_up("r"), 2.0, "move", "右手舉高，往左邊彎", None),
            (bend_up("r"), 3.0, "hold", "停住",
             {"points": ["r_wri", "r_elb"], "hint": "右手再舉高一點，身體往左彎"}),
            (seated(), 2.0, "move", "慢慢回正", None),
        ],
    },
    {
        "id": "comb-hair", "name": "雙手梳梳頭", "posture": "seated", "level": "基礎", "launch": "2026-12-21",
        "source": HPA_SEATED, "source_item": "三、雙手梳梳頭",
        "howto": "坐穩、身體挺直。雙手舉起摸頭頂，像在梳頭髮，兩邊手肘往外打開，停住 3 秒，再慢慢放回大腿。",
        "caution": "肩膀會痛的人，手肘打開到不痛的地方就好。",
        "start": seated(),
        "segments": [
            (seated(), 1.0, "rest", "準備，雙手放大腿", None),
            (COMB, 2.5, "move", "雙手摸頭，手肘打開", None),
            (COMB, 3.0, "hold", "停住",
             {"points": ["l_wri", "r_wri", "l_elb", "r_elb"], "hint": "手肘再往外打開一點"}),
            (seated(), 2.5, "move", "慢慢放下", None),
        ],
    },
    # ── 第 2 週（12-28）：6 式 六、《動動生活》大展伸手 ──
    {
        "id": "arm-circles", "name": "雙手畫圈圈", "posture": "seated", "level": "基礎", "launch": "2026-12-28",
        "source": HPA_SEATED, "source_item": "六、雙手畫圈圈",
        "howto": "坐穩，雙手放在椅子兩側、握拳，兩隻手一起慢慢往前畫大圈，像在推輪椅的輪子。",
        "caution": "肩膀會痛就畫小圈一點。這個動作鏡頭不判斷，跟著教練做就好。",
        "start": FISTS_AT_SIDES,
        "segments": [
            (FISTS_AT_SIDES, 1.0, "rest", "雙手握拳，放在椅子兩側", None),
            (FISTS_AT_SIDES, 4.0, "move", "一起往前畫圈，像推輪椅", None,
             {"path": lambda t: circles(2 * math.pi * 2 * t)}),            # 一段畫兩圈，一圈 2 秒（4 拍）
        ],
    },
    {
        "id": "side-reach", "name": "大展伸手", "posture": "seated", "level": "基礎", "launch": "2026-12-28",
        "source": HPA_DONGDONG, "source_item": "大展伸手（手冊第 16 頁；改成往旁邊伸，鏡頭才看得到）",
        "howto": "坐穩。左手往左邊伸到最遠，像要拿旁邊桌上的東西，身體跟著往左邊伸，停住 3 秒，再慢慢收回來；換右手往右邊伸。"
                 "熟練以後可以再伸遠一點。",
        "caution": "屁股坐穩、不要滑出椅子；伸到覺得有點緊就好，頭暈就停下來。",
        "start": seated(),
        "segments": [
            (seated(), 1.0, "rest", "準備，雙手放大腿", None),
            (reach("l"), 2.0, "move", "左手往左邊伸，伸到最遠", None),
            (reach("l"), 3.0, "hold", "停住",
             {"points": ["l_wri", "l_elb"], "hint": "左手再往外伸一點"}),
            (seated(), 2.0, "move", "慢慢收回來", None),
            (seated(), 0.5, "rest", "", None),
            (reach("r"), 2.0, "move", "右手往右邊伸，伸到最遠", None),
            (reach("r"), 3.0, "hold", "停住",
             {"points": ["r_wri", "r_elb"], "hint": "右手再往外伸一點"}),
            (seated(), 2.0, "move", "慢慢收回來", None),
        ],
    },
    # ── 12-14 動作庫存（docs/長者體操_規劃.md G2 第 3～11 週）：腳本和火柴人先做好，店長示範片 12-14 白天開始做 ──
    #   站姿兩邊輪流的動作（側抬腿、高處尋寶、金雞獨立、旁邊跨一步）：椅子在右邊，先只做離椅子遠的左邊；
    #   換邊要換手扶椅背（椅子換邊、教練片左右翻轉），之後再做。
    # 第 3 週（01-04）
    {
        "id": "knee-extend", "name": "坐著伸直膝蓋", "posture": "seated", "level": "基礎", "launch": "2027-01-04",
        "source": HPA_DONGDONG, "source_item": "等待時刻的腳部運動",
        "howto": "坐穩，整個屁股坐在椅面上，雙手扶著椅面兩側。左腳慢慢抬起、把膝蓋伸直，停住慢慢數，再慢慢放下；換右腳。",
        "caution": "膝蓋會痛就不要伸太直；一開始扶好椅子。",
        "start": seated(),
        "segments": [
            (SEATED_HANDS_ON_SEAT, 0.5, "rest", "雙手扶椅子兩邊", None),
            (knee_out("l"), 1.5, "move", "左腳慢慢伸直", None),
            (knee_out("l"), 4.0, "hold", "停住，慢慢數",
             {"points": ["l_ank", "l_knee"], "hint": "左腳再伸直一點"}),
            (SEATED_HANDS_ON_SEAT, 1.5, "move", "慢慢放下", None),
            (SEATED_HANDS_ON_SEAT, 0.5, "rest", "", None),
            (knee_out("r"), 1.5, "move", "換右腳，慢慢伸直", None),
            (knee_out("r"), 4.0, "hold", "停住，慢慢數",
             {"points": ["r_ank", "r_knee"], "hint": "右腳再伸直一點"}),
            (seated(), 1.5, "move", "慢慢放下，手放回大腿", None),
        ],
    },
    {
        "id": "waist-twist", "name": "扭扭腰", "posture": "seated", "level": "基礎", "launch": "2027-01-04",
        "source": HPA_DONGDONG, "source_item": "扭扭腰，拿衛生紙",
        "howto": "坐穩、屁股不動。身體慢慢轉向右邊，右手往旁邊後面伸，像要拿放在旁邊的衛生紙，停住 10 秒；慢慢轉回來，換左邊。",
        "caution": "腰背剛受過傷或開過刀的人，先問醫師；轉到覺得有點緊就好，不要用力扭。",
        "start": seated(),
        "segments": [
            (seated(), 1.0, "rest", "準備，雙手放大腿", None),
            (twist("r"), 2.0, "move", "身體慢慢轉向右邊", None),
            (twist("r"), 10.0, "hold", "停住，慢慢呼吸",
             {"points": ["r_wri"], "hint": "身體再往右邊轉一點"}),
            (seated(), 2.0, "move", "慢慢轉回來", None),
            (seated(), 0.5, "rest", "", None),
            (twist("l"), 2.0, "move", "換左邊，慢慢轉", None),
            (twist("l"), 10.0, "hold", "停住，慢慢呼吸",
             {"points": ["l_wri"], "hint": "身體再往左邊轉一點"}),
            (seated(), 2.0, "move", "慢慢轉回來", None),
        ],
    },
    # 第 4 週（01-11）：第一個要站起來的動作
    {
        "id": "sit-stand", "name": "站坐慢動作", "posture": "sitstand", "level": "基礎", "launch": "2027-01-11",
        "source": HPA_DONGDONG, "source_item": "站坐，慢動作",
        "howto": "坐在穩固的椅子上，雙腳踩穩。身體稍微往前傾，慢慢站起來，站直停一下；再屁股往後、慢慢坐回椅子上。站和坐都要慢。",
        "caution": "旁邊要有扶手或有人陪著才做；頭暈就坐著休息。",
        "start": ST_SIT, "chair": "seat",
        "segments": [
            (ST_SIT, 1.0, "rest", "坐好，雙腳踩穩", None),
            (ST_LEAN, 1.5, "move", "身體往前傾", None),
            (ST_UP, 3.0, "move", "慢慢站起來", None),
            (ST_UP, 2.0, "hold", "站直",
             {"points": ["l_hip", "r_hip"], "hint": "再站直一點"}),
            (ST_LEAN, 4.0, "move", "屁股往後，慢慢坐下", None),
            (ST_SIT, 2.0, "move", "輕輕坐回椅子", None),
            (ST_SIT, 1.5, "rest", "", None),
        ],
    },
    # 第 5 週（01-18）
    {
        "id": "side-leg-raise", "name": "側抬腿", "posture": "standing", "level": "基礎", "launch": "2027-01-18",
        "source": NIA_WTG, "source_item": "Side Leg Raise（側抬腿）",
        "howto": "站在穩固的椅子旁邊，右手扶椅背、左手叉腰。背挺直、腳尖朝前，左腳慢慢往旁邊抬起來，停一下，再慢慢放下。做完換左手扶椅背、抬右腳。",
        "caution": "站的那隻腳膝蓋微彎、不要鎖死；不用抬很高，身體不要歪。",
        "start": standing(),
        "segments": [
            (standing(), 1.0, "rest", "右手扶好椅背，站直", None),
            (SIDE_LEG, 2.0, "move", "左腳慢慢往旁邊抬", None),
            (SIDE_LEG, 2.0, "hold", "停住",
             {"points": ["l_ank", "l_knee"], "hint": "左腳再往旁邊抬一點"}),
            (standing(), 2.0, "move", "慢慢放下", None),
        ],
    },
    {
        "id": "reach-high", "name": "高處尋寶", "posture": "standing", "level": "基礎", "launch": "2027-01-18",
        "source": HPA_DONGDONG, "source_item": "高處尋寶",
        "howto": "站在穩固的椅子旁邊，右手扶椅背。左手慢慢往上舉到最高，像要拿櫃子上層的東西，在最高的地方停住數到 10，再慢慢放下。做完換手。",
        "caution": "做之前可以先動動肩膀；肩膀會痛的人不要硬舉。",
        "start": standing(),
        "segments": [
            (standing(), 1.0, "rest", "右手扶好椅背，站直", None),
            (REACH_HIGH, 2.0, "move", "左手慢慢舉到最高", None),
            (REACH_HIGH, 10.0, "hold", "停住，數到 10",
             {"points": ["l_wri", "l_elb"], "hint": "左手再往上伸高一點"}),
            (standing(), 2.0, "move", "慢慢放下", None),
        ],
    },
    # 第 6 週（01-25）
    {
        "id": "one-leg-stand", "name": "金雞獨立", "posture": "standing", "level": "基礎", "launch": "2027-01-25",
        "source": HPA_DONGDONG, "source_item": "金雞獨立（另參考 NIA《Workout to Go》Stand on One Foot）",
        "howto": "站在穩固的椅子旁邊，右手扶好椅背。左腳慢慢抬離地面一點點，用右腳站穩，停住 10 秒，再慢慢放下。做完換左手扶、抬右腳。",
        "caution": "一定要扶好椅背；一開始旁邊有人陪著，地板不能濕滑。",
        "start": standing(),
        "segments": [
            (standing(), 1.0, "rest", "右手扶好椅背，站直", None),
            (ONE_LEG, 1.5, "move", "左腳慢慢抬起來", None),
            (ONE_LEG, 10.0, "hold", "站穩，停住 10 秒",
             {"points": ["l_ank", "l_knee"], "hint": "左腳再抬高一點點"}),
            (standing(), 1.5, "move", "慢慢放下", None),
        ],
    },
    # 第 8 週（02-08）
    {
        "id": "ankle-flex", "name": "腳踝運動", "posture": "seated", "level": "基礎", "launch": "2027-02-08",
        "source": NIA_WTG, "source_item": "Ankles（腳踝伸展）",
        "howto": "坐到椅子前半、雙手扶椅面。雙腳往前伸直、腳跟著地，腳尖慢慢往自己勾起來，停住 10 秒；再把腳尖往前壓下去，停住 10 秒。",
        "caution": "這個動作鏡頭不判斷，跟著教練做就好。坐穩，不要滑出椅子；髖關節或背開過刀的人先問醫師。",
        "start": seated(),
        "segments": [
            (SEATED_HANDS_ON_SEAT, 1.0, "rest", "雙手扶椅子兩邊", None),
            (sit_front(), 2.0, "move", "雙腳往前伸直，腳跟著地", None),
            (sit_front(), 10.0, "move", "腳尖往自己勾起來，停住", None),
            (sit_front(), 10.0, "move", "腳尖往前壓下去，停住", None),
            (seated(), 2.0, "move", "腳收回來，手放大腿", None),
        ],
    },
    {
        "id": "toe-stand", "name": "立正踮腳", "posture": "standing", "level": "基礎", "launch": "2027-02-08",
        "source": HPA_DONGDONG, "source_item": "立正，向前看齊（踮腳尖站立；另參考 NIA《Workout to Go》Toe Stand）",
        "howto": "站在穩固的椅子旁邊，右手扶椅背、身體挺直。慢慢踮起腳尖，站高一點，停一下，再慢慢把腳跟放下。",
        "caution": "這個動作鏡頭不判斷，跟著教練做就好。一定要扶好椅背；頭暈就停下來坐著休息。",
        "start": standing(),
        "segments": [
            (standing(), 1.0, "rest", "右手扶好椅背，站直", None),
            (TIPTOE, 1.5, "move", "慢慢踮起腳尖", None),
            (TIPTOE, 2.0, "move", "停住，站穩", None),
            (standing(), 1.5, "move", "腳跟慢慢放下", None),
        ],
    },
    # 第 9 週（02-15）
    {
        "id": "overhead-press", "name": "雙手舉過頭", "posture": "seated", "level": "基礎", "launch": "2027-02-15",
        "source": NIA_WTG, "source_item": "Overhead Arm Raise（雙手舉過頭）",
        "howto": "坐穩，雙手舉到肩膀旁邊、掌心朝前。慢慢把雙手往上推過頭，手肘稍微彎著，停一下，再慢慢放回肩膀旁邊。"
                 "熟練以後可以兩手各拿一瓶裝水的小寶特瓶。",
        "caution": "肩膀會痛的人，舉到不痛的高度就好；拿寶特瓶從小瓶開始。",
        "start": seated(),
        "segments": [
            (seated(), 1.0, "rest", "準備，雙手放大腿", None),
            (SHOULDERS, 1.5, "move", "雙手舉到肩膀旁邊", None),
            (PRESSED, 2.0, "move", "慢慢往上推過頭", None),
            (PRESSED, 2.0, "hold", "停住",
             {"points": ["l_wri", "r_wri", "l_elb", "r_elb"], "hint": "雙手再往上推一點"}),
            (SHOULDERS, 2.0, "move", "慢慢放回肩膀旁邊", None),
            (seated(), 1.5, "move", "手放回大腿", None),
        ],
    },
    {
        "id": "side-step", "name": "旁邊跨一步", "posture": "standing", "level": "進階", "launch": "2027-02-15",
        "source": HPA_DONGDONG, "source_item": "跨步走大路（進階版：向旁側走；改成扶椅背原地往旁邊跨）",
        "howto": "站在穩固的椅子旁邊，右手扶椅背。左腳慢慢往左邊跨一大步，身體跟著移過去、眼睛看前面，停一下，再把左腳收回來。做完換邊。",
        "caution": "旁邊要空出來、不能有東西絆腳；一開始有人陪著。上架前先請物理治療師或職能治療師看過。",
        "start": standing(),
        "segments": [
            (standing(), 1.0, "rest", "右手扶好椅背，站直", None),
            (SIDE_STEP, 2.0, "move", "左腳往旁邊跨一大步", None),
            (SIDE_STEP, 2.0, "hold", "停住，站穩",
             {"points": ["l_ank"], "hint": "左腳再往旁邊跨一點"}),
            (standing(), 2.0, "move", "左腳收回來", None),
        ],
    },
    # 第 10 週（02-22）
    {
        "id": "twist-knee", "name": "轉體抬個腿", "posture": "seated", "level": "進階", "launch": "2027-02-22",
        "source": HPA_SEATED, "source_item": "五、轉體抬個腿",
        "howto": "坐穩，雙手放在頭後面、手肘打開。身體轉向左邊，同時把左腳抬高，讓膝蓋靠近手肘，停住 3 秒，再放下、轉回來；換右邊。",
        "caution": "這是 6 式裡比較難的；腰背、髖關節不舒服的人先問醫師。碰不到手肘沒關係，抬到做得到的高度就好。",
        "start": seated(),
        "segments": [
            (HANDS_HEAD, 1.5, "move", "雙手放到頭後面", None),
            (twist_knee("l"), 2.0, "move", "轉向左邊，抬左腳", None),
            (twist_knee("l"), 3.0, "hold", "停住",
             {"points": ["l_knee", "l_ank"], "hint": "左腳再抬高一點"}),
            (HANDS_HEAD, 1.5, "move", "放下，轉回來", None),
            (twist_knee("r"), 2.0, "move", "轉向右邊，抬右腳", None),
            (twist_knee("r"), 3.0, "hold", "停住",
             {"points": ["r_knee", "r_ank"], "hint": "右腳再抬高一點"}),
            (HANDS_HEAD, 1.5, "move", "放下，轉回來", None),
            (seated(), 1.5, "move", "雙手放回大腿", None),
        ],
    },
    # 第 11 週（03-01）
    {
        "id": "deep-squat", "name": "膝下有黃金", "posture": "standing", "level": "進階", "launch": "2027-03-01",
        "source": HPA_DONGDONG, "source_item": "膝下有黃金（扶著做的基礎版）",
        "howto": "站在穩固的椅子旁邊，右手扶椅背。背挺直，膝蓋彎曲、屁股往後，蹲成半蹲，像要拿櫃子下層的東西，停住 3 秒，再慢慢站直。不要整個蹲坐下去。",
        "caution": "比扶椅微蹲更低，膝蓋會痛就蹲淺一點；一開始有人陪著。上架前先請物理治療師或職能治療師看過。",
        "start": standing(),
        "segments": [
            (standing(), 1.0, "rest", "右手扶好椅背，站直", None),
            (DEEP_SQUAT, 2.5, "move", "屁股往後，慢慢蹲成半蹲", None),
            (DEEP_SQUAT, 3.0, "hold", "停住",
             {"points": ["l_hip", "r_hip"], "hint": "再蹲低一點點"}),
            (standing(), 2.5, "move", "慢慢站直", None),
        ],
    },
    {
        "id": "stand-reach", "name": "高抬貴手", "posture": "sitstand", "level": "基礎", "launch": "2027-03-01",
        "source": HPA_DONGDONG, "source_item": "高抬貴手",
        "howto": "坐在穩固的椅子上。慢慢站起來，右手舉到最高，像要拿放在高處的遙控器，停住數到 10，再把手放下、慢慢坐回椅子上。",
        "caution": "做之前可以先動動肩膀；肩膀會痛的人不要硬舉。站起來頭暈就坐下休息。",
        "start": ST_SIT, "chair": "seat",
        "segments": [
            (ST_SIT, 1.0, "rest", "坐好，雙腳踩穩", None),
            (ST_LEAN, 1.5, "move", "身體往前傾", None),
            (ST_UP, 3.0, "move", "慢慢站起來", None),
            (ST_REACH, 2.0, "move", "右手舉到最高", None),
            (ST_REACH, 10.0, "hold", "停住，數到 10",
             {"points": ["r_wri", "r_elb"], "hint": "右手再往上伸高一點"}),
            (ST_UP, 2.0, "move", "手放下", None),
            (ST_LEAN, 2.0, "move", "屁股往後，慢慢坐下", None),
            (ST_SIT, 2.5, "move", "輕輕坐回椅子", None),
            (ST_SIT, 1.0, "rest", "", None),
        ],
    },
]


# 組合操（John 12-13：「動作都太簡單…是不是挑 2~5 種組合起來？」；規劃 G3「本週操」）：
#   John 12-14：不要太複雜，約 3 個動作、1 分鐘內（COMBO_SECS；tests/test_exercise.py 會檢查）。
#   連著做，音樂不停；換動作時空 COMBO_GAP 秒（8 拍），說下一個是什麼、倒數。每個動作寫明做幾回。
#   先只組「坐著做」的（換成站著要重新校正位置，之後再做）。
#   launch／until：「本週組合操」只在那一週出現（週一到週日）；沒有 until 的上架後一直都在。
COMBO_GAP = 4.0
COMBO_SECS = 60.0
COMBOS: List[Dict[str, Any]] = [
    {"id": "week-1221", "name": "本週組合操", "launch": "2026-12-21", "until": "2026-12-27",       # 這週的 2 個新動作＋抬腿
     "items": [{"id": "comb-hair", "reps": 2}, {"id": "side-bend", "reps": 1}, {"id": "knee-lift", "reps": 1}]},
    {"id": "week-1228", "name": "本週組合操", "launch": "2026-12-28", "until": "2027-01-03",       # 伸懶腰開場＋這週的 2 個新動作
     "items": [{"id": "stretch-up", "reps": 2}, {"id": "arm-circles", "reps": 3}, {"id": "side-reach", "reps": 1}]},
    {"id": "warmup-3", "name": "暖身三式", "launch": "2026-12-21",
     "items": [{"id": "stretch-up", "reps": 2}, {"id": "comb-hair", "reps": 2}, {"id": "knee-lift", "reps": 1}]},
    {"id": "upper-3", "name": "上半身伸展", "launch": "2026-12-28",
     "items": [{"id": "stretch-up", "reps": 2}, {"id": "side-bend", "reps": 1}, {"id": "side-reach", "reps": 1}]},
]


def build_combos(tracks: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
    """組合操 → index.json 的 combos：每個動作的回數、整套大約幾秒（給選單顯示）。"""
    out = []
    for c in COMBOS:
        items = [dict(it) for it in c["items"]]
        secs = sum(len(tracks[it["id"]]["frames"]) / FPS * it["reps"] for it in items) + COMBO_GAP * (len(items) - 1)
        out.append({k: c[k] for k in ("id", "name", "launch", "until") if k in c}
                   | {"posture": tracks[items[0]["id"]]["posture"], "gap": COMBO_GAP, "secs": round(secs), "items": items})
    return out

def chair_of(move: Dict[str, Any]) -> Dict[str, Any]:
    """椅子：站姿在右手邊（椅背）；坐姿在屁股下面。站坐慢動作（standing 骨架、chair="seat"）：椅面照開始坐著時的骨盆高度。"""
    kind = move.get("chair", "side" if move["posture"] == "standing" else "seat")
    if kind == "side":
        return {"top": list(project(CHAIR_TOP))}
    if move["start"]["mode"] == "seated":
        return {"seat": SEAT}
    return {"seat": round(project(body_frame(move["start"])["pelvis"])[1] + SEAT * (1 - math.cos(PITCH)), 4)}


def build(move: Dict[str, Any]) -> Dict[str, Any]:
    """動作腳本 → 一個循環的關節點軌跡和片段表。"""
    frames: List[List[List[float]]] = []
    segs: List[Dict[str, Any]] = []
    prev = move["start"]
    prev_body = body_frame(prev)
    prev_t = {s: prev["arms"][s]["target"](prev_body) for s in ("l", "r")}
    for seg_def in move["segments"]:
        to, secs, kind, cue, cmp = seg_def[:5]
        opts = seg_def[5] if len(seg_def) > 5 else {}
        n = max(1, round(secs * FPS))
        to_body = body_frame(to)
        to_t = {s: to["arms"][s]["target"](to_body) for s in ("l", "r")}
        f0 = len(frames)
        for i in range(n):
            if "path" in opts:                       # 一段裡連續變化（畫圈）
                p = opts["path"]((i + 1) / n)
                pb = body_frame(p)
                j = solve(p, {s: p["arms"][s]["target"](pb) for s in ("l", "r")})
            else:
                t = smooth((i + 1) / n) if kind == "move" else 1.0
                p = interp_pose(prev, to, t)
                p["arms"] = to["arms"]
                j = solve(p, {s: lerp(prev_t[s], to_t[s], t) for s in ("l", "r")})
            frames.append([list(project(j[k])) for k in NAMES])
        seg = {"type": kind, "f0": f0, "f1": len(frames) - 1, "cue": cue}
        if cmp:
            seg["compare"] = {"points": cmp["points"], "hint": cmp["hint"]}
        segs.append(seg)
        prev, prev_t = to, to_t
    anchor = "pelvis" if move["posture"] == "seated" else "ankles"
    return {
        "v": 1, "id": move["id"], "name": move["name"], "posture": move["posture"], "level": move["level"],
        "launch": move["launch"],
        "source": dict(move["source"], item=move["source_item"]), "howto": move["howto"], "caution": move["caution"],
        "reps": max(1, round(MOVE_SECS * FPS / len(frames))), "fps": FPS, "anchor": anchor, "names": NAMES,
        "frames": frames, "segments": segs,
        "chair": chair_of(move),
    }


def draw_png(track: Dict[str, Any], path: Path) -> None:
    """自己檢查用：把每個片段的最後一格畫成一排火柴人。"""
    from PIL import Image, ImageDraw
    idx = [s["f1"] for s in track["segments"]]
    w, h, sc = 260, 420, 150
    img = Image.new("RGB", (w * len(idx), h), "white")
    d = ImageDraw.Draw(img)
    bones = [("neck", "nose"), ("neck", "r_sho"), ("r_sho", "r_elb"), ("r_elb", "r_wri"), ("neck", "l_sho"),
             ("l_sho", "l_elb"), ("l_elb", "l_wri"), ("neck", "r_hip"), ("r_hip", "r_knee"), ("r_knee", "r_ank"),
             ("neck", "l_hip"), ("l_hip", "l_knee"), ("l_knee", "l_ank")]
    ni = {n: i for i, n in enumerate(track["names"])}
    for c, fi in enumerate(idx):
        pts = track["frames"][fi]
        P = lambda n: (c * w + w / 2 + pts[ni[n]][0] * sc, h - 20 - pts[ni[n]][1] * sc)
        d.line([(c * w + 10, h - 20), (c * w + w - 10, h - 20)], fill="#999")
        for a, b in bones:
            col = "#c0392b" if a.startswith("l") or b.startswith("l") else "#2471a3"
            d.line([P(a), P(b)], fill=col, width=5)
        x, y = P("nose")
        d.ellipse([x - 14, y - 14, x + 14, y + 14], outline="#333", width=3)
        d.text((c * w + 8, 6), f"{track['segments'][c]['type']} {track['segments'][c]['cue']}"[:18], fill="#000")
    img.save(path)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--png", type=Path, help="另外畫關鍵格到這個資料夾（自己檢查用）")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    tracks = {}
    for mv in MOVES:
        tr = build(mv)
        tracks[mv["id"]] = tr
        (OUT / f"{mv['id']}.json").write_text(json.dumps(tr, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        cycle = len(tr["frames"]) / FPS                       # 做一回幾秒（網頁照使用者選的長短算時間）
        index.append({k: tr[k] for k in ("id", "name", "posture", "level", "reps", "launch")}
                     | {"cycle": cycle, "secs": round(cycle * tr["reps"]), "source": tr["source"]})
        if args.png:
            args.png.mkdir(parents=True, exist_ok=True)
            draw_png(tr, args.png / f"{mv['id']}.png")
        print(f"{mv['id']}: {len(tr['frames'])} 格（{cycle:.1f} 秒）× {tr['reps']} 回＝{cycle * tr['reps']:.1f} 秒")
    combos = build_combos(tracks)
    for c in combos:
        print(f"組合 {c['id']}：{' → '.join(it['id'] for it in c['items'])}（約 {c['secs']} 秒）")
    (OUT / "index.json").write_text(json.dumps({"v": 1, "moves": index, "combos": combos}, ensure_ascii=False, indent=1),
                                    encoding="utf-8")


if __name__ == "__main__":
    main()
