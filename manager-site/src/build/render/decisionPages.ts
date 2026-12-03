import { ic } from '../../shared/icons.ts';
import type { Assets } from '../assets.ts';
import { callout, decisionCard, historyItem } from './components.ts';
import { alBi, T } from './html.ts';
import type { Rendered } from './pages.ts';
import type { Site } from '../site.ts';
import { repoPath } from '../util.ts';

const back = `<p class="small" style="margin:0"><a href="../">${T('‹ All decisions', '‹ 全部决策')}</a></p>`;

const head = (title: string, lede: string): string =>
  `<header style="padding-block:40px 28px;max-width:720px">${back}<h1 class="display" style="margin-top:16px">${title}</h1><p class="lede" style="margin-top:12px">${lede}</p></header>`;

/** The owner's answer: the same card as on /decisions/ (buttons included) while pending, the recorded result afterwards. */
function answer(site: Site, id: string, intro: string): string {
  const a = site.approvals.find((x) => x.id === id);
  if (!a) return '';
  const body = a.state === 'pending' ? decisionCard(a, '../../', false) : `<div class="card" style="padding:8px 24px"><ul class="hist">${historyItem(a)}</ul></div>`;
  return `<section class="sec" id="answer"><div class="sec-h"><h2 class="title">${T('Your answer', '你的回答')}</h2></div>${intro}${body}</section>`;
}

// ---------- A-013: cloud icon round 5, variants L to P (J and K from A-012, which was denied, stay for reference) ----------

interface Variant {
  /** Files in design/brand/: `cloud-<key>.svg` (light), `-dark`, `-favicon` (flat, used at 16/32px). */
  key: 'j' | 'k' | 'l' | 'm' | 'n' | 'o' | 'p';
  name: string;
  idea: [string, string];
  rationale: [string, string];
}

const ROUND4: Variant[] = [
  {
    key: 'j',
    name: 'Side house',
    idea: ['The cloud sits in the centre; a smaller outline house peeks out behind its upper right, like the sun behind a cloud in Apple’s Weather icon.', '云朵居中；一座更小的描边房子从云的右上方后面露出来，像苹果天气图标里云后面的太阳。'],
    rationale: [
      'It keeps H’s translucent cloud, makes the house smaller and moves it to the side, so the whole group feels balanced. At 16px you see a cloud with a roof peeking out; the house reads clearly from 32px up, and the favicon enlarges the roof.',
      '保留 H 的半透明云朵，房子变小并移到一侧，整体看起来对称平衡。16px 时是一朵云加露出的屋顶；从 32px 起房子清晰可辨，favicon 里屋顶会放大。',
    ],
  },
  {
    key: 'k',
    name: 'House inside',
    idea: ['A smaller house sits inside a centred, still translucent cloud: back to the structure of Hearth.', '较小的房子放在居中的、仍然半透明的云朵里：回到 Hearth 的结构。'],
    rationale: [
      'It returns to the structure of the first rounds, with H’s glass cloud. The house is lost at 16px, so the favicon uses a filled house instead of the outline.',
      '回到前几轮的结构，并带上 H 的玻璃云。房子在 16px 会消失，所以 favicon 改用实心房子，而不是描边。',
    ],
  },
];

