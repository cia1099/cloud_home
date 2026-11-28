# README copy (R-075, design part)

Final text for the three READMEs. Each fenced block below is the complete file named in its heading. Every block is at most 150 lines (checked). Nothing here contains an install, build, `.env`, curl or dev command; the only way into setup is the "Get started" link to the wiki Installation page.

Sections are generated from one structure, so the three languages always have the same shape. Changing the layout means changing all three.

## Asset paths the copy expects (frontend copies them, see layout notes)

| Path in the README | Source |
|---|---|
| `docs/images/hero-{light,dark}.svg` | `design/readme/hero-{light,dark}.svg` |
| `docs/images/how-it-works.{en,zh-Hans,zh-Hant}-{light,dark}.svg` | `design/readme/how-it-works.*.svg` |
| `docs/images/icons/{private,family,share,trash,updates,chat}-{light,dark}.svg` | `design/readme/icons/` |
| `docs/images/shot-{files,preview,upload,share,trash,update}-{light,dark}.webp` | real screenshots, see layout notes |


## README.md

````markdown
**English** · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md)

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.svg"><img src="docs/images/hero-light.svg" alt="Cloud Home: a cloud with a house inside it" width="720"></picture></p>

<h3 align="center">Your family's cloud drive, on a drive at home.</h3>
<p align="center">Photos, documents and videos for the people you love, kept on a hard drive in your own house. No subscription, no one else's server.</p>

<p align="center">
<a href="https://github.com/cia1099/cloud_home/releases"><img alt="Release" src="https://img.shields.io/github/v/release/cia1099/cloud_home?include_prereleases&label=Release&color=0071e3"></a>
<a href="LICENSE"><img alt="License: BSD-3-Clause" src="https://img.shields.io/badge/license-BSD--3--Clause-86868b"></a>
<a href="https://report.cia1099.cloudns.ch"><img alt="Report site" src="https://img.shields.io/badge/report%20site-live-0071e3"></a>
<a href="https://github.com/cia1099/cloud_home/wiki"><img alt="Wiki" src="https://img.shields.io/badge/wiki-docs-86868b"></a>
</p>

<p align="center"><b><a href="https://github.com/cia1099/cloud_home/wiki/Installation">Get started</a></b> · <a href="https://report.cia1099.cloudns.ch">See what the team is building, live</a></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-files-dark.webp"><img src="docs/images/shot-files-light.webp" alt="The Files view in grid layout with a sidebar, breadcrumb and storage meter" width="820"></picture></p>

## Why Cloud Home

- **Yours.** Files live on an external drive you plug in at home; the database travels with the drive.
- **For the family.** Every person gets a private account. New accounts wait for your approval.
- **Safe to delete.** Deleted files wait in the Trash for 7 days before they are gone.
- **Easy to share.** Send a link with an expiry date, or share straight to another family member.
- **No subscription.** One program you run yourself, free and open source under BSD-3-Clause.

## Highlights

<table>
<tr>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/private-dark.svg"><img src="docs/images/icons/private-light.svg" alt="Private by design" width="48"></picture><br><b>Private by design</b><br>Files stay on your drive at home, not on a company's servers.</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/family-dark.svg"><img src="docs/images/icons/family-light.svg" alt="Family accounts" width="48"></picture><br><b>Family accounts</b><br>Separate accounts, separate files. You approve who joins.</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/share-dark.svg"><img src="docs/images/icons/share-light.svg" alt="Share links" width="48"></picture><br><b>Share links</b><br>Public links with an expiry date, or shared with family members.</td>
</tr>
<tr>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/trash-dark.svg"><img src="docs/images/icons/trash-light.svg" alt="Trash with a safety net" width="48"></picture><br><b>Trash with a safety net</b><br>Seven days to change your mind, with the days left shown.</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/updates-dark.svg"><img src="docs/images/icons/updates-light.svg" alt="Signed updates" width="48"></picture><br><b>Signed updates</b><br>Updates are verified before they install, and roll back on their own if the new version will not start.</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/chat-dark.svg"><img src="docs/images/icons/chat-light.svg" alt="Approve from your chat" width="48"></picture><br><b>Approve from your chat</b><br>Accept new accounts and read alerts in Telegram, without opening the app.</td>
</tr>
</table>

## A calm, familiar interface

