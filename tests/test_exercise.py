"""長者體操試作頁（/exercise，2026-12-11）：動作資料要和程式對得上、只有這頁開鏡頭和 WebAssembly。"""
import datetime
import hashlib
import json
import re
import unittest

from app import main, settings

EX = settings.ROOT / "exercise"


class Exercise(unittest.TestCase):
    def test_csp_only_adds_wasm(self):
        self.assertIn("'wasm-unsafe-eval'", main.CSP_EXERCISE)
        self.assertNotIn("'wasm-unsafe-eval'", main.CSP)
        self.assertNotIn("'unsafe-eval'", main.CSP_EXERCISE)
        self.assertEqual(main.CSP_EXERCISE.replace("'wasm-unsafe-eval' ", ""), main.CSP)

    def test_moves_data(self):
        idx = json.loads((EX / "moves" / "index.json").read_text())
        self.assertTrue(idx["moves"])
        for m in idx["moves"]:
            tr = json.loads((EX / "moves" / f"{m['id']}.json").read_text())
            names = tr["names"]
            self.assertEqual(len(names), 18, m["id"])
            for n in ("neck", "l_sho", "r_sho", "l_hip", "r_hip", "nose"):
                self.assertIn(n, names)
            self.assertTrue(all(len(f) == 18 for f in tr["frames"]), m["id"])
            self.assertIn(tr["posture"], ("seated", "standing", "sitstand"))   # sitstand：坐著開始、會站起來（12-14）
            self.assertTrue(tr["source"]["url"].startswith("https://"), m["id"])
            segs = tr["segments"]
            self.assertEqual(segs[0]["f0"], 0)
            self.assertEqual(segs[-1]["f1"], len(tr["frames"]) - 1)
            for a, b in zip(segs, segs[1:]):
                self.assertEqual(a["f1"] + 1, b["f0"], m["id"])           # 片段要接起來，不能有洞
            holds = [s for s in segs if s["type"] == "hold"]
            if not holds:                                                  # 畫圈這種鏡頭不判斷的，要先跟長輩說
                self.assertIn("鏡頭不判斷", tr["caution"], m["id"])
            # 每週上新動作（規劃 G2）：上架日是日期；第一批以後都在星期一
            self.assertRegex(m["launch"], r"^20\d\d-\d\d-\d\d$")
            self.assertEqual(m["launch"], tr["launch"])
            if m["launch"] > "2026-12-11":
                self.assertEqual(datetime.date.fromisoformat(m["launch"]).weekday(), 0, f"{m['id']} 上架日不是星期一")
            for s in holds:
                self.assertTrue(s["compare"]["hint"])
                for n in s["compare"]["points"]:
                    self.assertIn(n, names)
            # John 12-14：每個動作 30 秒左右（做完整回，所以 27～31 秒）；選單照 cycle 算使用者選的長短
            self.assertEqual(m["reps"], tr["reps"])
            self.assertEqual(m["cycle"] * tr["fps"], len(tr["frames"]), m["id"])
            self.assertTrue(25 <= m["cycle"] * m["reps"] <= 32, f"{m['id']}：{m['cycle'] * m['reps']} 秒")

    def test_combos(self):
        """組合操（12-13 John：動作太簡單 → 連著做；12-14：約 3 個、1 分鐘內）：動作都要有、同一種姿勢、上架日不早於裡面的動作。"""
        idx = json.loads((EX / "moves" / "index.json").read_text())
        moves = {m["id"]: m for m in idx["moves"]}
        ids = [c["id"] for c in idx["combos"]]
        self.assertTrue(ids)
        self.assertEqual(len(ids), len(set(ids)))
        for c in idx["combos"]:
            items = [moves[it["id"]] for it in c["items"]]
            self.assertTrue(2 <= len(items) <= 3, c["id"])
            secs = sum(moves[it["id"]]["cycle"] * it["reps"] for it in c["items"]) + c["gap"] * (len(items) - 1)
            self.assertLessEqual(secs, 60, f"{c['id']}：{secs} 秒")
            self.assertEqual(c["secs"], round(secs), c["id"])
            self.assertEqual({m["posture"] for m in items}, {c["posture"]}, f"{c['id']}：換姿勢要重新校正，還沒做")
            self.assertGreaterEqual(c["launch"], max(m["launch"] for m in items), c["id"])
            self.assertEqual(datetime.date.fromisoformat(c["launch"]).weekday(), 0, f"{c['id']} 上架日不是星期一")
            if "until" in c:                                                # 本週組合操：週一到週日
                self.assertEqual(datetime.date.fromisoformat(c["until"]) - datetime.date.fromisoformat(c["launch"]),
                                 datetime.timedelta(days=6), c["id"])
            self.assertEqual(c["gap"] % 0.5, 0)                             # 換動作的空檔也要整拍（120 拍＝0.5 秒）
            for it in c["items"]:
                self.assertGreaterEqual(it["reps"], 1)

    def test_page_assets(self):
        html = (EX / "index.html").read_text()
        for ref in re.findall(r'(?:src|href)="([^"?#]+)', html):
            self.assertTrue((EX / ref).is_file(), ref)
        self.assertNotIn("style=", html)                                    # CSP 是 style-src 'self'
        js = (EX / "exercise.js").read_text()
        for ref in re.findall(r'"(\./vendor/[^"]+|models/[^"]+|vendor/[^"]+/wasm)"', js):
            self.assertTrue((EX / ref.lstrip("./")).exists(), ref)
        # 模組（cutout.js、game.js）和網頁用同一個版本號：Cloudflare 快取 .js 4 小時，換版本號才會拿到新的
        tag = re.search(r'exercise\.js\?v=(\w+)', html).group(1)
        imports = re.findall(r'from "\./(\w+\.js)\?v=(\w+)"', js)
        self.assertTrue(imports)
        for name, v in imports:
            self.assertTrue((EX / name).is_file(), name)
            self.assertEqual(v, tag, name)
        model = (EX / "models" / "pose_landmarker_lite.task").read_bytes()
        self.assertEqual(hashlib.sha256(model).hexdigest()[:16], "59929e1d1ee95287")


