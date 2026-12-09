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
  ],
};
