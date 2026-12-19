#!/usr/bin/env python3
"""发布前检查（R-116）：manifest.json 必须恰好列出三个受支持的目标，且每个目标的安装包都在 dist 里。

usage: check_manifest.py <dist_dir>
任一不满足就以非零状态退出并说明缺什么，发布任务随之失败——宁可不发布，也不发缺 macOS（或缺任何一个平台）的版本。
检查：manifest 的 targets 恰好是 EXPECTED_TARGETS；每个目标的 tarball 存在、sha256 与大小和清单一致；
dist 里没有清单之外的 tarball（`gh release create dist/*.tar.gz` 会把它们一并上传）。
"""
import hashlib, json, pathlib, sys

EXPECTED_TARGETS = {
    "x86_64-unknown-linux-musl",
    "aarch64-unknown-linux-musl",
    "aarch64-apple-darwin",
}


def check(dist: pathlib.Path) -> list[str]:
    manifest_file = dist / "manifest.json"
    if not manifest_file.is_file():
        return [f"{manifest_file} not found"]
    manifest = json.loads(manifest_file.read_text())
    version = manifest["version"]
    targets = manifest.get("targets", {})
    errors = []
    for t in sorted(EXPECTED_TARGETS - targets.keys()):
        errors.append(f"manifest is missing target {t}")
    for t in sorted(targets.keys() - EXPECTED_TARGETS):
        errors.append(f"manifest lists unsupported target {t}")
    listed = set()
    for t in sorted(EXPECTED_TARGETS & targets.keys()):
        name = f"cloud_home-{version}-{t}.tar.gz"
        listed.add(name)
        f = dist / name
        if not f.is_file():
            errors.append(f"{t}: tarball {name} is not in {dist}")
            continue
        if not targets[t]["url"].endswith("/" + name):
            errors.append(f"{t}: url {targets[t]['url']} does not point at {name}")
        if hashlib.sha256(f.read_bytes()).hexdigest() != targets[t]["sha256"]:
            errors.append(f"{t}: sha256 of {name} differs from the manifest")
        if f.stat().st_size != targets[t]["size"]:
            errors.append(f"{t}: size of {name} differs from the manifest")
    for f in sorted(dist.glob("*.tar.gz")):
        if f.name not in listed:
            errors.append(f"unexpected tarball {f.name} (not listed for a supported target)")
    return errors


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    problems = check(pathlib.Path(sys.argv[1]))
    if problems:
        sys.exit("release check failed:\n  " + "\n  ".join(problems))
    print("release check ok: " + ", ".join(sorted(EXPECTED_TARGETS)))
