import type { Bi2, Block } from '../types.ts';

export const NEVER: Bi2 = [
  'Never paste a token, secret or key into a chat, a GitHub issue, a report or the repository. Those places are public or kept forever. The only place for it is the file on the box, readable by you alone.',
  '不要把令牌、密钥或私钥贴进聊天、GitHub 议题、报告或代码仓库：这些地方要么公开，要么永远留存。它只该放在这台设备上的那个文件里，且只有你能读。',
];

/** Blocks: the installed box. Its one settings file is /opt/cloud_home/.env, edited with sudo, then the service is restarted. */
export const applianceFile = (): Block[] => [
  [
    'On an installed box (the normal case) these lines go into the box’s main settings file, `/opt/cloud_home/.env`, which only the service user and root can read. Open it with `sudo nano /opt/cloud_home/.env` (or the editor you use, with `sudo`), add the lines at the end and save. Then restart, because the box reads its settings only when it starts:',
    '在已安装的设备上（通常情况），这几行要加到设备的主设置文件 `/opt/cloud_home/.env` 里，只有服务用户和 root 能读。用 `sudo nano /opt/cloud_home/.env`（或你习惯的编辑器，加 `sudo`）打开它，把这几行加在末尾并保存。然后重启，因为设备只在启动时读取设置：',
  ],
  { copy: [{ label: ['Linux', 'Linux'], text: 'sudo systemctl restart cloud_home' }, { label: ['macOS', 'macOS'], text: 'sudo launchctl kickstart -k system/com.cloudhome.server' }] },
];

/** Paragraph: the from-source / development path starts here. */
export const fromSource: Bi2 = [
  'Running from source or while developing instead? Then keep these lines in a small file of their own and load it before you start the box.',
  '改为从源码运行或在开发时使用？那就把这几行放进它自己的一个小文件里，在启动设备之前加载它。',
];

/** Paragraph: where to save settings files and how to lock them (from-source path). */
export const lockFile = (...files: string[]): Bi2 => {
  const paths = files.map((f) => `~/.config/cloud_home/${f}`);
  const names = paths.map((p) => `\`${p}\``).join(' + ');
  const chmod = `\`chmod 600 ${paths.join(' ')}\``;
  return [
    `Save it in a file only you can read: ${names}. Create the folder and lock the file with \`mkdir -p ~/.config/cloud_home\` then ${chmod} (mode 600 means “you can read and write it, nobody else can do anything”).`,
    `存在一个只有你能读的文件里：${names}。先用 \`mkdir -p ~/.config/cloud_home\` 建好文件夹，再用 ${chmod} 锁住文件（600 的意思是“你能读写，其他人什么也做不了”）。`,
  ];
};

/** Blocks: load a settings file and start the box. The full story, including the installed service, is on the env-files page. */
export const loadFile = (file: string): Block[] => [
  [
    'The box reads its settings from its environment when it starts, so load the file first and start the box in the same terminal. Restart it whenever you change the file. (An installed service does not read this file; it reads `/opt/cloud_home/.env`, see above and [Settings files and how to load them](setup:env-files).)',
    '设备启动时从环境变量读取设置，所以先加载这个文件，再在同一个终端里启动设备。以后每次改了文件都要重启。（已安装的服务不读这个文件，它读取 `/opt/cloud_home/.env`，见上文和[设置文件与加载方法](setup:env-files)。）',
  ],
  { code: [`set -a; . ~/.config/cloud_home/${file}; set +a`, './cloud_home'] },
];