Grid or list, drag and drop upload with progress, image preview, batch download. In English, 简体中文 and 繁體中文, in light and dark.

<table>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-preview-dark.webp"><img src="docs/images/shot-preview-light.webp" alt="Image preview with thumbnails and keyboard navigation" width="400"></picture><br><sub>Preview</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-upload-dark.webp"><img src="docs/images/shot-upload-light.webp" alt="Dropping files onto a folder with per-file progress" width="400"></picture><br><sub>Upload</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-share-dark.webp"><img src="docs/images/shot-share-light.webp" alt="The share dialog with link, expiry and family recipients" width="400"></picture><br><sub>Share</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-trash-dark.webp"><img src="docs/images/shot-trash-light.webp" alt="The Trash list showing days left for each item" width="400"></picture><br><sub>Trash</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-update-dark.webp"><img src="docs/images/shot-update-light.webp" alt="The update page with the installed version and an Install Update button" width="400"></picture><br><sub>Software Update</sub></td>
</tr>
</table>

## How it works

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works.en-dark.svg"><img src="docs/images/how-it-works.en-light.svg" alt="Family devices use the web app served by one program on your Cloud Home. Its external drive holds the files and database. A chat app approves accounts and a release server delivers signed updates." width="820"></picture></p>

One program serves the web app and the API from a small computer at home. Your files and database live on the external drive. Install updates with one click, or from the chat.

## Status

Cloud Home is **pre-release**. Core features are built and under review; expect rough edges and changing details. Sign-in with Google or Apple is not wired up yet. The team's progress is public: [see what the team is building, live](https://report.cia1099.cloudns.ch).

## Join us

Cloud Home is built in the open, and help of every size is welcome:

