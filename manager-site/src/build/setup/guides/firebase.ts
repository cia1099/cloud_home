import type { Guide } from '../types.ts';
import { applianceFile, fromSource, loadFile, lockFile } from './common.ts';

export const FIREBASE: Guide = {
  slug: 'firebase',
  wiki: 'Setup-Firebase',
  title: ['Firebase: “Continue with Google” on the box', 'Firebase：设备上的“使用 Google 继续”'],
  lede: [
    'Google sign-in goes through your own Firebase project, so the box needs no secret from Google. You add a Web app in the Firebase console, copy four public values into one file, and enable the Google sign-in method (free, no credit card, about ten minutes).',
    'Google 登录通过你自己的 Firebase 项目完成，所以设备不需要 Google 的任何密钥。你在 Firebase 控制台里添加一个 Web 应用，把四个公开值抄进一个文件，再启用 Google 登录方式（免费，不用信用卡，大约十分钟）。',
  ],
  blurb: ['The four public values for the box, the Google switch and the allowed addresses. Works today.', '设备所需的四个公开值、Google 开关和允许的地址。现在就能用。'],
  availability: 'works',
  approvedBy: ['A-015', 'A-005'],
  sections: [
    {
      id: 'before',
      title: ['Before you start', '开始之前'],
      blocks: [
        {
          list: [
            ['A Firebase project (console.firebase.google.com, signed in with your Google account). Use the one you already created for Cloud Home, or create a new one.', '一个 Firebase 项目（console.firebase.google.com，用你的 Google 账号登录）。用你已经为 Cloud Home 建好的那个，或新建一个。'],
            ['No secret is needed. The four values below are public by design: they are visible in every web page that uses Firebase, so they are safe to keep in a file on the box.', '不需要任何密钥。下面四个值本来就是公开的：每个用到 Firebase 的网页里都看得到，放在设备上的文件里是安全的。'],
            [
              'Do NOT create or download an Admin SDK key (the “service account” file whose name contains `adminsdk`). The box neither needs nor wants it: it checks sign-ins only with Google’s public keys. If you already downloaded one, keep it off the box and out of the repository, and delete it if you do not use it elsewhere.',
              '不要创建或下载 Admin SDK 密钥（文件名里带 `adminsdk` 的“服务账号”文件）。设备既不需要也不想要它：设备只用 Google 公开的签名公钥来核对登录。如果你已经下载过，别放到设备上，也别放进代码仓库；别处用不到就删掉。',
            ],
          ],
        },
      ],
    },
    {
      id: 'get',
      title: ['Get it from Firebase', '在 Firebase 一侧获取'],
      steps: [
        {
          title: ['Add a Web app', '添加 Web 应用'],
          body: [
            ['Open the project, press the gear next to Project overview, then Project settings. On the General tab scroll to “Your apps”.', '打开项目，点“项目概览”旁的齿轮，再选“项目设置”。在“常规”标签里滚动到“你的应用”。'],
            ['Press the web icon `</>` (Add app, Web). Give it a nickname such as “Cloud Home” and register it. Leave “Firebase Hosting” unticked, and skip the “install the SDK” step: the box already contains the code.', '点网页图标 `</>`（添加应用，Web）。取个昵称，比如“Cloud Home”，然后注册。“Firebase Hosting”不用勾选，“安装 SDK”那一步直接跳过：设备里已经带了这部分代码。'],
          ],
        },
        {
          title: ['Copy the four values', '复制四个值'],
          body: [
            ['Back in Project settings, under “Your apps”, pick the app and choose Config. Firebase shows a block called `firebaseConfig`. Copy these four fields into the four setting names, and ignore the rest:', '回到“项目设置”，在“你的应用”下选中这个应用，再选“配置”。Firebase 会显示一段 `firebaseConfig`。把这四个字段抄进对应的四个设置名，其余不用管：'],
            { code: ['projectId   ->  FIREBASE_PROJECT_ID', 'apiKey      ->  FIREBASE_API_KEY', 'authDomain  ->  FIREBASE_AUTH_DOMAIN', 'appId       ->  FIREBASE_APP_ID'] },
            ['The apiKey starts with “AIza”; despite the name it is public, not a secret. The authDomain looks like `<project-id>.firebaseapp.com` and the appId like `1:<digits>:web:<letters and digits>`. The other fields (storageBucket, messagingSenderId, measurementId) are not used: do not add them.', 'apiKey 以“AIza”开头；虽然叫 key，但它是公开的，不是秘密。authDomain 形如 `<项目 ID>.firebaseapp.com`，appId 形如 `1:<数字>:web:<字母数字>`。其他字段（storageBucket、messagingSenderId、measurementId）用不到，不要加。'],
          ],
        },
        {
          title: ['Turn Google sign-in on', '启用 Google 登录'],
          body: [
            ['In the left menu choose Build, then Authentication. If you see “Get started”, press it.', '在左侧菜单选“构建”，再选 Authentication。如果看到“开始使用”，点它。'],
            ['Open the Sign-in method tab, choose Google, switch Enable on, pick your own email as the “Project support email”, and save. Firebase creates the Google web client for you; you do not need the Google Cloud console.', '打开“登录方式”标签，选 Google，打开“启用”开关，“项目支持电子邮件”选你自己的邮箱，保存。Firebase 会替你创建 Google 的网页客户端，不需要去 Google Cloud 控制台。'],
          ],
        },
        {
          title: ['Add the authorized domains', '添加授权域名'],
          body: [
            ['Authentication, Settings tab, Authorized domains, Add domain. Add every address you open the box from, host name only (no https://, no port, no path):', 'Authentication，“设置”标签，“授权网域”，点“添加网域”。把你用来打开设备的每个地址都加进去，只写主机名（不要 https://，不要端口，不要路径）：'],
            ['`localhost` (the computer the box runs on), its address on your home network (for example `192.168.1.20`; Firebase accepts an exact IP address, but an address the router hands out automatically can change, so reserve a fixed address for the box in the router or prefer its `.local` name), its name if you use one, and your own domain if you have one. `localhost` and the project’s own `firebaseapp.com` domain are normally listed already.', '`localhost`（运行设备的那台电脑）、它在家庭网络里的地址（比如 `192.168.1.20`；Firebase 接受确切的 IP 地址，但路由器自动分配的地址可能会变，请在路由器里为设备保留固定地址，或优先用它的 `.local` 名称）、它的名字（如果你用名字）、以及你自己的域名（如果有）。`localhost` 和项目自带的 `firebaseapp.com` 域名通常已经在列表里。'],
            ['A page opened from a host that is not on this list cannot sign in: add the exact host you open the box with, an IP address or a name, without the port. Changes in the Firebase console can take a few minutes. A browser that tried before may keep the old settings, so retry in a private window, or clear the site data of `<project>.firebaseapp.com` and of the box’s address. The sign-in screen tells you which host it was opened from when this happens.', '从不在这个列表里的主机打开页面，就无法登录：请原样添加你打开设备所用的主机（IP 地址或名字都可以，不带端口）。Firebase 控制台的改动可能要几分钟才生效。之前试过的浏览器可能还留着旧设置，请在隐私窗口里重试，或清除 `<project>.firebaseapp.com` 和设备地址的网站数据。出现这种情况时，登录界面会告诉你它是从哪个主机打开的。'],
          ],
        },
      ],
    },
    {
      id: 'put',
      title: ['Put it on the box', '放到设备上'],
      secret: true,
      blocks: [
        ['Use exactly these four lines, replacing each placeholder with the value you copied. No spaces around the equals sign, no quotes. All four or none: if some are set and others missing the box refuses to start, and if none is set Google sign-in simply stays off while password sign-in works as before.', '恰好用这四行，把每个占位符换成你复制的值。等号两边不要空格，不要引号。四个要么全填、要么全不填：只填一部分，设备会拒绝启动；全不填，Google 登录就保持关闭，密码登录照常使用。'],
        { code: ['FIREBASE_PROJECT_ID=<your-project-id>', 'FIREBASE_API_KEY=<your-web-api-key>', 'FIREBASE_AUTH_DOMAIN=<your-project-id>.firebaseapp.com', 'FIREBASE_APP_ID=<your-web-app-id>'] },
        ...applianceFile(),
        fromSource,
        lockFile('firebase.env'),
        ...loadFile('firebase.env'),
        ['Nothing else goes on the box: no Admin SDK key, no service-account file, no password. The box fetches Google’s public signing keys itself and keeps a copy on disk.', '设备上不放任何别的东西：没有 Admin SDK 密钥，没有服务账号文件，没有口令。设备自己去取 Google 的公开签名公钥，并在磁盘上留一份副本。'],
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      steps: [
        {
          title: ['Ask the box', '问设备'],
          body: [
            ['Open `http://<box-address>:8080/api/v1/auth/providers` in a browser, or use curl. The answer says `"status":"available"` and lists `google`. “off” means the four values were not loaded; “unavailable” means the box could not reach Google’s public keys yet.', '在浏览器里打开 `http://<设备地址>:8080/api/v1/auth/providers`，或用 curl。回答里是 `"status":"available"` 并列出 `google`，就对了。“off”表示四个值没有被加载；“unavailable”表示设备暂时还没取到 Google 的公开密钥。'],
            { code: ['curl http://<box-address>:8080/api/v1/auth/providers'] },
          ],
        },
        {
          title: ['Sign in once', '真实登录一次'],
          body: [
            ['Open the sign-in screen from an address you added as an authorized domain: a “Continue with Google” button appears. Press it, choose your Google account, and you land signed in. If the Google email already belongs to an account on the box (with its email verified), you are signed in to that account. If not, a new account is created under the box’s registration rule (the New Accounts switch on the Administration page: `approval` waits for you to approve it, `open` is active at once, `closed` is refused). See [First run and account approval](wiki:First-run-and-account-approval).', '从你加入授权域名的某个地址打开登录界面，会出现“使用 Google 继续”按钮。点它，选你的 Google 账号，就登录进来了。如果这个 Google 邮箱已经属于设备上的某个账号（且该邮箱已验证），就登录进那个账号；否则会按设备的注册规则（管理页面里的“新账户”开关：`approval` 等你批准，`open` 立即启用，`closed` 拒绝）新建账号。见 [First run and account approval](wiki:First-run-and-account-approval)。'],
            ['Repeat from each address you plan to use, and note which ones work. A real Google sign-in has worked from `http://127.0.0.1:8080` in a private window (owner test, [A-015](id:A-015)); other addresses depend on the authorized domains above.', '从你打算使用的每个地址各试一次，记下哪些能用。真实的 Google 登录已在隐私窗口里从 `http://127.0.0.1:8080` 成功过（所有者的测试，[A-015](id:A-015)）；其他地址取决于上面的授权域名。'],
          ],
        },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['The box refuses to start with “Firebase 配置不完整：缺少 FIREBASE_…”', '设备启动时报“Firebase 配置不完整：缺少 FIREBASE_…”'], ['Some of the four values are set and the named one is missing or empty (the message is in Chinese; the name at the end tells you which). Fill it in, or remove all four lines to switch Google sign-in off. Also check you loaded the file with the `set -a` command above, and that there is no space around the equals sign.', '四个值只设了一部分，报错里点名的那个缺失或为空（末尾的名字告诉你是哪个）。补上，或把四行全部删掉以关闭 Google 登录。同时检查是否用上面的 `set -a` 命令加载了文件，等号两边有没有空格。']],
        [['No Google button, and the providers answer says “off”', '没有 Google 按钮，providers 回答是“off”'], ['The four values were not in the box’s environment when it started. Load the file and restart in the same terminal.', '设备启动时环境里没有这四个值。加载文件后在同一个终端里重新启动。']],
        [['The providers answer says “unavailable”, or sign-in answers “Google 登录暂时不可用，请改用密码登录”', 'providers 回答是“unavailable”，或登录时提示“Google 登录暂时不可用，请改用密码登录”'], ['The box has no usable copy of Google’s public signing keys yet. Check that it can reach the internet; it retries in the background and the answer turns to “available” by itself. Password sign-in is unaffected meanwhile.', '设备手上还没有可用的 Google 公开签名密钥副本。检查它能否上网；它会在后台重试，回答会自动变成“available”。这期间密码登录不受影响。']],
        [['Pressing “Continue with Google” opens an error page, or the sign-in screen says the address is not an authorized domain (`auth/unauthorized-domain`)', '点“使用 Google 继续”后弹出错误页面，或登录界面提示这个地址不在授权域名里（`auth/unauthorized-domain`）'], ['The address in your browser’s address bar is not in Authorized domains. Add its host name (no port) under Authentication, Settings. This works for an IP address such as 192.168.1.20 as well as for a name. If you just added it, wait a few minutes, then retry in a private window or clear the site data of `<project>.firebaseapp.com` and of the box’s address. Password sign-in works from any address.', '浏览器地址栏里的地址不在“授权网域”里。到 Authentication 的“设置”里加上它的主机名（不带端口）。IP 地址（如 192.168.1.20）和名字一样都可以。如果刚添加，请等几分钟，再在隐私窗口里重试，或清除 `<project>.firebaseapp.com` 和设备地址的网站数据。密码登录从任何地址都能用。']],
        [['The sign-in screen says the address cannot open the Google window (`auth/operation-not-supported-in-this-environment`)', '登录界面提示这个地址无法打开 Google 窗口（`auth/operation-not-supported-in-this-environment`）'], ['The browser or page does not allow the Google window. Retry in a private window, or clear the site data of `<project>.firebaseapp.com` and of the box’s address.', '浏览器或页面不允许打开 Google 窗口。请在隐私窗口里重试，或清除 `<project>.firebaseapp.com` 和设备地址的网站数据。']],
        [['The sign-in screen says the browser blocked the Google window (`auth/popup-blocked`)', '登录界面提示浏览器拦截了 Google 窗口（`auth/popup-blocked`）'], ['Allow pop-ups for the box’s address in the browser and press the button again.', '在浏览器里允许设备地址的弹出窗口，再按一次按钮。']],
        [['The sign-in screen says Firebase rejected the settings (`auth/invalid-api-key`, `auth/invalid-app-credential`, `auth/configuration-not-found`, `auth/internal-error`)', '登录界面提示 Firebase 拒绝了设置（`auth/invalid-api-key`、`auth/invalid-app-credential`、`auth/configuration-not-found`、`auth/internal-error`）'], ['One of `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN` and `FIREBASE_APP_ID` does not match the Web app, or the API key is restricted (Google Cloud console, Credentials) to websites that do not include the address you opened the box from. Copy the values again and loosen or correct the restriction, then restart the box.', '`FIREBASE_API_KEY`、`FIREBASE_AUTH_DOMAIN`、`FIREBASE_APP_ID` 中有一个与 Web 应用不符，或 API 密钥被限制（Google Cloud 控制台，“凭据”）只能在不含你打开设备所用地址的网站上使用。重新抄一遍这些值，放宽或改正限制，然后重启设备。']],
        [['The sign-in screen says Google is not switched on (`auth/operation-not-allowed`)', '登录界面提示没有启用 Google（`auth/operation-not-allowed`）'], ['Google is not switched on under Authentication, Sign-in method. Enable it and save.', 'Authentication 的“登录方式”里没有启用 Google。启用并保存。']],
        [['Google sign-in succeeds but the box does not let you in', 'Google 登录成功，但设备不让你进去'], ['The box applies its registration rule to a new Google account: in `approval` mode it waits until you approve it (“The administrator has not approved this account yet”), in `closed` mode it is refused (“This Cloud Home is not accepting new accounts”). If the email already belongs to an account whose address is not verified yet, the box refuses to merge them: sign in with the password and verify the email first.', '设备会对新的 Google 账号套用注册规则：`approval` 模式下要等你批准（提示“管理员尚未批准此账户。”），`closed` 模式下直接拒绝（提示“这台 Cloud Home 目前不接受新账户。”）。如果这个邮箱已属于一个地址尚未验证的账号，设备不会合并它们：请先用密码登录并验证邮箱。']],
        [['The box rejects the sign-in after the popup closes', '弹窗关闭后设备拒绝登录'], ['The project ID in the file does not match the Firebase project the Web app belongs to, or the box clock is wrong. Compare projectId character for character and check the date and time on the box.', '文件里的项目 ID 与这个 Web 应用所属的 Firebase 项目不一致，或设备时钟不对。逐字符对比 projectId，并检查设备的日期和时间。']],
      ],
    },
  ],
};