if __name__ == "__main__":
    unittest.main()


class ExerciseMedia(unittest.TestCase):
    """教練影片（12-12）：media/*.json 每一支都要有檔案、檔名帶雜湊（快取 30 天）、格數和 fps 和動作資料一樣（一格對一格播）。"""

    def test_media_lists(self):
        for idx_file in sorted((EX / "media").glob("*.json")) if (EX / "media").exists() else []:
            if idx_file.name == "bgm.json":                   # 背景音樂另外測
                continue
            idx = json.loads(idx_file.read_text())
            if "moves" not in idx:                            # 街景踏步的路線資料（street-*-road.json），不是教練清單
                continue
            for mid, m in idx["moves"].items():
                tr = json.loads((EX / "moves" / f"{mid}.json").read_text())
                self.assertEqual(m["frames"], len(tr["frames"]), f"{idx_file.name} {mid}")
                self.assertEqual(m["fps"], tr["fps"], f"{idx_file.name} {mid}")
                self.assertRegex(m["src"], r"^media/[a-z0-9-]+-[0-9a-f]{10}\.mp4$")
                data = (EX / m["src"]).read_bytes()
                self.assertEqual(hashlib.sha256(data).hexdigest()[:10], m["src"][-14:-4], f"{mid}：檔名的雜湊和內容不合")
                self.assertRegex(m["bg"], r"^#[0-9a-f]{6}$")

    def test_coaches(self):
        """選教練（12-25）：index.json 的 coaches 每位有 id、名字、拍過的動作；最上層 moves＝第一位（快取裡的舊版程式只看它）；
        店長以外都是 AI 生成的人物，一定要有 ai（網頁會標「AI 生成」）。"""
        for idx_file in sorted((EX / "media").glob("*.json")):
            idx = json.loads(idx_file.read_text())
            if not idx.get("coaches"):
                continue
            coaches = idx["coaches"]
            ids = [c["id"] for c in coaches]
            self.assertEqual(len(ids), len(set(ids)), idx_file.name)
            self.assertEqual(idx["moves"], coaches[0]["moves"], f"{idx_file.name}：moves 要和第一位教練一樣")
            for c in coaches:
                self.assertTrue(c["name"])
                if c["id"] != "mgr":
                    self.assertTrue(c.get("ai"), f"{c['id']} 要標 AI 生成")
                for mid, m in c["moves"].items():
                    tr = json.loads((EX / "moves" / f"{mid}.json").read_text())
                    self.assertEqual(m["frames"], len(tr["frames"]), f"{c['id']} {mid}")
                    self.assertEqual(m["fps"], tr["fps"], f"{c['id']} {mid}")
                    self.assertTrue((EX / m["src"]).is_file(), m["src"])


