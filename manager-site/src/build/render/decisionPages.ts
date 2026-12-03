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

// ---------- A-014: cloud icon round 6, variants Q to T (J, M and O from earlier rounds stay for reference; A-013 was denied) ----------

interface Variant {
  /** Files in design/brand/: `cloud-<key>.svg` (light), `-dark`, `-favicon` (flat, used at 16/32px). */
  key: 'j' | 'm' | 'o' | 'q' | 'r' | 's' | 't';
  name: string;
  idea: [string, string];
  rationale: [string, string];
}

const ROUND6: Variant[] = [
  {
    key: 'q',
    name: 'Solid, behind the glass',
    idea: ['J’s layout with one realistic house: pitched roof with eaves, chimney, door and a four-pane window. The solid house (M’s silhouette) sits behind the glass.', 'J 的布局，配一个更写实的房子：带屋檐的坡屋顶、烟囱、门和四格窗。实心房子（M 的剪影）在玻璃后面。'],
    rationale: ['The house sits inside the glass like J, so the cloud stays one object. At 16px it reads as a house on a cloud.', '房子像 J 那样嵌在玻璃里，云朵仍是一个整体。16px 时能读成云上的房子。'],
  },
  {
    key: 'r',
    name: 'Outline, behind the glass',
    idea: ['The same house drawn as an outline (O’s drawing) behind the glass, like J.', '同一个房子，用描边画法（O 的画法）放在玻璃后面，与 J 相同。'],
    rationale: ['The lightest of the four and closest to J, but at 16px it loses the window.', '四个里最轻盈、最接近 J，但 16px 时会丢失窗户。'],
  },
  {
    key: 's',
    name: 'Solid, in front of the glass',
    idea: ['The solid house sits in front of the glass; the door and window show the tile colour.', '实心房子在玻璃前面；门和窗露出图标底色。'],
    rationale: ['Designer’s recommendation. The house is crisp and never blurred by the glass, and it reads as a house on a cloud at 16px. Choose Q instead if you want the house inside the glass like J.', '设计师推荐。房子清晰，不会被玻璃模糊，16px 时也能读成云上的房子。若希望房子像 J 那样嵌在玻璃里，选 Q。'],
  },
  {
    key: 't',
    name: 'Knocked out of the glass',
    idea: ['The solid house is knocked out of the glass where it overlaps the cloud, so the tile colour shows through.', '实心房子，与云朵重叠处从玻璃中镂空，透出底座颜色。'],
    rationale: ['The most graphic of the four. There are small slivers where the blur meets the cut-out, and at 16px it loses the window.', '四个里最有图形感。模糊与镂空交界处有细小的瑕疵，16px 时会丢失窗户。'],
  },
];

