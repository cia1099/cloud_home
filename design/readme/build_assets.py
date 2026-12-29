#!/usr/bin/env python3
"""Regenerates the README art in docs/images/ (hero, how-it-works, feature icons).

Run: python3 design/readme/build_assets.py   (no dependencies, no network)

Brand mark: MARK_LIGHT / MARK_DARK below name the variant used. To swap the
brand mark (A-014), change them to another file from design/brand/
and run the script again; every asset picks it up.
"""
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
BRAND = HERE.parent / "brand"
OUT = HERE.parents[1] / "docs" / "images"
MARK_LIGHT, MARK_DARK = "cloud-c.svg", "cloud-c-dark.svg"

FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Display','SF Pro Text','PingFang SC','PingFang TC','Noto Sans CJK SC','Noto Sans CJK TC','Segoe UI',Helvetica,Arial,sans-serif"

T = {  # tokens from design/system.md section 2
    "light": dict(bg="#fbfbfd", card="#ffffff", line="#d2d2d7", text="#1d1d1f", text2="#6e6e73",
                  accent="#0066cc", fill="#0071e3", tint="#e6f0fb", glow="#0071e3", glow_op=".10",
                  shadow="rgba(0,0,0,.10)"),
    "dark": dict(bg="#000000", card="#1c1c1e", line="#38383a", text="#f5f5f7", text2="#a1a1a6",
                 accent="#2997ff", fill="#0a84ff", tint="#10243a", glow="#0a84ff", glow_op=".22",
                 shadow="rgba(0,0,0,.6)"),
}


def mark(theme, uid):
    """Return (defs, body) of the brand tile, ids made unique with uid."""
    src = (BRAND / (MARK_LIGHT if theme == "light" else MARK_DARK)).read_text()
    defs = re.search(r"<defs>(.*?)</defs>", src, re.S).group(1)
    body = src.split("</defs>")[1].replace("</svg>", "")
    ids = re.findall(r'id="([^"]+)"', defs)
    for i in ids:
        defs = defs.replace(f'id="{i}"', f'id="{uid}-{i}"')
        body = body.replace(f"url(#{i})", f"url(#{uid}-{i})")
    return defs, body


def tile(theme, uid, x, y, size):
    defs, body = mark(theme, uid)
    s = size / 1024
    return defs, f'<g transform="translate({x} {y}) scale({s:.5f})">{body}</g>'


def svg(w, h, title, inner, defs="", theme="light"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
            f'role="img" aria-label="{title}">\n<title>{title}</title>\n<defs>{defs}</defs>\n{inner}\n</svg>\n')


# ---------------------------------------------------------------- hero
def hero(theme):
    c = T[theme]
    d, m = tile(theme, "h", 520, 150, 240)
    rings = "".join(
        f'<circle cx="640" cy="270" r="{r}" fill="none" stroke="{c["fill"]}" stroke-opacity="{o}" stroke-width="2"/>'
        for r, o in ((190, .28), (270, .18), (360, .11), (460, .06), (570, .03)))
    defs = (f'<radialGradient id="glow" cx="50%" cy="42%" r="55%"><stop offset="0" stop-color="{c["glow"]}" '
            f'stop-opacity="{c["glow_op"]}"/><stop offset="1" stop-color="{c["glow"]}" stop-opacity="0"/></radialGradient>'
            f'<filter id="lift" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="22" '
            f'stdDeviation="26" flood-color="{c["shadow"]}"/></filter>' + d)
    inner = (f'<rect width="1280" height="560" fill="{c["bg"]}"/><rect width="1280" height="560" fill="url(#glow)"/>'
             f'{rings}<g filter="url(#lift)">{m}</g>'
             f'<text x="640" y="470" text-anchor="middle" font-family="{FONT}" font-size="76" font-weight="600" '
             f'letter-spacing="-1.5" fill="{c["text"]}">Cloud Home</text>')
    return svg(1280, 560, "Cloud Home", inner, defs, theme)


