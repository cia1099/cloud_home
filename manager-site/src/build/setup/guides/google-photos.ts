import type { Guide } from '../types.ts';

export const GOOGLE_PHOTOS: Guide = {
  slug: 'google-photos',
  wiki: 'Setup-Move-from-Google-Photos',
  title: ['Moving from Google Photos', '从 Google 相册搬过来'],
  lede: [
    'Export your library with Google Takeout, unzip it and drop the folders onto Photos. Dates, places, albums and favorites come along.',
    '用 Google Takeout 导出照片，解压后把文件夹拖到“照片”页面。日期、地点、相簿和个人收藏都会带过来。',
  ],
  blurb: ['Takeout, unzip, drop onto Photos; continue after a stop.', '导出、解压、拖到“照片”，停了可以接着传。'],
  availability: 'partial',
  status: {
    title: ['Needs version 0.7.0 or newer. Not tried with a real export', '需要 0.7.0 或更新的版本。尚未用真实的导出数据试过'],
    text: [
      'The import needs version 0.7.0 or newer; 0.6.0 does not have it, so update the box before you start. It was built from published descriptions of Takeout and tested with made-up data only, not with a real export from Google. Check the summary, and keep your export and your photos at Google until you have looked through the result.',
      '导入功能需要 0.7.0 或更新的版本；0.6.0 没有这项功能，开始之前请先更新设备。它是按公开的 Takeout 说明编写的，只用虚构数据测试过，还没有用过 Google 真实导出的内容。请核对摘要；在看过结果之前，保留导出文件和 Google 上的照片。',
    ],
  },
  approvedBy: ['R-121'],
  sections: [
    {
      id: 'export',
      title: ['1. Export with Google Takeout', '1. 用 Google Takeout 导出'],
      steps: [
        {
          title: ['Ask for Google Photos only', '只选 Google 相册'],
          body: [['On [takeout.google.com](https://takeout.google.com), deselect everything, select **Google Photos** and create the export. Google says when it is ready, which can take hours or days.', '打开 [takeout.google.com](https://takeout.google.com)，取消全选，只勾选 **Google 相册**，然后创建导出。准备好后 Google 会通知你，可能要几小时甚至几天。']],
        },
        {
          title: ['Download and unzip every file', '下载并解压每一个文件'],
          body: [['Download **all** parts to one computer and unzip **each** of them. A photo and its data can be in different parts, so none may be missing. You get folders such as `Takeout`, `Takeout 2` and so on.', '把**所有**分卷下载到同一台电脑上，**逐个**解压。照片和它的数据可能在不同的分卷里，一个都不能少。解压后会得到 `Takeout`、`Takeout 2` 之类的文件夹。']],
        },
      ],
    },
    {
      id: 'import',
      title: ['2. Import', '2. 导入'],
      steps: [
        {
          title: ['Drop all the folders onto Photos together', '把所有文件夹一起拖到“照片”'],
          body: [
            ['Open Cloud Home in a browser on that computer, go to **Photos** and drag all the Takeout folders onto the page at once. Dropped onto **Files**, they are ordinary folders. Without dragging: **Settings**, **Photos**, **Choose Folder…** takes one folder that holds them all.', '在这台电脑的浏览器里打开 Cloud Home，进入“**照片**”，把所有 Takeout 文件夹一次拖到页面上。拖到“**文件**”页面的话，它们只是普通文件夹。不想拖动时：“**设置**”里的“**照片**”下点“**选择文件夹…**”，选一个装着它们的文件夹。'],
          ],
        },
        {
          title: ['Read the start sheet, then Import', '看过开始面板，再点“导入”'],
          body: [['It counts photos, videos, albums, favorites and what is already in Cloud Home, and warns when parts of the export seem to be missing. Nothing is sent before you press **Import**.', '它会列出照片、视频、相簿、个人收藏的数量以及 Cloud Home 中已有的项目，导出内容似乎不完整时会提醒。按下“**导入**”之前不会上传任何东西。']],
        },
        {
          title: ['Keep the tab open', '保持标签页打开'],
          body: [['A large library takes hours. Keep the tab open and the computer awake. If the network, the drive or the box goes away, the import waits and goes on by itself. Albums and favorites are added at the end.', '照片多时要几个小时。请保持标签页打开，并让电脑保持唤醒。网络、硬盘或设备暂时断开时，导入会等待，恢复后自己继续。相簿和个人收藏在最后添加。']],
        },
        {
          title: ['Stopped? Drop the same folders again', '停了？把同样的文件夹再拖一次'],
          body: [['After a closed tab, a restart or **Stop Import**, add the same folders again. What is already there is not sent, and albums and favorites are completed. Nothing is added twice.', '关了标签页、电脑重启或点了“**停止导入**”之后，再添加同样的文件夹。已经存在的不会再传，相簿和个人收藏会补齐，不会重复添加。']],
        },
        {
          title: ['Check the summary, then delete', '核对摘要之后再删'],
          body: [['**Show Summary** lists what was imported, what failed, which photos came without Google’s data and which files were left out. Keep the Takeout folders until you have checked.', '“**显示摘要**”列出导入了什么、哪些失败、哪些照片没有 Google 数据、哪些文件被跳过。核对无误之前，保留 Takeout 文件夹。']],
        },
      ],
    },
    {
      id: 'know',
      title: ['What to know', '需要知道的几点'],
      blocks: [
        {
          list: [
            ['Photos go into `Photos/`, and into year and month folders when that setting is on, by the date from Google’s data. The time is shown as the clock of the computer you import from.', '照片进入 `Photos/`；开启了按年月整理时，按 Google 数据里的日期放进对应文件夹。时间按执行导入的那台电脑的时区显示。'],
            ['Videos are stored next to the photos. They show in Drive, not in Photos, and are not put into albums.', '视频与照片放在一起，在云盘中显示，不在“照片”中显示，也不会放进相簿。'],
            ['Edited copies are imported next to the originals, and archived photos like all others. Photos in Google’s Trash are left out. Descriptions are not imported.', '编辑过的副本会和原图一起导入，已归档的照片照常导入。Google 回收站里的照片不导入。说明文字不会导入。'],
            ['A photo without Google’s data keeps its own date, even if you import again later. The motion part of a live photo usually has none; it takes the date of its photo.', '没有 Google 数据的照片保留自己的日期，以后再导入也不会改变。实况照片的视频部分通常没有数据，会使用照片的日期。'],
            ['“Already there” means the same name and size anywhere below `Photos/`. Photos elsewhere in Drive are not compared.', '“已存在”指 `Photos/` 下任意位置有同名且同大小的文件。云盘其他地方的照片不参与比较。'],
            ['A photo you removed from an imported album comes back into it when the import runs again.', '从导入的相簿里移出的照片，再次导入时会被放回去。'],
            ['An album that already exists under the same name gets the photos; no second album is made.', '已经有同名相簿时，照片会加进去，不会另建一个。'],
          ],
        },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['It asks you to unzip first', '提示要先解压'], ['You dropped the zip files themselves. Unzip each of them and drop the folders.', '你拖进来的是 zip 文件本身。请逐个解压，再拖入文件夹。']],
        [['It says there is no Google data', '提示没有 Google 数据'], ['The data files are missing from what you dropped. Unzip every part and drop all the folders together; do not import first and fix later, the dates would not change.', '拖入的内容里缺少数据文件。请解压所有分卷并一起拖入；不要先导入以后再补，日期不会再改。']],
        [['Some items failed', '有些项目失败了'], ['The summary lists them with the reason. **Retry Failed** tries just those.', '摘要会列出它们和原因。“**重试失败的项目**”只重传这些。']],
      ],
    },
  ],
};
