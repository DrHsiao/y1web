import re
import unittest

from app import subsidy_flow as sf


class SubsidyFlow(unittest.TestCase):
    """補助小幫手的申請流程漫畫（John 12-21）。"""

    def test_steps(self):
        keys = [s["key"] for p in sf.PARTS for s in p["steps"]]
        self.assertEqual(len(keys), len(set(keys)))
        self.assertEqual([p["no"] for p in sf.PARTS], ["第一段", "第二段"])
        for s in (s for p in sf.PARTS for s in p["steps"]):
            self.assertIn(s["place"], sf.PLACES, s["key"])
            for k in ("title", "text", "alt"):
                self.assertTrue(s.get(k), (s["key"], k))
        self.assertEqual(sf.PARTS[-1]["steps"][-1]["place"], "done")

    def test_no_amounts(self):
        """和補助小幫手一樣不寫金額。"""
        text = " ".join(str(v) for p in sf.PARTS for s in p["steps"] for v in s.values()) + " ".join(sf.LAWS) \
            + " ".join(a["q"] for a in sf.ASK)
        self.assertIsNone(re.search(r"\d[\d,]*\s*元|新臺幣|NT\$|0 元|免費", text))

    def test_taipei_marked(self):
        """臺北市自己的作法只放在 taipei 欄（頁面上標「臺北市」），其他欄寫中央的規定。"""
        for s in (s for p in sf.PARTS for s in p["steps"]):
            for k in ("title", "text", "bring", "note", "tip", "warn"):
                self.assertNotIn("臺北市", s.get(k, ""), (s["key"], k))
                self.assertNotIn("台北富邦", s.get(k, ""), (s["key"], k))

    def test_ask(self):
        """確認頁（?preview=1，12-23）要請教的題目：每一題都指到存在的格子或補助說明，格子上的「待確認」和題號對得起來。"""
        keys = {s["key"] for p in sf.PARTS for s in p["steps"]}
        asks = sf.ask()
        self.assertEqual([a["n"] for a in asks], list(range(1, len(sf.ASK) + 1)))
        marked = {s["key"]: s["asks"] for p in sf.parts() for s in p["steps"]}
        for a in asks:
            self.assertTrue(a["q"])
            self.assertTrue(a["where"])                     # 格子（steps）或補助說明（posts）至少一個
            self.assertLessEqual(set(a.get("steps", [])), keys)
            for w in a["where"]:
                if "key" in w:
                    self.assertIn(a["n"], marked[w["key"]])
                    self.assertEqual(w["href"], f"#step-{w['key']}")
                else:
                    self.assertRegex(w["href"], r"^#post-[a-z0-9-]+$")
                    self.assertTrue(w["label"])
        self.assertEqual(asks[0]["where"], [{"href": "#step-c5", "key": "c5", "label": "第一段第 5 格"}])

    def test_contracted_shop(self):
        """12-23 John：門市是臺北市的特約輔具供應單位 → 第二段第 7 格是「門市幫您送請款」（在門市），臺北市的代償墊付寫在 taipei 欄。"""
        s7 = next(s for s in sf.PARTS[1]["steps"] if s["key"] == "s7")
        self.assertEqual((s7["place"], s7["title"]), ("shop", "門市幫您送請款"))
        self.assertIn("特約輔具供應單位", s7["taipei"])
        steps = [s for p in sf.PARTS for s in p["steps"]]
        # 臺北市的輔具補助是社會局核定、請款，不是區公所（12-21 版照舊的福利簡介寫區公所）
        for s in steps:
            if s["key"].startswith("s"):
                self.assertNotIn("區公所", " ".join(str(s.get(k, "")) for k in ("place_label", "text", "taipei")), s["key"])

    def test_images_square(self):
        from PIL import Image
        for p in sf.parts():
            for s in p["steps"]:
                if s["img"]:
                    with Image.open(sf.IMG_DIR / f"{s['key']}.webp") as im:
                        self.assertEqual(im.size[0], im.size[1], s["key"])


if __name__ == "__main__":
    unittest.main()