# ---------------------------------------------------------------- icons (48 grid, SF-like: one stroke, round)
G = {
    "private": '<path d="M10 22L24 10L38 22V36a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4Z"/><circle cx="24" cy="26" r="3.2"/><path d="M24 29.2V33.5"/>',
    "family": '<circle cx="18" cy="19" r="5"/><path d="M8.5 36c0-5.2 4.2-8.4 9.5-8.4s9.5 3.2 9.5 8.4"/><circle cx="32.5" cy="21" r="4"/><path d="M31.5 29.2c4.9-.3 8 2.6 8 6.8"/>',
    "share": '<path d="M24 29V10.5M17 17.5L24 10.5L31 17.5"/><path d="M14 25v10a4 4 0 0 0 4 4h12a4 4 0 0 0 4-4V25"/>',
    "trash": '<path d="M13 16.5h22M20 16.5V13.5h8V16.5"/><path d="M15.5 16.5l1.4 19a2.5 2.5 0 0 0 2.5 2.3h9.2a2.5 2.5 0 0 0 2.5-2.3l1.4-19"/><path d="M21 22v10M27 22v10"/>',
    "updates": '<path d="M24 9L36.5 13.5V23c0 8-5.2 13.4-12.5 16.5C16.7 36.4 11.5 31 11.5 23V13.5Z"/><path d="M18.5 24l4 4 7.5-8"/>',
    "chat": '<path d="M12 13h24a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H25.5L17 38v-7h-5a3 3 0 0 1-3-3V16a3 3 0 0 1 3-3Z"/><path d="M18 22.5l4 4 8-8"/>',
}


def icon(name, theme):
    c = T[theme]
    return svg(56, 56, name,
               f'<rect width="56" height="56" rx="13" fill="{c["tint"]}"/>'
               f'<g transform="translate(4 4)" fill="none" stroke="{c["accent"]}" stroke-width="2.6" '
               f'stroke-linecap="round" stroke-linejoin="round">{G[name]}</g>', "", theme)


# ---------------------------------------------------------------- how it works
L = {
    "en": dict(t="How Cloud Home works", fam=("Family devices", "Any browser on a phone,", "tablet or computer"),
               box=("Your Cloud Home", "One program serves", "the API and the web app"),
               drv=("External drive at home", "Files and database", "travel with the drive"),
               chat=("Chat app", "Approve new accounts", "and get alerts (Telegram)"),
               rel=("Release server", "Signed updates,", "automatic rollback"), web="Web app", appr="Approvals", upd="Updates"),
    "zh-Hans": dict(t="Cloud Home 如何工作", fam=("家人的设备", "手机、平板、电脑", "用浏览器即可使用"),
                    box=("你的 Cloud Home", "一个程序同时提供", "接口与网页应用"),
                    drv=("家里的外接硬盘", "文件与数据库", "都跟着硬盘走"),
                    chat=("聊天应用", "在聊天里批准新账户", "并收到提醒（Telegram）"),
                    rel=("发布服务器", "签名更新，", "失败时自动回滚"), web="网页应用", appr="批准", upd="更新"),
    "zh-Hant": dict(t="Cloud Home 如何運作", fam=("家人的裝置", "手機、平板、電腦", "用瀏覽器就能使用"),
                    box=("你的 Cloud Home", "單一程式同時提供", "API 與網頁應用程式"),
                    drv=("家中的外接硬碟", "檔案與資料庫", "都跟著硬碟走"),
                    chat=("聊天軟體", "在聊天中核准新帳號", "並接收通知（Telegram）"),
                    rel=("發佈伺服器", "簽章更新，", "失敗時自動還原"), web="網頁應用程式", appr="核准", upd="更新"),
}