class ExerciseBgm(unittest.TestCase):
    """背景音樂（12-13，media/bgm.json）：兩個檔都在、檔名帶雜湊；重複範圍在檔案裡；樂句開頭在拍點上；
    慢版和「放慢一點」一樣是 0.75 倍（動作才會在拍點上）。"""

    def test_bgm(self):
        f = EX / "media" / "bgm.json"
        if not f.exists():
            self.skipTest("沒有背景音樂")
        b = json.loads(f.read_text())
        self.assertEqual(b["bpm"], 120)
        self.assertAlmostEqual(b["runAt"] * 2 % 1, 0)             # 樂句開頭在拍點上（一拍 0.5 秒）
        self.assertGreaterEqual(b["runAt"] - 3.2, 0)              # 倒數 3.2 秒從段落裡開始
        js = (EX / "exercise.js").read_text()
        slow = float(re.search(r"const SLOW_RATE = ([\d.]+);", js).group(1))
        for key, k in (("normal", 1), ("slow", slow)):
            v = b[key]
            self.assertEqual(v["k"], k, key)
            self.assertRegex(v["src"], r"^media/bgm-[a-z0-9]+-[0-9a-f]{10}\.mp3$")
            data = (EX / v["src"]).read_bytes()
            self.assertEqual(hashlib.sha256(data).hexdigest()[:10], v["src"][-14:-4], f"{key}：檔名的雜湊和內容不合")
            self.assertLess(v["loopStart"], v["loopEnd"])
            body = (v["loopEnd"] - v["loopStart"]) * k             # 重複一圈換成正常版秒數，要是 8 小節（16 秒）的倍數
            self.assertAlmostEqual(body / 16 % 1, 0, places=6, msg=key)
        for mf in (EX / "moves").glob("*.json"):                  # 每段動作都從拍點開始（一拍＝fps/2 格）
            if mf.name == "index.json":
                continue
            tr = json.loads(mf.read_text())
            for seg in tr["segments"]:
                self.assertEqual(seg["f0"] % (tr["fps"] // 2), 0, f"{mf.name} 片段 {seg['f0']} 不在拍點上")
            self.assertEqual(len(tr["frames"]) % (tr["fps"] // 2), 0, f"{mf.name} 一回的長度不是半拍的倍數")


class ExerciseCutout(unittest.TestCase):
    """去背第二版（12-12，exercise/cutout.js）：改版號要一起換（Cloudflare 會快取 .js 4 小時）、用到的模型都要在。"""

    def test_version_tags_match(self):
        html = (EX / "index.html").read_text()
        js = (EX / "exercise.js").read_text()
        v = re.search(r'exercise\.js\?v=(\w+)', html).group(1)
        self.assertIn(f'"./cutout.js?v={v}"', js, "exercise.js 匯入 cutout.js 的版號要和 index.html 一樣")

    def test_presets_and_models(self):
        src = (EX / "cutout.js").read_text()
        presets = src[src.index("export const PRESETS"):src.index("export const SEG_DEFAULT")]
        names = re.findall(r"^\s+(\w+):\s+\{ label:", presets, re.M)
        self.assertIn("v1", names)                                          # 第一版一定留著（比較、退回用）
        default = re.search(r'SEG_DEFAULT = "(\w+)"', src).group(1)
        self.assertIn(default, names)
        models = dict(re.findall(r'(\w+): "(models/[^"]+)"', src[src.index("const MODELS"):src.index("const DEFAULTS")]))
        for s in set(re.findall(r'src: "(\w+)"', presets)) - {"pose"}:
            self.assertTrue((EX / models[s]).is_file(), f"{s} 的模型 {models[s]} 不在")
        self.assertEqual(re.findall(r'from "([^"]+)"', src), ["./vendor/tasks-vision-1.3.0/vision_bundle.mjs"])
        sums = {"pose_landmarker_lite.task": "59929e1d1ee95287", "pose_landmarker_full.task": "4eaa5eb7a9836522",
                "selfie_segmenter.tflite": "191ac9529ae506ee"}                 # 和 scripts/fetch_exercise_vendor.sh 一樣
        for p in set(re.findall(r'pose: "(\w+)"', presets)):
            f = EX / "models" / f"pose_landmarker_{p}.task"
            self.assertTrue(f.is_file(), f.name)
            self.assertEqual(hashlib.sha256(f.read_bytes()).hexdigest()[:16], sums[f.name])
        f = EX / "models" / "selfie_segmenter.tflite"
        self.assertEqual(hashlib.sha256(f.read_bytes()).hexdigest()[:16], sums[f.name])