const ROUND5: Variant[] = [
  {
    key: 'l',
    name: 'Frosted',
    idea: ['A small outline house sits in the middle of the cloud, seen through the frosted glass.', '一座较小的描边房子在云朵正中，隔着磨砂玻璃看到。'],
    rationale: ['J’s idea moved into the middle. The softest of the five and the one that keeps the glass most intact, but also the faintest: a ghost at 32px in the light version, and one of the weakest at 16px.', '把 J 的做法移到正中。五个里最柔和、玻璃最完整的一个，但也最淡：浅色版在 32px 时只是个影子，16px 时是最弱的之一。'],
  },
  {
    key: 'm',
    name: 'Cut-out',
    idea: ['A solid house with an arched door is knocked out of the glass, so the tile colour shows through the house.', '实心房子（带拱形门）从玻璃中镂空，房子处透出底座颜色。'],
    rationale: ['The highest contrast and the clearest at small sizes: at 16px the favicon is a solid house with a door. Choose M if legibility at 16px matters most.', '对比最强、小尺寸最清晰：16px 的 favicon 是带门的实心房子。若最看重 16px 的清晰度，选 M。'],
  },
  {
    key: 'n',
    name: 'Engraved',
    idea: ['An outline house with one round window is engraved into the glass as a groove; the glass casts a soft inner shadow into it.', '描边房子加一个圆窗，像凹槽一样刻在玻璃里；玻璃在凹槽里投下柔和的内阴影。'],
    rationale: ['Designer’s recommendation. It is an outline, as you asked, and it stays part of the glass, so the translucency you like is kept; the window gives the house a face. Legible at 32px and in the flat favicon at 16px.', '设计师推荐。它是描边（符合你的要求），又仍是玻璃的一部分，所以你喜欢的透明感得以保留；圆窗让房子有了表情。32px 清晰，16px 的扁平 favicon 也能认出。'],
  },
  {
    key: 'o',
    name: 'Inked',
    idea: ['An outline house with a chimney and a door, drawn crisp on top of the glass in the tile blue.', '带烟囱和门的描边房子，用底座蓝色清晰地画在玻璃上面。'],
    rationale: ['The chimney breaks the symmetry on purpose, which gives it character, but it is the first thing lost at small sizes: at 16px it is a speck. Marks drawn on top of glass also read more like a UI glyph than an app icon.', '烟囱特意打破对称，更有个性，但小尺寸下最先消失：16px 时只是一个点。画在玻璃上面的标记也更像界面图标，而不像应用图标。'],
  },
  {
    key: 'p',
    name: 'Roof and doorway',
    idea: ['Only a roof chevron over an arched doorway, with no walls: two strokes on top of the glass.', '只有屋顶折线和下面的拱形门洞，没有墙：玻璃上的两笔。'],
    rationale: ['The most abstract and with the least ink, so the cloud stays almost clean. Legible at 16px, but it reads less obviously as a house.', '最抽象、墨迹最少，云朵几乎保持干净。16px 仍能辨认，但不那么明显是房子。'],
  },
];

const SIZES = [256, 64, 32, 16] as const;

function variantCard(v: Variant, assets: Assets): string {
  const L = v.key.toUpperCase();
  const img = (name: string, s: number): string => `<img src="../../${assets.file(repoPath('design/brand', `${name}.svg`))}" width="${s}" height="${s}" alt="" loading="lazy" decoding="async">`;
  const stage = (dark: boolean): string => {
    const file = `cloud-${v.key}${dark ? '-dark' : ''}`;
    const figs = SIZES.map((s) => `<figure>${img(s >= 64 ? file : `cloud-${v.key}-favicon`, s)}<figcaption>${s}px</figcaption></figure>`).join('');
    return `<div class="stage${dark ? ' dark' : ''}"><span class="stage-l">${dark ? T('Dark', '深色') : T('Light', '浅色')}</span>
<div class="mk-row" role="group" ${alBi({ en: `Variant ${L}, ${dark ? 'dark' : 'light'}: the icon at 256, 64, 32 and 16 pixels`, zh: `方案 ${L}，${dark ? '深色' : '浅色'}：256、64、32、16 像素的图标` })}>${figs}</div></div>`;
  };
  return `<article class="card dir" id="variant-${v.key}"><div class="dir-h"><span class="dir-l" aria-hidden="true">${L}</span><div><h3>${T(`Variant ${L}: ${v.name}`, `方案 ${L}：${v.name}`)}</h3><p class="sub" style="margin:2px 0 0">${T(v.idea[0], v.idea[1])}</p></div>${v.key === 'n' ? `<span class="chip ok" style="margin-left:auto">${ic('check')}${T('Designer’s recommendation', '设计师推荐')}</span>` : ''}</div>
<div class="stages">${stage(false)}${stage(true)}</div>
<p style="margin:20px 0 0;text-wrap:pretty">${T(v.rationale[0], v.rationale[1])}</p></article>`;
}

