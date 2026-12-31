import type { Guide } from '../types.ts';
import { applianceFile } from './common.ts';

export const FFMPEG: Guide = {
  slug: 'ffmpeg',
  wiki: 'Setup-ffmpeg',
  title: ['ffmpeg: video posters and converting videos', 'ffmpeg：视频封面与视频转换'],
  lede: [
    'ffmpeg is an optional separate program. With it, videos get a poster picture and a duration, and a video your browser cannot play (MKV, AVI, some HEVC) can be converted on request. Without it nothing breaks. You can use the ffmpeg already on the computer, or install a full one from Settings with one click.',
    'ffmpeg 是一个可选的独立程序。有了它，视频会有封面图和时长，浏览器放不了的视频（MKV、AVI、部分 HEVC）也可以按需转换。没有它也不会出任何问题。你可以用电脑上已有的 ffmpeg，也可以在“设置”里一键安装完整版。',
  ],
  blurb: ['Optional. Posters for videos and playback of formats browsers cannot play. Works today.', '可选。视频封面，以及播放浏览器放不了的格式。现在就能用。'],
  availability: 'works',
  approvedBy: ['A-007'],
  sections: [
    {
      id: 'before',
      title: ['Before you start', '开始之前'],
      blocks: [
        {
          list: [
            ['Cloud Home only ever starts ffmpeg as a separate program and never links it in. It is not bundled with Cloud Home.', 'Cloud Home 只会把 ffmpeg 当作独立程序来启动，从不链接进自己。它也不随 Cloud Home 一起提供。'],
            ['ffmpeg uses CPU and has its own licence (LGPL or GPL, depending on the build). Converting is off by default.', 'ffmpeg 会占用 CPU，并有自己的许可证（LGPL 或 GPL，取决于构建）。视频转换默认关闭。'],
            ['A system ffmpeg is always preferred. A downloaded one is used only when there is none, or when the system one lacks a decoder or encoder a file needs.', '总是优先用系统里的 ffmpeg。只有在没有它、或它缺少某个文件需要的解码器或编码器时，才会用下载的那一份。'],
          ],
        },
      ],
    },
    {
      id: 'get',
      title: ['Get it', '获取 ffmpeg'],
      steps: [
        {
          title: ['Option A: use the one on the computer', '方式 A：用电脑上已有的'],
          body: [
            ['If ffmpeg is already installed (for example with Homebrew or `apt`), do nothing: the box looks for it in this order: `FFMPEG_PATH`, then your `PATH`, then `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`. To pick one yourself, set the path in `.env` (see [Settings files and how to load them](setup:env-files)):', '如果电脑上已经装了 ffmpeg（比如用 Homebrew 或 `apt`），什么都不用做：设备按这个顺序找它：`FFMPEG_PATH`，然后你的 `PATH`，然后 `/opt/homebrew/bin`、`/usr/local/bin`、`/usr/bin`。想自己指定一个，就在 `.env` 里设置路径（见[设置文件与加载方法](setup:env-files)）：'],
            { code: ['FFMPEG_PATH=<path-to-ffmpeg>'] },
          ],
        },
        {
          title: ['Option B: install a full ffmpeg from Settings', '方式 B：在“设置”里安装完整版'],
          body: [
            ['Many system packages lack some codecs. The owner (the person who knows the admin password, signed in from the home network) can press Install ffmpeg in Settings, Video and Audio. The box downloads a fixed, known build for your computer, checks it against a SHA-256 value that ships with Cloud Home, runs a short self-test (including converting one second of video), and keeps it only if the test passes. It is kept in an `ffmpeg` folder in the box’s install folder, next to `versions` (`/opt/cloud_home/ffmpeg` on an installed box); updates do not remove it.', '很多系统自带的 ffmpeg 缺少一些编解码器。主人（知道管理员口令、从家庭网络登录的人）可以在“设置”的“视频与音频”里点“安装 ffmpeg”。设备会下载为你的电脑固定好的已知构建，用随 Cloud Home 一起发布的 SHA-256 值校验，做一次简短的自检（包括转换一秒钟视频），通过才保留。它放在设备安装文件夹里和 `versions` 并列的 `ffmpeg` 文件夹中（已安装的设备上是 `/opt/cloud_home/ffmpeg`），更新不会把它删掉。'],
            ['A type of computer without a trustworthy build has no Install button. Everyone else sees “ask the owner”.', '没有可信构建的电脑类型没有安装按钮。其他人看到的是“请联系主人”。'],
          ],
        },
      ],
    },
    {
      id: 'put',
      title: ['Turn conversion on (optional)', '开启转换（可选）'],
      blocks: [
        ['Posters and durations need only ffmpeg. Converting videos the browser cannot play also needs the lines below in the box’s settings, then a restart. Nothing is converted until someone presses Convert for playback on a video.', '封面和时长只需要 ffmpeg。转换浏览器放不了的视频还需要在设备的设置里加上下面这几行，然后重启。有人在视频上点“转换后播放”之前，不会转换任何东西。'],
        { code: ['TRANSCODE_ENABLED=true', 'TRANSCODE_MAX_JOBS=1'] },
        ['`TRANSCODE_MAX_JOBS` is how many conversions run at once (default 1). There is nothing secret in any of this.', '`TRANSCODE_MAX_JOBS` 是同时进行的转换数量（默认 1）。这里面没有任何秘密。'],
        ...applianceFile(),
        ['Running from a terminal instead (from source or while developing): put the same lines in the `.env` in the folder you start the box from, or in the real environment, and start the box again. See [Settings files and how to load them](setup:env-files).', '改为在终端里运行（从源码或开发时）：把同样的几行放进你启动设备所在文件夹里的 `.env`，或者放进真实的环境变量，然后重新启动设备。见[设置文件与加载方法](setup:env-files)。'],
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      steps: [
        {
          title: ['Look in Settings, then play a video', '看“设置”，再放一个视频'],
          body: [
            ['Settings, Video and Audio shows which ffmpeg is in use and, in plain words, which formats it can read and write. Then open a folder with a video: it gets a poster and a duration the first time someone looks.', '“设置”里的“视频与音频”会显示正在使用哪个 ffmpeg，并用白话说明它能读写哪些格式。然后打开有视频的文件夹：第一次有人查看时，视频就会有封面和时长。'],
            ['With conversion on, open an MKV or AVI file and press Convert for Playback. The details of what plays are in [Video and audio formats](wiki:Video-and-audio-formats).', '开启转换后，打开一个 MKV 或 AVI 文件，点“转换后播放”。哪些格式能播放的细节见 [Video and audio formats](wiki:Video-and-audio-formats)。'],
          ],
        },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['No Install ffmpeg button', '没有“安装 ffmpeg”按钮'], ['Only the owner sees it, signed in from the home network, and only on computer types that have a trustworthy build. Otherwise install ffmpeg yourself (Option A).', '只有主人从家庭网络登录时才看得到，而且只在有可信构建的电脑类型上才有。否则请自己安装 ffmpeg（方式 A）。']],
        [['The install says it failed its self-test', '安装时提示自检失败'], ['The downloaded file is deleted on purpose. Try again later, or install ffmpeg yourself (Option A).', '下载的文件会被故意删除。稍后再试，或自己安装 ffmpeg（方式 A）。']],
        [['A video cannot be converted', '视频无法转换'], ['The message says why: conversion is off, ffmpeg is missing, ffmpeg lacks a codec this file needs (the owner can install the full ffmpeg), or the queue is full.', '提示里会写明原因：转换未开启、没有 ffmpeg、ffmpeg 缺少这个文件需要的编解码器（主人可以安装完整版），或排队已满。']],
      ],
    },
  ],
};
