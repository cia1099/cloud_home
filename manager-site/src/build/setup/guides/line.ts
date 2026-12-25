import type { Guide } from '../types.ts';
import { applianceFile, fromSource, loadFile, lockFile, renameChatKeys } from './common.ts';

export const LINE: Guide = {
  slug: 'line',
  wiki: 'Setup-LINE',
  title: ['LINE: an Official Account for approvals, and pairing yourself as admin', 'LINE：用于审批的官方账号，以及把你配对为管理员'],
  lede: [
    'The same job as the Telegram guide, for people who use LINE: when someone signs up, the box messages you with Approve and Deny buttons, and family members can connect their own LINE for password reset links and new-device alerts. LINE cannot call a box that opens no port, so you deploy one tiny relay on your own free Cloudflare account, once (about 20 minutes). The box then asks the relay for new messages; nothing reaches the box from outside. LINE works at the same time as Telegram if you set up both: each app is on when its own settings are in.',
    '和 Telegram 指南是同一件事，给用 LINE 的人：有人注册时，设备会给你发一条带“批准”和“拒绝”按钮的消息，家人也可以连接自己的 LINE，用来接收重设密码链接和新设备提醒。LINE 无法主动联系一台不开放端口的设备，所以你要在自己免费的 Cloudflare 账号上部署一个很小的中转服务，只做一次（约 20 分钟）。之后由设备去向中转服务取新消息，外面没有任何东西能到达设备。如果两个都设置了，LINE 和 Telegram 会同时工作：每个应用只要自己的设置齐全就会开启。',
  ],
  blurb: ['The LINE version of the approval bot: a small relay on your own Cloudflare account. Coming: built and tested with fakes, not yet tried with a real LINE account.', '审批机器人的 LINE 版本：在你自己的 Cloudflare 账号上放一个小中转服务。即将推出：已用模拟件构建并测试，尚未用真实 LINE 账号试过。'],
  availability: 'coming',
  approvedBy: ['A-018'],
  status: {
    title: ['Coming: not tried with a real LINE account yet', '即将推出：尚未用真实 LINE 账号试过'],
    text: [
      'The box side and the relay are built and pass their tests with a fake LINE, but nobody has yet run them against a real LINE Official Account and a real Cloudflare account. Expect small differences between this guide and what you see on screen (the LINE Developers console and the Cloudflare dashboard change their labels from time to time). If a step does not match, stop and tell us what you saw instead.',
      '设备一侧和中转服务都已做好，并且在模拟的 LINE 下通过了测试，但还没有人用真实的 LINE 官方账号和真实的 Cloudflare 账号跑过。本指南和你屏幕上看到的可能有细微出入（LINE Developers 控制台和 Cloudflare 后台会不时改名称）。如果某一步对不上，请先停下，并告诉我们你看到的是什么。',
    ],
  },
  sections: [
    {
      id: 'before',
      title: ['Before you start', '开始之前'],
      blocks: [
        {
          list: [
            ['A LINE account on your phone, and a free Cloudflare account with a domain on it (the relay answers at `line.<your-domain>`). A computer with [bun](https://bun.sh) installed and a copy of this project for the relay folder `relay/line/`.', '手机上有 LINE 账号，还有一个免费的 Cloudflare 账号，账号里有一个域名（中转服务的地址是 `line.<your-domain>`）。一台装了 [bun](https://bun.sh) 的电脑，以及本项目的一份副本（里面的 `relay/line/` 文件夹就是中转服务）。'],
            ['Cost: the Cloudflare free plans are enough for one home box. LINE’s free plan allows 200 pushed messages a month; every connected account uses pushes. If you need more, LINE sells paid tiers (3,000 or 6,000 a month, prices in [the decision](id:A-018)).', '费用：一台家用设备用 Cloudflare 免费方案就够了。LINE 免费方案每月 200 条推送消息，每个已连接的账号都会用到推送。不够用时 LINE 有付费档（每月 3,000 或 6,000 条，价格见[决策](id:A-018)）。'],
            ['The relay keeps only messages the box has not yet picked up, and deletes them after the box confirms them or after 24 hours. Your LINE channel access token never goes to the relay: the box keeps it.', '中转服务只保存设备还没取走的消息，设备确认后或 24 小时后就删除。你的 LINE 频道访问令牌不会交给中转服务，只放在设备上。'],
            ['You need to be on the home network (or on the box) for the pairing step, because the administrator calls only answer there.', '配对这一步需要你在家里的网络里（或就在设备上），因为管理员接口只在那里应答。'],
          ],
        },
      ],
    },
    {
      id: 'get',
      title: ['Get it from LINE', '在 LINE 一侧获取'],
      steps: [
        {
          title: ['Create the Official Account and its Messaging API channel', '创建官方账号和它的 Messaging API 频道'],
          body: [
            ['Open the LINE Developers console (developers.line.biz) and sign in with your LINE account. Create a provider (any name), then a channel of type “Messaging API”. LINE creates the Official Account together with it. The console’s labels may differ slightly from the ones here.', '打开 LINE Developers 控制台（developers.line.biz），用你的 LINE 账号登录。先建一个 Provider（名称随意），再建一个类型为 “Messaging API” 的 Channel，LINE 会同时创建对应的官方账号。控制台上的名称可能和这里略有不同。'],
          ],
        },
        {
          title: ['Copy the channel secret and the channel access token', '复制 Channel secret 和频道访问令牌'],
          body: [
            ['On the channel’s Basic settings tab, copy the **Channel secret**. It goes to the relay (next section).', '在频道的 Basic settings 页，复制 **Channel secret**。它要交给中转服务（见下一节）。'],
            ['On the Messaging API tab, near the bottom, issue the **Channel access token (long-lived)** and copy it. It goes to the box. Treat both like passwords: whoever has them can act as your account.', '在 Messaging API 页靠下的位置，发行 **Channel access token (long-lived)** 并复制。它要交给设备。把两者都当作密码：谁拿到它们，谁就能以你的账号行事。'],
          ],
        },
        {
          title: ['Turn auto-reply off', '关闭自动回复'],
          body: [
            ['On the Messaging API tab, open the Official Account Manager link next to “Auto-reply messages” and switch auto-reply (and greeting messages, if you like) off, so LINE does not answer people on its own. Leave the webhook for later: you set it once the relay is deployed.', '在 Messaging API 页，点 “Auto-reply messages” 旁边的 Official Account Manager 链接，把自动回复（愿意的话连欢迎消息）关掉，免得 LINE 自己去回复别人。Webhook 先不管：中转服务部署好之后再设置。'],
          ],
        },
      ],
    },
    {
      id: 'relay',
      title: ['Deploy the relay on Cloudflare (once)', '在 Cloudflare 上部署中转服务（只做一次）'],
      secret: true,
      steps: [
        {
          title: ['Log in and create the database', '登录并创建数据库'],
          body: [
            ['In a terminal, go to the project’s `relay/line/` folder and run these. The second command prints a `database_id`: put it in `wrangler.toml` where it says `<your-d1-database-id>` (do not share the file with your real id in it).', '在终端里进入项目的 `relay/line/` 文件夹，依次运行下面的命令。第二条会打印一个 `database_id`：填进 `wrangler.toml` 里写着 `<your-d1-database-id>` 的地方（带着真实编号的文件不要分享出去）。'],
            { copy: [{ text: 'bun install' }, { text: 'bunx wrangler login' }, { text: 'bunx wrangler d1 create cloud-home-line-relay' }, { text: 'bunx wrangler d1 migrations apply cloud-home-line-relay --remote' }] },
          ],
        },
        {
          title: ['Store the two secrets', '保存两个密钥'],
          body: [
            ['Each command asks for the value and writes it nowhere on your computer. For the first, paste the Channel secret. For the second, make a long random string (for example `openssl rand -base64 32`), paste it, and keep a copy: the box needs the same value.', '每条命令都会询问取值，并且不会写到你电脑的任何地方。第一条粘贴 Channel secret。第二条先生成一个很长的随机字符串（例如 `openssl rand -base64 32`），粘贴进去，并留一份副本：设备需要同一个值。'],
            { copy: [{ text: 'bunx wrangler secret put LINE_CHANNEL_SECRET' }, { text: 'bunx wrangler secret put BOX_KEY' }] },
          ],
        },
        {
          title: ['Deploy and give it your domain', '部署并绑定你的域名'],
          body: [
            ['Run the deploy. Then in the Cloudflare dashboard open Workers & Pages, this Worker, Settings, Domains & Routes, and add the custom domain `line.<your-domain>` (the domain must be on your Cloudflare account).', '运行部署。然后在 Cloudflare 后台打开 Workers & Pages，选这个 Worker，进 Settings、Domains & Routes，添加自定义域名 `line.<your-domain>`（这个域名必须在你的 Cloudflare 账号里）。'],
            { copy: [{ text: 'bun run deploy' }] },
          ],
        },
        {
          title: ['Tell LINE where the relay is', '告诉 LINE 中转服务在哪'],
          body: [
            ['In the LINE Developers console, Messaging API tab: set the Webhook URL to the line below, switch “Use webhook” on, and press Verify. It should report success.', '在 LINE Developers 控制台的 Messaging API 页：把 Webhook URL 设成下面这一行，打开 “Use webhook”，再点 Verify，应当提示成功。'],
            { code: ['https://line.<your-domain>/webhook'] },
          ],
        },
        {
          title: ['Check the box key', '检查设备密钥'],
          body: [
            ['From your computer, ask the relay for messages with the box key. A working relay prints `{"cursor":"0","events":[]}`; a wrong key prints a 401.', '在你的电脑上，用设备密钥向中转服务取消息。正常时会打印 `{"cursor":"0","events":[]}`；密钥不对会返回 401。'],
            { code: ["curl -H 'Authorization: Bearer <your-box-key>' 'https://line.<your-domain>/updates?timeout=0'"] },
          ],
        },
      ],
    },
    {
      id: 'put',
      title: ['Put it on the box', '放到设备上'],
      secret: true,
      blocks: [
        ['Use these lines, replacing the placeholders. `CHAT_LINE_CHANNEL_ACCESS_TOKEN` is the long-lived channel access token; `CHAT_LINE_RELAY_URL` is the relay’s address; `CHAT_LINE_RELAY_KEY` is the same value you stored as `BOX_KEY`. Set all three or none: if only some are there, the box stops at startup and names the missing ones. The last line is optional: the language of the messages (`en`, `zh-Hans` or `zh-Hant`, default `en`). There is no switch to choose a chat app; if Telegram is set up, it keeps working beside LINE.', '用下面几行，把占位符换掉。`CHAT_LINE_CHANNEL_ACCESS_TOKEN` 是长期的频道访问令牌；`CHAT_LINE_RELAY_URL` 是中转服务的地址；`CHAT_LINE_RELAY_KEY` 和你保存为 `BOX_KEY` 的是同一个值。三项要么都设，要么都不设：只设了一部分，设备会在启动时停下，并说出缺哪几项。最后一行可不写：消息的语言（`en`、`zh-Hans` 或 `zh-Hant`，默认 `en`）。不需要选择聊天应用的开关；如果设置了 Telegram，它会和 LINE 同时工作。'],
        { code: ['CHAT_LINE_CHANNEL_ACCESS_TOKEN=<paste-your-channel-access-token-here>', 'CHAT_LINE_RELAY_URL=https://line.<your-domain>', 'CHAT_LINE_RELAY_KEY=<your-box-key>', 'CHAT_LANGUAGE=en'] },
        ['LINE needs v0.5.0, the next release: v0.4.0 does not have LINE at all. Update first, then add these lines.', 'LINE 需要下一个版本 v0.5.0：v0.4.0 完全没有 LINE。请先更新，再加这几行。'],
        ['To turn LINE off, take the three lines out and restart. Nobody is unlinked: the links are kept and work again when you put the lines back.', '要关掉 LINE，把这三行去掉再重启。没有人会被取消关联：关联会保留，把这几行放回去就又能用了。'],
        ...applianceFile(),
        fromSource,
        lockFile('chat.env'),
        ...loadFile('chat.env'),
      ],
    },
    {
      id: 'upgrade',
      title: ['Updating from an older version', '从旧版本更新'],
      blocks: renameChatKeys('line'),
    },
    {
      id: 'pair-section',
      title: ['Pair yourself as admin', '把你配对为管理员'],
      steps: [
        {
          id: 'pair',
          title: ['Add the account, then send /pair', '加好友，再发送 /pair'],
          body: [
            ['Pairing makes your LINE account an administrator of the box: only paired chats get the approval buttons and may use the admin commands. Anyone else who writes to the account gets no answer. Pairing is per chat app: pairing here does not pair you in Telegram, and the Administration page shows LINE with its own paired administrators.', '配对会让你的 LINE 账号成为设备的管理员：只有已配对的聊天才会收到审批按钮、才能用管理员命令。其他人给这个账号发消息，得不到任何回应。配对是按聊天应用分开的：在这里配对不会让你在 Telegram 里也成为管理员，管理页面会把 LINE 连同它自己的已配对管理员单独显示。'],
            ['On the home network, open the web app, Administration (enter the administrator password you set on the box: `ADMIN_PASSWORD` in its `.env`, see [Configuration](wiki:Configuration)), and in the LINE block of Chat Apps press Pair an Administrator. The person who will approve does the rest on their phone. On a computer the page shows a QR code for step 1; on a phone it shows Add as Friend and Send Pairing Message in LINE.', '在家里的网络里，打开网页应用的“管理”页（输入你在设备上设置的管理员口令：设备 `.env` 里的 `ADMIN_PASSWORD`，见 [Configuration](wiki:Configuration)），在“聊天应用”里 LINE 那一块点“配对管理员”。要负责批准的人在自己的手机上完成其余步骤。在电脑上，页面会为第 1 步显示二维码；在手机上，页面会显示“添加好友”和“在 LINE 中发送配对消息”。'],
            ['Step 1: add the Official Account as a friend in LINE. Step 2: open the one-to-one chat with it and send the text `/pair <code>` (the page shows it, 8 characters, valid 10 minutes, usable once). Groups and rooms are ignored. When the box receives it, the page closes the dialog by itself, the list shows the new administrator, and the account answers in LINE that you are now an admin.', '第 1 步：在 LINE 里把官方账号加为好友。第 2 步：打开和它的一对一聊天，发送文字 `/pair <配对码>`（页面上会显示，8 位，10 分钟内有效，只能用一次）。群组和聊天室会被忽略。设备收到后，页面会自己关闭这个窗口、列表里出现新的管理员，官方账号也会在 LINE 里回复你已成为管理员。'],
            ['Without the web app, the same code can be requested from the box on the home network:', '不用网页应用时，也可以在家里的网络里直接向设备申请同样的配对码：'],
            { code: ['curl -X POST -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat/pairing'] },
          ],
        },
        {
          title: ['Unpair, or pair another phone', '取消配对，或配对另一部手机'],
          body: [
            ['On the Administration page, the LINE block of Chat Apps lists the paired administrators. The “…” button on a row opens Unpair (it asks first, because only a new code can pair them again). To add a second admin, press Pair an Administrator again and let that person send the code from their LINE. The same can be done with these commands:', '管理页“聊天应用”里的 LINE 块会列出已配对的管理员。每一行的“…”按钮会打开“取消配对”（会先确认，因为只有新的配对码才能重新配对）。要增加第二位管理员，再点一次“配对管理员”，让对方在自己的 LINE 里发送配对码。也可以用这些命令完成：'],
            { code: ['curl -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat', 'curl -X DELETE -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat/admins/<id>'] },
          ],
        },
      ],
    },
    {
      id: 'member',
      title: ['Family members: connect their own LINE', '家人：连接自己的 LINE'],
      steps: [
        {
          id: 'member-link',
          title: ['Two steps in Settings', '在“设置”里分两步'],
          body: [
            ['A signed-in member opens the web app, Settings, Chat Apps, and presses Connect on the LINE card. Step 1: add Cloud Home as a friend (scan the QR code with the phone camera, or press Add as Friend on a phone). Step 2: send the 8-character code shown on the page as a message in that chat (on a phone, Send Code in LINE fills it in). The page updates by itself: once the box sees the friend, step 1 shows Friend added. LINE has no “start” button like Telegram, which is why there are two steps.', '已登录的成员打开网页应用，进入“设置”，选“聊天应用”，在 LINE 卡片上点“连接”。第 1 步：把 Cloud Home 加为好友（用手机相机扫二维码，或在手机上点“添加好友”）。第 2 步：在那个聊天里把页面上的 8 位码作为消息发出去（在手机上，“在 LINE 中发送连接码”会自动填好）。页面会自己更新：设备看到好友后，第 1 步会显示“已添加好友”。LINE 没有 Telegram 那样的“开始”按钮，所以要分两步。'],
            ['Only a one-to-one chat counts, and a linked member gets no administrator rights. What the link gives them: a password reset link in their own chat and an alert when a new device signs in. A person can link LINE and Telegram at the same time (one chat per app); every message goes to every chat they linked, and when it asks a question (approving a new device, for instance) the first answer wins and the other chat’s copy is updated to say so. In Settings, Chat Apps, each app has its own Unlink. Every copy sent to LINE is a pushed message and counts against the monthly allowance of your LINE plan, so a person who linked both uses LINE’s allowance for each message too.', '只有一对一聊天有效，关联后的成员不会获得管理员权限。关联带来的是：在自己的聊天里收到重设密码链接，以及新设备登录时的提醒。一个人可以同时关联 LINE 和 Telegram（每个应用一个聊天）；每条消息都会发到他关联的每个聊天，如果消息要他回答（比如批准新设备），先回答的算数，另一个聊天里的那条会被更新成已处理。在“设置”的“聊天应用”里，每个应用各有自己的“解除连接”。每一条发到 LINE 的副本都是推送消息，都会计入你 LINE 方案的每月额度，所以同时关联了两个应用的人，每条消息也会用掉 LINE 的额度。'],
          ],
        },
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      steps: [
        {
          title: ['Ask the account and the box', '问官方账号，也问设备'],
          body: [
            ['Send `/whoami` in the chat: the account names you. Then register a test account on the box: within seconds your phone shows a message with Approve and Deny buttons, and Approve activates the account.', '在聊天里发送 `/whoami`，官方账号会报出你的名字。再在设备上注册一个测试账号：几秒内你的手机会收到带“批准”“拒绝”按钮的消息，点“批准”账号即生效。'],
            ['`GET /api/v1/admin/chat` with the admin password header (the first command under “Unpair”) shows each chat app separately: whether it is on, whether it is connected, and the paired admins.', '带管理员口令请求头访问 `GET /api/v1/admin/chat`（“取消配对”下的第一条命令），会分别显示每个聊天应用：是否开启、是否已连接、已配对的管理员。'],
          ],
        },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['The box refuses to start', '设备启动失败'], ['LINE needs all three settings, `CHAT_LINE_CHANNEL_ACCESS_TOKEN`, `CHAT_LINE_RELAY_URL` and `CHAT_LINE_RELAY_KEY`. If only some of them are set, the box stops at startup on purpose and the log names the missing ones. Check that all three lines are in `/opt/cloud_home/.env`, with no spaces around the equals sign, or take all three out to leave LINE off, and restart. If you set LINE up with an older version, the old `CHAT_BOT_TOKEN` and `CHAT_PROVIDER` lines are ignored now: do the rename in “Updating from an older version” above.', 'LINE 需要三项设置齐全：`CHAT_LINE_CHANNEL_ACCESS_TOKEN`、`CHAT_LINE_RELAY_URL` 和 `CHAT_LINE_RELAY_KEY`。只设了其中一部分时，设备会故意在启动时停下，日志里会说出缺哪几项。检查三行都在 `/opt/cloud_home/.env` 里、等号两边没有空格；或者三行都去掉，让 LINE 保持关闭；然后重启。如果你是用旧版本设置的 LINE，旧的 `CHAT_BOT_TOKEN` 和 `CHAT_PROVIDER` 两行现在会被忽略：请按上面“从旧版本更新”改名。']],
        [['LINE’s Verify fails, or the curl check prints 401', 'LINE 的 Verify 失败，或 curl 检查返回 401'], ['Verify fails when the Channel secret stored in the relay is wrong or the webhook URL is mistyped: store the secret again with `bunx wrangler secret put LINE_CHANNEL_SECRET` and deploy again. A 401 from curl means the key you sent is not the `BOX_KEY` stored in the relay.', '中转服务里保存的 Channel secret 不对，或者 webhook 地址写错，Verify 就会失败：用 `bunx wrangler secret put LINE_CHANNEL_SECRET` 重新保存，再部署一次。curl 返回 401 说明你发的密钥和中转服务里保存的 `BOX_KEY` 不一致。']],
        [['`/pair` gets no answer', '`/pair` 没有反应'], ['Strangers and wrong codes get silence on purpose. Ask for a fresh code (10 minutes, once) and send it in the one-to-one chat, not in a group. Check that “Use webhook” is on and that auto-reply is off. Repeated wrong codes are rate limited, so wait a few minutes.', '陌生人和错误的码是故意不回应的。重新申请一个码（10 分钟、只能用一次），并在一对一聊天里发送，不要在群里。检查 “Use webhook” 已打开、自动回复已关闭。连续输错会被限速，请等几分钟。']],
        [
          ['The token was rejected', '令牌被拒绝了'],
          [
            'LINE refuses a channel access token that was reissued or mistyped. The box then pauses LINE only, quietly (Telegram, if you set it up, keeps working): the Administration page shows the rejection under LINE, and the log says “Chat provider rejected the bot credentials: polling and delivery paused, re-checking every 15 minutes”. Nothing else breaks and nobody is unlinked. Issue a new long-lived token in the LINE Developers console, put it in `CHAT_LINE_CHANNEL_ACCESS_TOKEN` in `/opt/cloud_home/.env` and restart Cloud Home: the box reads `.env` only at startup.',
            'LINE 会拒绝已重新发行或写错的频道访问令牌。设备随后只会安静地暂停 LINE（如果设置了 Telegram，它照常工作）：管理页面会在 LINE 下显示被拒绝，日志里写着“聊天服务拒绝了机器人凭据：已暂停轮询与发送，每 15 分钟重新核对”。其他功能不受影响，也没有人被取消关联。在 LINE Developers 控制台重新发行一个长期令牌，填入 `/opt/cloud_home/.env` 里的 `CHAT_LINE_CHANNEL_ACCESS_TOKEN`，然后重启 Cloud Home：设备只在启动时读取 `.env`。',
          ],
        ],
        [
          ['A person’s chat is unreachable', '某个人的聊天无法送达'],
          [
            'If someone blocked the account or removed it from their friends, LINE refuses to deliver to them. The box stops sending to that person only and marks them “Can’t reach” on the Administration page (the log says “Chat recipient unreachable: no longer sending to them until they message the bot again”). Ask them to add the account again (or send it any message): the mark clears by itself. Nothing is unlinked, and Approve New Devices stays on.',
            '如果有人封锁了这个账号或把它从好友里删除，LINE 就不会向他投递消息。设备只会停止向这个人发送，并在管理页面标出“无法送达”（日志里写着“聊天收件人不可达：不再向其发送，直到对方再次给机器人发消息”）。请他重新加好友（或随便给账号发一条消息），标记会自行消失。没有任何关联被删除，“批准新设备”也保持开启。',
          ],
        ],
        [['The monthly allowance runs out', '每月额度用完了'], ['On the free plan LINE stops delivering pushed messages after 200 a month, and every copy sent to LINE counts. The box keeps the last few messages for approvals and reset links: 2 for each member linked on LINE, at least 5, never more than 10 percent of the limit (a bigger plan does not make this bigger). When only that reserve is left, reminders and sign-in alerts on LINE pause. At 80 percent used, every member linked on LINE gets one message about it (members cannot turn it off); the same warning shows in their Settings, Chat Apps. When the limit is used up, new-device approvals and reset links by LINE wait until the next month, or until you move to a paid LINE plan. Telegram is never paused, and approvals can still be done on the Administration page.', '免费方案每月 200 条，发到 LINE 的每一份副本都计入。设备会把最后几条留给批准请求和重设链接：每位已连接 LINE 的成员 2 条，至少 5 条，最多不超过额度的 10%（升级套餐不会让它变多）。只剩这部分保留额度时，LINE 上的提醒和登录提醒会暂停。用到 80% 时，每位已连接 LINE 的成员会收到一条消息（成员无法关闭），同样的提示也会显示在他们的“设置”→“聊天应用”里。额度用完后，新设备的批准和重设链接在 LINE 里要等到下个月，或者升级到 LINE 的付费方案。Telegram 不会被暂停，批准仍可在管理页面完成。']],
      ],
    },
  ],
};