export function brandPage(site: Site, assets: Assets): Rendered {
  const intro = `<p class="sub" style="margin:0 0 16px;max-width:640px">${T('Approve means “I choose the variant named in my note”: write L, M, N, O or P in the issue note. Deny: say in the note what to change and the designer will adjust.', '批准表示“我选备注里写的那个方案”：请在议题备注里写 L、M、N、O 或 P。拒绝：在备注里写明想怎么改，设计师会调整。')}</p>`;
  const prev = site.approvals.find((x) => x.id === 'A-012');
  const last = prev ? `<section class="sec"><div class="sec-h"><h2 class="title">${T('Last round', '上一轮')}</h2></div><div class="card" style="padding:8px 24px;max-width:720px"><ul class="hist">${historyItem(prev)}</ul></div><p class="small" style="margin-top:12px;max-width:640px">${T('You kept J’s translucent cloud, but wanted the house smaller, centred inside the cloud, and more than three ideas. L to P below do that: the house is about a third of the cloud’s width and sits at the same centre in all five; they differ in how it meets the glass. J and K are shown again at the bottom for comparison.', '你保留了 J 的半透明云朵，但希望房子更小、居中于云朵里，并且想看到不止三种思路。下面的 L 到 P 就是这样：五个方案里房子都约为云朵宽度的三分之一、中心位置相同，区别在于房子与玻璃的关系。J 和 K 在最下面再次展示，方便对比。')}</p></section>` : '';
  const main = `<main id="main" class="wrap">${head(T('Your cloud icon, round 5', '云图标，第五轮'), T('Five candidates, each shown at 256, 64, 32 and 16px (the small sizes use the flat favicon), in light and dark. The tile keeps Apple’s continuous corner.', '五个候选，各自展示 256、64、32、16px（小尺寸使用扁平的 favicon），包含浅色和深色。底座仍采用 Apple 的连续圆角。'))}
<div style="max-width:720px">${callout('info', { en: 'The designer recommends N (M for small-size clarity)', zh: '设计师推荐 N（最看重小尺寸清晰度则选 M）' }, { en: 'All five keep J’s translucent cloud, centred on the tile, with a smaller house centred inside it. N is an outline that stays part of the glass; M is the clearest at 16px. Checked in a headless browser only, not on a device or under the system’s own Liquid Glass masking. Nothing is applied to the product until you choose.', zh: '五个方案都保留 J 的半透明云朵（居中），里面放一个更小、居中的房子。N 是描边，且仍是玻璃的一部分；M 在 16px 最清晰。仅在无头浏览器里检查，未在真机或系统自带的 Liquid Glass 遮罩下检查。你选定之前，产品里不会改动任何地方。' })}</div>
<div class="stack" style="margin-top:32px">${ROUND5.map((v) => variantCard(v, assets)).join('')}</div>
<p class="small" style="margin-top:16px;max-width:640px">${T('For a system app icon the artwork is delivered as a full square and the system rounds it. Product name stays “Cloud Home” in every language.', '系统应用图标会提供完整的方形图稿，由系统自己裁圆角。产品名在所有语言里都是 “Cloud Home”。')}</p>
${answer(site, 'A-013', intro)}${last}
<section class="sec"><div class="sec-h"><h2 class="title">${T('For reference: round 4', '供对比：第四轮')}</h2></div><div class="stack">${ROUND4.map((v) => variantCard(v, assets)).join('')}</div></section></main>`;
  return { page: { path: '/decisions/brand/', nav: 'decisions', title: { en: 'Cloud icon', zh: '云图标' } }, main };
}

// ---------- A-002: one admin or several ----------

const node = (icon: 'phone' | 'server' | 'heart', label: string, sub = ''): string => `<div class="dg-n"><span class="k-ic">${ic(icon)}</span><b>${label}</b>${sub ? `<span class="small">${sub}</span>` : ''}</div>`;
const arrow = `<span class="dg-a" aria-hidden="true"></span>`;

function diagram(): string {
  const reg = node('heart', T('A new person signs up', '有人注册账号'));
  const box = node('server', 'Cloud Home', T('Holds the request as “pending”', '把请求记为“待审批”'));
  const one = `<figure class="dg" ${alBi({ en: 'Diagram: with one admin, the request goes to one phone', zh: '示意图：只有一位管理员时，请求发到一部手机' })}><figcaption><b>${T('One admin', '一位管理员')}</b></figcaption>${reg}${arrow}${box}${arrow}<div class="dg-row">${node('phone', T('Admin', '管理员'), T('Gets the message', '收到消息'))}</div></figure>`;
  const many = `<figure class="dg" ${alBi({ en: 'Diagram: with several admins, the same request goes to every phone and the first tap wins', zh: '示意图：有多位管理员时，同一个请求发到每部手机，先点的算数' })}><figcaption><b>${T('Several admins', '多位管理员')}</b></figcaption>${reg}${arrow}${box}${arrow}<div class="dg-row">${node('phone', T('Admin 1', '管理员 1'), T('Gets the message', '收到消息'))}${node('phone', T('Admin 2', '管理员 2'), T('Gets the same message', '收到同一条消息'))}</div><p class="small dg-n2">${T('The first tap decides. The other phone is told “already decided”.', '谁先点谁说了算，另一部手机会看到“已处理”。')}</p></figure>`;
  return `<div class="grid g2" style="margin-top:8px">${one}${many}</div>`;
}

