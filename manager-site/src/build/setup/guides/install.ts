import type { Guide } from '../types.ts';

export const INSTALL: Guide = {
  slug: 'install',
  wiki: 'Setup-Install-on-a-device',
  title: ['Install on a device', '安装到设备上'],
  lede: [
    'Installing Cloud Home on the small computer at home takes one command. Copy it, run it in a terminal on that computer, and the installer checks the download, sets everything up and starts the service.',
    '把 Cloud Home 装到家里的那台小电脑上，只要一条命令。复制它，在那台电脑的终端里运行，安装脚本会校验下载、完成设置并启动服务。',
  ],
  blurb: ['The one-line install for Linux and macOS, stable or beta, and what to do after. Works today.', 'Linux 和 macOS 的一行命令安装（稳定版或测试版），以及装好之后做什么。现在就能用。'],
  availability: 'works',
  approvedBy: [],
  sections: [
    {
      id: 'commands',
      title: ['Install with one command', '一条命令安装'],
      blocks: [
        ['On Linux, run one of these in a terminal on the box. The first installs the stable release.', '在 Linux 上，于设备的终端里运行下面其中一条。第一条安装稳定版。'],
        {
          copy: [
            { label: ['Linux, stable', 'Linux，稳定版'], text: 'curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash' },
            { label: ['Linux, beta (pre-release builds)', 'Linux，测试版（预发布构建）'], text: 'curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash -s -- --channel beta' },
            { label: ['Linux, one specific version', 'Linux，指定某个版本'], text: 'curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash -s -- --version 0.4.0-rc.1' },
          ],
        },
        ['On a Mac, use `install-macos.sh` from the same release.', '在 Mac 上，使用同一个发布里的 `install-macos.sh`。'],
        {
          copy: [
            { label: ['macOS, stable', 'macOS，稳定版'], text: 'curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash' },
            { label: ['macOS, beta', 'macOS，测试版'], text: 'curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash -s -- --channel beta' },
            { label: ['macOS, one specific version', 'macOS，指定某个版本'], text: 'curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install-macos.sh | sudo bash -s -- --version 0.4.0-rc.1' },
          ],
        },
        [
          'Until the first release that carries the scripts exists, the links above answer "not found" (GitHub\u2019s `latest` link skips pre-releases, and 0.4.0-rc.1 has no script attached). In that window fetch the script from the repository instead: replace the URL with `https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/linux/install.sh` (macOS: `.../packaging/macos/install.sh`) and keep the options. This works once the new script is on `main`. The program is still checked with the key built into the script.',
          '在第一个带安装脚本的发布出现之前，上面的链接会返回“not found”（GitHub 的 `latest` 链接会跳过预发布版，而 0.4.0-rc.1 没有附带脚本）。这段时间请改从仓库取脚本：把网址换成 `https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/linux/install.sh`（macOS：`.../packaging/macos/install.sh`），选项照旧。新脚本进入 `main` 之后才可用。程序本身仍用脚本内置的密钥验签。',
        ],
        {
          list: [
            ['`--channel stable|beta` picks the release channel (stable is the default).', '`--channel stable|beta` 选择发布通道（默认是稳定版）。'],
            ['`--version X.Y.Z` or `--version X.Y.Z-rc.N` installs exactly that version.', '`--version X.Y.Z` 或 `--version X.Y.Z-rc.N` 安装指定的版本。'],
            ['`--no-system` is for automated tests only. Do not use it on a real box.', '`--no-system` 只用于自动化测试，真实设备上不要使用。'],
          ],
        },
      ],
    },
    {
      id: 'before',
      title: ['What you need', '需要什么'],
      blocks: [
        {
          list: [
            ['A small always-on computer at home: Linux with systemd, or a Mac with Apple silicon. Run `uname -m`: `x86_64` and `aarch64` are both supported.', '家里一台常开的小电脑：带 systemd 的 Linux，或 Apple 芯片的 Mac。运行 `uname -m`：`x86_64` 和 `aarch64` 都支持。'],
            ['Linux builds are static (musl), so they run on Ubuntu and on other distributions alike.', 'Linux 版本是静态链接（musl）的，在 Ubuntu 和其他发行版上都能运行。'],
            ['`curl` and [`minisign`](https://jedisct1.github.io/minisign/), which the installer uses to check the download (`apt install minisign` on Debian and Ubuntu, `brew install minisign` on macOS). The check is never skipped.', '`curl` 和 [`minisign`](https://jedisct1.github.io/minisign/)，安装脚本用它校验下载（Debian、Ubuntu 上 `apt install minisign`，macOS 上 `brew install minisign`）。校验不会被跳过。'],
            ['Administrator rights (`sudo`) for the install.', '安装需要管理员权限（`sudo`）。'],
            ['An external drive you plug into it. Your files and the database live on the drive.', '一块插在它上面的外接硬盘。你的文件和数据库都放在这块硬盘上。'],
            ['A stable way to reach the box from your other devices: reserve a fixed address for it in your router (or use its `.local` name). An address handed out automatically can change, and then bookmarks and Google or map key restrictions that name it stop working.', '一个能从其他设备稳定访问设备的办法：在路由器里为它保留一个固定地址（或使用它的 `.local` 名称）。自动分配的地址可能会变，一变，书签以及按该地址设置的 Google、地图密钥限制就会失效。'],
          ],
        },
      ],
    },
    {
      id: 'read-first',
      title: ['Prefer to read the script first?', '想先看一遍脚本？'],
      blocks: [
        ['Piping a download into `sudo bash` runs it unseen. If you would rather read it, download it, read it, then run it.', '把下载内容直接交给 `sudo bash` 意味着不看就运行。想先看一遍的话，先下载、阅读，再运行。'],
        { code: ['curl -fsSLO https://github.com/cia1099/cloud_home/releases/latest/download/install.sh', 'less install.sh', 'sudo bash install.sh'] },
        ['Options go after the script name, for example `sudo bash install.sh --channel beta`.', '选项写在脚本名后面，例如 `sudo bash install.sh --channel beta`。'],
      ],
    },
    {
      id: 'existing',
      title: ['Already installed?', '已经装过了？'],
      blocks: [
        ['The installer does not overwrite an existing install. To get a newer version, use the online update in the app (see [Updates and rollback](wiki:Updates-and-rollback)), not a second install.', '安装脚本不会覆盖已有的安装。要升级到新版本，请使用应用里的在线更新（见 [Updates and rollback](wiki:Updates-and-rollback)），不要再装一遍。'],
        ['Do not unpack the release tarball by hand. The updater needs the `/opt/cloud_home/current` layout that only the installer creates.', '不要手动解压发布的压缩包。更新程序需要 `/opt/cloud_home/current` 这种目录结构，只有安装脚本才会创建它。'],
      ],
      steps: [
        {
          title: ['Switch an existing box to beta', '把已有设备切换到测试版'],
          body: [
            ['Set the channel in the box’s settings file, then restart the service. Later updates follow the beta channel.', '在设备的设置文件里设置通道，然后重启服务。之后的更新会走测试版通道。'],
            { code: ['# in /opt/cloud_home/.env', 'UPDATE_CHANNEL=beta', '', 'sudo systemctl restart cloud_home'] },
          ],
        },
        {
          title: ['Recommended beta test path', '推荐的测试版试用路径'],
          body: [['If you already use Cloud Home: install the stable release, switch it to beta as above, and let the online update bring in the beta build. That is the same path your family’s box will take, so it tests the update as well.', '如果你已经在用 Cloud Home：先装稳定版，按上面的办法切换到测试版，再让在线更新装上测试版。这和家人的设备将走的路径一样，所以连更新本身也一并测到了。']],
        },
      ],
    },
    {
      id: 'next',
      title: ['After the install', '装好之后'],
      steps: [
        {
          title: ['Create the first account', '创建第一个账号'],
          body: [['[First run and account approval](wiki:First-run-and-account-approval) shows how to create the first account and let family members in.', '[First run and account approval](wiki:First-run-and-account-approval) 讲怎样创建第一个账号并让家人加入。']],
        },
        {
          title: ['Come back for each integration', '回到这里设置每项集成'],
          body: [
            ['Set up [Telegram](setup:telegram) first so you can approve new accounts from your phone, then [Firebase](setup:firebase) for Google sign-in. Every one of them ends with [Settings files and how to load them](setup:env-files).', '先设置 [Telegram](setup:telegram)，这样就能在手机上批准新账号，再设置 [Firebase](setup:firebase) 以启用 Google 登录。每一项最后都落到[设置文件与加载方法](setup:env-files)。'],
            ['The full install page, including building from source: [Installation](wiki:Installation).', '完整的安装页面（包括从源码构建）：[Installation](wiki:Installation)。'],
          ],
        },
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      blocks: [
        ['Open `http://<box-address>:8080/` in a browser. The sign-in page appears. From another device on the home network this works once `SERVER_HOST=0.0.0.0` is set in `/opt/cloud_home/.env` (the default `127.0.0.1` serves only the computer itself); restart the service after changing it.', '用浏览器打开 `http://<设备地址>:8080/`，会出现登录页面。要从家庭网络里的另一台设备打开，需要先在 `/opt/cloud_home/.env` 里设置 `SERVER_HOST=0.0.0.0`（默认的 `127.0.0.1` 只服务这台电脑本身），改完后重启服务。'],
        { code: ['sudo systemctl status cloud_home'] },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['It says minisign is missing', '提示缺少 minisign'], ['Install it (`apt install minisign` or `brew install minisign`) and run the command again. The installer will not continue without the signature check.', '先安装它（`apt install minisign` 或 `brew install minisign`），再运行一遍命令。没有签名校验，安装脚本不会继续。']],
        [['It says the signature check failed', '提示签名校验失败'], ['Do not go on. The download is incomplete or has been changed on the way. Run the command again on a different network; if it fails again, ask for help and do not install by hand.', '不要继续。下载不完整，或在途中被改动过。换一个网络再运行一次；仍然失败就求助，不要手动安装。']],
        [['It says Cloud Home is already installed', '提示 Cloud Home 已经安装'], ['This is on purpose: the installer never overwrites an install. Use the online update, or the beta switch above.', '这是有意为之：安装脚本绝不覆盖已有安装。请用在线更新，或上面的测试版切换办法。']],
        [['Anything else', '其他问题'], ['The wiki’s [Installation](wiki:Installation) page covers the drive not mounted and the box reachable only from itself.', 'wiki 的 [Installation](wiki:Installation) 页面讲了硬盘没有挂载、只有本机能访问的情况。']],
      ],
    },
  ],
};
