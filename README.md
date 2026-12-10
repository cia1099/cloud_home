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

Grid or list, drag and drop upload with progress, image preview, batch download. In English, 简体中文 and 繁體中文, in light and dark. Photos by date, by place, or on a map next to a grid of the photos in view (with a map provider set up).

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
