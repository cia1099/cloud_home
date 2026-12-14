import type { Guide } from '../types.ts';

export const INSTALL: Guide = {
  slug: 'install',
  wiki: 'Setup-Install-on-a-device',
  title: ['Install on a device', '安装到设备上'],
  lede: [
    'Putting Cloud Home on the small computer at home is described once, in full, in the wiki. This page is the pointer, and tells you where to come back to afterwards.',
    '把 Cloud Home 装到家里的那台小电脑上，完整步骤只在 wiki 里写一份。本页是指路牌，并告诉你装好之后回到哪里。',
  ],
  blurb: ['Where the install steps are, and what to do after. Works today.', '安装步骤在哪里，以及装好之后做什么。现在就能用。'],
  availability: 'works',
  approvedBy: [],
  sections: [
    {
      id: 'before',
      title: ['What you need', '需要什么'],
      blocks: [
        {
          list: [
            ['A small always-on computer at home: Linux (x86-64 or ARM64, systemd) or a Mac with Apple silicon.', '家里一台常开的小电脑：Linux（x86-64 或 ARM64，带 systemd）或 Apple 芯片的 Mac。'],
            ['An external drive you plug into it. Your files and the database live on the drive.', '一块插在它上面的外接硬盘。你的文件和数据库都放在这块硬盘上。'],
            ['Administrator rights for the install.', '安装需要管理员权限。'],
            ['A stable way to reach the box from your other devices: reserve a fixed address for it in your router (or use its `.local` name). An address handed out automatically can change, and then bookmarks and Google or map key restrictions that name it stop working.', '一个能从其他设备稳定访问设备的办法：在路由器里为它保留一个固定地址（或使用它的 `.local` 名称）。自动分配的地址可能会变，一变，书签以及按该地址设置的 Google、地图密钥限制就会失效。'],
          ],
        },
      ],
    },
    {
      id: 'get',
      title: ['Steps', '步骤'],
      steps: [
        {
          title: ['Follow Installation in the wiki', '按 wiki 里的 Installation 操作'],
          body: [['[Installation](wiki:Installation) has the installer for Linux and macOS, what it does, how to reach the box from other devices, and how to build from source.', '[Installation](wiki:Installation) 里有 Linux 和 macOS 的安装脚本、它做了什么、怎样从其他设备访问设备，以及怎样从源码构建。']],
        },
        {
          title: ['Create the first account', '创建第一个账号'],
          body: [['[First run and account approval](wiki:First-run-and-account-approval) shows how to create the first account and let family members in.', '[First run and account approval](wiki:First-run-and-account-approval) 讲怎样创建第一个账号并让家人加入。']],
        },
        {
          title: ['Come back for each integration', '回到这里设置每项集成'],
          body: [
            ['Set up [Telegram](setup:telegram) first so you can approve new accounts from your phone, then [Firebase](setup:firebase) for Google sign-in. Every one of them ends with [Settings files and how to load them](setup:env-files).', '先设置 [Telegram](setup:telegram)，这样就能在手机上批准新账号，再设置 [Firebase](setup:firebase) 以启用 Google 登录。每一项最后都落到[设置文件与加载方法](setup:env-files)。'],
            ['Updates and going back to the previous version: [Updates and rollback](wiki:Updates-and-rollback).', '更新以及回到上一个版本：[Updates and rollback](wiki:Updates-and-rollback)。'],
          ],
        },
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      blocks: [['Open `http://<box-address>:8080/` in a browser. The sign-in page appears. From another device on the home network this works once `SERVER_HOST=0.0.0.0` is set in `/opt/cloud_home/.env` (the default `127.0.0.1` serves only the computer itself); restart the service after changing it.', '用浏览器打开 `http://<设备地址>:8080/`，会出现登录页面。要从家庭网络里的另一台设备打开，需要先在 `/opt/cloud_home/.env` 里设置 `SERVER_HOST=0.0.0.0`（默认的 `127.0.0.1` 只服务这台电脑本身），改完后重启服务。']],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      blocks: [['The wiki’s Installation page covers the usual problems (the pre-release download, the drive not mounted, the box reachable only from itself).', 'wiki 的 Installation 页面讲了常见问题（预发布版本下载失败、硬盘没有挂载、只有本机能访问）。']],
    },
    {
      id: 'uninstall',
      title: ['Uninstall', '卸载'],
      steps: [
        {
          id: 'uninstall-script',
          title: ['With the installer (recommended)', '用安装脚本卸载（推荐）'],
          body: [
            ['One command removes Cloud Home from the box. Linux:', '一条命令就能把 Cloud Home 从设备上移除。Linux：'],
            { code: ['curl -fsSL https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/linux/install.sh | sudo bash -s -- --uninstall'] },
            ['macOS:', 'macOS：'],
            { code: ['curl -fsSL https://raw.githubusercontent.com/cia1099/cloud_home/main/packaging/macos/install.sh | sudo bash -s -- --uninstall'] },
            ['If you already downloaded the script (or cloned the repository), run `sudo bash install.sh --uninstall` instead.', '如果你已经下载了脚本（或克隆了仓库），改用 `sudo bash install.sh --uninstall`。'],
            ['What it removes:', '它会删除：'],
            {
              list: [
                ['The service: stopped, disabled, and on Linux its unit and the drop-in folder `/etc/systemd/system/cloud_home.service.d`; on macOS the launchd service and its plist.', '服务：停止并禁用；Linux 上还会删除它的 unit 和 drop-in 目录 `/etc/systemd/system/cloud_home.service.d`；macOS 上是 launchd 服务和它的 plist。'],
                ['`/opt/cloud_home` with everything in it: `versions/`, `update/`, `logs/` and `.env`.', '`/opt/cloud_home` 及其中全部内容：`versions/`、`update/`、`logs/` 和 `.env`。'],
                ['On Linux, the line in `/etc/fstab` marked `# cloud_home`, and its mount point folder.', 'Linux 上，`/etc/fstab` 里标有 `# cloud_home` 的那一行，以及它的挂载点目录。'],
                ['On Linux, the user and group `cloudhome`.', 'Linux 上，用户和用户组 `cloudhome`。'],
              ],
            },
            ['What it keeps: `cloud_home_data` on the external drive, that is your files, the database and the trash. A copy of your `.env` is saved before it is deleted, and the script prints where.', '它会保留：外接硬盘上的 `cloud_home_data`，也就是你的文件、数据库和回收站。删除 `.env` 之前会先存一份副本，脚本会打印副本的位置。'],
          ],
        },
        {
          id: 'uninstall-purge',
          title: ['Also delete your data (`--purge-data`)', '连数据一起删除（`--purge-data`）'],
          body: [
            ['Add `--purge-data` to also delete `cloud_home_data` from the drive:', '加上 `--purge-data`，会连硬盘上的 `cloud_home_data` 一起删除：'],
            { code: ['sudo bash install.sh --uninstall --purge-data'] },
            ['It asks you to type the drive label or `DELETE` before it deletes anything, and it refuses to run when there is no terminal to ask in (so it cannot be run from a pipe or a script by accident). This cannot be undone: the files, the database and the trash are gone for good.', '删除之前它会要求你输入硬盘的卷标或 `DELETE`；如果没有可以交互的终端，它会直接拒绝执行（所以不会被管道或脚本误触发）。这无法撤销：文件、数据库和回收站都会永久消失。'],
          ],
        },
        {
          id: 'uninstall-reinstall',
          title: ['Reinstall and keep your data', '重新安装并保留数据'],
          body: [
            ['Uninstall without `--purge-data`, leave the drive plugged in, then run the installer again and go through the drive setup as in [Installation](wiki:Installation). The new install finds the existing `cloud_home_data` and picks everything up: accounts, files, trash. Copy back anything you need from the saved `.env`.', '不加 `--purge-data` 卸载，硬盘保持插着，然后重新运行安装脚本，并按 [Installation](wiki:Installation) 完成硬盘设置。新安装会找到已有的 `cloud_home_data` 并接上全部内容：账号、文件、回收站。需要的设置可以从保存的 `.env` 副本里抄回来。'],
          ],
        },
        {
          id: 'uninstall-move',
          title: ['Move the drive to another box', '把硬盘换到另一台设备'],
          body: [
            ['Stop the service (or uninstall as above), unmount the drive cleanly (`sudo umount <mount point>`; on macOS eject it in Finder), unplug it, plug it into the other box, and install Cloud Home there. The data on the drive comes along.', '先停止服务（或按上文卸载），干净地卸载硬盘（`sudo umount <挂载点>`；macOS 上在访达里推出），拔下来插到另一台设备上，在那里安装 Cloud Home。硬盘上的数据会一起带过去。'],
          ],
        },
        {
          id: 'uninstall-manual',
          title: ['By hand, without the script', '不用脚本，手动卸载'],
          body: [
            ['Every command below can be pasted as it is; none needs an editor. Linux, in this order. Stop and remove the service:', '下面每条命令都可以直接粘贴，都不需要编辑器。Linux 按这个顺序。停止并删除服务：'],
            {
              code: [
                'sudo systemctl disable --now cloud_home',
                'sudo rm -f /etc/systemd/system/cloud_home.service',
                'sudo rm -rf /etc/systemd/system/cloud_home.service.d',
                'sudo systemctl daemon-reload',
              ],
            },
            ['Remove the drive’s line from `/etc/fstab` (a backup is made first), check the file, unmount and remove the mount point. Replace `<mount point>` with the folder the drive was mounted on.', '把硬盘那一行从 `/etc/fstab` 里删掉（先做备份），检查文件，卸载，并删除挂载点目录。把 `<挂载点>` 换成硬盘挂载的目录。'],
            {
              code: [
                'sudo cp /etc/fstab /etc/fstab.bak-cloud_home',
                "sudo sed -i '/# cloud_home$/d' /etc/fstab",
                'sudo findmnt --verify',
                'sudo umount <mount point>',
                'sudo rmdir <mount point>',
              ],
            },
            ['Remove the user, the group and the install folder:', '删除用户、用户组和安装目录：'],
            { code: ['sudo userdel cloudhome', 'sudo groupdel cloudhome', 'sudo rm -rf /opt/cloud_home'] },
            ['macOS: stop the service, remove its plist, and delete the install folder.', 'macOS：停止服务，删除它的 plist，再删除安装目录。'],
            {
              code: [
                'sudo launchctl bootout system/com.cloudhome.server',
                'sudo rm -f /Library/LaunchDaemons/com.cloudhome.server.plist',
                'sudo rm -rf /opt/cloud_home',
              ],
            },
            ['Your files are still on the drive in `cloud_home_data`. Only if you want them gone for good, delete the folder. Check the path twice: there is no undo.', '你的文件仍在硬盘的 `cloud_home_data` 里。只有确定要永久删除时，才删这个文件夹。请反复核对路径：删除无法撤销。'],
            { code: ['rm -rf <mount point>/cloud_home_data'] },
          ],
        },
        {
          id: 'uninstall-devdrive',
          title: ['Test data in /opt/cloud_home/dev_drive', '/opt/cloud_home/dev_drive 里的测试数据'],
          body: [
            ['If you ran Cloud Home without an external drive, it stored its files in `/opt/cloud_home/dev_drive`. That folder goes away with `/opt/cloud_home`, so copy out anything you want to keep before you uninstall.', '如果你没有接外接硬盘就运行过 Cloud Home，文件会放在 `/opt/cloud_home/dev_drive`。这个文件夹会随 `/opt/cloud_home` 一起被删除，所以卸载之前请先把想留的内容拷出来。'],
          ],
        },
      ],
    },
  ],
};
