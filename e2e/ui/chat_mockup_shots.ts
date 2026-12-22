// Pictures of the designer's chat mockup (design/mockups/line-link/index.html) for the R-068 report: the answered-once message in both
// chats, which only exists inside Telegram and LINE and so cannot be photographed in the product, and, with `--compare`, the screens
// the product pictures are checked against. Usage: E2E_MEDIA_DIR=<dir> bun e2e/ui/chat_mockup_shots.ts [--compare <dir>]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, REPO } from './harness'

const out = process.env.E2E_MEDIA_DIR
if (!out) throw new Error('set E2E_MEDIA_DIR')
const compare = process.argv[2] === '--compare' ? process.argv[3] : null
const mockup = `file://${join(REPO, 'design/mockups/line-link/index.html')}`

interface Shot {
  name: string
  query: string
  screen: string
  viewport: { width: number; height: number }
}
const desktop = { width: 1280, height: 900 }
const phone = { width: 430, height: 900 }
const answered: Shot[] = [
  { name: 'mockup-answered-once-request-both-chats-desktop-light-en', query: 'lang=en&theme=light&dev=desktop&sc=two', screen: 'bot', viewport: desktop },
  { name: 'mockup-answered-once-approved-in-telegram-desktop-light-en', query: 'lang=en&theme=light&dev=desktop&sc=two', screen: 'msg-tg', viewport: desktop },
  { name: 'mockup-answered-once-request-both-chats-phone-dark-zh-Hans', query: 'lang=zh-Hans&theme=dark&dev=phone&sc=two', screen: 'bot', viewport: phone },
]
const compared: Shot[] = [
  { name: 'settings-chat-apps-two-desktop-light-en', query: 'lang=en&theme=light&dev=desktop&sc=half', screen: 'm-apps', viewport: desktop },
  { name: 'settings-chat-apps-two-phone-dark-zh-Hans', query: 'lang=zh-Hans&theme=dark&dev=phone&sc=half', screen: 'm-apps', viewport: phone },
  { name: 'settings-chat-apps-both-linked-phone-light-en', query: 'lang=en&theme=light&dev=phone&sc=two', screen: 'm-apps', viewport: phone },
  { name: 'settings-chat-apps-one-paused-desktop-dark-en', query: 'lang=en&theme=dark&dev=desktop&sc=paused', screen: 'm-apps', viewport: desktop },
  { name: 'settings-chat-apps-line-off-phone-light-zh-Hant', query: 'lang=zh-Hant&theme=light&dev=phone&sc=off', screen: 'm-apps', viewport: phone },
  { name: 'settings-chat-apps-all-unreachable-phone-dark-en', query: 'lang=en&theme=dark&dev=phone&sc=allunr', screen: 'm-apps', viewport: phone },
  { name: 'admin-chat-two-apps-one-paused-desktop-light-en', query: 'lang=en&theme=light&dev=desktop&sc=paused', screen: 'a-ok', viewport: desktop },
  { name: 'admin-chat-two-apps-one-paused-phone-dark-zh-Hans', query: 'lang=zh-Hans&theme=dark&dev=phone&sc=paused', screen: 'a-ok', viewport: phone },
  { name: 'admin-chat-line-off-phone-light-en', query: 'lang=en&theme=light&dev=phone&sc=off', screen: 'a-ok', viewport: phone },
]

const browser = await launch()
const dir = compare ?? out
mkdirSync(dir, { recursive: true })
for (const shot of compare ? compared : answered) {
  const page = await browser.newPage({ viewport: shot.viewport })
  await page.goto(`${mockup}?${shot.query}#${shot.screen}`)
  await page.addStyleTag({ content: '.rv,.states{display:none}.frame{height:auto!important}.frame .app,.frame .content{height:auto!important;overflow:visible!important}' }) // the frame clips long screens: show them whole
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('.frame *')) if (el.children.length === 0 && el.textContent?.includes(' See Q-R068')) el.textContent = el.textContent.replace(/ See Q-R068-designer-\d\./, '') // an internal note of the mockup, not for the public site
  })
  await page.waitForTimeout(600)
  await page.locator('.frame').scrollIntoViewIfNeeded()
  await page.locator('.frame').screenshot({ path: join(dir, `${shot.name}.png`) })
  await page.close()
}
await browser.close()