const REFERENCE: Variant[] = [
  {
    key: 'j',
    name: 'Side house',
    idea: ['The cloud sits in the centre; a smaller outline house peeks out behind its upper right, like the sun behind a cloud in Apple’s Weather icon.', '云朵居中；一座更小的描边房子从云的右上方后面露出来，像苹果天气图标里云后面的太阳。'],
    rationale: ['The layout round 6 builds on: the translucent cloud centred, the house up and to the right.', '第六轮沿用的布局：半透明云朵居中，房子在右上方。'],
  },
  {
    key: 'm',
    name: 'Cut-out',
    idea: ['A solid house with an arched door is knocked out of the glass, so the tile colour shows through the house.', '实心房子（带拱形门）从玻璃中镂空，房子处透出底座颜色。'],
    rationale: ['One of the two you said read as houses; Q, S and T take its solid silhouette.', '你说过的两个能读成房子的之一；Q、S、T 采用它的实心剪影。'],
  },
  {
    key: 'o',
    name: 'Inked',
    idea: ['An outline house with a chimney and a door, drawn crisp on top of the glass in the tile blue.', '带烟囱和门的描边房子，用底座蓝色清晰地画在玻璃上面。'],
    rationale: ['The other one that read as a house; R takes its outline drawing.', '另一个能读成房子的；R 采用它的描边画法。'],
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
  return `<article class="card dir" id="variant-${v.key}"><div class="dir-h"><span class="dir-l" aria-hidden="true">${L}</span><div><h3>${T(`Variant ${L}: ${v.name}`, `方案 ${L}：${v.name}`)}</h3><p class="sub" style="margin:2px 0 0">${T(v.idea[0], v.idea[1])}</p></div>${v.key === 's' ? `<span class="chip ok" style="margin-left:auto">${ic('check')}${T('Designer’s recommendation', '设计师推荐')}</span>` : ''}</div>
<div class="stages">${stage(false)}${stage(true)}</div>
<p style="margin:20px 0 0;text-wrap:pretty">${T(v.rationale[0], v.rationale[1])}</p></article>`;
}

export function brandPage(site: Site, assets: Assets): Rendered {
  const intro = `<p class="sub" style="margin:0 0 16px;max-width:640px">${T('Approve means “I choose the variant named in my note”: write Q, R, S or T in the issue note. Deny: say in the note what to change and the designer will adjust.', '批准表示“我选备注里写的那个方案”：请在议题备注里写 Q、R、S 或 T。拒绝：在备注里写明想怎么改，设计师会调整。')}</p>`;
  const prev = site.approvals.find((x) => x.id === 'A-013');
  const last = prev ? `<section class="sec"><div class="sec-h"><h2 class="title">${T('Last round', '上一轮')}</h2></div><div class="card" style="padding:8px 24px;max-width:720px"><ul class="hist">${historyItem(prev)}</ul></div><p class="small" style="margin-top:12px;max-width:640px">${T('You asked for J’s layout with a more realistic house from M or O, and to keep the translucent cloud. Q to T below use one house with a pitched roof, eaves, chimney, door and four-pane window; they differ in how it meets the glass. J, M and O are shown again at the bottom for comparison.', '你要求用 J 的布局，配 M 或 O 的更写实的房子，并保留半透明云朵。下面的 Q 到 T 使用同一个房子：坡屋顶、屋檐、烟囱、门和四格窗；区别在于房子与玻璃的关系。J、M、O 在最下面再次展示，方便对比。')}</p></section>` : '';
  const main = `<main id="main" class="wrap">${head(T('Your cloud icon, round 6', '云图标，第六轮'), T('Four candidates, each shown at 256, 64, 32 and 16px (the small sizes use the flat favicon), in light and dark. The tile keeps Apple’s continuous corner.', '四个候选，各自展示 256、64、32、16px（小尺寸使用扁平的 favicon），包含浅色和深色。底座仍采用 Apple 的连续圆角。'))}
<div style="max-width:720px">${callout('info', { en: 'The designer recommends S (Q if you want the house inside the glass)', zh: '设计师推荐 S（希望房子嵌在玻璃里则选 Q）' }, { en: 'All four use J’s layout: the translucent cloud centred, the house up and to the right. Checked in a headless browser only, not on a device or under the system’s own Liquid Glass masking. Nothing is applied to the product until you choose.', zh: '四个方案都采用 J 的布局：半透明云朵居中，房子在右上方。仅在无头浏览器里检查，未在真机或系统自带的 Liquid Glass 遮罩下检查。你选定之前，产品里不会改动任何地方。' })}</div>
<div class="stack" style="margin-top:32px">${ROUND6.map((v) => variantCard(v, assets)).join('')}</div>
<p class="small" style="margin-top:16px;max-width:640px">${T('For a system app icon the artwork is delivered as a full square and the system rounds it. Product name stays “Cloud Home” in every language.', '系统应用图标会提供完整的方形图稿，由系统自己裁圆角。产品名在所有语言里都是 “Cloud Home”。')}</p>
${answer(site, 'A-014', intro)}${last}
<section class="sec"><div class="sec-h"><h2 class="title">${T('For reference: J, M and O', '供对比：J、M、O')}</h2></div><div class="stack">${REFERENCE.map((v) => variantCard(v, assets)).join('')}</div></section></main>`;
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
