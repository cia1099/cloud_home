import type { Guide } from '../types.ts';

export const DRIVE: Guide = {
  slug: 'google-drive',
  wiki: 'Setup-Move-from-Google-Drive',
  title: ['Moving from Google Drive', '从 Google 云端硬盘搬过来'],
  lede: [
    'Copy your Drive to a computer, then drop the folder onto Cloud Home. If it stops, drop the same folder again: only what is missing is sent.',
    '先把云端硬盘复制到一台电脑上，再把文件夹拖进 Cloud Home。中途停了，就把同一个文件夹再拖一次：只会传缺少的部分。',
  ],
  blurb: ['Copy Drive to a computer, drop the folder, continue after a stop.', '把云端硬盘复制到电脑，拖入文件夹，停了可以接着传。'],
  availability: 'works',
  status: {
    title: ['Part of the next version, not v0.6.0', '下一个版本才有，v0.6.0 还没有'],
    text: [
      'Merging into folders, skipping files that are already there and continuing after a stop arrive with the next version. In v0.6.0, adding the same folder again makes a second copy of everything. Update the box before you start.',
      '合并到已有文件夹、跳过已存在的文件、停止后接着传，都从下一个版本开始提供。在 v0.6.0 里，再次添加同一个文件夹会把所有内容再复制一份。开始之前请先更新设备。',
    ],
  },
  approvedBy: ['R-120'],
  sections: [
    {
      id: 'copy',
      title: ['1. Get a complete copy onto a computer', '1. 在电脑上拿到完整的一份'],
      steps: [
        {
          title: ['Put shared files into My Drive', '把别人分享的文件加进“我的云端硬盘”'],
          body: [['Files under **Shared with me** and on shared drives are not part of My Drive. Add the ones you want to keep to **My Drive** first, or they are not copied.', '“与我共享”里和共享云端硬盘里的文件不属于“我的云端硬盘”。想保留的先加进“**我的云端硬盘**”，否则不会被复制下来。']],
        },
        {
          title: ['Mirror, not Stream', '选“镜像”，不要选“串流”'],
          body: [
            ['Install Google Drive for desktop and, in its settings, choose **Mirror files** for My Drive. The default, **Stream files**, keeps only placeholders on the computer. Wait until it says everything is synced.', '安装 Google 云端硬盘桌面版，在设置里把“我的云端硬盘”设为**镜像文件**。默认的**串流文件**在电脑上只放占位文件。等它显示全部同步完成。'],
          ],
        },
        {
          title: ['Google Docs, Sheets and Slides', 'Google 文档、表格和幻灯片'],
          body: [
            ['These arrive as small `.gdoc`, `.gsheet` and `.gslides` link files with no content in them. They can be left out: delete them from the copy. If you need what is in them, export those types with Google Takeout (it gives `.docx`, `.xlsx` and `.pptx`), unzip every Takeout file and put the documents into the copy.', '它们下载下来只是 `.gdoc`、`.gsheet`、`.gslides` 链接文件，里面没有内容，可以不要：从副本里删掉即可。如果需要其中的内容，就用 Google Takeout 导出这几类（得到 `.docx`、`.xlsx`、`.pptx`），把每个 Takeout 压缩包都解压，再把文档放进副本里。'],
          ],
        },
      ],
    },
    {
      id: 'upload',
      title: ['2. Drop it onto Cloud Home', '2. 拖进 Cloud Home'],
      steps: [
        {
          title: ['Drag the folder onto Files', '把文件夹拖到“文件”页面'],
          body: [
            ['Open Cloud Home in a browser on that computer, go to **Files** and drag the **My Drive** folder from the computer onto the page. (**Upload**, then **Upload Folder**, does the same, but the browser does not report empty folders that way.) Dates are kept.', '在这台电脑的浏览器里打开 Cloud Home，进入“**文件**”，把电脑上的“**我的云端硬盘**”文件夹拖到页面上。（“**上传**”里的“**上传文件夹**”效果相同，但这种方式浏览器不会报告空文件夹。）文件日期会保留。'],
          ],
        },
        {
          title: ['Keep the tab open', '保持标签页打开'],
          body: [['A large Drive takes hours. Keep the tab open and the computer awake. If the network, the drive or the box goes away, the upload waits and goes on by itself.', '内容多时要传几个小时。请保持标签页打开，并让电脑保持唤醒。网络、硬盘或设备暂时断开时，上传会等待，恢复后自己继续。']],
        },
        {
          title: ['Stopped? Add the same folder again', '停了？把同一个文件夹再添加一次'],
          body: [['After a closed tab, a restart or *Cancel*, drag the same folder onto the same place again. Folders are merged, files that are already there are not sent again.', '关了标签页、电脑重启或点了取消之后，把同一个文件夹再拖到同一个位置。文件夹会合并，已经存在的文件不会再传。']],
        },
        {
          title: ['Check, then delete', '核对之后再删'],
          body: [['The panel says how many files were uploaded, already there, failed and too large. Keep the copy on the computer, and your files at Google, until you have checked.', '上传面板会列出已上传、已存在、失败和过大的文件数。核对无误之前，先保留电脑上的副本和 Google 上的文件。']],
        },
      ],
    },
    {
      id: 'know',
      title: ['What to know', '需要知道的几点'],
      blocks: [
        {
          list: [
            ['“Already there” means the same name and the same size. A file you changed without changing its size counts as already there and is not sent.', '“已存在”指名称和大小都相同。内容改过但大小没变的文件会被当作已存在，不会再传。'],
            ['A file with the same name but another size never replaces anything: it is stored under a numbered name, such as `budget(1).xlsx`.', '同名但大小不同的文件不会覆盖任何东西，会以带编号的名称保存，例如 `budget(1).xlsx`。'],
            ['System files the computer writes by itself are left out: `.DS_Store`, `Thumbs.db`, `desktop.ini`, `Icon` and the `.tmp.drivedownload` and `.tmp.driveupload` folders.', '电脑自动生成的系统文件不会上传：`.DS_Store`、`Thumbs.db`、`desktop.ini`、`Icon`，以及 `.tmp.drivedownload` 和 `.tmp.driveupload` 文件夹。'],
            ['Files over the upload limit (4 GB unless you changed `MAX_UPLOAD_SIZE_MB`) are named and left out; the rest goes on.', '超过上传上限（默认 4 GB，除非改过 `MAX_UPLOAD_SIZE_MB`）的文件会列出名称并跳过，其余照常上传。'],
          ],
        },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['It says the drive is full', '提示硬盘已满'], ['Make room on the drive, then press **Try Again** in the upload panel.', '在硬盘上腾出空间，然后在上传面板里点“**重试**”。']],
        [['Some files failed', '有些文件失败了'], ['**Details** lists them with the reason. **Retry Failed** tries just those. A file that cannot be read is usually one that was moved or is not fully downloaded on the computer.', '“**详细信息**”会列出它们和原因。“**重试失败的项目**”只重传这些。读不出的文件通常是被移动过，或者在电脑上还没下载完整。']],
      ],
    },
  ],
};