const bubble = (who: 'bot' | 'me', text: string, extra = ''): string => `<div class="msg ${who}"><div class="bub">${text}${extra}</div></div>`;
const btns = (a: string, r: string, off = false): string => `<div class="bbar${off ? ' off' : ''}" aria-hidden="true"><span>${a}</span><span>${r}</span></div>`;

function chat(): string {
  const req = (decided: boolean): string =>
    bubble(
      'bot',
      `<b>${T('New sign-up request', '新的注册申请')}</b><br>${T('Name: Jamie<br>Account: m***@e***.com<br>Time: 14:02 · from 192.0.2.44', '名称：Jamie<br>账号：m***@e***.com<br>时间：14:02 · 来自 192.0.2.44')}`,
      decided ? `<hr><span>${T('✅ Approved by Alex at 14:03', '✅ 已由 Alex 于 14:03 批准')}</span>` : btns(T('Approve', '批准'), T('Reject', '拒绝')),
    );
  const phone = (who: string, body: string): string => `<figure class="phone-chat"><figcaption>${who}</figcaption><div class="pc-body">${body}</div></figure>`;
  const alex = phone(T('Alex’s phone', 'Alex 的手机'), `${req(true)}${bubble('me', T('Tapped Approve', '点了“批准”'))}`);
  const sam = phone(T('Sam’s phone, a moment later', 'Sam 的手机，稍后'), `${req(true)}${bubble('me', T('Tapped Reject', '点了“拒绝”'))}${bubble('bot', T('Already decided by Alex at 14:03. Nothing changed.', '已由 Alex 于 14:03 处理，没有任何改动。'))}`);
  return `<div class="grid g2">${alex}${sam}</div><p class="small" style="margin:12px 0 0">${T('A made-up example. Real messages hide most of the account name, and the bot speaks the language set for it (English, 简体中文 or 繁體中文).', '示例为虚构。真实消息会隐去账号的大部分字符，机器人使用设置好的语言（英文、简体中文或繁体中文）。')}</p>`;
}

const qa = (q: string, a: string): string => `<section class="card qa"><h3 class="h3">${q}</h3><div class="qa-a">${a}</div></section>`;
const p = (s: string): string => `<p>${s}</p>`;

