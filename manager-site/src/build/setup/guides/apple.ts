import type { Guide } from '../types.ts';
import { lockFile } from './common.ts';

export const APPLE: Guide = {
  slug: 'apple',
  wiki: 'Setup-Apple',
  title: ['Apple: “Sign in with Apple” (later)', 'Apple：“通过 Apple 登录”（以后）'],
  lede: [
    'Lets family and friends sign in with their Apple ID. Apple asks for a paid developer membership and four things from you: a Services ID, a Team ID, a key and its Key ID. This is planned after Google sign-in; you can do every step on Apple’s side now.',
    '让家人朋友用 Apple ID 登录。Apple 要求付费的开发者会员资格，并需要你提供四样东西：Services ID、Team ID、一把密钥和它的 Key ID。这排在 Google 登录之后；Apple 一侧的所有步骤现在就可以做。',
  ],
  blurb: ['Sign in with an Apple ID. Needs a paid developer membership; the box side is wired later.', '用 Apple ID 登录。需要付费开发者会员资格，设备一侧稍后接入。'],
  availability: 'later',
  approvedBy: ['A-005'],
  status: {
    title: ['Not wired yet', '尚未接入'],
    text: [
      'The box so far ships only the sign-in interface for Apple. The real connection is wired after you confirm you have the values below, so the setting names marked “to be fixed” are placeholders.',
      '目前设备只带了 Apple 登录的接口。真正的连接会在你确认已拿到下面这些值之后接入，所以标注“待定”的设置名只是占位。',
    ],
  },
  sections: [
    {
      id: 'before',
      title: ['Before you start', '开始之前'],
      blocks: [
        {
          list: [
            ['An Apple Developer Program membership (paid, yearly). If you have none, enroll at developer.apple.com/programs with your Apple ID.', 'Apple Developer Program 会员资格（付费，按年）。没有的话用你的 Apple ID 在 developer.apple.com/programs 注册。'],
            ['A real, public https address for the box (the origin, for example `https://home.example.org`). Apple refuses localhost and plain IP addresses for web sign-in.', '设备需要一个真实、公开的 https 地址（来源地址，比如 `https://home.example.org`）。网页登录不接受 localhost 和纯 IP 地址。'],
          ],
        },
      ],
    },
    {
      id: 'get',
      title: ['Get it from Apple', '在 Apple 一侧获取'],
      steps: [
        {
          title: ['Create an App ID', '创建 App ID'],
          body: [
            ['At developer.apple.com open Certificates, Identifiers and Profiles, then Identifiers, then the plus button. Choose App IDs, then App, and continue.', '在 developer.apple.com 打开“证书、标识符和描述文件”，选“标识符”，点加号。选 App IDs，再选 App，继续。'],
            ['Description “Cloud Home”, and a Bundle ID in reverse-domain form (for example `org.example.cloudhome`). In Capabilities tick Sign in with Apple, then continue and register.', '描述填“Cloud Home”，Bundle ID 用反向域名格式（比如 `org.example.cloudhome`）。在“功能”里勾选 Sign in with Apple，继续并注册。'],
          ],
        },
        {
          title: ['Create a Services ID', '创建 Services ID'],
          body: [
            ['Identifiers, plus button, choose Services IDs. Description “Cloud Home web”, and an identifier in reverse-domain form that differs from the App ID (for example `org.example.cloudhome.web`). This identifier is the “client id” of the web sign-in, so write it down.', '标识符，点加号，选 Services IDs。描述填“Cloud Home web”，标识符用反向域名格式，且不能与 App ID 相同（比如 `org.example.cloudhome.web`）。这个标识符就是网页登录的“client id”，请记下来。'],
            ['Open the new Services ID, tick Sign in with Apple and press Configure. Primary App ID: the one from the previous step.', '打开新建的 Services ID，勾选 Sign in with Apple，点 Configure。主 App ID 选上一步创建的那个。'],
            ['Domains: the host of your origin without https, for example `home.example.org`. Return URLs: exactly `<origin>/auth/callback/apple`, for example `https://home.example.org/auth/callback/apple`. Save, continue, save again.', '域名：来源地址里去掉 https 的主机名，比如 `home.example.org`。返回 URL：`<来源地址>/auth/callback/apple`，比如 `https://home.example.org/auth/callback/apple`。保存、继续、再保存。'],
          ],
        },
        {
          title: ['Create a key and download it once', '创建密钥并下载（只能一次）'],
          body: [
            ['Keys, plus button. Name “Cloud Home sign-in”, tick Sign in with Apple, Configure, choose the primary App ID, save, continue, register.', '“密钥”，点加号。名称填“Cloud Home sign-in”，勾选 Sign in with Apple，点 Configure，选主 App ID，保存、继续、注册。'],
            ['Download the `.p8` file. Apple lets you download it exactly once, so save it safely straight away (see below). Note the Key ID shown on the page (10 characters).', '下载 `.p8` 文件。Apple 只允许下载一次，下载后立刻妥善保存（见下文）。同时记下页面上显示的 Key ID（10 位字符）。'],
          ],
        },
        {
          title: ['Find your Team ID', '找到你的 Team ID'],
          body: [['In the Membership details page (account menu at the top right, then Membership) copy the Team ID, 10 characters. It is not secret.', '在“会员资格详细信息”页面（右上角账号菜单，再选“会员资格”）复制 Team ID，10 位字符。它不是秘密。']],
        },
      ],
    },
    {
      id: 'put',
      title: ['Put it on the box', '放到设备上'],
      secret: true,
      blocks: [
        ['You now hold: the Services ID (not secret), the Team ID (not secret), the Key ID (not secret) and the `.p8` file (secret: it can sign in as your service).', '你现在手上有：Services ID（不是秘密）、Team ID（不是秘密）、Key ID（不是秘密）和 `.p8` 文件（秘密：它能冒充你的服务登录）。'],
        lockFile('AuthKey_<KeyID>.p8', 'oauth.env'),
        ['How the client secret works: Apple has no fixed password. The box makes a short-lived signed token itself from the `.p8` file: a JWT signed with ES256, header key id = Key ID, issuer = Team ID, subject = Services ID, audience = `https://appleid.apple.com`, valid for at most six months and regenerated by the box as needed. So you never copy a “client secret” from Apple; you hand over the `.p8` file and the three ids.', '客户端密钥的来历：Apple 没有固定的密码。设备用 `.p8` 文件自己生成一个有时限的签名令牌：用 ES256 签名的 JWT，头部 key id = Key ID，签发者 = Team ID，主体 = Services ID，受众 = `https://appleid.apple.com`，最长有效六个月，由设备按需重新生成。所以你不需要从 Apple 复制“客户端密钥”，只需交出 `.p8` 文件和三个标识。'],
        ['The setting names for the real provider do not exist yet. They will be fixed when the connection is wired, and this page will then show the final names. Expect something like this (placeholders, not final); `OAUTH_ENABLED` already exists: default false, and it must be true for any provider to appear.', '真实登录提供方的设置名目前还不存在，接入时才会确定，到时这一页会写上最终名称。大致会是这样（占位符，非最终）；其中 `OAUTH_ENABLED` 已经存在：默认 false，设为 true 才会出现登录提供方。'],
        { code: ['OAUTH_ENABLED=true', '<to-be-fixed: Apple services id>=<org.example.cloudhome.web>', '<to-be-fixed: Apple team id>=<TEAMID1234>', '<to-be-fixed: Apple key id>=<KEYID12345>', '<to-be-fixed: path of the key file>=~/.config/cloud_home/AuthKey_<KeyID>.p8'] },
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      steps: [
        {
          title: ['Check it works', '检查是否正常'],
          body: [
            ['Once it is wired, `GET /api/v1/auth/providers` lists `apple` and the sign-in screen shows “Continue with Apple”. The final check is a real sign-in with your own Apple ID. Apple sends your name only the first time and may hide your e-mail behind a relay address; both are normal.', '接入之后，`GET /api/v1/auth/providers` 会列出 `apple`，登录界面出现“通过 Apple 继续”。最终的检查是用你自己的 Apple ID 真实登录一次。Apple 只在第一次提供姓名，还可能把你的邮箱隐藏成中转地址，这些都正常。'],
            ['Before it is wired the list shows no Apple entry, which is correct.', '接入之前这个列表里没有 Apple，这是正常的。'],
          ],
        },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['“invalid_request” or an invalid redirect on Apple’s page', 'Apple 页面报 invalid_request 或重定向无效'], ['The return URL or domain in the Services ID does not match what the web app sends. Compare them character for character, https included, with no trailing slash. The domain must be public.', 'Services ID 里的返回 URL 或域名和网页应用发出的不一致。逐字符对比，包括 https，末尾不要有斜杠，域名必须是公开的。']],
        [['“invalid_client”', '“invalid_client”'], ['One of the three ids is wrong (Services ID, Team ID, Key ID), or the key was not configured for the same primary App ID, or the `.p8` file is not the one for that Key ID.', '三个标识（Services ID、Team ID、Key ID）里有一个写错了，或者密钥没有配到同一个主 App ID，或者 `.p8` 文件不是这个 Key ID 的。']],
        [['I lost the `.p8` file', '`.p8` 文件丢了'], ['Apple will not show it again. Revoke that key, create a new one (a new Key ID) and update the file and the Key ID. If it may have leaked, revoke it immediately.', 'Apple 不会再次显示。撤销这把密钥，新建一把（新的 Key ID），更新文件和 Key ID。如果可能泄露，立刻撤销。']],
      ],
    },
  ],
};