def how(lang, theme):
    c, s = T[theme], L[lang]
    W, H = 1280, 560
    sw = f'stroke="{c["line"]}" stroke-width="1.5"'

    def card(x, y, w, h, hi=False):
        st = f'stroke="{c["fill"]}" stroke-width="2.5"' if hi else sw
        return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="28" fill="{c["card"]}" {st}/>'

    def txt(x, y, s_, size, weight, fill, anchor="middle"):
        return (f'<text x="{x}" y="{y}" text-anchor="{anchor}" font-family="{FONT}" font-size="{size}" '
                f'font-weight="{weight}" fill="{fill}">{s_}</text>')

    def block(cx, y, three):
        return (txt(cx, y, three[0], 30, 600, c["text"]) + txt(cx, y + 40, three[1], 22, 400, c["text2"])
                + txt(cx, y + 68, three[2], 22, 400, c["text2"]))

    def arrow(x1, y1, x2, y2, both=False, dash=False):
        da = ' stroke-dasharray="2 9"' if dash else ""
        mk = ' marker-end="url(#ar)"' + (' marker-start="url(#ar)"' if both else "")
        return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{c["fill"]}" stroke-width="3" stroke-linecap="round"{da}{mk}/>'

    def lab(x, y, t):
        return txt(x, y, t, 20, 500, c["accent"])

    d, m = tile(theme, "w", 0, 0, 100)
    defs = (f'<marker id="ar" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
            f'<path d="M1 1.5L7 5L1 8.5" fill="none" stroke="{c["fill"]}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></marker>'
            f'<filter id="sh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="{c["shadow"]}" flood-opacity=".5"/></filter>' + d)
    st = f'fill="none" stroke="{c["accent"]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"'
    # device glyphs inside family card (cx 200)
    phone = f'<g {st}><rect x="108" y="150" width="46" height="80" rx="9"/><path d="M125 220h12"/></g>'
    laptop = f'<g {st}><rect x="172" y="156" width="104" height="68" rx="8"/><path d="M160 238h128"/></g>'
    drive = (f'<g fill="none" stroke="{c["accent"]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">'
             f'<rect x="486" y="372" width="64" height="40" rx="10"/><circle cx="538" cy="392" r="3" fill="{c["accent"]}" stroke="none"/><path d="M498 392h22"/></g>')
    inner = (f'<rect width="{W}" height="{H}" fill="{c["bg"]}"/>'
             + txt(640, 54, s["t"], 34, 600, c["text"])
             + card(40, 120, 330, 350) + f'<g transform="translate(7 52)">{phone}{laptop}</g>' + block(205, 340, s["fam"])
             + f'<g filter="url(#sh)">{card(470 - 6, 100, 340, 390, True)}</g>'
             + f'<g transform="translate(584 124)">{m}</g>' + block(634, 270, s["box"])
             + f'<line x1="500" y1="338" x2="768" y2="338" stroke="{c["line"]}" stroke-width="1"/>'
             + drive
             + txt(570, 392, s["drv"][0], 20, 600, c["text"], "start") + txt(570, 418, s["drv"][1], 18, 400, c["text2"], "start")
             + arrow(376, 295, 458, 295, both=True) + lab(417, 270, s["web"])
             + card(920, 100, 320, 170) + block(1080, 150, s["chat"])
             + card(920, 300, 320, 170) + block(1080, 350, s["rel"])
             + arrow(812, 205, 912, 185, both=True) + lab(862, 168, s["appr"])
             + arrow(912, 385, 812, 385, dash=True) + lab(862, 360, s["upd"]))
    return svg(W, H, s["t"], inner, defs, theme)


def main():
    for th in T:
        (OUT / f"hero-{th}.svg").write_text(hero(th))
        for n in G:
            (OUT / "icons").mkdir(exist_ok=True)
            (OUT / "icons" / f"{n}-{th}.svg").write_text(icon(n, th))
        for lg in L:
            (OUT / f"how-it-works.{lg}-{th}.svg").write_text(how(lg, th))


main()