- Report a bug or suggest a feature in [Issues](https://github.com/cia1099/cloud_home/issues)
- Translate the web app into your language
- Improve the [wiki](https://github.com/cia1099/cloud_home/wiki)
- Send code as a pull request

Start with [CONTRIBUTING.md](CONTRIBUTING.md). We follow a [Code of Conduct](CODE_OF_CONDUCT.md); report security problems privately as described in [SECURITY.md](SECURITY.md).

---

<p align="center"><a href="https://github.com/cia1099/cloud_home/wiki">Wiki</a> · <a href="https://github.com/cia1099/cloud_home/releases">Releases</a> · <a href="https://report.cia1099.cloudns.ch">Report site</a> · <a href="LICENSE">License: BSD-3-Clause</a></p>
<p align="center"><sub>Pre-release software: keep a backup of anything that matters.</sub></p>
````

## README.zh-CN.md

````markdown
[English](README.md) · **简体中文** · [繁體中文](README.zh-TW.md)

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.svg"><img src="docs/images/hero-light.svg" alt="Cloud Home：一朵里面有房子的云" width="720"></picture></p>

<h3 align="center">你家的云盘，放在家里的硬盘上。</h3>
<p align="center">照片、文档和视频，保存在你自己家里的一块硬盘上。没有订阅费，也不用别人的服务器。</p>

<p align="center">
<a href="https://github.com/cia1099/cloud_home/releases"><img alt="版本" src="https://img.shields.io/github/v/release/cia1099/cloud_home?include_prereleases&label=版本&color=0071e3"></a>
<a href="LICENSE"><img alt="许可证：BSD-3-Clause" src="https://img.shields.io/badge/license-BSD--3--Clause-86868b"></a>
<a href="https://report.cia1099.cloudns.ch"><img alt="报告站" src="https://img.shields.io/badge/report%20site-live-0071e3"></a>
<a href="https://github.com/cia1099/cloud_home/wiki"><img alt="Wiki" src="https://img.shields.io/badge/wiki-docs-86868b"></a>
</p>

<p align="center"><b><a href="https://github.com/cia1099/cloud_home/wiki/Installation">开始使用</a></b> · <a href="https://report.cia1099.cloudns.ch">实时查看团队在做什么</a></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-files-dark.webp"><img src="docs/images/shot-files-light.webp" alt="网格布局的“文件”视图，含侧边栏、路径栏和存储空间用量" width="820"></picture></p>

## 为什么选 Cloud Home

- **属于你。** 文件放在你在家接上的外接硬盘里，数据库也随硬盘走。
- **一家人用。** 每个人有自己的私人账户，新账户要经你批准才能加入。
- **删了也不慌。** 删除的文件先在回收站保留 7 天，之后才会彻底清除。
- **分享很简单。** 发一个带有效期的链接，或直接分享给家人。
- **没有订阅费。** 一个你自己运行的程序，免费开源，采用 BSD-3-Clause 许可证。

## 主要特色

<table>
<tr>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/private-dark.svg"><img src="docs/images/icons/private-light.svg" alt="默认私密" width="48"></picture><br><b>默认私密</b><br>文件留在你家里的硬盘上，而不是公司的服务器上。</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/family-dark.svg"><img src="docs/images/icons/family-light.svg" alt="家人账户" width="48"></picture><br><b>家人账户</b><br>账户各自独立、文件互不可见，谁能加入由你批准。</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/share-dark.svg"><img src="docs/images/icons/share-light.svg" alt="分享链接" width="48"></picture><br><b>分享链接</b><br>带有效期的公开链接，或直接分享给家人。</td>
</tr>
<tr>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/trash-dark.svg"><img src="docs/images/icons/trash-light.svg" alt="有退路的回收站" width="48"></picture><br><b>有退路的回收站</b><br>给你 7 天改主意，并显示剩余天数。</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/updates-dark.svg"><img src="docs/images/icons/updates-light.svg" alt="签名更新" width="48"></picture><br><b>签名更新</b><br>更新先验证再安装；新版本起不来时会自动回滚。</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/chat-dark.svg"><img src="docs/images/icons/chat-light.svg" alt="在聊天里批准" width="48"></picture><br><b>在聊天里批准</b><br>在 Telegram 里批准新账户、查看提醒，不必打开网页。</td>
</tr>
</table>

## 简洁、熟悉的界面

网格或列表、拖放上传并显示进度、图片预览、批量下载。支持 English、简体中文和繁體中文，浅色与深色皆可。

<table>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-preview-dark.webp"><img src="docs/images/shot-preview-light.webp" alt="带缩略图并支持键盘切换的图片预览" width="400"></picture><br><sub>预览</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-upload-dark.webp"><img src="docs/images/shot-upload-light.webp" alt="把文件拖进文件夹，逐个显示上传进度" width="400"></picture><br><sub>上传</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-share-dark.webp"><img src="docs/images/shot-share-light.webp" alt="含链接、有效期和家人收件人的分享对话框" width="400"></picture><br><sub>分享</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-trash-dark.webp"><img src="docs/images/shot-trash-light.webp" alt="回收站列表，每个项目显示剩余天数" width="400"></picture><br><sub>回收站</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-update-dark.webp"><img src="docs/images/shot-update-light.webp" alt="显示当前版本和“安装更新”按钮的更新页面" width="400"></picture><br><sub>软件更新</sub></td>
</tr>
</table>

## 工作原理

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works.zh-Hans-dark.svg"><img src="docs/images/how-it-works.zh-Hans-light.svg" alt="家人的设备使用 Cloud Home 上同一个程序提供的网页应用。外接硬盘保存文件和数据库。聊天应用用来批准账户，发布服务器提供签名更新。" width="820"></picture></p>

一个程序同时提供网页应用和接口，运行在家里的小电脑上。文件和数据库都在外接硬盘里。更新只需点一下，也可以在聊天里完成。

## 项目状态

Cloud Home 目前处于**预发布**阶段：核心功能已经做好，正在审查；可能还有毛糙之处，细节也会调整。尚未接入 Google 或 Apple 登录。团队的进展完全公开：[实时查看团队在做什么](https://report.cia1099.cloudns.ch)。

## 加入我们

Cloud Home 公开开发，无论多小的帮助都欢迎：

- 在 [Issues](https://github.com/cia1099/cloud_home/issues) 里报告问题或提出建议
- 把网页应用翻译成你的语言
- 完善 [Wiki](https://github.com/cia1099/cloud_home/wiki)
- 提交代码（Pull Request）

请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。我们遵循[行为准则](CODE_OF_CONDUCT.md)；安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

---

<p align="center"><a href="https://github.com/cia1099/cloud_home/wiki">Wiki</a> · <a href="https://github.com/cia1099/cloud_home/releases">发布</a> · <a href="https://report.cia1099.cloudns.ch">报告站</a> · <a href="LICENSE">许可证: BSD-3-Clause</a></p>
<p align="center"><sub>预发布软件：重要文件请另外备份。</sub></p>
````

## README.zh-TW.md

````markdown
[English](README.md) · [简体中文](README.zh-CN.md) · **繁體中文**

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.svg"><img src="docs/images/hero-light.svg" alt="Cloud Home：一朵裡面有房子的雲" width="720"></picture></p>

<h3 align="center">你家的雲端硬碟，就放在家裡的硬碟上。</h3>
<p align="center">照片、文件和影片，存放在你自己家中的一顆硬碟裡。不用訂閱，也不必使用別人的伺服器。</p>

<p align="center">
<a href="https://github.com/cia1099/cloud_home/releases"><img alt="版本" src="https://img.shields.io/github/v/release/cia1099/cloud_home?include_prereleases&label=版本&color=0071e3"></a>
<a href="LICENSE"><img alt="授權：BSD-3-Clause" src="https://img.shields.io/badge/license-BSD--3--Clause-86868b"></a>
<a href="https://report.cia1099.cloudns.ch"><img alt="報告網站" src="https://img.shields.io/badge/report%20site-live-0071e3"></a>
<a href="https://github.com/cia1099/cloud_home/wiki"><img alt="Wiki" src="https://img.shields.io/badge/wiki-docs-86868b"></a>
</p>

<p align="center"><b><a href="https://github.com/cia1099/cloud_home/wiki/Installation">開始使用</a></b> · <a href="https://report.cia1099.cloudns.ch">即時查看團隊正在做什麼</a></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-files-dark.webp"><img src="docs/images/shot-files-light.webp" alt="格狀排列的「檔案」檢視，含側邊欄、路徑列與儲存空間用量" width="820"></picture></p>

## 為什麼選擇 Cloud Home

- **屬於你。** 檔案存放在你在家接上的外接硬碟，資料庫也跟著硬碟走。
- **全家一起用。** 每個人都有自己的私人帳號，新帳號要經你核准才能加入。
- **刪除也不怕。** 刪除的檔案會先在垃圾桶保留 7 天，之後才會徹底清除。
- **分享很簡單。** 傳送附有期限的連結，或直接分享給家人。
- **不用訂閱。** 一個由你自己執行的程式，免費開放原始碼，採用 BSD-3-Clause 授權。

## 主要特色

<table>
<tr>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/private-dark.svg"><img src="docs/images/icons/private-light.svg" alt="預設就是私密" width="48"></picture><br><b>預設就是私密</b><br>檔案留在你家中的硬碟上，而不是公司的伺服器上。</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/family-dark.svg"><img src="docs/images/icons/family-light.svg" alt="家人帳號" width="48"></picture><br><b>家人帳號</b><br>帳號各自獨立、檔案互不可見，誰能加入由你核准。</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/share-dark.svg"><img src="docs/images/icons/share-light.svg" alt="分享連結" width="48"></picture><br><b>分享連結</b><br>附有期限的公開連結，或直接分享給家人。</td>
</tr>
<tr>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/trash-dark.svg"><img src="docs/images/icons/trash-light.svg" alt="有退路的垃圾桶" width="48"></picture><br><b>有退路的垃圾桶</b><br>給你 7 天改變心意，並顯示剩餘天數。</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/updates-dark.svg"><img src="docs/images/icons/updates-light.svg" alt="簽章更新" width="48"></picture><br><b>簽章更新</b><br>更新會先驗證再安裝；新版本無法啟動時會自動還原。</td>
<td valign="top" width="33%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/icons/chat-dark.svg"><img src="docs/images/icons/chat-light.svg" alt="在聊天中核准" width="48"></picture><br><b>在聊天中核准</b><br>在 Telegram 中核准新帳號、查看通知，不必開啟網頁。</td>
</tr>
</table>

## 簡潔、熟悉的介面

格狀或清單檢視、拖放上傳並顯示進度、圖片預覽、批次下載。支援 English、简体中文與繁體中文，淺色與深色皆可。

<table>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-preview-dark.webp"><img src="docs/images/shot-preview-light.webp" alt="附縮圖並支援鍵盤切換的圖片預覽" width="400"></picture><br><sub>預覽</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-upload-dark.webp"><img src="docs/images/shot-upload-light.webp" alt="將檔案拖進資料夾，逐一顯示上傳進度" width="400"></picture><br><sub>上傳</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-share-dark.webp"><img src="docs/images/shot-share-light.webp" alt="含連結、期限與家人收件者的分享對話框" width="400"></picture><br><sub>分享</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-trash-dark.webp"><img src="docs/images/shot-trash-light.webp" alt="垃圾桶清單，每個項目顯示剩餘天數" width="400"></picture><br><sub>垃圾桶</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/shot-update-dark.webp"><img src="docs/images/shot-update-light.webp" alt="顯示目前版本與「安裝更新」按鈕的更新頁面" width="400"></picture><br><sub>軟體更新</sub></td>
</tr>
</table>

## 運作方式

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works.zh-Hant-dark.svg"><img src="docs/images/how-it-works.zh-Hant-light.svg" alt="家人的裝置使用 Cloud Home 上同一個程式提供的網頁應用程式。外接硬碟存放檔案與資料庫。聊天軟體用來核准帳號，發佈伺服器提供簽章更新。" width="820"></picture></p>

一個程式同時提供網頁應用程式與 API，執行在家中的小型電腦上。檔案與資料庫都在外接硬碟裡。更新只要點一下，也可以在聊天中完成。

## 專案狀態

Cloud Home 目前處於**預先發行**階段：核心功能已經完成，正在審查中；可能還有粗糙之處，細節也會調整。尚未接上 Google 或 Apple 登入。團隊的進度完全公開：[即時查看團隊正在做什麼](https://report.cia1099.cloudns.ch)。

## 加入我們

Cloud Home 是公開開發的，不論多小的幫忙都歡迎：

- 在 [Issues](https://github.com/cia1099/cloud_home/issues) 回報問題或提出建議
- 把網頁應用程式翻譯成你的語言
- 改善 [Wiki](https://github.com/cia1099/cloud_home/wiki)
- 以 Pull Request 提交程式碼

請先閱讀 [CONTRIBUTING.md](CONTRIBUTING.md)。我們遵循[行為準則](CODE_OF_CONDUCT.md)；資安問題請依 [SECURITY.md](SECURITY.md) 私下回報。

---

<p align="center"><a href="https://github.com/cia1099/cloud_home/wiki">Wiki</a> · <a href="https://github.com/cia1099/cloud_home/releases">發行版本</a> · <a href="https://report.cia1099.cloudns.ch">報告網站</a> · <a href="LICENSE">授權: BSD-3-Clause</a></p>
<p align="center"><sub>預先發行軟體：重要檔案請另行備份。</sub></p>
````


---

# Layout notes

## Page rhythm (all three languages)

1. Language switcher line (current language bold, no link).
2. Hero banner, 720 px wide, centred. Language-neutral: only the mark and the product name, so one file serves all languages. The promise sits under it as live text so it can be translated and selected.
3. Promise (h3, centred) and one supporting sentence. Four badges in one centred row: release (shows `pre-release` automatically while only pre-releases exist), license, report site, wiki. Then one bold primary link, "Get started", followed by the report-site link.
4. One hero screenshot, 820 px wide, centred, directly under the links: the Files grid.
5. "Why Cloud Home": five bullets, each starting with a bold two-or-three-word claim. No emoji.
6. "Highlights": a 3 by 2 table. Each cell is a 48 px icon, a bold title and one sentence. No cell is longer than three lines at desktop width in any language.
7. "A calm, familiar interface": one sentence, then a 2-column table of five screenshots at 400 px with a small caption (the fifth sits alone on the last row; that is intended, do not pad it).
8. "How it works": the diagram (language-specific file), 820 px, then one paragraph.
9. "Status": the pre-release statement and the live report-site link. Keep it to one paragraph; do not list requirement IDs.
10. "Join us": one line, four bullets, one line with CONTRIBUTING, Code of Conduct and SECURITY.
11. Footer after a rule: Wiki, Releases, Report site, License; one quiet line under it.

Spacing relies on GitHub's own heading margins; do not add `<br>` for spacing except inside table cells.

## Screenshots (real UI via the R-032 harness, not mockups)

Each one needs a light and a dark file, WebP, at most 300 KB, 1600 px wide capture (displayed at 820 or 400), same viewport (1440 x 900), same seeded demo data across all shots (one consistent family: photos, a Documents folder, a trip video; fictional names and no real personal data), English UI for the English README. Capture the zh-Hans and zh-Hant sets only if the budget allows; until then all three READMEs use the English screenshots, and the alt text is translated.

| File stem | Screen | What must be visible |
|---|---|---|
| `shot-files` (hero) | Files, grid view, one folder with real thumbnails | sidebar, breadcrumb, storage meter, one item selected so the selection state shows |
| `shot-preview` | Image preview over the grid | the image, thumbnail strip, counter, close button |
| `shot-upload` | Drag over a folder plus the upload panel | drop highlight and two files at different progress |
| `shot-share` | Share dialog | link, expiry, a family recipient chip |
| `shot-trash` | Trash | rows with "N days left" |
| `shot-update` | Admin, Software Update | installed version, "Update available", Install Update button; hide hostnames and any key material |

Crop to the app window with no browser chrome, no desktop, no cursor. Use the dark file only for the dark `<source>`; do not mix themes inside one pair. Alt text is already written in the copy above and must stay on every image.

## Honesty checklist (what the copy claims and where it comes from)

- "Pre-release": latest tags are `v0.3.1-rc.*`; many requirements are still in review. The status paragraph says so. When a stable release is published, change the Status paragraph only.
- Family accounts and approval: registration mode defaults to `approval` (`src/config.rs`).
- Trash 7 days: default retention, configurable by the owner. The copy says "7 days" as the default shown in the app.
- Share links with expiry, and sharing to family members: backend R-071 is built; the web view is in review. If the "Shared with you" screen is not merged when the README ships, drop "or shared with family members" in Highlights and the Why list.
- Signed updates and rollback: minisign verification and the boot guard exist (`src/update/`).
- Chat approvals: Telegram is the only provider. The copy names Telegram once per surface and says "chat app" elsewhere.
- Not claimed: Google or Apple sign-in (interface only, no client wired; the Status paragraph says so), a "columns" view (the app has grid and list only), mobile apps, end-to-end encryption, remote access or HTTPS setup (that is the owner's network, not the product).
- No version numbers, port numbers, paths, hostnames or tokens in the README.

## Brand mark swap (A-004)

The hero and the diagram embed the mark from `design/brand/cloud-c.svg` and `cloud-c-dark.svg` (variant C, Hearth). To swap: change `MARK_LIGHT` and `MARK_DARK` at the top of `design/readme/build_assets.py` and run `python3 design/readme/build_assets.py`; all hero and diagram files regenerate. Nothing else references the mark.

## Design review (apple-design)

Reviewed against `branding.md`, `color.md`, `dark-mode.md`, `typography.md`, `accessibility.md`, `writing.md`. Findings and what changed:

- Contrast: diagram secondary text uses `--text-2` (#6e6e73 on #fff = 5.0:1; #a1a1a6 on #1c1c1e = 6.3:1), blue labels use the AA accent (#0066cc / #2997ff), never the fill blue for text. Hero name #1d1d1f on #fbfbfd and #f5f5f7 on #000.
- Branding defers to content: the hero carries one mark and one name, no slogan baked into the image (it stays live text, so it translates and screen readers read it). Changed from an initial idea of a tagline inside the banner.
- Dark appearance is its own file with the graphite tile of the brand mark, not an inverted copy; the glow is stronger on black (0.22 versus 0.10) so it still reads.
- Type in the diagrams is 18 px minimum at 1280 wide, about 12 px when GitHub scales it to 820. This is the floor; do not put smaller text in the diagrams. Chinese and English labels were written to the same three-line shape, with CJK at roughly one em per character, so no card overflows.
- Nothing is told by colour alone: arrows carry text labels (Web app, Approvals, Updates), and the updates arrow is also dotted.
- Writing: labels say what happens ("Approve new accounts"), Traditional text uses Taiwan terms from `design/glossary.md` (垃圾桶, 資料夾, 連結, 核准, 軟體, 伺服器, 還原) and was written as Traditional copy, not converted.
- Motion: none (static SVG). GitHub does not honour `prefers-reduced-motion` for images, so no animation was added.
- Limitation: SVG text uses the viewer's system font stack (SF on Apple, PingFang for CJK); on a machine without them GitHub falls back to a sans-serif and widths shift a little. Cards keep 40 px or more of slack for that.
- Limitation: this session could not open the rendered images, so visual checks were by geometry (coordinates and text widths), not by eye. Render once on GitHub and check the diagram text at narrow width before merging.
