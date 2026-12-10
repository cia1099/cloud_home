import type { Bi2, Block } from '../types.ts';

export const NEVER: Bi2 = [
  'Never paste a token, secret or key into a chat, a GitHub issue, a report or the repository. Those places are public or kept forever. The only place for it is the file on the box, readable by you alone.',
  '不要把令牌、密钥或私钥贴进聊天、GitHub 议题、报告或代码仓库：这些地方要么公开，要么永远留存。它只该放在这台设备上的那个文件里，且只有你能读。',
];

/** Paragraph: where to save settings files and how to lock them. */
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
    'The box reads its settings from its environment when it starts, so load the file first and start the box in the same terminal. Restart it whenever you change the file. (An installed service reads `/opt/cloud_home/.env` instead: see [Settings files and how to load them](setup:env-files).)',
    '设备启动时从环境变量读取设置，所以先加载这个文件，再在同一个终端里启动设备。以后每次改了文件都要重启。（已安装的服务改为读取 `/opt/cloud_home/.env`：见[设置文件与加载方法](setup:env-files)。）',
  ],
  { code: [`set -a; . ~/.config/cloud_home/${file}; set +a`, './cloud_home'] },
];
