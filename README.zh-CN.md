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

网格或列表、拖放上传并显示进度、图片预览、批量下载。支持 English、简体中文和繁體中文，浅色与深色皆可。 照片可按日期、按地点浏览，也可在地图旁的照片区查看当前地图范围内的照片（需配置地图服务商）。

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
