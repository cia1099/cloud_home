import type { Guide } from '../types.ts';

export const PHOTOS: Guide = {
  slug: 'photos',
  wiki: 'Setup-HEIC-and-AVIF',
  title: ['HEIC and AVIF photos: nothing to install', 'HEIC 与 AVIF 照片：无需安装任何东西'],
  lede: [
    'iPhone photos are HEIC by default. The box decodes HEIC and AVIF itself, so these photos get thumbnails and show up in Photos. There is no program to install, no key and no file to edit.',
    'iPhone 默认拍摄 HEIC。设备自己解码 HEIC 和 AVIF，所以这些照片会有缩略图并出现在“照片”里。不需要安装程序、密钥，也不用改任何文件。',
  ],
  blurb: ['Built in. Nothing to set up; what to expect and how to check.', '已内置。无需设置；说明效果和检查方法。'],
  availability: 'works',
  approvedBy: ['A-008'],
  sections: [
    {
      id: 'before',
      title: ['What it is for', '用途'],
      blocks: [
        {
          list: [
            ['Dimensions, the date taken (HEIC) and thumbnails for HEIC and AVIF images, in every size including the large one in the lightbox.', 'HEIC 和 AVIF 图片的尺寸、拍摄日期（HEIC）和缩略图，各种尺寸都有，包括灯箱里的大图。'],
            ['The decoder is part of the program (pure Rust, no system library), so it is updated together with Cloud Home and needs no setup. Its licences are permissive (MIT, Apache-2.0, Zlib).', '解码器是程序的一部分（纯 Rust，不依赖系统库），随 Cloud Home 一起更新，不需要设置。它们的许可证都很宽松（MIT、Apache-2.0、Zlib）。'],
            ['Photos older than the feature are read again by the startup backfill, so they appear without re-uploading.', '功能上线之前就有的照片会在启动时的回填中重新读取，不用重新上传。'],
          ],
        },
      ],
    },
    {
      id: 'check',
      title: ['Check it works', '检查是否正常'],
      steps: [
        {
          title: ['Upload a HEIC photo', '上传一张 HEIC 照片'],
          body: [['Upload a photo straight from an iPhone, then open Photos in the web app. It shows a thumbnail and sits at its date taken. Opening it shows the large picture.', '从 iPhone 直接上传一张照片，然后在网页应用里打开“照片”。它会显示缩略图，并排在拍摄日期的位置。打开它会看到大图。']],
        },
      ],
    },
    {
      id: 'fails',
      title: ['If it fails', '失败了怎么办'],
      faq: [
        [['A photo still shows a placeholder with a download button', '照片仍显示占位图和下载按钮'], ['Only corrupt files keep the placeholder, and files over 200 megapixels are refused. The original is untouched and can be downloaded.', '只有损坏的文件才会保留占位图，超过 2 亿像素的文件会被拒绝。原文件不受影响，仍可下载。']],
        [['The photo exists but is missing in Photos', '照片在，但“照片”里没有'], ['Photos shows images only, from every folder, never the trash. Check the file is not in the trash and has a picture extension.', '“照片”只显示图片，来自所有文件夹，不含垃圾桶。检查文件不在垃圾桶里，并且有图片扩展名。']],
      ],
    },
  ],
};
