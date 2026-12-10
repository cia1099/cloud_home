#!/usr/bin/env python3
"""重新生成 src/places/cities.tsv（R-104 d）：城市英文名 + 简体 / 繁體中文名。

数据：GeoNames `cities15000.txt` 与 `alternateNamesV2.txt`（CC BY 4.0，见 src/places/NOTICE.md）。
繁體名缺失时，用 OpenCC（Apache-2.0，仅在此脚本里用，不进程序）把简体名转成繁體。

用法（工作目录里不要放不可信文件）：
    python3 -I scripts/build_cities.py cities15000.txt alternateNamesV2.txt src/places/cities.tsv

输出列（制表符分隔）：name, country, lat, lon, zh_hans, zh_hant；没有对应名称的列留空。
行集合沿用输出文件里已有的行（按 name/country/lat/lon 对回 GeoNames 的 id），不会增减城市。
"""
import csv
import sys

# 语言标签按优先级排列；裸 `zh` 在 GeoNames 里多半是简体，只作简体的最后选择。
HANS = ["zh-Hans", "zh-CN", "zh-SG", "zh-MY", "zh"]
HANT = ["zh-Hant", "zh-TW", "zh-HK", "zh-MO"]


def main(cities_path, alt_path, out_path):
    import opencc

    s2t = opencc.OpenCC("s2t")
    t2s = opencc.OpenCC("t2s")
    existing = []
    with open(out_path, encoding="utf-8") as f:
        for line in f:
            p = line.rstrip("\n").split("\t")
            existing.append((p[0], p[1], p[2], p[3]))

    ids = {}
    with open(cities_path, encoding="utf-8") as f:
        for r in csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
            key = (r[1], r[8], "%.3f" % float(r[4]), "%.3f" % float(r[5]))
            ids[key] = r[0]
    wanted = {ids[k] for k in existing if k in ids}

    best = {}  # (geonameid, 标签) -> (是否首选, 名称)
    with open(alt_path, encoding="utf-8") as f:
        for r in csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
            gid, lang, name = r[1], r[2], r[3]
            if gid not in wanted or lang not in HANS + HANT or not name:
                continue
            if r[6] == "1" or r[7] == "1":  # 口语 / 历史名称
                continue
            preferred = r[4] == "1"
            old = best.get((gid, lang))
            if old is None or (preferred and not old[0]):
                best[(gid, lang)] = (preferred, name)

    def pick(gid, langs):
        for lang in langs:
            if (gid, lang) in best:
                return best[(gid, lang)][1]
        return ""

    missing = 0
    with open(out_path, "w", encoding="utf-8") as out:
        for key in existing:
            gid = ids.get(key)
            # 裸 zh 里混有繁體（如 紐約市）；t2s 对简体是恒等，所以统一过一遍
            hans = t2s.convert(pick(gid, HANS)) if gid else ""
            hant = pick(gid, HANT) if gid else ""
            if not hant and hans:
                hant = s2t.convert(hans)
                if "台" in hans:  # OpenCC 会把 台 写成 臺；台湾 / 港澳常用 台
                    hant = hant.replace("臺", "台")
            if gid is None:
                missing += 1
            out.write("\t".join(key + (hans, hant)) + "\n")
    print("rows:", len(existing), "not found in dump:", missing, file=sys.stderr)


if __name__ == "__main__":
    main(*sys.argv[1:4])
