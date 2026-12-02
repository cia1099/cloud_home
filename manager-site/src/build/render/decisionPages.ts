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

// ---------- A-010: cloud icon round 3, variants H and I (A-009, round 2, was denied) ----------

interface Variant {
  /** Files in design/brand/: `cloud-<key>.svg` (light), `-dark`, `-mono` (black only), `-favicon` (flat, 16/32px). */
  key: 'h' | 'i';
  name: string;
  idea: [string, string];
  rationale: [string, string];
}

const VARIANTS: Variant[] = [
  {
    key: 'h',
    name: 'Outline',
    idea: ['A thin outline house rises out of a frosted-glass cloud: a mix of Hearth and Lamplight.', '一座只有轮廓线的房子从磨砂玻璃云里升起：Hearth 与 Lamplight 的混合。'],
    rationale: [
      'The house is a line, not a fill, about 30% smaller than before, with no sun and no amber: one brand blue. It is the safer successor to the round-2 favourite. At 16px it reads as a white cloud with a small roof above it; the walls are lost. If you pick it, the frosted band where the walls enter the cloud gets one more tuning pass.',
      '房子只有线条、没有填充，比之前小约 30%，没有太阳也没有琥珀色，只用一种品牌蓝。它是上一轮最受关注方案的稳妥继承者。缩到 16px 时是一朵白云加一个小屋顶，墙体看不见。如果选它，墙体进入云的那条磨砂带还要再调一轮。',
    ],
  },
  {
    key: 'i',
    name: 'House cloud',
    idea: ['One translucent shape that is a cloud and a house at once, with an arched door.', '一个半透明的形状，既是云也是房子，带一道拱形的门。'],
    rationale: [
      'A pitched roof, two round cloud lobes where the eaves would be, a flat base and an arched doorway. It follows the idea of the Home-app house, not its drawing. It is the simpler, bolder shape and holds up better small: at 16px the door disappears but roof and lobes still say house and cloud. If you pick it, the favicon door is widened.',
      '尖屋顶，屋檐的位置是两个圆润的云朵，平底，加一道拱形门。它借用了“家庭”App 里房子的想法，而不是它的画法。形状更简单更大胆，缩小后也更稳：16px 时门看不见，但屋顶和云朵仍能看出是房子和云。如果选它，favicon 里的门会加宽。',
    ],
  },
];

type Kind = 'light' | 'dark' | 'mono';
const KIND_LABEL: Record<Kind, { en: string; zh: string; note?: [string, string] }> = { light: { en: 'Light', zh: '浅色' }, dark: { en: 'Dark', zh: '深色' }, mono: { en: 'Mono', zh: '单色', note: [' (one colour, for template use)', '（只有一种颜色，用作模板）'] } };

function variantCard(v: Variant, assets: Assets): string {
  const L = v.key.toUpperCase();
  const img = (name: string, s: number): string => `<img src="../../${assets.file(repoPath('design/brand', `${name}.svg`))}" width="${s}" height="${s}" alt="" loading="lazy" decoding="async">`;
  const stage = (kind: Kind): string => {
    const file = `cloud-${v.key}${kind === 'light' ? '' : `-${kind}`}`;
    const small = kind === 'mono' ? file : `cloud-${v.key}-favicon`;
    const sizes = [[file, 256], [small, 32], [small, 16]] as const;
    const figs = sizes.map(([f, s]) => `<figure>${img(f, s)}<figcaption>${s}px</figcaption></figure>`).join('');
    const { en, zh, note = ['', ''] } = KIND_LABEL[kind];
    return `<div class="stage${kind === 'dark' ? ' dark' : ''}${kind === 'mono' ? ' wide' : ''}"><span class="stage-l">${T(en + note[0], zh + note[1])}</span>
<div class="mk-row" role="group" ${alBi({ en: `Variant ${L}, ${en.toLowerCase()}: the icon at 256, 32 and 16 pixels`, zh: `方案 ${L}，${zh}：256、32、16 像素的图标` })}>${figs}</div></div>`;
  };
  return `<article class="card dir" id="variant-${v.key}"><div class="dir-h"><span class="dir-l" aria-hidden="true">${L}</span><div><h3>${T(`Variant ${L}: ${v.name}`, `方案 ${L}：${v.name}`)}</h3><p class="sub" style="margin:2px 0 0">${T(v.idea[0], v.idea[1])}</p></div></div>
<div class="stages">${stage('light')}${stage('dark')}${stage('mono')}</div>
<p style="margin:20px 0 0;text-wrap:pretty">${T(v.rationale[0], v.rationale[1])}</p></article>`;
}

export function brandPage(site: Site, assets: Assets): Rendered {
  const intro = `<p class="sub" style="margin:0 0 16px;max-width:640px">${T('Approve means “I choose the variant named in my note”: write H or I in the issue note. Deny: say in the note what to change and the designer will adjust.', '批准表示“我选备注里写的那个方案”：请在议题备注里写 H 或 I。拒绝：在备注里写明想怎么改，设计师会调整。')}</p>`;
  const prev = site.approvals.find((x) => x.id === 'A-009');
  const last = prev ? `<section class="sec"><div class="sec-h"><h2 class="title">${T('Last round', '上一轮')}</h2></div><div class="card" style="padding:8px 24px;max-width:720px"><ul class="hist">${historyItem(prev)}</ul></div><p class="small" style="margin-top:12px;max-width:640px">${T('You said G was close and asked for a mix of C and G: the house as an outline, a bit smaller, no amber sun, and keep the translucent cloud. You also asked for one try of a cloud that is itself a house.', '你说 G 已经很接近，希望混合 C 和 G：房子只描边、再小一点、不要琥珀色太阳，保留半透明的云；另外再试一次“本身就是房子形状的云”。')}</p></section>` : '';
  const main = `<main id="main" class="wrap">${head(T('Your cloud icon, round 3', '云图标，第三轮'), T('Two candidates, each shown large at 256px and small at 32 and 16px (the flat favicon), in light, dark and a one-colour mono version. The tile keeps Apple’s continuous corner.', '两个候选，各自展示 256px 大图以及 32、16px（扁平的 favicon），包含浅色、深色和单色版本。底座仍采用 Apple 的连续圆角。'))}
<div style="max-width:720px">${callout('info', { en: 'H is the safer step, I is the bolder shape', zh: 'H 更稳妥，I 更大胆' }, { en: 'H follows your direction most closely. I holds up better at small sizes. Both lose a detail at 16px (H its walls, I its door). Nothing is applied to the product until you choose.', zh: 'H 最贴近你的方向。I 在小尺寸下更稳。两者在 16px 都会丢掉一个细节（H 的墙体，I 的门）。你选定之前，产品里不会改动任何地方。' })}</div>
<div class="stack" style="margin-top:32px">${VARIANTS.map((v) => variantCard(v, assets)).join('')}</div>
<p class="small" style="margin-top:16px;max-width:640px">${T('For a system app icon the artwork is delivered as a full square and the system rounds it. Product name stays “Cloud Home” in every language.', '系统应用图标会提供完整的方形图稿，由系统自己裁圆角。产品名在所有语言里都是 “Cloud Home”。')}</p>
${answer(site, 'A-010', intro)}${last}</main>`;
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
