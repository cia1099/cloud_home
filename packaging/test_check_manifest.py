#!/usr/bin/env python3
"""check_manifest.py 的本地测试：完整清单通过；缺目标、多目标、缺安装包、校验和不符都失败。

运行：python3 -I packaging/test_check_manifest.py（发布工作流在检查真实清单之前先跑它）。
"""
import hashlib, importlib.util, json, pathlib, tempfile, unittest

here = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("check_manifest", here / "check_manifest.py")
cm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cm)

VERSION = "1.2.3"
THREE = sorted(cm.EXPECTED_TARGETS)


def make_dist(root: pathlib.Path, targets, listed=None, bad_sha=False) -> pathlib.Path:
    """targets：写出 tarball 的目标；listed：写进清单的目标（默认同 targets）。"""
    listed = targets if listed is None else listed
    entries = {}
    for t in targets:
        (root / f"cloud_home-{VERSION}-{t}.tar.gz").write_bytes(t.encode())
    for t in listed:
        data = t.encode()
        entries[t] = {
            "url": f"https://example.invalid/v{VERSION}/cloud_home-{VERSION}-{t}.tar.gz",
            "sha256": "0" * 64 if bad_sha else hashlib.sha256(data).hexdigest(),
            "size": len(data),
        }
    (root / "manifest.json").write_text(json.dumps({"version": VERSION, "targets": entries}))
    return root


class CheckManifest(unittest.TestCase):
    def run_check(self, targets, **kw):
        with tempfile.TemporaryDirectory() as d:
            return cm.check(make_dist(pathlib.Path(d), targets, **kw))

    def test_full_manifest_passes(self):
        self.assertEqual(self.run_check(THREE), [])

    def test_two_target_manifest_fails(self):
        errors = self.run_check(THREE[:2])
        self.assertEqual(len(errors), 1)
        self.assertIn(THREE[2], errors[0])

    def test_extra_target_fails(self):
        errors = self.run_check(THREE + ["x86_64-pc-windows-msvc"])
        self.assertTrue(any("unsupported target x86_64-pc-windows-msvc" in e for e in errors), errors)

    def test_listed_target_without_tarball_fails(self):
        errors = self.run_check(THREE[:2], listed=THREE)
        self.assertTrue(any("is not in" in e and THREE[2] in e for e in errors), errors)

    def test_unlisted_tarball_fails(self):
        errors = self.run_check(THREE + ["aarch64-pc-windows-msvc"], listed=THREE)
        self.assertTrue(any("unexpected tarball" in e for e in errors), errors)

    def test_checksum_mismatch_fails(self):
        self.assertTrue(any("sha256" in e for e in self.run_check(THREE, bad_sha=True)))

    def test_missing_manifest_fails(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertTrue(cm.check(pathlib.Path(d)))


if __name__ == "__main__":
    unittest.main()
