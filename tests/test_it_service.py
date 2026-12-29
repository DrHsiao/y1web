import unittest
from unittest import mock

from app import it_service, main, member, settings


class ItService(unittest.TestCase):
    def test_lan_only_before_public(self):
        """沒公開前：外部 IP、轉發主機看不到；店內網路直接連才看得到。"""
        with mock.patch.dict(settings.SERVER, {"forwarded_allow_ips": "127.0.0.1, 192.168.1.26"}):
            for ip in ("1.2.3.4", "192.168.1.26", "127.0.0.1", "", None):
                self.assertFalse(member.lan_direct(ip), ip)
            self.assertTrue(member.lan_direct("192.168.1.50"))

    def test_menu_matches_public(self):
        self.assertEqual("/it-service" in {h for _, links in main.SITEMAP for h, _ in links}, it_service.PUBLIC)

    def test_groups_and_banners(self):
        self.assertEqual([g["title"] for g in it_service.GROUPS], ["上市櫃企業", "政府機構"])
        for s in (s for g in it_service.GROUPS for s in g["items"]):
            self.assertNotIn("status", s)                              # John 12-09：一律標「已交付」
            self.assertEqual(bool(s.get("big")), "text" in s, s["key"])
            for f in (f"{s['key']}.webp", f"{s['key']}-m.webp"):
                self.assertTrue((settings.ROOT / "static" / "img" / "it" / f).is_file(), f)
