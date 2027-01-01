import type { Guide } from '../types.ts';
import { renameChatKeys } from './common.ts';

const RELEASES = 'https://github.com/cia1099/cloud_home/releases/latest/download';
const ENV = '/opt/cloud_home/.env';
const FSTAB_TAIL = 'nofail,x-systemd.device-timeout=10s 0 0 # cloud_home';
const OWNER = 'uid=$(id -u cloudhome),gid=$(id -g cloudhome),umask=027';
const fstab = (type: string, opts: string): string => `echo "UUID=$DRIVE_UUID /media/cloud_home ${type} ${opts},${FSTAB_TAIL}" | sudo tee -a /etc/fstab`;
/** Replace one key of the settings file: delete the old line, append the new one. No editor needed. */
const setKey = (key: string, value: string): string => `sudo sed -i '/^${key}=/d' ${ENV} && echo '${key}=${value}' | sudo tee -a ${ENV} >/dev/null`;

export const INSTALL: Guide = {
  slug: 'install',
  wiki: 'Setup-Install-on-a-device',
  title: ['Install on a device', '安装到设备上'],
  lede: [
    'One path from a bare Ubuntu box to a working Cloud Home: install, prepare the external drive, set a few options, sign in. Every command can be copied and pasted; you never need a text editor.',
    '从一台刚装好系统的 Ubuntu 到能用的 Cloud Home，只有一条路：安装、准备外接硬盘、改几个选项、登录。每条命令都可以复制粘贴，全程不需要文本编辑器。',
  ],
  blurb: [
    'From a bare Ubuntu box to a working Cloud Home: the one-line install, the external drive, settings, first sign-in, checks and troubleshooting. Works today.',
    '从刚装好系统的 Ubuntu 到能用的 Cloud Home：一行命令安装、外接硬盘、设置、首次登录、检查与排错。现在就能用。',
  ],
  availability: 'works',
  approvedBy: ['R-107', 'R-108'],
  sections: [
    {
      id: 'jump',
      title: ['On this page', '本页内容'],
      blocks: [
        {
          list: [
            ['[What you need](here:before) and [the one-line install](here:commands)', '[需要什么](here:before)和[一行命令安装](here:commands)'],
            ['[Prepare the external drive](here:drive): the guided setup or the manual way', '[准备外接硬盘](here:drive)：引导式设置，或手动设置'],
            ['[Settings you will likely change](here:env) and [your first sign-in](here:signin)', '[常改的设置](here:env)和[首次登录](here:signin)'],
            ['[Behind a reverse proxy (nginx)](here:proxy): reach the box from outside, and the admin page', '[在反向代理（nginx）后面](here:proxy)：从外网访问设备，以及管理页面'],
            ['[Check it works](here:check), with the output you should see', '[检查是否正常](here:check)，附上应当看到的输出'],
            ['[Troubleshooting](here:troubleshooting): find your problem by the line in the log', '[排错](here:troubleshooting)：按日志里的那一行找到你的问题'],
            ['[Moving data off the system disk](here:migrate) and [macOS](here:macos)', '[把数据从系统盘搬到硬盘上](here:migrate)和 [macOS](here:macos)'],
            ['[Uninstall](here:uninstall): keep or delete your data, move the drive, or do it by hand', '[卸载](here:uninstall)：保留或删除数据、换设备、手动卸载'],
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
            ['A small always-on computer at home: Linux with systemd (Ubuntu and other distributions), or a Mac with Apple silicon. The Linux builds are static (musl), so they have no library requirements.', '家里一台常开的小电脑：带 systemd 的 Linux（Ubuntu 或其他发行版），或 Apple 芯片的 Mac。Linux 版本是静态链接（musl）的，对系统库没有要求。'],
            ['Administrator rights (`sudo`, from your normal user account, never from a root shell) and an external drive to plug into it. Your files and the database live on the drive.', '管理员权限（`sudo`，从你自己的普通用户账户运行，不要在 root shell 里运行），以及一块插在它上面的外接硬盘。你的文件和数据库都放在这块硬盘上。'],
            ['A stable way to reach the box from your other devices: reserve a fixed address for it in your router (or use its `.local` name). An address handed out automatically can change, and then bookmarks and Google or map key restrictions that name it stop working.', '一个能从其他设备稳定访问设备的办法：在路由器里为它保留一个固定地址（或使用它的 `.local` 名称）。自动分配的地址可能会变，一变，书签以及按该地址设置的 Google、地图密钥限制就会失效。'],
          ],
        },
        ['Check the processor type. Both `x86_64` and `aarch64` are supported.', '先看处理器类型。`x86_64` 和 `aarch64` 都支持。'],
        { copy: [{ text: 'uname -m' }] },
        ['Install `curl` and [`minisign`](https://jedisct1.github.io/minisign/) on Ubuntu or Debian. The installer uses minisign to check the download and never skips the check.', '在 Ubuntu 或 Debian 上安装 `curl` 和 [`minisign`](https://jedisct1.github.io/minisign/)。安装脚本用 minisign 校验下载内容，校验绝不会被跳过。'],
        { copy: [{ text: 'sudo apt update && sudo apt install -y curl minisign' }] },
        ['On a Mac, install minisign with Homebrew (the Mac installer needs `minisign`; `curl` is already there).', '在 Mac 上用 Homebrew 安装 minisign（Mac 的安装脚本需要 `minisign`；`curl` 已自带）。'],
        { copy: [{ text: 'brew install minisign' }] },
        ['If apt cannot find `minisign`, enable the universe component first and install again.', '如果 apt 找不到 `minisign`，先启用 universe 软件源，再装一次。'],
        { copy: [{ text: 'sudo add-apt-repository -y universe && sudo apt update && sudo apt install -y curl minisign' }] },
      ],
    },
    {
      id: 'commands',
      title: ['Install with one command', '一条命令安装'],
      blocks: [
        ['On Linux, run one of these in a terminal on the box. The first installs the stable release.', '在 Linux 上，于设备的终端里运行下面其中一条。第一条安装稳定版。'],
        {
          copy: [
            { label: ['Linux, stable', 'Linux，稳定版'], text: `curl -fsSL ${RELEASES}/install.sh | sudo bash` },
            { label: ['Linux, beta (pre-release builds)', 'Linux，测试版（预发布构建）'], text: `curl -fsSL ${RELEASES}/install.sh | sudo bash -s -- --channel beta` },
            { label: ['Linux, one specific version', 'Linux，指定某个版本'], text: `curl -fsSL ${RELEASES}/install.sh | sudo bash -s -- --version 0.4.0-rc.4` },
          ],
        },
        ['On Linux, on a fresh install with a terminal, the installer then asks three questions. The first and the third default to no, the second (home network access) to yes: press Enter to accept the default. You can change any answer later by hand.', '在 Linux 上，全新安装且有终端时，安装脚本最后会问三个问题。第一个和第三个默认是“否”，第二个（家庭网络访问）默认是“是”：直接回车就是接受默认值。之后都可以手动改。'],
        {
          list: [
            ['Set the administrator password (`ADMIN_PASSWORD`)? It is typed twice, not shown on screen and written only to `.env`.', '设置管理员口令（`ADMIN_PASSWORD`）吗？要输入两遍，不会显示在屏幕上，只写进 `.env`。'],
            ['Allow other devices on your home network (`SERVER_HOST=0.0.0.0`)? Default yes. This is plain HTTP and only meant for the home network. It is written only into the `.env` the installer creates: an existing `.env` is never changed. When it says yes on a Debian or Ubuntu box without `avahi-daemon`, the installer also asks to install it with `apt`, so that `http://<hostname>.local:<port>` works. At the end it prints that address and the fallback `http://<lan-ip>:<port>`.', '允许家庭网络里的其他设备访问（`SERVER_HOST=0.0.0.0`）吗？默认是“是”。这是明文 HTTP，只用在家庭网络里。它只写进安装脚本新建的 `.env`：已有的 `.env` 绝不会被改动。回答“是”、而 Debian 或 Ubuntu 设备上没有 `avahi-daemon` 时，安装脚本还会问是否用 `apt` 装上它，这样 `http://<hostname>.local:<port>` 才能打开。结束时它会打印这个地址，以及备用的 `http://<lan-ip>:<port>`。'],
            ['Set up the external drive now? This downloads the drive setup script, checks its signature and runs it: see [Prepare the external drive](here:drive).', '现在设置外接硬盘吗？这会下载硬盘设置脚本、校验签名后运行它：见[准备外接硬盘](here:drive)。'],
          ],
        },
        ['On a Mac, use `install-macos.sh` from the same release. Run it with `sudo` from your normal user account, not from a root shell: the service runs as the user who ran the installer. It asks nothing: it opens home network access (`SERVER_HOST=0.0.0.0`) unless you add `--local-only`, and prints the address at the end.', '在 Mac 上，使用同一个发布里的 `install-macos.sh`。请从你自己的普通用户账户用 `sudo` 运行，不要在 root shell 里运行：服务以运行安装脚本的那个用户身份运行。它不会问任何问题：除非加上 `--local-only`，否则会开放家庭网络访问（`SERVER_HOST=0.0.0.0`），并在结束时打印地址。'],
        {
          copy: [
            { label: ['macOS, stable', 'macOS，稳定版'], text: `curl -fsSL ${RELEASES}/install-macos.sh | sudo bash` },
            { label: ['macOS, beta', 'macOS，测试版'], text: `curl -fsSL ${RELEASES}/install-macos.sh | sudo bash -s -- --channel beta` },
            { label: ['macOS, one specific version', 'macOS，指定某个版本'], text: `curl -fsSL ${RELEASES}/install-macos.sh | sudo bash -s -- --version 0.4.0-rc.4` },
          ],
        },
        {
          list: [
            ['`--channel stable|beta` picks the release channel (stable is the default).', '`--channel stable|beta` 选择发布通道（默认是稳定版）。'],
            ['`--version X.Y.Z` or `--version X.Y.Z-rc.N` installs exactly that version.', '`--version X.Y.Z` 或 `--version X.Y.Z-rc.N` 安装指定的版本。'],
            ['Linux only: `--no-prompt` skips the three questions (for scripted installs). Without a terminal they are skipped anyway. In that case a new `.env` still gets `SERVER_HOST=0.0.0.0` and the installer says so, and on Debian or Ubuntu it installs `avahi-daemon` after saying what that does.', '仅 Linux：`--no-prompt` 跳过那三个问题（用于脚本化安装）。没有终端时本来就会跳过。这时新的 `.env` 仍然会写入 `SERVER_HOST=0.0.0.0`，安装脚本会说明这一点；在 Debian 或 Ubuntu 上，它会先说明用途，再安装 `avahi-daemon`。'],
            ['`--local-only` keeps a new install listening on the box itself only (`SERVER_HOST=127.0.0.1`): no home network access (on Linux also no `avahi-daemon`).', '`--local-only` 让新的安装只监听设备本机（`SERVER_HOST=127.0.0.1`）：不开放家庭网络访问（Linux 上也不装 `avahi-daemon`）。'],
            ['`--no-system` is for automated tests only. Do not use it on a real box.', '`--no-system` 只用于自动化测试，真实设备上不要使用。'],
          ],
        },
      ],
    },
    {
      id: 'read-first',
      title: ['Prefer to read the script first?', '想先看一遍脚本？'],
      blocks: [
        ['Piping a download into `sudo bash` runs it unseen. If you would rather read it, download it, read it, then run it.', '把下载内容直接交给 `sudo bash` 意味着不看就运行。想先看一遍的话，先下载、阅读，再运行。'],
        { copy: [{ text: `curl -fsSLO ${RELEASES}/install.sh` }, { text: 'less install.sh' }, { text: 'sudo bash install.sh' }] },
        ['Options go after the script name, for example `sudo bash install.sh --channel beta`.', '选项写在脚本名后面，例如 `sudo bash install.sh --channel beta`。'],
      ],
    },
    {
      id: 'drive',
      title: ['Prepare the external drive', '准备外接硬盘'],
      blocks: [
        ['Cloud Home keeps its database and every file on the external drive, and the service runs as its own user, `cloudhome`. The drive must therefore be mounted somewhere that user can read and write. Until it is, Cloud Home waits (the web page loads and reports that the drive is not connected, and the API answers `503 DRIVE_UNAVAILABLE`) instead of storing anything on the system disk.', 'Cloud Home 把数据库和所有文件都放在外接硬盘上，而服务是以它自己的用户 `cloudhome` 运行的。所以硬盘必须挂载在该用户能读写的位置。在那之前，Cloud Home 会一直等待（网页能打开，并提示硬盘未连接；API 回答 `503 DRIVE_UNAVAILABLE`），不会把任何东西存到系统盘上。'],
        ['Why the desktop’s own mount does not work: when you plug a drive into a computer with a desktop, it is mounted under `/media/<user>/<label>`, and `/media/<user>` can only be entered by that user. `cloudhome` cannot see inside, and the log says "Permission denied". The fix below mounts the drive at `/media/cloud_home` instead, by its UUID, at every boot.', '为什么桌面系统自己的挂载不行：带桌面的电脑上插入硬盘时，它被挂载在 `/media/<用户名>/<卷标>` 下，而 `/media/<用户名>` 只有那个用户能进入。`cloudhome` 看不到里面，日志会写“Permission denied”。下面的做法是每次开机都按 UUID 把硬盘挂载到 `/media/cloud_home`。'],
        ['Nothing here formats a drive or changes the data on it. The drive needs a filesystem already: `exfat`, `ntfs`, `vfat` (FAT32), `ext4`, `xfs` or `btrfs`.', '这里的任何一步都不会格式化硬盘，也不会改动硬盘上的数据。硬盘上必须已经有文件系统：`exfat`、`ntfs`、`vfat`（FAT32）、`ext4`、`xfs` 或 `btrfs`。'],
      ],
      steps: [
        {
          id: 'drive-guided',
          title: ['Guided setup (recommended)', '引导式设置（推荐）'],
          body: [
            ['One command. If you said yes to the drive question during the install, it has already run.', '一条命令。如果安装时你对硬盘那个问题回答了“是”，它已经运行过了。'],
            { copy: [{ text: `curl -fsSL ${RELEASES}/setup-drive.sh | sudo bash` }] },
            ['It lists the partitions of your external (USB or removable) drives that hold a filesystem, and skips any disk that carries a system folder. You pick a number, it shows exactly what it is going to do (the drive, the mount point, the line for `/etc/fstab`), and you confirm with `y`. Then it:', '它会列出外接（USB 或可移动）硬盘上带文件系统的分区，凡是挂着系统目录的磁盘一律跳过。你选一个编号，它会把要做的事（硬盘、挂载点、写进 `/etc/fstab` 的那一行）完整列出来，你输入 `y` 确认。然后它会：'],
            {
              list: [
                ['unmounts the desktop’s automount if there is one;', '如果桌面已经自动挂载了这块盘，先卸载；'],
                ['backs up `/etc/fstab`, adds one line for the drive (marked `# cloud_home` at the end) and checks it with `findmnt --verify`;', '备份 `/etc/fstab`，为这块盘加一行（行尾标记 `# cloud_home`），并用 `findmnt --verify` 检查；'],
                ['mounts it at `/media/cloud_home` and checks that the `cloudhome` user can create and delete a file there;', '把它挂载到 `/media/cloud_home`，并确认 `cloudhome` 用户能在里面创建和删除文件；'],
                ['adds a systemd setting so the service never starts before the drive is mounted, then restarts Cloud Home.', '加一条 systemd 设置，让服务在硬盘挂上之前不会启动，然后重启 Cloud Home。'],
              ],
            },
            ['It never formats a drive, never creates a filesystem and never writes a partition table. If any step fails it restores the `/etc/fstab` backup and says what went wrong. It is safe to run again: it only replaces its own line (the one ending in `# cloud_home`) and touches no other line. Run it again whenever you change the drive.', '它绝不格式化硬盘，不建文件系统，也不写分区表。任何一步失败，它都会还原 `/etc/fstab` 的备份并说明原因。可以放心重复运行：它只替换自己写的那一行（行尾是 `# cloud_home`），不动别的行。以后换硬盘时再运行一次即可。'],
            ['To skip the questions (for a script), name the partition and add `--yes`. `--mount-point DIR` changes where it is mounted (never under a user’s folder or `/media/<user>/`).', '要跳过提问（例如用在脚本里），指定分区并加 `--yes`。`--mount-point DIR` 可以改挂载位置（不能放在用户目录或 `/media/<用户名>/` 下）。'],
            { copy: [{ text: `curl -fsSL ${RELEASES}/setup-drive.sh | sudo bash -s -- --drive /dev/sdb2 --yes` }] },
            ['NTFS is mounted with the kernel’s `ntfs3` driver, which needs Linux 5.15 or newer (`uname -r`). exFAT, NTFS and FAT32 have no Unix owners, so the script writes the numeric user and group id of `cloudhome` into the mount options; ext4, xfs and btrfs get their mount point owned by `cloudhome` instead.', 'NTFS 用内核的 `ntfs3` 驱动挂载，需要 Linux 5.15 或更新（`uname -r`）。exFAT、NTFS、FAT32 没有 Unix 属主，所以脚本把 `cloudhome` 的数字用户 id 和组 id 写进挂载选项；ext4、xfs、btrfs 则把挂载点的属主改为 `cloudhome`。'],
          ],
        },
        {
          id: 'drive-manual',
          title: ['Manual alternative: find the partition and its UUID', '手动方式：找到分区和它的 UUID'],
          body: [
            ['Prefer to do it by hand, or the guided setup stopped? The steps below do the same thing. You only paste commands; no editor is involved. Use one terminal window for all of them, because step 1 sets two variables the later commands use.', '想手动做，或者引导式设置中断了？下面的步骤做的是同一件事。你只需要粘贴命令，不用任何编辑器。请在同一个终端窗口里做完全部步骤，因为这一步设置了两个变量，后面的命令要用。'],
            ['List the disks and find your drive (look at the size and the label). The partition is the line with a filesystem, for example `sdb2`.', '列出磁盘，找到你的硬盘（看大小和卷标）。分区就是带文件系统的那一行，例如 `sdb2`。'],
            { copy: [{ text: 'lsblk -f' }] },
            ['Put your partition in `DEV` (change `sdb2` to yours), then read its UUID and filesystem type. `sudo blkid` shows the same information for every partition.', '把你的分区放进 `DEV`（把 `sdb2` 改成你的），然后读出它的 UUID 和文件系统类型。`sudo blkid` 会列出每个分区的同样信息。'],
            { copy: [{ text: 'DEV=/dev/sdb2' }, { text: 'DRIVE_UUID=$(sudo blkid -s UUID -o value "$DEV"); echo "$DRIVE_UUID"; sudo blkid -s TYPE -o value "$DEV"' }] },
            ['The first printed line is the UUID, the second is the type (`exfat`, `ntfs`, `vfat`, `ext4`, `xfs` or `btrfs`). If the UUID line is empty, the partition has no filesystem; this guide does not format drives, so format it on another computer first.', '第一行是 UUID，第二行是类型（`exfat`、`ntfs`、`vfat`、`ext4`、`xfs` 或 `btrfs`）。UUID 那行为空，说明这个分区没有文件系统；本指南不格式化硬盘，请先在别的电脑上格式化。'],
          ],
        },
        {
          title: ['Manual: make the mount point and unmount the desktop’s mount', '手动：建好挂载点，卸载桌面的自动挂载'],
          body: [
            { copy: [{ text: 'sudo mkdir -p /media/cloud_home' }] },
            ['If the desktop has mounted the drive, unmount it. "not mounted" is fine, it means there is nothing to do.', '如果桌面已经挂载了这块硬盘，先卸载它。提示 “not mounted” 也没关系，说明没有要卸载的东西。'],
            { copy: [{ text: 'sudo umount "$DEV"' }] },
          ],
        },
        {
          title: ['Manual: add the line to /etc/fstab', '手动：把那一行加进 /etc/fstab'],
          body: [
            ['Back it up first. If anything goes wrong later, `sudo cp /etc/fstab.bak /etc/fstab` puts it back.', '先备份。之后如果出了问题，`sudo cp /etc/fstab.bak /etc/fstab` 就能还原。'],
            { copy: [{ text: 'sudo cp -p /etc/fstab /etc/fstab.bak' }] },
            ['Now run the one command for your filesystem. Each command appends one line to `/etc/fstab` (`tee -a` adds to the end of the file) and takes the user and group id of `cloudhome` for you. The line ends in `# cloud_home`, so the guided setup can later recognise and replace it.', '然后按你的文件系统运行下面其中一条命令。每条命令都会往 `/etc/fstab` 末尾追加一行（`tee -a` 就是追加到文件末尾），并自动取出 `cloudhome` 的用户 id 和组 id。这行以 `# cloud_home` 结尾，之后引导式设置能认出并替换它。'],
            {
              copy: [
                { label: ['exFAT', 'exFAT'], text: fstab('exfat', OWNER) },
                { label: ['NTFS (kernel ntfs3 driver, Linux 5.15 or newer)', 'NTFS（内核 ntfs3 驱动，需要 Linux 5.15 或更新）'], text: fstab('ntfs3', OWNER) },
                { label: ['FAT32', 'FAT32'], text: fstab('vfat', OWNER) },
                { label: ['ext4 (for xfs or btrfs, write xfs or btrfs instead of ext4)', 'ext4（xfs 或 btrfs 就把 ext4 换成 xfs 或 btrfs）'], text: fstab('ext4', 'defaults') },
              ],
            },
            ['The text of a fstab line is the content of a file, not a command. Never type a line that starts with `UUID=` into the shell on its own: the shell answers "UUID=...: command not found" and nothing is saved. The commands above do the saving for you.', 'fstab 里的那一行是文件的内容，不是命令。千万不要把以 `UUID=` 开头的那一行单独敲进终端：终端会回答 “UUID=...: command not found”，什么都不会保存。上面的命令已经替你完成保存。'],
          ],
        },
        {
          title: ['Manual: check and mount', '手动：检查并挂载'],
          body: [
            ['Check the file. It prints nothing alarming about the new line (messages about other lines were there before you started). Then tell systemd the file changed and mount the drive.', '检查这个文件。新增的那一行不应出现告警（关于其他行的提示在你动手之前就有）。然后告诉 systemd 文件变了，再挂载硬盘。'],
            { copy: [{ text: 'sudo findmnt --verify' }, { text: 'sudo systemctl daemon-reload' }, { text: 'sudo mount /media/cloud_home' }] },
            ['ext4, xfs and btrfs keep Unix owners, so give the mount point to the service user. (exFAT, NTFS and FAT32 already got it from the mount options; the command is harmless there but not needed.)', 'ext4、xfs 和 btrfs 有 Unix 属主，所以要把挂载点交给服务用户。（exFAT、NTFS、FAT32 已经通过挂载选项解决了，在那里运行这条命令无害但没有必要。）'],
            { copy: [{ text: 'sudo chown cloudhome:cloudhome /media/cloud_home' }] },
            ['Prove that the service user can write there. It prints `writable`.', '确认服务用户能在这里写入。它会打印 `writable`。'],
            { copy: [{ text: 'sudo -u cloudhome touch /media/cloud_home/.write_test && sudo -u cloudhome rm /media/cloud_home/.write_test && echo writable' }] },
          ],
        },
        {
          title: ['Manual: make the service wait for the drive, then restart it', '手动：让服务等硬盘，然后重启'],
          body: [
            ['This systemd setting stops Cloud Home from starting before the drive is mounted. It is a small file in a folder next to the service.', '这条 systemd 设置让 Cloud Home 在硬盘挂载之前不会启动。它是服务旁边文件夹里的一个小文件。'],
            {
              copy: [
                { text: 'sudo mkdir -p /etc/systemd/system/cloud_home.service.d' },
                { text: "printf '[Unit]\\nRequiresMountsFor=/media/cloud_home\\n' | sudo tee /etc/systemd/system/cloud_home.service.d/drive.conf" },
                { text: 'sudo systemctl daemon-reload' },
                { text: 'sudo systemctl restart cloud_home' },
              ],
            },
          ],
        },
      ],
    },
    {
      id: 'env',
      title: ['Settings you will likely change', '常改的设置'],
      blocks: [
        ['Cloud Home reads `/opt/cloud_home/.env`. Only the service user and root can read it, because it holds secrets, so do not print the whole file. These commands each replace one setting (they delete the old line and add the new one) and need no editor. See [Configuration](wiki:Configuration) for every setting.', 'Cloud Home 读取 `/opt/cloud_home/.env`。它里面有机密，只有服务用户和 root 能读，所以不要把整个文件打印出来。下面每条命令替换一项设置（删掉旧的那一行，再加上新的），不需要编辑器。全部设置见 [Configuration](wiki:Configuration)。'],
        ['Let other devices on your network open Cloud Home. A normal install already does this (`SERVER_HOST=0.0.0.0`); only an install with `--local-only`, or an `.env` that existed before the installer ran, serves just the box itself (`127.0.0.1`). The port is `8080` unless you set `SERVER_PORT`.', '让网络里的其他设备能打开 Cloud Home。正常安装已经是这样（`SERVER_HOST=0.0.0.0`）；只有用了 `--local-only` 安装，或者安装前 `.env` 就已存在时，才只服务设备本机（`127.0.0.1`）。端口是 `8080`，除非你设置了 `SERVER_PORT`。'],
        { copy: [{ text: setKey('SERVER_HOST', '0.0.0.0') }] },
        ['Set the administrator password (at least 8 characters, no single quote or backslash). You type it without it being shown, and it is not kept in your shell history.', '设置管理员口令（至少 8 位，不含单引号和反斜杠）。输入时不会显示，也不会留在 shell 历史里。'],
        {
          copy: [
            { text: `read -rsp 'Admin password: ' ADMINPW; echo; sudo sed -i '/^ADMIN_PASSWORD=/d' ${ENV}; printf "ADMIN_PASSWORD='%s'\\n" "$ADMINPW" | sudo tee -a ${ENV} >/dev/null; unset ADMINPW` },
          ],
        },
        ['Choose the update channel: `stable`, or `beta` to receive pre-release builds (`-rc.N`) before they become stable.', '选择更新通道：`stable`，或者在正式版之前接收预发布构建（`-rc.N`）的 `beta`。'],
        { copy: [{ label: ['Beta', '测试版'], text: setKey('UPDATE_CHANNEL', 'beta') }, { label: ['Stable', '稳定版'], text: setKey('UPDATE_CHANNEL', 'stable') }] },
        ['Settings are read at start, so restart the service after you change any of them. To look at the three values above without showing secrets:', '设置只在启动时读取，所以改完任何一项都要重启服务。要查看上面这三项而不暴露机密：'],
        { copy: [{ text: 'sudo systemctl restart cloud_home' }, { text: `sudo grep -E '^(SERVER_HOST|SERVER_PORT|UPDATE_CHANNEL)=' ${ENV}` }] },
      ],
    },
    {
      id: 'signin',
      title: ['First sign-in', '首次登录'],
      blocks: [
        ['At the end of the install the box prints its addresses. From a device on the same home network open `http://<hostname>.local:<port>/` (for example `http://homebox.local:8080/`), or the fallback `http://<lan-ip>:<port>/`. On the box itself `http://127.0.0.1:<port>/` always works. The port is `8080` unless you set `SERVER_PORT`. This is plain HTTP and works on the home network only; from outside your home use the HTTPS address, see [Behind a reverse proxy](here:proxy). Administering the box needs `ADMIN_PASSWORD` and a device on the home network, not the public address: that covers the Administration page, the update settings (mode, window, channel) and *Install anyway*. Checking for an update and installing a found one work for every approved member from any address. A member who opens Administration from outside is refused and sees the box’s home address with a QR code to open at home.', '安装结束时，设备会打印它的地址。在同一个家庭网络里的设备上打开 `http://<hostname>.local:<port>/`（例如 `http://homebox.local:8080/`），或者备用的 `http://<lan-ip>:<port>/`。在设备本机上，`http://127.0.0.1:<port>/` 始终可用。端口是 `8080`，除非你设置了 `SERVER_PORT`。这是明文 HTTP，只能在家庭网络里用；在家外面请用 HTTPS 地址，见[在反向代理后面](here:proxy)。管理设备需要 `ADMIN_PASSWORD`，并且要用家庭网络里的设备，不能通过公网地址：包括“管理”页面、更新设置（模式、时间窗口、通道）和“仍然安装”。检查更新和安装已发现的更新，则任何已批准的成员从任何地址都可以做。成员在家外面打开“管理”会被拒绝，并看到设备的家庭网络地址和二维码，可以回家后打开。'],
        ['If the `.local` name does not open, ask the box for its name and address again (on a Mac the installer also printed the address at the end; `en0` is usually Wi-Fi, try `en1` if it prints nothing):', '如果 `.local` 名字打不开，再让设备报一次它的名字和地址（Mac 上安装脚本结束时也打印过地址；`en0` 通常是 Wi-Fi，如果没有输出就试 `en1`）：'],
        { copy: [{ label: ['Linux', 'Linux'], text: 'hostname -I' }, { label: ['macOS', 'macOS'], text: 'ipconfig getifaddr en0' }, { label: ['Either', '两者皆可'], text: 'hostname' }] },
        ['Register yourself first, from a device at home. A box that has no account yet opens on **Create the first account** (needs version 0.7.0 or newer; in 0.6.0 choose **Create account** on the sign-in page). A new install starts open: the first account is active as soon as it registers, and from then on the box switches itself to approval, so every later account waits for your approval. You can change this any time with the New Accounts switch on the Administration page, as described in [Registration mode](here:proxy-registration). [First run and account approval](wiki:First-run-and-account-approval) has the details and how to let family members in.', '先用家里的设备为自己注册。还没有任何账号的设备会直接打开“创建第一个账户”（需要 0.7.0 或更新的版本；0.6.0 上请在登录页选择“创建账号”）。新安装的设备一开始是开放的：第一个账号注册后立即可用，之后设备会自己切换到需批准，后来的账号都要等你批准。你随时可以在管理页面的“新账户”开关里修改，见[注册模式](here:proxy-registration)。详细做法以及怎样让家人加入，见 [First run and account approval](wiki:First-run-and-account-approval)。'],
        ['Signing in works over plain `http://` on the home network: the sign-in cookie is marked `Secure` only when the request itself arrives over HTTPS, see [the Secure cookie](here:proxy-secure).', '在家庭网络里用普通 `http://` 就能登录：只有请求本身是通过 HTTPS 到达时，登录 cookie 才会带 `Secure` 标记，见 [Secure cookie](here:proxy-secure)。'],
        ['If the page says that the drive is not connected instead of showing the sign-in page, Cloud Home is waiting for the drive: see [Troubleshooting](here:troubleshooting).', '如果打开的不是登录页，而是硬盘未连接的提示，说明 Cloud Home 在等硬盘：见[排错](here:troubleshooting)。'],
      ],
    },
    {
      id: 'proxy',
      title: ['Behind a reverse proxy (nginx)', '在反向代理（nginx）后面'],
      blocks: [
        ['Only needed to reach the box from outside your home, or over HTTPS. Setting up the network, the certificate and the proxy is your part. The box needs three things from the proxy: the real address of each visitor, uploads that are not size-limited, and a connection that stays open for live updates.', '只有要从家外面访问、或者要用 HTTPS 时才需要。网络、证书和代理由你自己设置。设备需要代理做到三件事：告诉它每个访客的真实地址、不限制上传大小、让实时更新的连接保持打开。'],
        ['Use this in the `server` block of your site, with your own certificate lines. Replace `<port>` with the box’s port (`8080` unless you set `SERVER_PORT`):', '在你站点的 `server` 块里使用下面这段，证书那几行用你自己的。把 `<port>` 换成设备的端口（除非你设置了 `SERVER_PORT`，否则是 `8080`）：'],
        { code: [
          'server {',
          '    listen 443 ssl;',
          '    server_name <your-domain>;',
          '    # ssl_certificate and ssl_certificate_key: your own',
          '',
          '    client_max_body_size 0;                       # no limit, large uploads',
          '',
          '    location / {',
          '        proxy_pass http://127.0.0.1:<port>;',
          '        proxy_http_version 1.1;',
          '        proxy_set_header Host $host;',
          '        proxy_set_header X-Forwarded-Proto $scheme;',
          '        proxy_set_header X-Forwarded-For $remote_addr;',
          '        proxy_set_header X-Real-IP $remote_addr;',
          '        proxy_buffering off;                      # streams and live updates',
          '        proxy_read_timeout 1h;                    # longer than the idle time of /api/v1/events/stream',
          '    }',
          '}',
        ] },
        ['Then, in `/opt/cloud_home/.env`, set the public address and tell the box to believe the proxy, and restart:', '然后在 `/opt/cloud_home/.env` 里设置公开地址，并让设备信任这个代理，再重启：'],
        { copy: [{ text: setKey('PUBLIC_BASE_URL', 'https://<your-domain>') }, { text: setKey('TRUST_PROXY_HEADERS', 'true') }, { text: 'sudo systemctl restart cloud_home' }] },
        ['Why `$remote_addr` and not `$proxy_add_x_forwarded_for`: the latter appends to whatever the visitor sent, so a client can put made-up addresses at the front. The box reads the last entry of `X-Forwarded-For` (the one your proxy added), then `X-Real-IP`, then the connection itself, so even that setting would still give the right answer; `$remote_addr` is simply the clearest, because the header then holds exactly one address.', '为什么用 `$remote_addr` 而不是 `$proxy_add_x_forwarded_for`：后者会把内容追加在访客自己发来的值后面，客户端可以在前面塞假地址。设备读取 `X-Forwarded-For` 的最后一项（也就是你的代理加的那一项），然后是 `X-Real-IP`，最后才是连接本身，所以即使用了那个设置结果也仍然正确；`$remote_addr` 只是最清楚，因为这样头里正好只有一个地址。'],
        ['Do not turn `TRUST_PROXY_HEADERS` on without such a proxy, and always turn it on with one. Off behind a local proxy, every public visitor looks like `127.0.0.1`, which is “the box itself”: the administrator check (loopback or private network only) would let everyone through. On, a public visitor counts as public.', '没有这样的代理时不要开 `TRUST_PROXY_HEADERS`，有代理时一定要开。在本机代理后面不开的话，每个公网访客看起来都是 `127.0.0.1`，也就是“设备本机”：管理员检查（只允许回环或内网）也会放所有人过去。开了以后，公网访客就按公网地址判定。'],
      ],
      steps: [
        {
          id: 'proxy-admin',
          title: ['Reach the administrator page', '访问管理页面'],
          body: [
            ['The administrator endpoints need `ADMIN_PASSWORD` and a caller on the box itself or a private network. With trust on, a visitor who comes in through the public address does not qualify, by design. Two ways in:', '管理员端点需要 `ADMIN_PASSWORD`，并且调用方要来自设备本机或内网。开启信任之后，从公开地址进来的访客不符合条件，这是有意的设计。有两种进入方式：'],
            { list: [
              ['From a device on your home network, through the proxy’s HTTPS address (the proxy sees your private address and, with trust on, the box does too), or directly at `http://<lan-ip>:<port>/` if the box listens on the network.', '用家庭网络里的设备，通过代理的 HTTPS 地址（代理看到的是你的内网地址，开启信任后设备也是），或者在设备监听网络时直接打开 `http://<lan-ip>:<port>/`。'],
              ['From anywhere, through an SSH tunnel to the box. Run this on your own computer and leave it open, then open `http://127.0.0.1:8080` in its browser:', '从任何地方，通过到设备的 SSH 隧道。在你自己的电脑上运行下面的命令并保持打开，然后在它的浏览器里打开 `http://127.0.0.1:8080`：'],
            ] },
            { copy: [{ text: 'ssh -L 8080:127.0.0.1:<port> <user>@<lan-ip>' }] },
          ],
        },
        {
          id: 'proxy-registration',
          title: ['Registration mode', '注册模式'],
          body: [
            ['The registration mode (open, approval or closed) is stored in the box’s database, not in `.env`, so there is nothing to edit in a terminal. A new install starts open, and the box switches itself to approval as soon as the first account exists, so a stranger who finds the address waits for you instead of getting in. A box that already has accounts is in approval.', '注册模式（开放、需批准或关闭）存在设备的数据库里，不在 `.env` 里，所以不需要在终端里改任何东西。新安装的设备一开始是开放的，第一个账号一建好设备就自动切换到需批准，这样偶然找到地址的陌生人要等你批准，而不是直接进来。已经有账号的设备本来就是需批准。'],
            ['To let the whole family register without approving each one, open the Administration page (it needs `ADMIN_PASSWORD` and a caller on the box or the home network, see [Reach the administrator page](here:proxy-admin)), set New Accounts to Open, and set it back to Needs Approval when everyone is in. The installer prints this hint too. Each change is logged, and sent to your chat when one is connected.', '想让全家人不用逐个批准就能注册，打开管理页面（需要 `ADMIN_PASSWORD`，并且调用来自设备本机或家庭网络，见[访问管理页面](here:proxy-admin)），把“新账户”设为开放，大家都进来后再设回需批准。安装脚本也会打印这条提示。每次修改都会记入日志，连接了聊天时也会发到聊天里。'],
          ],
        },
        {
          id: 'proxy-secure',
          title: ['The Secure cookie', 'Secure cookie'],
          body: [
            ['Cloud Home marks the sign-in cookie (and the device cookie) `Secure` per request, not from `PUBLIC_BASE_URL`. A request counts as HTTPS only when your proxy says so with `X-Forwarded-Proto: https` and `TRUST_PROXY_HEADERS=true` is set. A request straight to `http://<hostname>.local:<port>` or `http://<lan-ip>:<port>` gets a cookie without `Secure`, so signing in works at home, and the same sign-in over your HTTPS address gets the `Secure` cookie. With `TRUST_PROXY_HEADERS` off, the header is ignored because anyone could forge it, so cookies are never `Secure`. The nginx block above sets the header.', 'Cloud Home 按每个请求决定登录 cookie（和设备 cookie）带不带 `Secure`，不看 `PUBLIC_BASE_URL`。只有你的代理用 `X-Forwarded-Proto: https` 声明这是 HTTPS、并且设置了 `TRUST_PROXY_HEADERS=true`，请求才算 HTTPS。直接访问 `http://<hostname>.local:<port>` 或 `http://<lan-ip>:<port>` 的请求拿到的 cookie 不带 `Secure`，所以在家里能登录；同样的登录经过你的 HTTPS 地址，则拿到带 `Secure` 的 cookie。`TRUST_PROXY_HEADERS` 关闭时，这个请求头会被忽略（任何人都可以伪造它），所以 cookie 永远不带 `Secure`。上面的 nginx 配置会设置这个请求头。'],
          ],
        },
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      blocks: [
        ['Four commands, each with what you should see. Words in angle brackets stand for your own values and differ on your box; `...` hides parts that vary.', '四条命令，每条都附上应当看到的结果。尖括号里的词代表你自己的值，在你的设备上会不同；`...` 表示省略了会变化的部分。'],
        ['The service is running, and it lists the drive setting under `Drop-In`.', '服务在运行，并且在 `Drop-In` 下列出了硬盘设置。'],
        { copy: [{ text: 'systemctl status cloud_home --no-pager' }] },
        { code: ['● cloud_home.service - Cloud Home', '     Loaded: loaded (/etc/systemd/system/cloud_home.service; enabled; ...)', '    Drop-In: /etc/systemd/system/cloud_home.service.d', '             └─drive.conf', '     Active: active (running) since <date>; <time> ago', '   Main PID: <pid> (cloud_home)'] },
        ['The log names the drive it chose and the address it listens on (the exact prefix of each line can differ).', '日志会写出它选中的硬盘和监听的地址（每行前面的前缀可能略有不同）。'],
        { copy: [{ text: 'sudo journalctl -u cloud_home -n 50 --no-pager' }] },
        { code: ['<time>  INFO cloud_home: Using data drive mount=/media/cloud_home', '<time>  INFO cloud_home: Cloud Home backend started addr=0.0.0.0:8080'] },
        ['The drive is mounted where the service expects it.', '硬盘就挂在服务期望的位置。'],
        { copy: [{ text: 'findmnt /media/cloud_home' }] },
        { code: ['TARGET            SOURCE    FSTYPE OPTIONS', '/media/cloud_home /dev/<sdb2> exfat  rw,relatime,uid=<uid>,gid=<gid>,...'] },
        ['The service user can see the drive, and Cloud Home has made its folder on it.', '服务用户能看到这块硬盘，Cloud Home 已经在上面建好了自己的文件夹。'],
        { copy: [{ text: 'sudo -u cloudhome ls -a /media/cloud_home' }] },
        { code: ['.  ..  cloud_home_data  <your other files>'] },
      ],
    },
    {
      id: 'troubleshooting',
      title: ['Troubleshooting', '排错'],
      blocks: [
        ['Find the line you see in the log (`sudo journalctl -u cloud_home -n 50 --no-pager`) or the symptom in the headings below. Log lines are English unless you set `LOG_LANGUAGE=zh-CN`; the Chinese wording is shown on the Chinese page.', '在下面的标题里找你在日志里看到的那一行（`sudo journalctl -u cloud_home -n 50 --no-pager`）或者你遇到的现象。日志默认是英文，设置了 `LOG_LANGUAGE=zh-CN` 才是中文；英文页面显示英文原文，中文页面显示中文原文。'],
      ],
      faq: [
        [
          ['"A drive is visible but the service user cannot use it ..." (with `error=Permission denied (os error 13)`)', '“看得到硬盘但服务用户无法使用 ……”（附带 `error=Permission denied (os error 13)`）'],
          ['Cause: the drive is mounted where `cloudhome` cannot go, almost always the desktop’s automount under `/media/<user>/`. The `path=` in the line tells you where. Fix: mount it at `/media/cloud_home` with the guided setup (or the manual steps) in [Prepare the external drive](here:drive). Cloud Home notices the new mount within seconds; no restart is needed.', '原因：硬盘挂在 `cloudhome` 进不去的地方，几乎都是桌面自动挂载到了 `/media/<用户名>/` 下。那一行里的 `path=` 会告诉你具体位置。解决：用[准备外接硬盘](here:drive)里的引导式设置（或手动步骤）把它挂载到 `/media/cloud_home`。Cloud Home 几秒内就会发现新的挂载，不用重启。'],
          [{ copy: [{ text: `curl -fsSL ${RELEASES}/setup-drive.sh | sudo bash` }] }],
        ],
        [
          ['"No usable external drive yet: waiting for one ..." and the web page says that the drive is not connected (the API answers `503 DRIVE_UNAVAILABLE`)', '“还没有可用的外接硬盘：等待中 ……”，网页提示硬盘未连接（API 回答 `503 DRIVE_UNAVAILABLE`）'],
          ['This is by design: an installed Cloud Home never falls back to the system disk. It rescans every 5 seconds, warns every 30 seconds, serves the web page and answers every API request with 503 until a drive it can use appears; then it starts by itself. Cause: no drive is plugged in or mounted, or the drive is unusable (the lines just above this one say why, see the other entries). Check the mount, and mount it if it is missing:', '这是有意的设计：已安装的 Cloud Home 绝不回退到系统盘。它每 5 秒重新扫描，每 30 秒警告一次，在出现可用的硬盘之前，网页照常打开，所有 API 请求都回答 503；硬盘一出现，它会自己启动。原因：没有插硬盘或没有挂载，或者硬盘不可用（这一行上面几行会说明原因，见其他条目）。检查挂载，没挂就挂上：'],
          [{ copy: [{ text: 'findmnt /media/cloud_home || sudo mount /media/cloud_home' }] }],
        ],
        [
          ['"No external drive detected, falling back to ./dev_drive (development only)" or "... using DEV_DRIVE_PATH"', '“未侦测到外接硬盘，使用 ./dev_drive 兜底（仅供开发）”或“…… 使用 DEV_DRIVE_PATH”'],
          ['Cause: an older installed version started without a usable drive and ran on the system disk, in `/opt/cloud_home/dev_drive`. Current versions never do this on an installed box; they wait instead. Fix: prepare the drive ([Prepare the external drive](here:drive)), then move what was stored meanwhile ([Moving data off the system disk](here:migrate)).', '原因：较旧的已安装版本在没有可用硬盘时照样启动，把数据存到了系统盘的 `/opt/cloud_home/dev_drive` 里。当前版本在已安装的设备上不会这样，而是等待。解决：先准备好硬盘（[准备外接硬盘](here:drive)），再把期间存下的数据搬过去（[把数据从系统盘搬到硬盘上](here:migrate)）。'],
        ],
        [
          ['My NTFS drive shows up as `fuseblk` or `ntfs3` in `mount`', '我的 NTFS 硬盘在 `mount` 里显示为 `fuseblk` 或 `ntfs3`'],
          ['Both are NTFS: `ntfs3` is the kernel driver, `fuseblk` is how the older user-space driver (`ntfs-3g`) reports itself, and desktops often use it. Cloud Home accepts `ntfs3`, and accepts `fuseblk` only after it has checked that the device really holds NTFS or exFAT (it never accepts other FUSE mounts such as sshfs). That is not the usual problem, though: a desktop mount is still unreadable for `cloudhome` whatever the driver. Use the guided setup, which mounts it with `ntfs3`. If `mount` then says it does not know the filesystem type `ntfs3`, your kernel is older than 5.15: update the system (`sudo apt update && sudo apt full-upgrade`) or use a drive with another filesystem.', '两者都是 NTFS：`ntfs3` 是内核驱动，`fuseblk` 是较旧的用户态驱动（`ntfs-3g`）的自报名称，桌面系统常用它。Cloud Home 接受 `ntfs3`；对 `fuseblk`，只有在确认设备上确实是 NTFS 或 exFAT 之后才接受（其他 FUSE 挂载，如 sshfs，一律不接受）。不过这通常不是问题所在：无论哪种驱动，桌面的挂载对 `cloudhome` 来说照样读不了。请用引导式设置，它用 `ntfs3` 挂载。如果 `mount` 随后提示不认识文件系统类型 `ntfs3`，说明你的内核低于 5.15：更新系统（`sudo apt update && sudo apt full-upgrade`），或者换一块别的文件系统的硬盘。'],
        ],
        [
          ['The drive is mounted read-only (the error line ends in `Read-only file system (os error 30)`)', '硬盘被挂成了只读（错误那一行结尾是 `Read-only file system (os error 30)`）'],
          ['Cause: the filesystem is marked dirty, usually from unplugging the drive without ejecting it or from Windows fast startup, and Linux then mounts it read-only to protect it. Check with the first command (`ro` among the options means read-only), and look at the kernel messages with the second. Fix: back up what is on the drive, plug it into a Windows or Mac computer, let it repair the drive and eject it safely (on Windows also turn off Fast Startup); or on Linux unmount it and run the filesystem’s check (`fsck.exfat`, `ntfsfix`, `fsck.ext4`). Then mount it again with `sudo umount /media/cloud_home && sudo mount /media/cloud_home`.', '原因：文件系统被标记为“脏”，通常是没有安全弹出就拔掉了硬盘，或者是 Windows 的快速启动造成的，Linux 为保护数据就把它挂成了只读。用第一条命令检查（选项里有 `ro` 就是只读），用第二条看内核消息。解决：先备份硬盘上的内容，把硬盘接到 Windows 或 Mac 电脑上让它修复并安全弹出（在 Windows 上还要关闭“快速启动”）；或者在 Linux 上卸载后运行文件系统自带的检查（`fsck.exfat`、`ntfsfix`、`fsck.ext4`）。然后用 `sudo umount /media/cloud_home && sudo mount /media/cloud_home` 重新挂载。'],
          [{ copy: [{ text: 'findmnt -o TARGET,OPTIONS /media/cloud_home' }, { text: 'sudo dmesg | tail -n 30' }] }],
        ],
        [
          ['The service did not start after a reboot ("Dependency failed" in `systemctl status cloud_home`)', '重启后服务没有启动（`systemctl status cloud_home` 里有 “Dependency failed”）'],
          ['Cause: the drive setting makes the service wait for the mount `/media/cloud_home`, and the mount failed (drive not plugged in, or slow to wake up). The `nofail` option keeps the rest of the system booting, and the service is not retried by itself. Fix: plug the drive in, mount it and start the service. Without that setting (`drive.conf`, see the manual steps) an older version could start before the drive and run on the system disk, so check that `systemctl cat cloud_home` lists it.', '原因：硬盘设置让服务等待挂载点 `/media/cloud_home`，而这个挂载失败了（没插硬盘，或者硬盘唤醒太慢）。`nofail` 选项让系统其余部分照常启动，服务不会自己重试。解决：插好硬盘，挂载，再启动服务。没有这条设置（`drive.conf`，见手动步骤），较旧的版本可能在硬盘之前启动并运行在系统盘上，所以请确认 `systemctl cat cloud_home` 的输出里有它。'],
          [{ copy: [{ text: 'sudo mount /media/cloud_home && sudo systemctl start cloud_home' }, { text: 'systemctl cat cloud_home | grep -n RequiresMountsFor' }] }],
        ],
        [
          ['"UUID=...: command not found", or `mount` says "can’t find /media/cloud_home in /etc/fstab"', '“UUID=...: command not found”，或者 `mount` 提示 “can’t find /media/cloud_home in /etc/fstab”'],
          ['Cause: the fstab line was typed into the shell instead of being added to the file. Fix: use the `echo ... | sudo tee -a /etc/fstab` commands from the manual steps, then look at the file’s last lines.', '原因：fstab 那一行被直接敲进了终端，而不是追加进文件。解决：使用手动步骤里的 `echo ... | sudo tee -a /etc/fstab` 命令，然后看一下文件最后几行。'],
          [{ copy: [{ text: 'tail -n 5 /etc/fstab' }] }],
        ],
        [
          ['Other devices cannot open Cloud Home, but the box itself can', '其他设备打不开 Cloud Home，设备本机却可以'],
          ['Cause: `SERVER_HOST` is `127.0.0.1` (you installed with `--local-only`, or the `.env` was there before the installer ran). Fix: set it to `0.0.0.0` and restart, as in [Settings you will likely change](here:env). Also check that the address is the box’s (`hostname -I`, on a Mac `ipconfig getifaddr en0`) and that no firewall blocks port 8080.', '原因：`SERVER_HOST` 是 `127.0.0.1`（安装时用了 `--local-only`，或者安装前 `.env` 就已经存在）。解决：按[常改的设置](here:env)把它改成 `0.0.0.0` 并重启。还要确认地址确实是设备的（`hostname -I`，Mac 上用 `ipconfig getifaddr en0`），并且没有防火墙挡住 8080 端口。'],
        ],
        [
          ['My new account is stuck in “waiting for approval” (pending), and I cannot approve it', '我的新账号一直“等待批准”（pending），而且我无法批准它'],
          ['Cause: the box is in approval mode (it switches itself there as soon as the first account exists, or you set it with the New Accounts switch on the Administration page), so every later account waits for you. The first account of a fresh box is never pending. Approving needs `ADMIN_PASSWORD` plus a caller on the box or a private network, or a paired chat. Fix: from a device at home, open the Administration page and approve the account there; behind a reverse proxy without such a path, open an SSH tunnel as in [Reach the administrator page](here:proxy-admin) and use `http://127.0.0.1:8080`. To let people in without approving each one, set New Accounts to Open for a while. The steps are in [First run and account approval](wiki:First-run-and-account-approval).', '原因：设备处于需批准模式（第一个账号建好后它会自己切换过去，或者你在管理页面用“新账户”开关设置的），所以之后的每个账号都要等你批准。全新设备的第一个账号不会处于 pending。批准需要 `ADMIN_PASSWORD` 加上来自设备本机或内网的调用，或者已配对的聊天。解决：在家里的设备上打开管理页面，在那里批准该账号；在反向代理后面又没有这样的路径时，按[访问管理页面](here:proxy-admin)建立 SSH 隧道，打开 `http://127.0.0.1:8080`。想让大家不用逐个批准就进来，可以暂时把“新账户”设为开放。步骤见 [First run and account approval](wiki:First-run-and-account-approval)。'],
        ],
        [
          ['`http://<hostname>.local:<port>` does not open, but `http://<lan-ip>:<port>` does', '`http://<hostname>.local:<port>` 打不开，`http://<lan-ip>:<port>` 却可以'],
          ['Cause: the box does not answer `.local` names (no `avahi-daemon` running), or the device you are on does not look up `.local` names (some Windows and Android setups). Fix: use the `http://<lan-ip>:<port>` address, or on the box run `sudo apt install -y avahi-daemon && sudo systemctl enable --now avahi-daemon`.', '原因：设备不回应 `.local` 名字（没有运行 `avahi-daemon`），或者你用的设备不解析 `.local` 名字（部分 Windows 和 Android）。解决：改用 `http://<lan-ip>:<port>` 这个地址，或者在设备上运行 `sudo apt install -y avahi-daemon && sudo systemctl enable --now avahi-daemon`。'],
        ],
        [['The installer says minisign is missing', '安装脚本提示缺少 minisign'], ['Install it (`sudo apt install -y minisign`, or `brew install minisign` on a Mac) and run the command again. The installer will not continue without the signature check.', '先安装它（`sudo apt install -y minisign`，Mac 上用 `brew install minisign`），再运行一遍命令。没有签名校验，安装脚本不会继续。']],
        [['The installer says the signature check failed', '安装脚本提示签名校验失败'], ['Do not go on. The download is incomplete or has been changed on the way. Run the command again on a different network; if it fails again, ask for help and do not install by hand.', '不要继续。下载不完整，或在途中被改动过。换一个网络再运行一次；仍然失败就求助，不要手动安装。']],
        [['The installer says Cloud Home is already installed', '安装脚本提示 Cloud Home 已经安装'], ['This is on purpose: the installer never overwrites an install. Use the online update, or the beta switch under [Already installed?](here:existing).', '这是有意为之：安装脚本绝不覆盖已有安装。请用在线更新，或者[已经装过了？](here:existing)下面的测试版切换办法。']],
      ],
    },
    {
      id: 'migrate',
      title: ['Moving data off the system disk', '把数据从系统盘搬到硬盘上'],
      blocks: [
        ['Only for a box that stored data in `/opt/cloud_home/dev_drive` because it had no usable drive (the log line "falling back to ./dev_drive" in [Troubleshooting](here:troubleshooting)), typically test data from an older install. If you set `DEV_DRIVE_PATH` in `.env`, take that folder instead. Everything is in one folder, `cloud_home_data`, holding the database (`cloud_home.db`), the files (`users/`) and `.cloud_home_marker`. The steps copy it, they do not move it, so the original stays as your backup until you delete it yourself. Prepare the drive first ([Prepare the external drive](here:drive)) and check it is mounted at `/media/cloud_home`.', '只适用于因为没有可用硬盘而把数据存在了 `/opt/cloud_home/dev_drive` 里的设备（日志里有“falling back to ./dev_drive”，见[排错](here:troubleshooting)），通常是较旧版本安装时留下的测试数据。如果你在 `.env` 里设置过 `DEV_DRIVE_PATH`，就改用那个文件夹。所有数据都在一个文件夹 `cloud_home_data` 里：数据库（`cloud_home.db`）、文件（`users/`）和 `.cloud_home_marker`。下面的步骤是复制，不是移动，原件会一直保留作备份，直到你自己删除。先准备好硬盘（[准备外接硬盘](here:drive)），并确认它挂载在 `/media/cloud_home`。'],
      ],
      steps: [
        {
          title: ['Stop Cloud Home and look at both sides', '停止 Cloud Home，查看两边'],
          body: [
            ['Stop the service so nothing is written during the copy. Then list the old data and the drive.', '先停服务，复制期间就不会有新的写入。然后列出旧数据和硬盘上的内容。'],
            { copy: [{ text: 'sudo systemctl stop cloud_home' }, { text: 'sudo ls -la /opt/cloud_home/dev_drive/cloud_home_data' }, { text: 'sudo ls -la /media/cloud_home' }] },
            ['The first listing must show `cloud_home.db` and `users`. If the drive already has a `cloud_home_data` folder that Cloud Home created fresh when it first ran on the drive (a new, empty database), put it aside. If that folder holds real data from an earlier install, stop here: copying over it would mix two sets of data.', '第一个列表里必须有 `cloud_home.db` 和 `users`。如果硬盘上已经有一个 `cloud_home_data` 文件夹，是 Cloud Home 第一次在这块盘上运行时新建的（一个全新的空数据库），先把它挪到一边。如果那个文件夹里是之前安装留下的真实数据，就到此为止：覆盖复制会把两份数据混在一起。'],
            { copy: [{ text: 'sudo -u cloudhome mv /media/cloud_home/cloud_home_data /media/cloud_home/cloud_home_data.fresh' }] },
          ],
        },
        {
          title: ['Copy', '复制'],
          body: [
            ['Run as `cloudhome`, so every new file belongs to the service user on any filesystem. It needs `rsync` (`sudo apt install -y rsync` if the command is missing). It can be interrupted and run again; it continues where it stopped.', '以 `cloudhome` 身份运行，这样不论哪种文件系统，新文件的属主都是服务用户。需要 `rsync`（命令不存在就 `sudo apt install -y rsync`）。中途可以中断，再运行一次会接着做。'],
            { copy: [{ text: 'sudo -u cloudhome rsync -rt --info=progress2 /opt/cloud_home/dev_drive/cloud_home_data/ /media/cloud_home/cloud_home_data/' }] },
          ],
        },
        {
          title: ['Check, then start', '检查，然后启动'],
          body: [
            ['The two numbers (how many files) and the two sizes must match.', '两个数字（文件个数）和两个大小必须一致。'],
            { copy: [{ text: "sudo -u cloudhome sh -c 'find /opt/cloud_home/dev_drive/cloud_home_data -type f | wc -l; find /media/cloud_home/cloud_home_data -type f | wc -l'" }, { text: 'sudo du -sh /opt/cloud_home/dev_drive/cloud_home_data /media/cloud_home/cloud_home_data' }] },
            ['Start the service, check that the log says `Using data drive mount=/media/cloud_home`, then sign in and open a few files.', '启动服务，确认日志里是 `Using data drive mount=/media/cloud_home`，然后登录，打开几个文件。'],
            { copy: [{ text: 'sudo systemctl start cloud_home' }, { text: 'sudo journalctl -u cloud_home -n 20 --no-pager' }] },
            ['Keep `/opt/cloud_home/dev_drive` until you are sure everything is there and you have another copy of what matters. It only takes space on the system disk; deleting it is permanent.', '在确定一切都在、并且重要的东西另有一份备份之前，保留 `/opt/cloud_home/dev_drive`。它只是占用系统盘的空间；删除是不可恢复的。'],
          ],
        },
      ],
    },
    {
      id: 'macos',
      title: ['macOS and external drives', 'macOS 与外接硬盘'],
      blocks: [
        ['A Mac needs no drive setup script: the service runs as the user who ran the installer, and macOS mounts external drives under `/Volumes/<name>`, readable by that user.', 'Mac 不需要硬盘设置脚本：服务以运行安装脚本的用户身份运行，而 macOS 把外接硬盘挂在 `/Volumes/<名称>` 下，该用户可读写。'],
        ['What can still block it is macOS privacy protection (TCC). A background service has no window, so macOS cannot ask for permission, and the log shows "Operation not permitted" when reading the drive. The expected fix: open System Settings, Privacy & Security, Full Disk Access, add `/opt/cloud_home/current/cloud_home` (click `+`, then press Cmd+Shift+G to type the path), and restart the service. After an online update the grant may have to be repeated.', '仍可能挡住它的是 macOS 的隐私保护（TCC）。后台服务没有窗口，macOS 没法向它询问授权，读取硬盘时日志里会出现 “Operation not permitted”。预期的解决办法：打开“系统设置”，进入“隐私与安全性”，选“完全磁盘访问权限”，把 `/opt/cloud_home/current/cloud_home` 加进去（点 `+`，再按 Cmd+Shift+G 输入路径），然后重启服务。在线更新之后，可能需要再授权一次。'],
        { copy: [{ text: 'sudo launchctl kickstart -k system/com.cloudhome.server' }] },
        ['Not verified: this comes from research, not from a Mac with an external drive attached. If your Mac behaves differently, treat what you see as right and tell us.', '尚未验证：这是调研得出的结论，还没有在接着外接硬盘的 Mac 上实测过。如果你的 Mac 表现不同，请以你看到的为准，并告诉我们。'],
      ],
    },
    {
      id: 'existing',
      title: ['Already installed?', '已经装过了？'],
      blocks: [
        ['The installer does not overwrite an existing install. To get a newer version, use the online update in the app (see [Updates and rollback](wiki:Updates-and-rollback)), not a second install.', '安装脚本不会覆盖已有的安装。要升级到新版本，请使用应用里的在线更新（见 [Updates and rollback](wiki:Updates-and-rollback)），不要再装一遍。'],
        ...renameChatKeys('both'),
        ['Do not unpack the release tarball by hand. The updater needs the `/opt/cloud_home/current` layout that only the installer creates.', '不要手动解压发布的压缩包。更新程序需要 `/opt/cloud_home/current` 这种目录结构，只有安装脚本才会创建它。'],
      ],
      steps: [
        {
          title: ['Switch an existing box to beta', '把已有设备切换到测试版'],
          body: [
            ['Set the channel in the box’s settings file and restart the service. Later updates follow the beta channel.', '在设备的设置文件里设置通道，然后重启服务。之后的更新会走测试版通道。'],
            { copy: [{ text: setKey('UPDATE_CHANNEL', 'beta') }, { text: 'sudo systemctl restart cloud_home' }] },
          ],
        },
        {
          title: ['Recommended beta test path', '推荐的测试版试用路径'],
          body: [['If you already use Cloud Home: install the stable release, switch it to beta as above, and let the online update bring in the beta build. That is the same path your family’s box will take, so it tests the update as well.', '如果你已经在用 Cloud Home：先装稳定版，按上面的办法切换到测试版，再让在线更新装上测试版。这和家人的设备将走的路径一样，所以连更新本身也一并测到了。']],
        },
      ],
    },
    {
      id: 'uninstall',
      title: ['Uninstall', '卸载'],
      blocks: [
        ['Uninstalling removes Cloud Home from the box. By default it never touches your files: `cloud_home_data` on the external drive (files, database, trash) stays where it is.', '卸载会把 Cloud Home 从设备上移除。默认不会动你的文件：外接硬盘上的 `cloud_home_data`（文件、数据库、回收站）原样保留。'],
      ],
      steps: [
        {
          id: 'uninstall-script',
          title: ['With the installer (recommended)', '用安装脚本卸载（推荐）'],
          body: [
            ['Run the installer you used, with `--uninstall`:', '运行当初安装用的脚本，加上 `--uninstall`：'],
            {
              copy: [
                { label: ['Linux', 'Linux'], text: `curl -fsSL ${RELEASES}/install.sh | sudo bash -s -- --uninstall` },
                { label: ['macOS', 'macOS'], text: `curl -fsSL ${RELEASES}/install-macos.sh | sudo bash -s -- --uninstall` },
              ],
            },
            ['If you already have the script (or cloned the repository), run `sudo bash install.sh --uninstall` instead.', '如果你手上已经有脚本（或克隆了仓库），改用 `sudo bash install.sh --uninstall`。'],
            ['What it removes:', '它会删除：'],
            {
              list: [
                ['The service: stopped and disabled; on Linux its unit and the drop-in folder `/etc/systemd/system/cloud_home.service.d`, on macOS the launchd service and its plist.', '服务：停止并禁用；Linux 上还有它的 unit 和 drop-in 目录 `/etc/systemd/system/cloud_home.service.d`，macOS 上是 launchd 服务和它的 plist。'],
                ['`/opt/cloud_home` with everything in it: `versions/`, `update/`, `logs/` and `.env`.', '`/opt/cloud_home` 及其中全部内容：`versions/`、`update/`、`logs/` 和 `.env`。'],
                ['On Linux, the line in `/etc/fstab` marked `# cloud_home` (written by the drive setup) and its mount point folder.', 'Linux 上，`/etc/fstab` 里标有 `# cloud_home` 的那一行（由硬盘设置写入）以及它的挂载点目录。'],
                ['On Linux, the user and the group `cloudhome`.', 'Linux 上，用户和用户组 `cloudhome`。'],
              ],
            },
            ['What it keeps: `cloud_home_data` on the external drive. A copy of your `.env` is saved before it is deleted, and the script prints where.', '它会保留：外接硬盘上的 `cloud_home_data`。删除 `.env` 之前会先存一份副本，脚本会打印副本的位置。'],
          ],
        },
        {
          id: 'uninstall-purge',
          title: ['Also delete your data (--purge-data)', '连数据一起删除（--purge-data）'],
          body: [
            ['Add `--purge-data` to delete `cloud_home_data` from the drive as well:', '加上 `--purge-data`，会连硬盘上的 `cloud_home_data` 一起删除：'],
            { copy: [{ text: 'sudo bash install.sh --uninstall --purge-data' }] },
            ['It asks you to type the drive label or `DELETE` before it deletes anything, and it refuses to run without a terminal to ask in, so a pipe or a script cannot trigger it by accident. This cannot be undone: the files, the database and the trash are gone for good.', '删除之前它会要求你输入硬盘的卷标或 `DELETE`；没有可以交互的终端时它会直接拒绝，所以管道或脚本不会误触发。这无法撤销：文件、数据库和回收站都会永久消失。'],
          ],
        },
        {
          id: 'uninstall-reinstall',
          title: ['Reinstall and keep your data', '重新安装并保留数据'],
          body: [
            ['Uninstall without `--purge-data` and leave the drive plugged in. Then run the installer again and the drive setup (see [Prepare the external drive](here:drive)). The new install finds the existing `cloud_home_data` and picks up your accounts, files and trash. Copy back what you need from the saved `.env`.', '不加 `--purge-data` 卸载，硬盘保持插着。然后重新运行安装脚本和硬盘设置（见[准备外接硬盘](here:drive)）。新安装会找到已有的 `cloud_home_data`，接上你的账号、文件和回收站。需要的设置可以从保存的 `.env` 副本里抄回来。'],
          ],
        },
        {
          id: 'uninstall-move',
          title: ['Move the drive to another box', '把硬盘换到另一台设备'],
          body: [
            ['Uninstall as above (or stop the service), unmount the drive cleanly so nothing is half-written, unplug it, plug it into the other box and install Cloud Home there, with the drive setup. The data comes with the drive. On macOS, eject the drive in Finder instead of running `umount`.', '按上文卸载（或先停止服务），干净地卸载硬盘，确保没有写到一半的数据，拔下来插到另一台设备上，在那里安装 Cloud Home 并做硬盘设置。数据随硬盘一起带走。macOS 上请在访达里推出硬盘，而不是运行 `umount`。'],
            { copy: [{ text: 'sudo umount /media/cloud_home' }] },
          ],
        },
        {
          id: 'uninstall-manual',
          title: ['By hand, without the script', '不用脚本，手动卸载'],
          body: [
            ['Every command here can be pasted as it is; none needs an editor. On Linux, in this order. First the service:', '这里每条命令都可以直接粘贴，都不需要编辑器。Linux 按这个顺序。先处理服务：'],
            {
              copy: [
                { text: 'sudo systemctl disable --now cloud_home' },
                { text: 'sudo rm -f /etc/systemd/system/cloud_home.service' },
                { text: 'sudo rm -rf /etc/systemd/system/cloud_home.service.d' },
                { text: 'sudo systemctl daemon-reload' },
              ],
            },
            ['If you want your files gone for good, delete `cloud_home_data` now, while the drive is still mounted. Check the path twice: there is no undo. Skip this to keep your data.', '如果想把文件永久删除，趁硬盘还挂着，现在删除 `cloud_home_data`。请反复核对路径：删除无法撤销。想保留数据就跳过这一条。'],
            { copy: [{ label: ['Optional, cannot be undone', '可选，无法撤销'], text: 'sudo rm -rf /media/cloud_home/cloud_home_data' }] },
            ['Then the drive’s line in `/etc/fstab` (back it up first), the check, and the mount point. The drive setup mounts at `/media/cloud_home` unless you chose another folder with `--mount-point`; use that folder instead if you did. `rmdir` only removes an empty folder, so it cannot delete your files.', '然后是 `/etc/fstab` 里硬盘那一行（先备份）、检查，以及挂载点。硬盘设置默认挂在 `/media/cloud_home`，除非你用 `--mount-point` 选了别的目录；选了的话请改用那个目录。`rmdir` 只会删除空目录，所以不会删掉你的文件。'],
            {
              copy: [
                { text: 'sudo cp -p /etc/fstab /etc/fstab.cloud_home.bak.manual' },
                { text: "sudo sed -i '/# cloud_home$/d' /etc/fstab" },
                { text: 'sudo findmnt --verify' },
                { text: 'sudo umount /media/cloud_home' },
                { text: 'sudo rmdir /media/cloud_home' },
              ],
            },
            ['Last, the service user and group and the program folder:', '最后是服务用户、用户组和程序目录：'],
            { copy: [{ text: 'sudo userdel cloudhome' }, { text: 'sudo groupdel cloudhome' }, { text: 'sudo rm -rf /opt/cloud_home' }] },
            ['On macOS: stop the service, remove its plist, then the program folder. Your files stay on the drive under `/Volumes`.', 'macOS：停止服务，删除它的 plist，再删除程序目录。你的文件仍留在 `/Volumes` 下的硬盘上。'],
            {
              copy: [
                { text: 'sudo launchctl bootout system/com.cloudhome.server' },
                { text: 'sudo rm -f /Library/LaunchDaemons/com.cloudhome.server.plist' },
                { text: 'sudo rm -rf /opt/cloud_home' },
              ],
            },
          ],
        },
        {
          id: 'uninstall-devdrive',
          title: ['Test data in dev_drive', 'dev_drive 里的测试数据'],
          body: [
            ['If you ran Cloud Home without an external drive, it may have kept test files in `/opt/cloud_home/dev_drive`. That folder is removed together with `/opt/cloud_home`, so copy out what you want to keep before you uninstall.', '如果你没有接外接硬盘就运行过 Cloud Home，测试文件可能放在 `/opt/cloud_home/dev_drive` 里。这个文件夹会随 `/opt/cloud_home` 一起删除，所以卸载之前请先把想留的内容拷出来。'],
          ],
        },
      ],
    },
    {
      id: 'next',
      title: ['After the install', '装好之后'],
      blocks: [
        ['Set up [Telegram](setup:telegram) first so you can approve new accounts from your phone, then [Firebase](setup:firebase) for Google sign-in. Every one of them ends with [Settings files and how to load them](setup:env-files).', '先设置 [Telegram](setup:telegram)，这样就能在手机上批准新账号，再设置 [Firebase](setup:firebase) 以启用 Google 登录。每一项最后都落到[设置文件与加载方法](setup:env-files)。'],
        ['The full install page, including building from source: [Installation](wiki:Installation).', '完整的安装页面（包括从源码构建）：[Installation](wiki:Installation)。'],
      ],
    },
  ],
};
