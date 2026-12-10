import type { Guide } from '../types.ts';

export const ENV_FILES: Guide = {
  slug: 'env-files',
  wiki: 'Setup-Env-files',
  title: ['Settings files and how to load them', '设置文件与加载方法'],
  lede: [
    'Every integration on these pages ends the same way: a few lines in a small file that only you can read, loaded before the box starts. This page is that last step, once, for all of them. Keep secrets only in these files.',
    '这些页面上的每一项集成，最后一步都一样：把几行内容写进一个只有你能读的小文件，并在设备启动前加载。本页把这最后一步一次讲清，适用于所有集成。秘密只放在这些文件里。',
  ],
  blurb: ['Which file holds what, how to lock it, and how to load it before starting. Works today.', '哪个文件放什么、怎么锁住、启动前怎么加载。现在就能用。'],
  availability: 'works',
  approvedBy: ['A-005'],
  sections: [
    {
      id: 'before',
      title: ['Which file holds what', '哪个文件放什么'],
      blocks: [
        ['All files live in `~/.config/cloud_home/` on the computer where you start the box. One file per integration, so you can change or delete one without touching the others.', '所有文件都在你启动设备的那台电脑的 `~/.config/cloud_home/` 里。每项集成一个文件，改动或删除其中一个不影响其他。'],
        {
          list: [
            ['`chat.env`: the Telegram bot token and language. See [Telegram](setup:telegram).', '`chat.env`：Telegram 机器人令牌和语言。见 [Telegram](setup:telegram)。'],
            ['`firebase.env`: the four public Firebase values for Google sign-in. See [Firebase](setup:firebase).', '`firebase.env`：Google 登录所需的四个 Firebase 公开值。见 [Firebase](setup:firebase)。'],
            ['`oauth.env` and `AuthKey_<KeyID>.p8`: Sign in with Apple, later. See [Apple](setup:apple).', '`oauth.env` 和 `AuthKey_<KeyID>.p8`：Apple 登录，以后接入。见 [Apple](setup:apple)。'],
            ['`maps.env`: the map keys for Photos. The box reads this one itself when it starts, so it is the one file you do not load. See [Maps](setup:maps).', '`maps.env`：“照片”地图的密钥。设备启动时自己读取这个文件，所以它是唯一不需要你加载的文件。见 [Maps](setup:maps)。'],
          ],
        },
        ['ffmpeg and the HEIC/AVIF decoder need no file here. The core settings of the box itself (port, drive, admin password) are described in [Configuration](wiki:Configuration).', 'ffmpeg 和 HEIC/AVIF 解码器不需要这里的任何文件。设备本身的核心设置（端口、硬盘、管理员口令）见 [Configuration](wiki:Configuration)。'],
      ],
    },
    {
      id: 'get',
      title: ['Create and lock a file', '创建并锁住文件'],
      secret: true,
      steps: [
        {
          title: ['Create the folder and the file', '创建文件夹和文件'],
          body: [
            ['One line per setting, written `NAME=value`: no spaces around the equals sign, no quotes. Lines starting with `#` are comments.', '每个设置一行，写成 `名称=值`：等号两边不要空格，不要引号。以 `#` 开头的行是注释。'],
            { code: ['mkdir -p ~/.config/cloud_home', 'touch ~/.config/cloud_home/<file>.env', 'chmod 600 ~/.config/cloud_home/<file>.env'] },
            ['Mode 600 means you can read and write the file and nobody else can do anything. Do it before you put a value in, then edit the file with any text editor.', '权限 600 的意思是你能读写这个文件，其他人什么也做不了。先做这一步再写入内容，之后用任何文本编辑器编辑即可。'],
          ],
        },
      ],
    },
    {
      id: 'put',
      title: ['Load it before the box starts', '启动设备之前加载'],
      steps: [
        {
          id: 'load',
          title: ['Starting from a terminal', '在终端里启动'],
          body: [
            ['The box reads its settings from its environment when it starts. Load every file you use (not `maps.env`, which the box reads itself), then start the box in the same terminal:', '设备启动时从环境变量读取设置。把你用到的每个文件都加载进来（`maps.env` 除外，设备自己读它），然后在同一个终端里启动设备：'],
            { code: ['set -a', '. ~/.config/cloud_home/chat.env', '. ~/.config/cloud_home/firebase.env', 'set +a', './cloud_home'] },
            ['Load only the files you have. `set -a` makes every line available to the program that starts afterwards. Restart the box whenever you change a file, and load again.', '只加载你有的文件。`set -a` 让每一行都对之后启动的程序可见。每次改了文件都要重启设备并重新加载。'],
          ],
        },
        {
          id: 'service',
          title: ['The installed service', '已安装的服务'],
          body: [
            ['The installed service does not read your home folder: it runs as its own user (on Linux `cloudhome`, on macOS the user who ran the installer) and reads `/opt/cloud_home/.env`. Add the same `NAME=value` lines there (that file is readable by the service user only), then restart:', '已安装的服务不会读你的主文件夹：它以自己的用户运行（Linux 上是 `cloudhome`，macOS 上是运行安装脚本的用户），读取的是 `/opt/cloud_home/.env`。把同样的 `名称=值` 行加到那里（这个文件只有服务用户能读），然后重启：'],
            { code: ['sudo systemctl restart cloud_home                        # Linux', 'sudo launchctl kickstart -k system/com.cloudhome.server   # macOS'] },
            ['Values in the real environment win over the `.env` file. More in [Configuration](wiki:Configuration). The one exception to “reads `/opt/cloud_home/.env`” is `maps.env`: the box reads it from the home folder of the user it runs as (on Linux `/opt/cloud_home/.config/cloud_home/maps.env`; see [Maps](setup:maps)).', '真实的环境变量优先于 `.env` 文件。更多见 [Configuration](wiki:Configuration)。“读取 `/opt/cloud_home/.env`”只有 `maps.env` 是例外：设备从它所运行的用户的主文件夹里读（Linux 上是 `/opt/cloud_home/.config/cloud_home/maps.env`；见 [Maps](setup:maps)）。'],
          ],
        },
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      blocks: [
        ['Ask the box what it loaded, without printing a secret: the providers list shows `google` once the Firebase values are in, and the chat state shows the provider and the paired admins.', '问设备它加载了什么，而且不会打印任何秘密：Firebase 的值生效后，登录提供方列表里会出现 `google`；聊天状态会显示提供方和已配对的管理员。'],
        { code: ['curl http://<box-address>/api/v1/auth/providers', 'curl -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat'] },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['Nothing changed after I edited the file', '改了文件却没有变化'], ['The box reads settings only at start. Load the file again and restart in the same terminal (or restart the service).', '设备只在启动时读取设置。重新加载文件，并在同一个终端里重启（或重启服务）。']],
        [['The setting is ignored or the box refuses to start', '设置被忽略，或设备拒绝启动'], ['Look for a space around the equals sign, a quote, or a misspelled name. Names are case sensitive.', '检查等号两边有没有空格、有没有引号、名称是否拼错。名称区分大小写。']],
        [['“Permission denied” when loading', '加载时提示“Permission denied”'], ['Run `chmod 600` on the file as the same user who starts the box, and check the folder belongs to that user.', '用启动设备的同一个用户对文件执行 `chmod 600`，并检查文件夹属于该用户。']],
        [['I put a secret somewhere public by mistake', '我不小心把秘密放到了公开的地方'], ['Treat it as leaked: revoke it at the provider, create a new one, put the new value in the file and restart.', '当作已泄露处理：在提供方那里撤销，新建一个，把新值写进文件并重启。']],
      ],
    },
  ],
};
