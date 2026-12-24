import type { Guide } from '../types.ts';
import { applianceFile, fromSource, loadFile, lockFile, renameChatKeys } from './common.ts';

export const TELEGRAM: Guide = {
  slug: 'telegram',
  wiki: 'Setup-Telegram',
  title: ['Telegram: a bot for approvals, and pairing yourself as admin', 'Telegram：审批机器人，以及把你配对为管理员'],
  lede: [
    'When someone signs up, the box sends you a message with Approve and Deny buttons. For that you need a Telegram bot of your own (free, about five minutes), and you pair your own Telegram account to it once with `/pair <code>`. Family members can connect their own chat later, for password reset links and new-device alerts. Telegram is one of the chat apps a box can run: LINE can be set up beside it, and both work at the same time (see [LINE](setup:line)).',
    '有人注册时，设备会给你发一条带“批准”和“拒绝”按钮的消息。为此你需要一个自己的 Telegram 机器人（免费，大约五分钟），并用 `/pair <配对码>` 把你自己的 Telegram 账号配对一次。家人以后可以连接自己的聊天，用来接收重设密码链接和新设备提醒。Telegram 只是设备可以同时运行的聊天应用之一：旁边还可以再设置 LINE，两个同时工作（见 [LINE](setup:line)）。',
  ],
  blurb: ['A bot that messages you when someone signs up, and how to pair yourself as admin. Works today.', '有人注册时给你发消息的机器人，以及如何把自己配对为管理员。现在就能用。'],
  availability: 'works',
  approvedBy: ['A-005'],
  shortcut: { step: 'pair', label: ['Pair yourself as admin with /pair', '用 /pair 配对为管理员'] },
  sections: [
    {
      id: 'before',
      title: ['Before you start', '开始之前'],
      blocks: [
        {
          list: [
            ['A Telegram account on your phone. Nothing else to buy or sign up for.', '手机上有一个 Telegram 账号即可，不用买任何东西，也不用另外注册。'],
            ['The box talks to Telegram by itself and opens no port to the internet.', '设备自己去连 Telegram，不会对互联网开放任何端口。'],
            ['You need to be on the home network (or on the box) for the pairing step, because the administrator calls only answer there.', '配对这一步需要你在家里的网络里（或就在设备上），因为管理员接口只在那里应答。'],
          ],
        },
      ],
    },
    {
      id: 'get',
      title: ['Get it from Telegram', '在 Telegram 一侧获取'],
      steps: [
        {
          title: ['Create the bot', '创建机器人'],
          body: [
            ['In Telegram, search for @BotFather (the official one has a blue check mark) and open a chat with it.', '在 Telegram 里搜索 @BotFather（官方账号有蓝色认证标记），打开和它的对话。'],
            [
              'Send `/newbot`. It asks for a display name (anything, for example “Cloud Home”) and then a username that must end in “bot” (for example `my_home_cloud_bot`).',
              '发送 `/newbot`。它会先问显示名称（随意，比如“Cloud Home”），再问用户名，用户名必须以 bot 结尾（比如 `my_home_cloud_bot`）。',
            ],
          ],
        },
        {
          title: ['Copy the token', '复制令牌'],
          body: [
            ['BotFather replies with “Use this token to access the HTTP API”. The token is the long text below it: digits, a colon, then letters. Press and hold it to copy.', 'BotFather 会回复“Use this token to access the HTTP API”，下面那一长串“数字:字母”就是令牌。长按即可复制。'],
            ['Treat it like a password: whoever has it controls the bot. If it ever leaks, send `/revoke` to BotFather to get a new one.', '把它当作密码：谁拿到它，谁就能控制这个机器人。万一泄露，向 BotFather 发送 `/revoke` 换一个新的。'],
          ],
        },
      ],
    },
    {
      id: 'put',
      title: ['Put it on the box', '放到设备上'],
      secret: true,
      blocks: [
        ['Use these lines, replacing the placeholder with your token. The second line is optional: the language of the messages (`en`, `zh-Hans` or `zh-Hant`, default `en`). There is no switch to choose a chat app: Telegram is on as soon as its token is set, and it keeps working if you later set up LINE as well.', '用下面几行，把占位符换成你的令牌。第二行可不写：消息的语言（`en`、`zh-Hans` 或 `zh-Hant`，默认 `en`）。不需要选择聊天应用的开关：只要设置了令牌，Telegram 就开启；以后再加上 LINE，它照常工作。'],
        { code: ['CHAT_TELEGRAM_BOT_TOKEN=<paste-your-token-here>', 'CHAT_LANGUAGE=en'] },
        ['These per-app settings apply from v0.5.0, the next release. On v0.4.0 the box still reads `CHAT_PROVIDER=telegram` and `CHAT_BOT_TOKEN`: update first, or use those two names.', '这些按应用分开的设置从下一个版本 v0.5.0 起生效。在 v0.4.0 上设备仍读取 `CHAT_PROVIDER=telegram` 和 `CHAT_BOT_TOKEN`：请先更新，或使用这两个旧名字。'],
        ['To turn Telegram off, take the line out and restart. Nobody is unlinked: the links are kept and work again when you put the token back.', '要关掉 Telegram，把这一行去掉再重启。没有人会被取消关联：关联会保留，把令牌放回去就又能用了。'],
        ...applianceFile(),
        fromSource,
        lockFile('chat.env'),
        ...loadFile('chat.env'),
      ],
    },
    {
      id: 'upgrade',
      title: ['Updating from an older version', '从旧版本更新'],
      blocks: renameChatKeys('telegram'),
    },
    {
      id: 'pair-section',
      title: ['Pair yourself as admin', '把你配对为管理员'],
      steps: [
        {
          id: 'pair',
          title: ['Pair your phone with /pair', '用 /pair 配对你的手机'],
          body: [
            ['Pairing makes your Telegram account an administrator of the box: only paired chats get the approval buttons and may use the admin commands. Anyone else who writes to the bot gets no answer at all. Pairing is per chat app: pairing here does not pair you in LINE, and the Administration page shows each app with its own paired administrators.', '配对会让你的 Telegram 账号成为设备的管理员：只有已配对的聊天才会收到审批按钮、才能用管理员命令。其他人给机器人发消息，得不到任何回应。配对是按聊天应用分开的：在这里配对不会让你在 LINE 里也成为管理员，管理页面会分别显示每个应用及其各自的已配对管理员。'],
            ['On the home network, ask the box for a one-time pairing code (8 characters, valid 10 minutes, usable once). Replace the placeholders with the box address (its `.local` name or IP address on your home network; the port is 8080 unless you set `SERVER_PORT`) and the admin password you set on the box (`ADMIN_PASSWORD` in its `.env`, see [Configuration](wiki:Configuration)). The answer is JSON: the pairing code is in its `code` field.', '在家里的网络里，向设备申请一个一次性配对码（8 位，10 分钟内有效，只能用一次）。把占位符换成设备地址（它在家里网络中的 `.local` 名字或 IP 地址；端口是 8080，除非你设置了 `SERVER_PORT`）和你在设备上设置的管理员口令（设备 `.env` 里的 `ADMIN_PASSWORD`，见 [Configuration](wiki:Configuration)）。返回的是 JSON：配对码在它的 `code` 字段里。'],
            { code: [String.raw`curl -X POST -H "X-Admin-Password: <admin-password>" -H "Content-Type: application/json" -d '{"app":"telegram"}' http://<box-address>:8080/api/v1/admin/chat/pairing`] },
            [
              'Open your bot in Telegram (search its username), press Start, then send `/pair <code>` with the code you just got, in a private chat with the bot (not in a group). The bot answers that you are now an admin.',
              '在 Telegram 里打开你的机器人（搜它的用户名），点“开始”，然后在和机器人的私聊里（不是群里）发送 `/pair <配对码>`，码就是刚拿到的。机器人会回复你已成为管理员。',
            ],
          ],
        },
        {
          title: ['Use the admin commands', '使用管理员命令'],
          body: [
            ['`/pending` lists waiting requests again, `/whoami` tells who the bot thinks you are, `/status` shows the version, whether the drive is available and the account counts, `/help` lists the rest. The full list, alerts and what is sent to Telegram are in [Chat approvals with Telegram](wiki:Chat-approvals-with-Telegram).', '`/pending` 再次列出等待中的请求，`/whoami` 说出机器人认为你是谁，`/status` 显示版本、硬盘是否可用和账户数量，`/help` 列出其余命令。完整的命令表、提醒种类、发给 Telegram 的内容见 [Chat approvals with Telegram](wiki:Chat-approvals-with-Telegram)。'],
          ],
        },
        {
          title: ['Unpair, or pair another phone', '取消配对，或配对另一部手机'],
          body: [
            ['Ask the box which chats are paired, and unpair one by its id. To add a second admin, repeat the pairing step from that person’s Telegram.', '问设备哪些聊天已配对，并按编号取消其中一个。要增加第二位管理员，就在对方的 Telegram 上重复配对步骤。'],
            { code: ['curl -H "X-Admin-Password: <admin-password>" http://<box-address>:8080/api/v1/admin/chat', 'curl -X DELETE -H "X-Admin-Password: <admin-password>" http://<box-address>:8080/api/v1/admin/chat/admins/<id>'] },
          ],
        },
      ],
    },
    {
      id: 'member',
      title: ['Family members: connect their own chat', '家人：连接自己的聊天'],
      steps: [
        {
          id: 'member-link',
          title: ['Link a member’s chat', '关联成员自己的聊天'],
          body: [
            ['A signed-in member opens the web app, Settings, Chat Apps, presses Connect on the Telegram card, and scans the QR code (or presses Open Telegram). Telegram opens the bot; they tap Start and the page updates by itself. Behind the scenes the app asks the box for a one-time code (8 characters, 10 minutes, once) and Telegram sends it as `/start <code>`.', '已登录的成员打开网页应用，进入“设置”，选“聊天应用”，在 Telegram 卡片上点“连接”，扫二维码（或点“打开 Telegram”）。Telegram 会打开机器人，点“开始”，页面会自己更新。在后台，应用向设备申请一次性码（8 位，10 分钟，只能用一次），Telegram 把它作为 `/start <码>` 发出。'],
            ['Only a private chat counts, and a linked member gets no administrator rights: `/pair` is for you only. What the link gives them: a password reset link in their own chat and an alert when a new device signs in. A person can link Telegram and LINE at the same time (one chat per app); every message goes to every chat they linked, and when it asks a question (approving a new device, for instance) the first answer wins and the other chat’s copy is updated to say so. In Settings, Chat Apps, each app has its own Unlink.', '只有私聊有效，关联后的成员不会获得管理员权限：`/pair` 只给你自己用。关联带来的是：在自己的聊天里收到重设密码链接，以及新设备登录时的提醒。一个人可以同时关联 Telegram 和 LINE（每个应用一个聊天）；每条消息都会发到他关联的每个聊天，如果消息要他回答（比如批准新设备），先回答的算数，另一个聊天里的那条会被更新成已处理。在“设置”的“聊天应用”里，每个应用各有自己的“解除连接”。'],
          ],
        },
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      steps: [
        {
          title: ['Ask the bot and the box', '问机器人，也问设备'],
          body: [
            ['Send `/whoami`: the bot names you. Then register a test account on the box: within seconds your phone shows a message with Approve and Deny buttons, and Approve activates the account.', '发送 `/whoami`，机器人会报出你的名字。再在设备上注册一个测试账号：几秒内你的手机会收到带“批准”“拒绝”按钮的消息，点“批准”账号即生效。'],
            ['You can also ask the box itself: `GET /api/v1/admin/chat` with the same admin password header (the first command under “Unpair” above) shows each chat app separately: whether it is on, whether it is connected, and the paired admins.', '也可以直接问设备：带同样的管理员口令请求头访问 `GET /api/v1/admin/chat`（上面“取消配对”下的第一条命令），会分别显示每个聊天应用：是否开启、是否已连接、已配对的管理员。'],
          ],
        },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['The bot does nothing at all', '机器人完全没反应'], ['Telegram is on only when `CHAT_TELEGRAM_BOT_TOKEN` is set and not empty, and the Administration page then lists Telegram as on. If you set chat up with an older version, the old name `CHAT_BOT_TOKEN` is ignored now: do the rename in “Updating from an older version” above. Also check there are no spaces around the equals sign, and that you restarted (or loaded the file) before starting.', '只有 `CHAT_TELEGRAM_BOT_TOKEN` 已设置且不为空，Telegram 才会开启，管理页面里 Telegram 也会显示为已开启。如果你是用旧版本设置的聊天，旧名字 `CHAT_BOT_TOKEN` 现在会被忽略：请按上面“从旧版本更新”改名。另外检查等号两边没有空格，并且重启过（或启动前已加载这个文件）。']],
        [['`/pair` gets no answer', '`/pair` 没有反应'], ['Strangers and wrong codes get silence on purpose. Ask for a fresh code (they expire after 10 minutes and work once) and send it in a private chat with the bot, not in a group. Repeated wrong codes are rate limited, so wait a few minutes after several tries.', '陌生人和错误的码是故意不回应的。重新申请一个码（10 分钟过期、只能用一次），并在和机器人的私聊里发送，不要在群里。连续输错会被限速，试了几次之后请等几分钟。']],
        [['The pairing request is refused', '申请配对码被拒绝'], ['Administrator calls answer only on the box itself or on the home network, and only with the right admin password. If `ADMIN_PASSWORD` is not set on the box they answer 404 as if they did not exist. Behind a reverse proxy the box sees the proxy, which is what `TRUST_PROXY_HEADERS` is for (see [Configuration](wiki:Configuration)).', '管理员接口只在设备本机或家庭网络里应答，而且必须是正确的管理员口令。如果设备上没有设置 `ADMIN_PASSWORD`，它们会回答 404，就像不存在一样。放在反向代理后面时，设备看到的是代理的地址，`TRUST_PROXY_HEADERS` 就是为此而设（见 [Configuration](wiki:Configuration)）。']],
        [['No message arrives for a new sign-up', '新注册没有收到消息'], ['Messages are queued and retried, so a short outage loses nothing. If it stays quiet, check that the box can reach the internet, that the token is the current one (a revoked token stops working), and that you are paired.', '消息会排队并重试，短暂的故障不会丢失。如果一直没有，检查设备能否上网、令牌是否是现行的（已撤销的令牌会失效），以及你是否已配对。']],
        [
          ['The token was rejected', '令牌被拒绝了'],
          [
            'Telegram refuses a token that was revoked (for example with `/revoke`) or mistyped. The box then pauses Telegram only, quietly (LINE, if you set it up, keeps working): the Administration page shows the rejection under Telegram, and the log says “Chat provider rejected the bot credentials: polling and delivery paused, re-checking every 15 minutes”. To check, run `journalctl -u cloud_home | grep "rejected the bot credentials"`. Nothing else breaks and nobody is unlinked. Send `/revoke` to @BotFather, pick your bot and copy the new token. Put it in `CHAT_TELEGRAM_BOT_TOKEN` in `/opt/cloud_home/.env` and restart Cloud Home: the restart is what loads the new token, because the box reads `.env` only at startup. Until then it re-checks the current token every 15 minutes, which helps only if that same token works again (for example after a problem on Telegram’s side); when it does, the log says “Chat bot credentials accepted again, resuming”.',
            'Telegram 会拒绝已撤销（例如用 `/revoke`）或写错的令牌。设备随后只会安静地暂停 Telegram（如果设置了 LINE，LINE 照常工作）：管理页面会在 Telegram 下显示被拒绝，日志里写着“聊天服务拒绝了机器人凭据：已暂停轮询与发送，每 15 分钟重新核对”。可用 `journalctl -u cloud_home | grep "拒绝了机器人凭据"` 查看（英文日志用 `grep "rejected the bot credentials"`）。其他功能不受影响，也没有人被取消关联。向 @BotFather 发送 `/revoke`，选你的机器人，复制新令牌，填入 `/opt/cloud_home/.env` 里的 `CHAT_TELEGRAM_BOT_TOKEN`，然后重启 Cloud Home：新令牌要靠重启才会加载，因为设备只在启动时读取 `.env`。在此之前，设备每 15 分钟重新核对一次当前的令牌，只有同一个令牌重新可用时（例如 Telegram 一侧出了问题）才有帮助；恢复时日志会写“聊天机器人凭据重新通过，已恢复”（英文日志为 “Chat bot credentials accepted again, resuming”）。',
          ],
        ],
        [
          ['A person’s chat is unreachable', '某个人的聊天无法送达'],
          [
            'If someone blocked or deleted the bot, Telegram refuses to deliver to them. The box stops sending to that person only and marks them “Can’t reach” on the Administration page (the log says “Chat recipient unreachable: no longer sending to them until they message the bot again”) (in the paired admins and in the member list). Ask them to open the bot in Telegram and press Start (or send it any message): the mark clears by itself. Nothing is unlinked, and Approve New Devices stays on, so a new-device sign-in still waits for approval.',
            '如果有人屏蔽或删除了机器人，Telegram 就不会向他投递消息。设备只会停止向这个人发送，并在管理页面（已配对的管理员和成员列表里）标出“无法送达”（日志里写着“聊天收件人不可达：不再向其发送，直到对方再次给机器人发消息”）。请他在 Telegram 里打开机器人并点“开始”（或随便发一条消息），标记会自行消失。没有任何关联被删除，“批准新设备”也保持开启，所以新设备登录仍要等待批准。',
          ],
        ],
      ],
    },
  ],
};