export function adminsPage(site: Site): Rendered {
  const intro = `<p class="sub" style="margin:0 0 16px;max-width:640px">${T('Approve: several equal admins are allowed (pairing stays one code at a time). Deny: strictly one admin, and a second pairing is refused. Until you answer, whoever pairs becomes an admin.', '批准：允许多位地位相同的管理员（配对仍是一次一个码）。拒绝：严格只有一位管理员，第二次配对会被拒绝。你回答之前，谁先配对谁就是管理员。')}</p>`;
  const pairing = `<ol class="steps card" style="padding:22px 24px;margin:0;list-style:none"><li><b>${T('Ask for a code', '申请配对码')}</b><span>${T('On the home network, call the private admin endpoint with the admin password. You get an 8-character code.', '在家里的网络中，用管理员密码调用私有的管理接口，得到一个 8 位配对码。')}</span></li><li><b>${T('Send it to the bot', '发给机器人')}</b><span>${T('In a private chat, the future admin sends “/pair” and the code. It works once and expires after 10 minutes.', '未来的管理员在私聊里发送“/pair”和这个码。只能用一次，10 分钟后失效。')}</span></li><li><b>${T('Done', '完成')}</b><span>${T('The phone is now an admin. Anyone else who writes to the bot is silently ignored.', '这部手机成为管理员。其他任何人给机器人发消息，都会被悄悄忽略。')}</span></li></ol>`;
  const main = `<main id="main" class="wrap">${head(T('One administrator or several?', '一位管理员，还是多位？'), T('When someone signs up for an account, an admin has to say yes. This page explains who gets asked, and what changes if more than one person can.', '有人注册账号时，需要管理员点头。这一页解释：会问谁，以及允许多人时有什么不同。'))}
<div style="max-width:720px">${callout('info', { en: 'Recommendation: allow several, pair one for now', zh: '建议：允许多位，现在只配对一位' }, { en: 'It costs nothing and lets you add a family member later without changing anything. You stay the only admin until you decide otherwise.', zh: '不增加任何成本，以后想加一位家人也无需改动任何东西。你不另做决定，就一直是唯一的管理员。' })}</div>
<section class="sec"><div class="sec-h"><h2 class="title">${T('How it looks', '看一眼流程')}</h2></div>${diagram()}</section>
<section class="sec"><div class="sec-h"><h2 class="title">${T('An example conversation', '聊天示例')}</h2></div>${chat()}</section>
<section class="sec"><div class="sec-h"><h2 class="title">${T('Questions you may have', '你可能想问的')}</h2></div><div class="stack" style="max-width:720px">${[
    qa(T('Who gets the Approve / Reject message?', '谁会收到“批准 / 拒绝”的消息？'), p(T('Every paired admin, in their own private chat with the bot. With one admin that is just you; with several, each of them gets the same message with the same two buttons.', '每位已配对的管理员，各自在与机器人的私聊里收到。只有一位时就是你自己；有多位时，每人收到同样的消息和同样的两个按钮。'))),
    qa(T('What if two admins tap at the same moment?', '两位管理员同时点了怎么办？'), p(T('The first tap wins and the account is decided. The other admin sees “already decided by …” with the name and time, and nothing is changed twice. The original message is edited to show the result and loses its buttons.', '先点的那一下算数，账号随即有了结果。另一位会看到“已由 … 处理”，带着名字和时间，不会重复执行。原消息会被改成结果的样子，按钮消失。'))),
    qa(T('What if the admin loses their phone?', '管理员丢了手机怎么办？'), p(T('Remove the lost phone from the admin list and pair a new one. Both steps use the private admin endpoint, which only answers on the home network and only with the admin password, so it has to be done from home. With several admins, the others keep working meanwhile; with one admin, new requests wait (they are also listed on the private endpoint) until you have paired again.', '把丢失的手机从管理员名单里移除，再配对一部新的。这两步都要用私有的管理接口，它只在家里的网络里应答，并且需要管理员密码，所以必须在家里操作。有多位管理员时，其他人可以继续处理；只有一位时，新的请求会等着（私有接口里也能看到列表），直到你重新配对。'))),
    qa(T('Do all admins have the same power?', '所有管理员的权力一样吗？'), p(T('Yes. There is no “main” admin: each one can approve or reject any request, and every decision is written to the audit log with who made it. An admin can be unpaired from the private endpoint.', '一样。没有“主管理员”：每位都能批准或拒绝任何请求，每个决定都会连同决定人写入审计日志。管理员可以从私有接口解除配对。'))),
    qa(T('How does someone become an admin?', '怎样成为管理员？'), pairing),
  ].join('')}</div></section>
<section class="sec"><div class="sec-h"><h2 class="title">${T('Why we recommend several', '为什么建议允许多位')}</h2></div><div class="card" style="max-width:720px"><ul class="why"><li>${T('<b>Nothing to give up.</b> With a single paired phone it behaves exactly like one admin.', '<b>没有任何损失。</b>只配对一部手机时，效果和只有一位管理员完全一样。')}</li><li>${T('<b>A safety net.</b> A second person can approve requests while the first is away or has lost a phone.', '<b>多一层保险。</b>第一位不在或丢了手机时，第二个人还能审批。')}</li><li>${T('<b>Still safe.</b> Pairing always needs the private endpoint and the admin password, so nobody can add themselves.', '<b>依然安全。</b>配对始终需要私有接口和管理员密码，没有人能自己加入。')}</li><li>${T('<b>The cost of “one only”</b> is a lost phone locking out approvals until you re-pair from home.', '<b>“只允许一位”的代价：</b>丢了手机就没法审批，直到你在家里重新配对。')}</li></ul></div></section>
${answer(site, 'A-002', intro)}</main>`;
  return { page: { path: '/decisions/admins/', nav: 'decisions', title: { en: 'One admin or several?', zh: '一位还是多位管理员？' } }, main };
}
