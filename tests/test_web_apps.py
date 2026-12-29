"""網頁 App 一覽（/apps，John 2026-12-23）：選單 Share 組有連結、每個 App 的檔案都在、測試中的有標、不放 sitemap。"""
import unittest

from starlette.requests import Request

from app import main, settings, web_apps


def call(path):
    """直接呼叫路由（這台沒有裝 TestClient 要的 httpx）。"""
    route = next(r for r in main.app.routes if getattr(r, "path", None) == path)
    scope = {"type": "http", "method": "GET", "path": path, "raw_path": path.encode(), "query_string": b"", "headers": [],
             "client": ("1.2.3.4", 1), "server": ("y1ear.com", 443), "scheme": "https", "root_path": "", "app": main.app}
    return route.endpoint(Request(scope)) if path != "/sitemap.xml" else route.endpoint()


class WebApps(unittest.TestCase):
    def test_in_share_menu(self):
        share = dict(main.SITEMAP)["Share"]
        self.assertIn(("/apps", "網頁 App"), share)
        self.assertEqual(main.SITEMAP_ICONS["/apps"], "grid")

    def test_apps_data(self):
        keys = [a["key"] for a in web_apps.APPS]
        self.assertEqual(len(keys), len(set(keys)))
        for a in web_apps.APPS:
            self.assertIn(a["status"], (web_apps.LIVE, web_apps.TESTING), a["key"])
            for f in a["files"]:
                self.assertTrue((settings.ROOT / f).is_file(), f)
            for _, href in a.get("tests", []):
                self.assertTrue(href.startswith("/"), href)
        testing = {a["key"] for a in web_apps.APPS if a["status"] == web_apps.TESTING}
        self.assertTrue({"exercise", "street"} <= testing)            # 長者體操、街景踏步還在試作
        self.assertNotIn("/subsidy?preview=1", str(web_apps.APPS))    # John 12-23：申請流程漫畫「選單不建連結」

    def test_page(self):
        r = call("/apps")
        html = r.body.decode()
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.headers.get("X-Robots-Tag"), "noindex")
        self.assertIn("測試中", html)
        self.assertIn('href="/apps"', html)                           # 選單裡的連結
        for a in web_apps.APPS:
            self.assertIn(f'href="{a["url"]}"', html)
        self.assertNotIn("/apps<", call("/sitemap.xml").body.decode())
        # 測試中的排前面
        order = [a["testing"] for a in web_apps.apps()]
        self.assertEqual(order, sorted(order, reverse=True))


if __name__ == "__main__":
    unittest.main()
