# APPROVALS — the manager asks, the owner answers

The manager appends a request here whenever it needs your decision (pushing, tagging, releasing,
deploying anything other than the report site, key/secret changes, breaking API changes,
costly or restrictively-licensed dependencies, deleting data or features, unclear requirements).
The report site shows pending requests at the top of the Overview and on `/decisions/`.

**To answer:** tap *Approve* / *Deny* on the report site's Decisions page (opens a pre-filled GitHub issue `[DECISION A-nnn] approve|deny`; submit it, and when the request is a choice between named variants, write the one you pick in the issue note), **or** change the box on the request's first line here and optionally add a note under it.
`[ ]` pending · `[x]` approved · `[!]` denied. The manager reads this file at the start of every cycle.

## Request format
```
### A-001 [!] <short title> — <date> — requested by manager
- What: …
- Why: …
- Risk: …
- If approved: …   If denied: …
- Owner note: DENIED (issue #5; title said "choose A" but the body says deny, so treated as deny). "I want you following Apple SF Symbol style. I hope the brand can present cloud drive at home." Designer redoes the icon: SF Symbols-like cloud glyph (monoline/weight-consistent) that conveys a cloud drive at home (e.g. cloud + house motif).
```
A decision card has only *Approve* and *Deny*. For a choice between named variants, say so in `- What:` and word `- If approved:` as "I choose the variant named in my note"; the deny note says what to change.

## Requests

### A-001 [!] Brand direction for Cloud Home (R-072) — 2026-11-26 — requested by manager
- What: pick one of three brand directions shown on the report site /decisions/brand/: A Hearth (house with round window, blue), B Roofbox (amber roof over teal device), C Open Ring (graphite open ring with one blue dot).
- Why: you asked for a new brand; the designer recommends C (quietest, adds no new colour, crisp at 16 px).
- Risk: low; B would add a second brand colour to the UI palette.
- If approved: say which letter in the owner note (or approve = C, the recommendation). I produce the final SVG set (app icon, maskable, favicon, variants), usage rules, and apply it to the mockup, sign-in, share page and report-site header. If denied: tell me what to change and I design a new round.
- Owner note: Denied 2026-11-27 (issue #4): none of A/B/C; evolve the report site's cloud icon, more Apple-like and elegant.

### A-002 [x] One administrator or several? — 2026-11-26 — requested by manager
- What: whether approval requests go to one paired admin or to every paired admin (first tap wins). Explanation with diagram: report site /decisions/admins/.
- Why: you asked for an explanation first. Recommendation: allow several equal admins, but pair only one now; it costs nothing and lets you add a family member later.
- Risk: low; with one admin, a lost phone needs re-pairing from the home network with the admin password.
- If approved: approve = several admins allowed (pairing is still one code at a time; default whoever pairs). Deny = strictly one admin (a second /pair is refused). Until answered the default is "whoever pairs".
- Owner note: Approved 2026-11-27 (issue #3): several equal admins; rejected members may re-register without limit, no cooldown.

### A-003 [x] DENIED 2026-11-27 — Cloud icon variant for Cloud Home (R-072) — 2026-11-27 — requested by manager
- What: pick between two refinements of the report site's cloud icon (design/brand/cloud-a.svg "Variant A" and cloud-b.svg "Variant B"), shown on the report site /decisions/brand/.
- Why: you asked to base the brand on the report site's cloud and make it more Apple-like and elegant.
- Risk: low.
- If approved: approve means "I choose the variant named in my note" (A Sky or B Porcelain); I produce the final SVG set from it.   If denied: the note says what to change.
- Owner note: DENIED (issue #5; the title said "choose A" but the body says deny, so treated as deny). "Follow Apple SF Symbol style. I hope the brand can present cloud drive at home." The designer redoes the icon.

### A-004 [x] DENIED 2026-11-30 — Cloud icon: variant C (Hearth) or D (Roofline) — 2026-11-27 — requested by manager
- What: approve one of two SF-Symbols-style "cloud drive at home" icons shown on the report site /decisions/brand/: C Hearth (a house drawn inside the cloud outline) or D Roofline (a cloud wearing a roof, with a doorway cut into its base). Write C or D in the issue note.
- Why: you asked for an SF Symbols style that says "cloud drive at home". C is the more explicit picture and the one the owner's session recommends; D is a bolder silhouette that reads better at 16 px.
- Risk: low. Nothing is applied to the product until you answer.
- If approved: approve means "I choose the variant named in my note". I produce the final SVG set (app icon, maskable, favicon, light/dark, one-colour), usage rules, and apply it to the mockup, sign-in, share page and report-site header.   If denied: the note says what to change and the designer does another round.

### A-005 [x] APPROVED 2026-12-06 — Credentials ready? — 2026-11-28 — requested by manager
- What: tell the manager you have put the credentials from the guides on the box, in files readable only by you: the Telegram bot token, the Google OAuth client, and the Apple key with its ids. Step-by-step guides: report site /setup/.
- Why: the Telegram approval bot can be checked live as soon as its token is in place; the real Google and Apple sign-in is wired only after you confirm.
- Risk: low. You never send a secret to the team; the files stay on your machine (mode 600). Until you approve, nothing is wired and the box ships only the sign-in interface.
- If approved: the backend engineer wires the real providers, runs the live checks (a real approval message on your phone, a real Google and Apple sign-in) and reports the result.   If denied: say in the note what is missing or unclear; the guides are updated.
- zh title: 凭证准备好了吗？
- zh What: 告诉经理：你已把指南里的凭证放到设备上，文件只有你能读。包括 Telegram 机器人令牌、Google OAuth 客户端、Apple 密钥及其标识。分步指南见报告网站 /setup/。
- zh Why: Telegram 审批机器人的令牌一就位就能现场验证；真正的 Google、Apple 登录要等你确认之后才接入。
- zh Risk: 低。你无需把任何秘密发给团队，文件留在你自己的机器上（权限 600）。你批准之前不会接入任何东西，设备只带登录接口。
- zh If approved: 后端工程师接入真实登录提供方，做现场验证（手机上收到真实的审批消息、真实的 Google 和 Apple 登录），并汇报结果。   zh If denied: 在备注里写明缺什么或哪里不清楚，指南会更新。

### A-006 [x] APPROVED 2026-11-30 — Cut stable release v0.3.1 (R-040) — 2026-11-28 — requested by manager
- What: push the work on agent/manager, tag v0.3.1 and publish a stable release (replacing the rc tags).
- Why: R-020, R-021, R-030, R-031, R-060, R-061 and R-066 are implemented and in review; the full test suite passes (190 unit, 39 API, 12 approval, 7 share, 24 browser, 100 OTA e2e). Not yet checked by hand: the web app on a real device, the live Telegram bot, real Google/Apple sign-in (these stay off until credentials exist).
- Risk: medium. A release is public and boxes with auto-update will install it; the OTA rollback path exists and was tested.
- If approved: you merge agent/manager into main yourself or tell me to; I then prepare the release notes and ask once more before the push and tag. If denied: stay on rc tags; the note says what to change.

### A-007 [x] APPROVED 2026-12-02 — Use ffmpeg for on-demand video transcoding (R-076) — 2026-11-28, revised 2026-11-30 — requested by manager
- What: allow video transcoding and posters through `ffmpeg` run as a child process (never linked into `cloud_home`) to play formats browsers cannot (MKV, AVI, HEVC). Which ffmpeg is used, in this order: (1) a system ffmpeg (`FFMPEG_PATH`, then `PATH`, then `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`) whenever it can do the job; (2) a full static build the owner installs with one click in Settings, used when there is no system ffmpeg or the system one lacks a decoder or encoder the file needs (system builds are often stripped). The choice is made per file from the capability probe, never by guessing; a downloaded build is never run for a file the system ffmpeg can already handle.
- Why: the web UI is often used from a phone with no shell on the device, so the owner cannot be asked to type an install command. Off by default, detected at start, limited concurrent jobs, results cached.
- How the download is made safe: owner-only and audit-logged; no root and no package manager (installed under the data directory); URLs and sha256 per target are pinned in git (`packaging/ffmpeg-pins.json`, several mirrors per target) and shipped inside the minisign-signed `manifest.json`; after download the server runs a self-test (`-version`, a one-second transcode, capability probe) and deletes the file if it fails; a scheduled CI job re-checks every pin. We do not host or redistribute ffmpeg: the device downloads from the upstream site.
- Risk: medium. The build may be GPL (a separate program, so `cloud_home` itself is unaffected), downloading and running a third-party binary needs trust in the pinned source, and transcoding costs CPU on the home box. Off by default.
- If approved: backend adds detection, the capabilities endpoint, the installer, optional transcoding and posters; the UI adds Settings and clear messages. First task: a verified table per shipped target (source, version, licence, minimum OS, sha256, self-test result); a target without a trustworthy build gets no Install button.   If denied: the player shows "this format cannot be played in the browser" with a download button; the wiki lists the playable formats.
- zh title: 使用 ffmpeg 做按需转码（R-076）
- zh What: 允许通过子进程方式运行 `ffmpeg`（不链接进 `cloud_home`）来播放浏览器不支持的格式（MKV、AVI、HEVC）。使用顺序：(1) 系统已安装的 ffmpeg（`FFMPEG_PATH`，再 `PATH`，再 `/opt/homebrew/bin`、`/usr/local/bin`、`/usr/bin`），能胜任就用它；(2) 在设置里一键安装的完整静态构建，用于系统没有 ffmpeg、或系统版本缺少该文件所需编解码器的情况（系统版本常被裁剪）。按文件根据能力探测结果选择，不靠猜；系统 ffmpeg 已能处理的文件，绝不运行下载的那份。
- zh Why: Web UI 常在手机上使用，设备上没有 shell，不能要求主人输入安装命令。默认关闭，启动时检测，限制并发任务，结果缓存。
- zh 下载安全措施: 仅主人可操作并写审计日志；不需要 root、不用包管理器（装在数据目录下）；每个平台的下载地址与 sha256 固定在 git（`packaging/ffmpeg-pins.json`，每个平台多个镜像），并放进 minisign 签名的 `manifest.json`；下载后做自检（`-version`、一秒钟转码、能力探测），失败即删除；定时 CI 复查每个固定项。我们不托管、不再分发 ffmpeg：设备直接从上游下载。
- zh Risk: 中。构建可能是 GPL（独立程序，不影响 `cloud_home` 本身）；下载并运行第三方二进制需要信任固定的来源；转码占用设备 CPU。默认关闭。
- zh If approved: 后端加入检测、能力查询接口、安装器、可选转码和封面；UI 加设置页和清楚的提示。第一步：为每个发布平台写一张核实过的表（来源、版本、许可证、最低系统版本、sha256、自检结果）；没有可信构建的平台不显示安装按钮。   zh If denied: 播放器提示“此格式无法在浏览器播放”并给出下载按钮；wiki 列出可播放的格式。

### A-008 [x] APPROVED 2026-11-30 — Add a HEIC/AVIF decoder for Photos (R-077) — 2026-11-28 — requested by manager
- What: allow adding an image decoder (for example libheif) so HEIC and AVIF photos get thumbnails and show in Photos.
- Why: iPhone photos are HEIC by default; today they show a placeholder with a download button.
- Risk: medium. libheif is LGPL and HEVC decoding may carry patent concerns; it adds a native library to build and package.
- If approved: backend adds the decoder behind the existing thumbnail service.   If denied: HEIC/AVIF keep the placeholder with a download button.
- zh title: 为“照片”加入 HEIC/AVIF 解码器（R-077）
- zh What: 允许加入图片解码器（例如 libheif），让 HEIC 和 AVIF 照片有缩略图并出现在“照片”里。
- zh Why: iPhone 默认拍 HEIC；目前只显示占位图和下载按钮。
- zh Risk: 中。libheif 为 LGPL，HEVC 解码可能涉及专利，并增加需要编译和打包的本地库。
- zh If approved: 后端在现有缩略图服务后面加入解码器。   zh If denied: HEIC/AVIF 继续显示占位图和下载按钮。

### A-009 [x] DENIED 2026-11-30 — Cloud icon round 2: choose C, E, F or G — 2026-11-30 — requested by manager
- What: pick one icon from the report site /decisions/brand/: C Hearth (corrected tile), E Daybreak (sun behind a frosted-glass cloud, house inside), F Rooftop sun, G Lamplight. Write the letter in the issue note.
- Why: you asked for Apple-style corners (now a 22.37% squircle, no longer near-circular) and a translucent cloud with a sun like Apple's Weather icon. E is the recommended one: clearest at 16 px. F and G add a second brand colour (amber) and need one more tuning pass.
- Risk: low. Nothing is applied to the product until you answer.
- If approved: I produce the final SVG set, usage rules, and apply it to the web app, sign-in, share page and report-site header. If denied: the note says what to change.

### A-010 [!] Cloud icon round 3: choose H or I — 2026-12-02 — requested by manager
- What: pick one icon from the report site /decisions/brand/: H (outline house behind a translucent cloud, mix of C and G, no fill, no sun) or I (a cloud that is itself a house, Apple Home-style house glyph idea). Write the letter in the issue note.
- Why: you said G is close and asked for a C+G mix with an outline house and no sun (H), plus one try of a house-shaped cloud (I).
- Risk: low now; the chosen mark goes into favicon, sign-in and the report site later. H's walls are lost at 16 px; I's door is lost at 16 px.
- If approved: designer removes the other variants, fine-tunes the winner, frontend applies it. If denied: your note says what to change.
- zh title: 云朵图标第三轮：选择 H 或 I
- zh What: 在报告站 /decisions/brand/ 选一个：H（半透明云朵后的描边房子，C 与 G 的混合，无填充无太阳）或 I（云朵本身就是房子）。请在 issue 备注里写字母。
- zh Why: 你说 G 已很接近，要求混合 C 和 G（房子只描边、不要太阳，即 H），并试一次房子形状的云（I）。
- zh Risk: 低；所选标志之后会用于 favicon、登录页和报告站。H 的墙体和 I 的门在 16 px 会消失。
- zh If approved: 设计师删除其余方案并微调，前端应用。 zh If denied: 按你的备注再改。
- Owner note (2026-12-03, issue #18): deny. H is not bad, keep the cloud's transparency. The house is a little big and too central. Try individually: (1) move the cloud to the centre and offset the house slightly right; relative cloud/house placement like Apple's Weather icon (cloud and sun), whole view feels symmetric; (2) smaller house put inside the cloud, cloud centred (back to C's structure) but keep the cloud transparent.

### A-011 [x] APPROVED 2026-12-06 — Use your Firebase project for Google/Apple sign-in; start with a Google-only origin test (R-073) — 2026-12-02 — requested by manager
- What: sign in with Google and Apple through your Firebase Authentication instead of direct Google/Apple OAuth (which needs an https public domain a home box does not have). The device holds no provider secret; it only verifies Firebase ID tokens. Step 1 reuses your existing Firebase project for a Google-only origin test; if it works you create a fresh project for Cloud Home. I need from you: the project ID and web app config (public values, in `~/.config/cloud_home/firebase.env`, mode 600), Google enabled, the test origins added as authorized domains, and a Google account to test with. Apple waits until your Apple Developer membership is renewed (Services ID and .p8 key go only into the Firebase console).
- Why: much simpler for owners than the Google Cloud and Apple setups, and the only way the buttons can work for people who open Cloud Home at a LAN address.
- Risk: medium. You become the identity provider for every install: if the Firebase project is shut down or unreachable, Google/Apple sign-in stops, so password login is built to work without it (tests prove it). Your Firebase project's users, quotas and consent-screen name are shared with whatever else is in it until you create a fresh project.
- If approved: I (the manager) show you the exact steps on the report site, then the backend and tester run the origin test and report which origins Firebase accepts.   If denied: Google/Apple sign-in stays off; password login only.
- zh title: 用你的 Firebase 项目做 Google/Apple 登录；先做仅 Google 的来源测试（R-073）
- zh What: 通过你的 Firebase Authentication 登录 Google 和 Apple，不再直接对接 Google/Apple OAuth（那需要家用设备没有的 https 公网域名）。设备上不保存任何服务商密钥，只验证 Firebase ID token。第一步：复用你现有的 Firebase 项目，只测 Google 的来源；通过后你再为 Cloud Home 新建项目。需要你提供：项目 ID 和 Web 应用配置（公开值，放在 `~/.config/cloud_home/firebase.env`，权限 600）、已启用 Google、把测试来源加入授权域名、一个用于测试的 Google 账号。Apple 等你续费开发者会员后再做（Services ID 和 .p8 密钥只填在 Firebase 控制台）。
- zh Why: 比 Google Cloud 和 Apple 的配置简单得多，也是让通过局域网地址访问的人能用登录按钮的唯一办法。
- zh Risk: 中。你成为所有设备的身份提供方：Firebase 项目停用或连不上时，Google/Apple 登录就失效，所以密码登录被设计为不依赖它（有测试证明）。在你新建项目之前，该项目里的用户、配额和授权页名称与里面其他应用共用。
- zh If approved: 我（manager）在报告站给出准确步骤，随后后端和测试做来源测试并报告 Firebase 接受哪些来源。   zh If denied: Google/Apple 登录保持关闭，仅密码登录。

### A-012 [!] Cloud icon round 4: choose J or K — 2026-12-03 — requested by manager
- What: pick one icon from the report site /decisions/brand/: J (cloud centred, a smaller outline house offset to the upper right behind the translucent cloud, placed like the sun in Apple's Weather icon) or K (a smaller house inside the cloud, cloud centred as in C, cloud still translucent). Write the letter in the issue note. Designer's recommendation: J.
- Why: you said H is good but its house is too big and too central. Both variants keep H's translucent cloud and make the house smaller; J moves it to the side, K puts it inside.
- Risk: low now; the chosen mark goes into favicon, sign-in and the report site later. At 16 px J shows a cloud with a roof peeking out (reads at 32 px and up); K's house is lost at 16 px and the favicon falls back to a filled house.
- If approved: designer removes the other variants (A to I and the loser), fine-tunes the winner, frontend applies it. If denied: your note says what to change.
- Owner note: DENIED (issue #21). "Keep Option J. K could be better, house smaller compared to the cloud. The view feels unbalanced: centre the house in the cloud. Propose more than 3 different ideas, not just 1 of 2." Round 5 in progress.
- zh title: 云朵图标第四轮：选择 J 或 K
- zh What: 在报告站 /decisions/brand/ 选一个：J（云朵居中，较小的描边房子偏向右上，位置参考苹果天气图标里太阳与云的关系，房子在半透明云朵后面）或 K（较小的房子放进云朵里，云朵居中，沿用 C 的结构，云朵保持半透明）。请在 issue 备注里写字母。设计师推荐 J。
- zh Why: 你说 H 不错，但房子偏大、太居中。两个方案都保留 H 的半透明云朵并缩小房子；J 把房子移到一侧，K 把房子放进云里。
- zh Risk: 低；所选标志之后会用于 favicon、登录页和报告站。J 在 16 px 只能看到云朵和露出的屋顶（32 px 起清晰）；K 的房子在 16 px 会消失，favicon 改用实心房子。
- zh If approved: 设计师删除其余方案（A 到 I 及落选者）并微调，前端应用。 zh If denied: 按你的备注再改。

### A-013 [!] Cloud icon round 5: choose one of L, M, N, O, P — 2026-12-03 — requested by manager
- What: pick one icon and write its letter in the issue note. All five keep J's translucent cloud, centred on the tile, with a smaller house centred inside it (the house sits between the cloud's box centre and its visual weight, about a third of the cloud's width). They differ in how the house meets the glass. L: outline house behind the frosted glass. M: solid house with a door knocked out of the glass. N: outline house with a round window, engraved into the glass as a groove. O: outline house with chimney and door, drawn crisp on top. P: only a roof chevron over an arched doorway. Designer's recommendation: N (M if small-size clarity matters most). Files and a rendered sheet are in design/brand/ (cloud-l to cloud-p, cloud-round5-sheet.png); the report-site page is published by the frontend later.
- Why: you asked to keep J, make the house smaller and centre it in the cloud, and to see more than three ideas.
- Risk: low now; the chosen mark goes into favicon, sign-in and the report site later. Checked in a headless browser only, not on a device or in the system's own Liquid Glass masking. At 16 px the favicon is flat: M, N and P stay legible, L and O are weakest.
- If approved: designer removes the other variants (A to K and the losers), fine-tunes the winner, frontend applies it. If denied: your note says what to change.
- zh title: 云朵图标第五轮：从 L、M、N、O、P 中选一个
- zh What: 选一个并在 issue 备注里写字母。五个方案都保留 J 的半透明云朵（云朵在图标正中），里面放一个更小、居中的房子（位于云朵外框中心与视觉重心之间，宽度约为云朵的三分之一）。区别在于房子与玻璃的关系。L：房子描边，在磨砂玻璃后面。M：实心房子，连门一起从玻璃中镂空。N：描边房子加一个圆窗，像刻在玻璃里的凹槽。O：描边房子带烟囱和门，清晰地画在玻璃上。P：只有屋顶折线加拱形门洞。设计师推荐 N（若最看重小尺寸清晰度则选 M）。文件和渲染预览在 design/brand/（cloud-l 到 cloud-p、cloud-round5-sheet.png）；报告站页面稍后由前端发布。
- zh Why: 你要求保留 J，让房子更小并居中于云朵里，并希望看到不止三种思路。
- zh Risk: 低；所选标志之后会用于 favicon、登录页和报告站。仅在无头浏览器里检查，未在真机或系统自带的 Liquid Glass 遮罩下检查。16 px 的 favicon 是平面的：M、N、P 仍清晰，L 和 O 最弱。
- zh If approved: 设计师删除其余方案（A 到 K 及落选者）并微调，前端应用。 zh If denied: 按你的备注再改。
- Owner note: DENIED (issue #24). Keep J, M and a mix: J layout (cloud placement) with the house from M or O. N rejected (window as a dot, not recognisable as a house). Only M and O read as houses; make the house more realistic. Keep the translucent cloud.

### A-014 [ ] Cloud icon round 6: choose one of Q, R, S, T (J, M, O for reference) — 2026-12-03 — requested by manager
- What: pick one icon and write its letter in the issue note. All four use J's layout (translucent cloud centred, house up and to the right) with one realistic house: pitched roof with eaves, chimney, door and a four-pane window. Q: solid house behind the glass (M's silhouette). R: outline house behind the glass (O's drawing, like J). S: solid house in front of the glass, door and window in the tile colour. T: solid house knocked out of the glass where it overlaps the cloud. Designer's recommendation: S (Q if you want the house inside the glass like J). Files and a rendered sheet with J, M, O beside them are in design/brand/ (cloud-q to cloud-t, cloud-round6-sheet.png).
- Why: you asked for J's layout with a more realistic house from M or O, and kept the translucent cloud.
- Risk: low now; the chosen mark goes into favicon, sign-in and the report site later. Checked in a headless browser only, not on a device or in the system's own Liquid Glass masking. At 16 px the favicon is flat: S and Q read as a house on a cloud; R and T lose the window. T has small slivers where the blur meets the cut-out.
- If approved: designer removes the other variants (A to P and the losers), fine-tunes the winner, frontend applies it. If denied: your note says what to change.
- zh title: 云朵图标第六轮：从 Q、R、S、T 中选一个（J、M、O 供对照）
- zh What: 选一个并在 issue 备注里写字母。四个方案都采用 J 的布局（半透明云朵居中，房子在右上方），并使用同一个更写实的房子：带屋檐的坡屋顶、烟囱、门和四格窗。Q：实心房子在玻璃后面（M 的剪影）。R：描边房子在玻璃后面（O 的画法，与 J 相同）。S：实心房子在玻璃前面，门和窗用图标底色。T：实心房子，与云朵重叠处从玻璃中镂空。设计师推荐 S（若希望房子像 J 那样嵌在玻璃里则选 Q）。文件和与 J、M、O 并排的渲染预览在 design/brand/（cloud-q 到 cloud-t、cloud-round6-sheet.png）。
- zh Why: 你要求用 J 的布局，配 M 或 O 的更写实的房子，并保留半透明云朵。
- zh Risk: 低；所选标志之后会用于 favicon、登录页和报告站。仅在无头浏览器里检查，未在真机或系统自带的 Liquid Glass 遮罩下检查。16 px 的 favicon 是平面的：S 和 Q 仍能读成云上的房子，R 和 T 会丢失窗户。T 在模糊与镂空交界处有细小的瑕疵。
- zh If approved: 设计师删除其余方案（A 到 P 及落选者）并微调，前端应用。 zh If denied: 按你的备注再改。

### A-015 [x] Firebase live test: please run the Google sign-in origin test (R-073) — 2026-12-07 — requested by manager
- **Owner answer (2026-12-09, #75): approved.** Works in Edge InPrivate at http://127.0.0.1:8080; the normal Edge window kept old Firebase settings. Firebase accepts an exact IP (see R-101).
- What: the backend verifier and the "Continue with Google" button are merged and unit-tested, but no real Google sign-in has run yet (nothing unattended can sign in as you). Please: (1) put `~/.config/cloud_home/firebase.env` in place (already there), (2) start Cloud Home with those variables loaded (`set -a; . ~/.config/cloud_home/firebase.env; set +a; cargo run`), (3) in the Firebase console enable Google under Authentication → Sign-in method and add `localhost`, your `<name>.local`, and your LAN IP as Authorized domains, (4) open the app from each origin (`http://localhost:<port>`, `http://<name>.local:<port>`, `http://<LAN IP>:<port>`) and click Continue with Google with an email that already has an account. Answer in the issue note which origins worked. You do NOT need the Admin SDK key (the repo-root `*-adminsdk-*.json`); the device only uses the four public values. Apple stays deferred.
- Why: the result decides whether the web app signs in directly or needs a small https sign-in page on your domain.
- Risk: low. Password login never depends on Firebase.
- If approved: I record the accepted origins and, if LAN origins fail, design the https sign-in page (new request). If denied: Google sign-in stays built but untested.
- zh title: Firebase 实机测试：请运行 Google 登录来源测试（R-073）
- zh What: 后端验证器和“使用 Google 继续”按钮已合并并通过单元测试，但还没有真实的 Google 登录（无人值守时无法以你的身份登录）。请：(1) 确认 `~/.config/cloud_home/firebase.env` 就位；(2) 加载这些变量后启动 Cloud Home；(3) 在 Firebase 控制台启用 Google 登录，并把 `localhost`、`<name>.local` 和局域网 IP 加入授权域名；(4) 分别从这三个来源打开应用，用已有账户的邮箱点击“使用 Google 继续”。在 issue 备注里写下哪些来源可用。不需要 Admin SDK 密钥；设备只用四个公开值。Apple 仍然推迟。
- zh Why: 结果决定网页应用能否直接登录，还是需要你域名下的一个 https 登录小页面。
- zh Risk: 低。密码登录从不依赖 Firebase。
- zh If approved: 我记录可用的来源；如果局域网来源失败，再设计 https 登录页（新请求）。 zh If denied: Google 登录保持已构建但未测试。

### A-016 [x] Maps for Photos: OK to use Google Maps (possible billing) and AMap with your own keys? (R-099) — 2026-12-09 — requested by manager
- What: the Photos map (R-099) loads map tiles in the viewer's browser from Google Maps and/or AMap, using browser API keys you create and put in `~/.config/cloud_home/maps.env` (mode 600). Steps will be on the Setup page (`/setup/maps/`). The server never sends coordinates to anyone; only the browser loads tiles.
- Why: the live check with real providers needs your keys, and Google Maps may bill past its free monthly credit.
- Risk: low to medium. Google needs a billing account; restrict the key to your domain/referrer and set a budget alert. A browser key is public by nature. Without keys, Group by place still works and the Map simply does not appear.
- If approved: I run the real-provider browser test once you say the keys are in place. If denied: maps stay built but off; Group by place keeps working. Apple Maps stays deferred until your developer membership is active.
- zh title: 照片地图：是否同意使用 Google Maps（可能计费）和高德，并使用你自己的密钥？（R-099）
- zh What: 照片地图（R-099）在查看者的浏览器里从 Google Maps 和/或高德加载地图，使用你创建并放进 `~/.config/cloud_home/maps.env`（权限 600）的浏览器 API 密钥。步骤会放在设置页（`/setup/maps/`）。服务器从不把坐标发给任何第三方，只有浏览器加载地图图块。
- zh Why: 用真实服务商做实机检查需要你的密钥，而 Google Maps 超出每月免费额度后可能计费。
- zh Risk: 低到中。Google 需要绑定结算账户；请把密钥限制在你的域名/来源，并设置预算提醒。浏览器密钥本质上是公开的。没有密钥时，按地点分组仍可用，只是不显示地图。
- zh If approved: 你告知密钥就位后，我运行一次真实服务商的浏览器测试。 zh If denied: 地图保持构建但关闭；按地点分组照常可用。Apple 地图继续推迟，直到你的开发者会员恢复。

### A-017 [denied 2026-12-10, owner #83: known devices stay known; no code change] After a password reset, should every already-known device count as new again? (R-092) — 2026-12-09 — requested by manager
- What: after a password reset, should every already-known device count as new again, so the next sign-in on each one sends the new-device alert (or needs approval when *Approve new devices* is on)? Approve = a reset forgets known devices (small change in `src/chat/reset.rs`, with a test). Deny = keep known devices known (today's behaviour).
- Why: today a reset signs out all sessions but leaves device tokens known, so a thief's device that was already known would sign in again without any alert.
- Risk: low. Cost of approving is one alert (or one approval tap) per own device after a reset.
- Manager recommendation: approve. A reset usually follows a suspected leak, and one extra alert per own device is a small price.
- If approved: backend-engineer makes the reset forget the user's known devices, with a test; I report it. If denied: no code change; the R-092 tests already prove the current behaviour.
- zh title: 重置密码后，所有已知设备是否重新视为新设备？（R-092）
- zh What: 重置密码后，是否让每台已知设备重新算作“新设备”，使每台设备的下次登录都会发送新设备提醒（开启“批准新设备”时则需要批准）？同意 = 重置会清除已知设备（改动 `src/chat/reset.rs`，并加测试）。拒绝 = 已知设备保持已知（现状）。
- zh Why: 目前重置会登出所有会话，但设备标记仍然有效，所以已被识别的盗用设备再次登录不会有任何提醒。
- zh Risk: 低。代价是重置后你自己的每台设备会各收到一次提醒（或需点一次批准）。
- zh 经理建议: 同意。重置通常发生在怀疑泄露之后，多一次提醒代价很小。
- zh If approved: 后端工程师让重置清除该用户的已知设备并加测试，我再汇报。 zh If denied: 不改代码；R-092 的测试已证明现有行为。

### A-018 [x] APPROVED 2026-12-22 — LINE and the multi-app chat model (R-068): when to start, how LINE reaches the box, and confirm the model — 2026-12-14 — requested by manager
- What: Three answers unblock R-068. (1) **When:** start now, or name a later point (my suggestion: after v0.4.0 is stable). (2) **Option A or B:** how LINE reaches the box. **Option A (recommended):** a long-poll relay, as you directed on 2026-12-15 (no WebSocket): a small Worker plus a D1 database kept in our repo (`relay/line/`) and deployed once by you on `line.<your-domain>`, your own domain on Cloudflare. LINE posts to it; the box asks it for new events with the same long poll it already uses for Telegram (`GET /updates?after=<cursor>&timeout=25`, passing the cursor back is the acknowledgement), so nothing reaches the box and nothing extra is installed (about 20 minutes for you, once). **Option B:** Cloudflare Tunnel (`cloudflared`) on each box, with a public hostname limited to the webhook path (about 10-15 minutes per box, a second daemon our OTA does not update). (3) **Confirm the multi-app model you described** (it applies to Telegram too): a box runs every configured chat app at the same time; each account can link several apps and every message for that account goes to every chat it has linked (new-device alerts, approvals, password-reset links, reminders); users unlink in Settings; the Telegram provider does not change. In the core this means a new migration for one link per (account, app), per-app settings replacing `CHAT_PROVIDER` (Breaking), and fan-out to every linked chat. Details, exact Cloudflare steps, a comparison table and the estimate are in report 2026-12-17-1000-line-plan-longpoll (it replaces the earlier plans). You can also confirm the change to R-068 with this button or a `[CHG R-068]` issue; I do not rewrite R-068 before your answer.
- Why: LINE has no polling; it only delivers to a public HTTPS webhook. The box has no open port and nginx stays unchanged, so something public has to hold the messages for the box. Your model of several chat apps per account is bigger than the first plan assumed, so it needs your confirmation.
- Risk: low to medium. Option A needs your Cloudflare account (free plans) and keeps the box outbound-only; the LINE channel secret also sits in the Worker's secret store, never in the repo. Every LINE-linked account uses pushes, and the free LINE plan allows 200 a month (中用量 NT$1,000 for 3,000; 高用量 NT$1,400 for 6,000); the box can read its usage and warn first. The estimate is about 9 to 10 team days (7 to 8 with Option B), not 3 to 4; one box fits the Cloudflare free plans with a wide margin, and the CPU time of the relay's waiting loop is the one thing not yet measured (fallback: a 5 s short poll).
- Manager recommendation: Option A with the multi-app model, starting after v0.4.0 is stable. This is a suggestion; you answer with the button.
- If approved: I move R-068 from blocked to todo with your answers (and rewrite its row to the multi-app model once you confirm it), delegate the core, the LINE provider and the relay to backend-engineer, Settings and the Setup guide to frontend-engineer, and ask you for the real-account test at the end. If denied: R-068 stays blocked; nothing changes.
- zh title: LINE 与多应用聊天模型（R-068）：何时开始、LINE 如何联系到设备、并确认该模型
- zh What: 三个回答即可解除 R-068 的阻塞。(1) **何时：**现在开始，或指定一个之后的时间点（我的建议：v0.4.0 稳定之后）。(2) **方案 A 还是 B：**LINE 如何联系到设备。**方案 A（推荐）：**按你 2026-12-15 的指示做成长轮询中转（不用 WebSocket）：我们在仓库里维护（`relay/line/`）的小型 Worker 加 D1 数据库，由你一次部署到 `line.<your-domain>`（你自己 Cloudflare 上的域名）。LINE 向它投递；设备用已经在用于 Telegram 的同一种长轮询向它取新事件（`GET /updates?after=<游标>&timeout=25`，把游标传回即确认），所以没有东西能到达设备，设备上也不装任何额外软件（你约 20 分钟，一次）。**方案 B：**每台设备上运行 Cloudflare Tunnel（`cloudflared`），公开主机名只限 webhook 路径（每台设备约 10-15 分钟，是我们的 OTA 不会更新的第二个守护进程）。(3) **确认你描述的多应用模型**（对 Telegram 同样适用）：一台设备同时运行所有已配置的聊天应用；每个账户可绑定多个应用，发给该账户的每条消息（新设备提醒、审批、重置密码链接、提醒）都会发到它绑定的每个聊天；用户在设置里解除绑定；Telegram 提供方不变。在核心中这意味着：为“每个（账户，应用）一条绑定”新增迁移，按应用的设置取代 `CHAT_PROVIDER`（破坏性变更），以及扇出到每个已绑定的聊天。详情、准确的 Cloudflare 步骤、对比表和估算见报告 2026-12-17-1000-line-plan-longpoll（它取代之前的方案）。你也可以用这个按钮或 `[CHG R-068]` 议题确认对 R-068 的修改；在你回答之前我不改写 R-068。
- zh Why: LINE 没有轮询方式，只会推送到公开的 HTTPS webhook。设备不开放端口，nginx 也不改，所以需要一个公开的地方替设备暂存消息。你设想的“每个账户多个聊天应用”比第一版方案假设的更大，所以需要你确认。
- zh Risk: 低到中。方案 A 需要你的 Cloudflare 账号（免费方案），设备仍只发起对外连接；LINE channel secret 也会存放在 Worker 的密钥存储中，绝不进仓库。每个绑定 LINE 的账户都会用到推送，LINE 免费方案每月 200 条（中用量 NT$1,000 为 3,000 条；高用量 NT$1,400 为 6,000 条）；设备可读取用量并提前提醒。估算约 9 到 10 个团队工作日（用方案 B 为 7 到 8），而不是 3 到 4；一台设备在 Cloudflare 免费方案里余量很大，中转等待循环的 CPU 时间是唯一尚未测量的一点（后备：5 秒短轮询）。
- zh 经理建议: 方案 A 加多应用模型，在 v0.4.0 稳定之后开始。这只是建议；由你用按钮回答。
- zh If approved: 我把 R-068 从阻塞改为待办并写入你的回答（你确认模型后再把该行改写成多应用模型），核心、LINE 提供方与中转交给后端工程师，设置页与设置指南交给前端工程师，最后请你用真实账号测试。 zh If denied: R-068 保持阻塞，什么都不变。

- Owner note: APPROVED 2026-12-22 (issue #150): "Approve. (1) Start now, right after R-119 (LINE must use the R-119 error kinds). (2) One chat app per box first (CHAT_PROVIDER=line or telegram). (3) Option A: the Cloudflare Worker relay that the box polls outbound. Build and test everything with the fake provider first; tell me on the report site when you need my LINE Official Account, channel secret, access token and Cloudflare account for the real test." Manager: R-068 moved from blocked to todo and rewritten: one chat app per box (`CHAT_PROVIDER=telegram|line`, no multi-app fan-out yet), Option A long-poll relay in `relay/line/`, starts after R-119; the real-account test is requested on the site when the fake-provider build is done.

- Owner correction 2026-12-22: point (2) of the approved reply ("one chat app per box first, CHAT_PROVIDER=line or telegram") was a mistake in the suggested wording, not the owner's plan. The owner confirms model (3) as written in What: every configured chat app runs at the same time, each account can link several apps, every message fans out to every linked chat, unlink per app, Telegram unchanged. Points (1) start right after R-119 and Option A stay approved. R-068 is rewritten to the multi-app model (SPEC change log 2026-12-22); the LINE provider, relay and screens built with fakes are kept and the core is reworked; Q-R068-designer-3 no longer applies.
- zh Owner correction: 2026-12-22 更正：批准回复第 (2) 点（“先一台设备一个聊天应用，CHAT_PROVIDER=line 或 telegram”）是建议措辞的错误，不是负责人的计划。负责人确认 What 中第 (3) 点的模型：所有已配置的聊天应用同时运行，每个账户可绑定多个应用，每条消息扇出到所有已绑定的聊天，按应用分别解除绑定，Telegram 不变。第 (1) 点（R-119 之后立即开始）与方案 A 仍然批准。R-068 已改写为多应用模型；用假提供方做好的 LINE 提供方、中转与界面保留，只改核心；Q-R068-designer-3 不再适用。

### A-019 [x] Approve stable v0.4.0 after you have tested v0.4.0-rc.4 on a box — 2026-12-14 — requested by manager
- What: **Candidate now: `v0.4.0-rc.4`** (local tag on e927e3e, not pushed; run `git push origin main`, then `git push origin v0.4.0-rc.4`, and test it on a box with `UPDATE_CHANNEL=beta`). Since rc.3 it adds R-117 (New Accounts switch on Administration; **Breaking:** `REGISTRATION_MODE` is no longer read), R-118 (home address with QR code; LAN sign-in), R-113 (archive only for a folder or above your Settings limit; share sheet on phones) and R-111 (System Update in Photos). Still in review: R-093, R-103, R-107..R-118. If you find nothing, the stable tag goes on rc.4's commit. Original request: approve me to tag the stable `v0.4.0` (local tag on the same commit as `v0.4.0-rc.1`, or on a newer one if fixes landed after your test). Push order stays with you: `git push origin main`, then `git push origin v0.4.0` (a stable release is not a pre-release, so every stable box then picks it up through OTA). Approve **only after** you have run rc.1 on a box with `UPDATE_CHANNEL=beta` (steps in report 2026-12-14-1500-release-v040-rc1). **What is in it:** everything since v0.3.1 (2026-11-30): Google sign-in through Firebase (R-073, R-097, R-101, R-095), member chat links and forgot password (R-091, R-092), devices, sessions and new-device alerts (R-094, R-103, R-106), password-confirmed Google link (R-093), Photos with albums, places and a map split view (R-077, R-078, R-099, R-104), media playback and previews (R-076, R-082, R-083, R-096), file-area interaction (R-084..R-088, R-098, R-105), folder colors (R-081), log language (R-079), a fix for registrations bypassing approval (R-090), and the Setup pages and questions on the report site (R-100, R-102). **Still in review (not yet accepted by you):** R-093 (real Google not tried with an unverified password account) and R-103 (security follow-ups, approval code). **Breaking:** everyone signs in again after the update (sessions, R-094); new-device approval needs a 4-digit code (R-103); Google sign-in onto an unverified password account needs that password (R-093); admin reset links last 15 minutes.
- Why: you decided on 2026-12-14 that every release goes out as a release candidate first and as stable only after you approve (R-040). Nothing has been released since v0.3.1, and 22 requirements are waiting in CHANGELOG.
- Risk: low to medium. Every user is signed out once. The migrations (up to 24) change the database, and OTA keeps a database backup and rolls back a release that fails to start 3 times. The real Google link, a real phone and the real chat bot are the parts that only your own test can prove.
- Manager recommendation: wait until rc.1 has run on your box for a day or two (sign in again, link a chat, approve a new device with the code, open Photos and the map), accept or reject R-093 and R-103, then approve. If you find a bug I cut `v0.4.0-rc.2` instead.
- If approved: I tag `v0.4.0` locally on the tested commit (version and CHANGELOG already match, or I bump them in one commit), update the Overview and tell you to run `git push origin v0.4.0`. If denied: no stable tag; say what must change and I fix it and cut the next rc.
- Update 2026-12-20: the candidate to test is now `v0.4.0-rc.3` (local tag on 78eda13; push with `git push origin main` then `git push origin v0.4.0-rc.3`). Since rc.1 it adds R-107..R-109 (one-line install, Ubuntu drive setup, uninstall) and your six rc.2 requests R-110..R-115 plus R-116 (release needs all three packages). **More Breaking:** the update API moved from `/admin/update*` to `/update*` on the member session (R-111); map keys are read only from the main `.env`, `maps.env` is gone (R-115); admin refusals carry new error codes (R-112). The stable tag would go on rc.3's commit if you find nothing.
- Update 2026-12-20 (later): rc.3 is released (you pushed it). The candidate is now `v0.4.0-rc.4` (local tag on e927e3e; push `git push origin main`, then `git push origin v0.4.0-rc.4`). It adds your rc.3 answers: R-117 (registration mode in the database, New Accounts switch on Administration), R-118 (home address with QR code, per-request Secure cookie, installer opens the home network with a `.local` address), R-113 (archive only for a folder or above your Settings limit; share sheet on phones; folder picker on Chrome/Edge) and R-111 (System Update in Photos). **More Breaking:** `REGISTRATION_MODE` is no longer read from `.env`; choose the mode on the Administration page after updating. **Still in review:** R-093, R-103, R-107..R-118. The stable tag would go on rc.4's commit if you find nothing.
- zh title: 在你测试过 v0.4.0-rc.4 后，批准稳定版 v0.4.0
- zh Update: 2026-12-20 更新：现在要测试的候选版是 `v0.4.0-rc.3`（本地标签，提交 78eda13；推送顺序：`git push origin main`，再 `git push origin v0.4.0-rc.3`）。自 rc.1 起新增 R-107 至 R-109（一行安装、Ubuntu 硬盘向导、卸载）以及你在 rc.2 后提出的六项 R-110 至 R-115，另有 R-116（三个平台齐全才发布）。**新增破坏性变更：**更新 API 从 `/admin/update*` 改为成员会话下的 `/update*`（R-111）；地图密钥只从主 `.env` 读取，`maps.env` 已删除（R-115）；管理接口拒绝时返回新的错误码（R-112）。如果你没发现问题，稳定版标签就打在 rc.3 的提交上。
- zh Update 2: 2026-12-20 再次更新：rc.3 已发布（你已推送）。现在的候选版是 `v0.4.0-rc.4`（本地标签，提交 e927e3e；推送顺序：`git push origin main`，再 `git push origin v0.4.0-rc.4`）。它包含你对 rc.3 的回答：R-117（注册模式存数据库，管理页新账号开关）、R-118（带二维码的家庭地址、按请求决定 Secure Cookie、安装程序开放家庭网络并提供 `.local` 地址）、R-113（只有含文件夹或超过设置中的上限才打包；手机走分享面板；Chrome/Edge 可选文件夹）和 R-111（照片中的系统更新）。**新增破坏性变更：**不再读取 `.env` 中的 `REGISTRATION_MODE`，更新后请在管理页选择模式。**仍待验收：**R-093、R-103、R-107 至 R-118。如果你没发现问题，稳定版标签就打在 rc.4 的提交上。
- zh What: **当前候选版：`v0.4.0-rc.4`**（本地标签，提交 e927e3e，未推送；请执行 `git push origin main`，再 `git push origin v0.4.0-rc.4`，并在 `UPDATE_CHANNEL=beta` 的设备上测试）。自 rc.3 起新增 R-117（管理页新账号开关；**破坏性：**不再读取 `REGISTRATION_MODE`）、R-118（带二维码的家庭地址；局域网登录）、R-113（只有含文件夹或超过设置中的上限才打包；手机走分享面板）和 R-111（照片中的系统更新）。仍待验收：R-093、R-103、R-107 至 R-118。如果没发现问题，稳定版标签就打在 rc.4 的提交上。原始请求：批准我打稳定版 `v0.4.0` 的本地标签（与 `v0.4.0-rc.1` 同一提交；若测试后又有修复，则打在更新的提交上）。推送仍由你执行：先 `git push origin main`，再 `git push origin v0.4.0`（稳定版不是预发布，推送后所有稳定通道的设备都会通过 OTA 收到）。请**在**你用 `UPDATE_CHANNEL=beta` 的设备跑过 rc.1 **之后**再批准（步骤见报告 2026-12-14-1500-release-v040-rc1）。**包含内容：**自 v0.3.1（2026-11-30）以来的全部改动：通过 Firebase 的 Google 登录（R-073、R-097、R-101、R-095）、成员聊天绑定与忘记密码（R-091、R-092）、设备、会话与新设备提醒（R-094、R-103、R-106）、用密码确认的 Google 关联（R-093）、带相册、地点和地图分屏的照片（R-077、R-078、R-099、R-104）、媒体播放与预览（R-076、R-082、R-083、R-096）、文件区交互（R-084 至 R-088、R-098、R-105）、文件夹颜色（R-081）、日志语言（R-079）、修复注册绕过审批（R-090），以及报告网站上的设置页与问题页（R-100、R-102）。**仍待你验收：**R-093（未用真实 Google 配合未验证密码账户试过）和 R-103（安全后续、批准验证码）。**破坏性变更：**更新后所有人需要重新登录（会话，R-094）；新设备批准需要 4 位验证码（R-103）；用 Google 登录到未验证的密码账户需要输入该账户密码（R-093）；管理员重置链接 15 分钟有效。
- zh Why: 你在 2026-12-14 决定：每次发布先出候选版，稳定版必须经你批准（R-040）。自 v0.3.1 以来没有发布过，CHANGELOG 里积压了 22 项需求。
- zh Risk: 低到中。每位用户会被登出一次。迁移（到第 24 个）会改动数据库；OTA 会备份数据库，并在新版本连续 3 次启动失败时回滚。真实的 Google 关联、真实手机和真实聊天机器人只有你亲自测试才能证明。
- zh 经理建议: 等 rc.1 在你的设备上运行一两天（重新登录、绑定聊天、用验证码批准新设备、打开照片和地图），验收或驳回 R-093 和 R-103，再批准。如果发现问题，我会改出 `v0.4.0-rc.2`。
- zh If approved: 我在测试过的提交上本地打 `v0.4.0` 标签（版本号与 CHANGELOG 已一致，否则用一次提交改好），更新概览，并提醒你执行 `git push origin v0.4.0`。 zh If denied: 不打稳定版标签；请告诉我要改什么，我修复后打下一个候选版。

- Owner note: APPROVED 2026-12-21 (issue #146, no note). The owner also accepted R-093, R-103 and R-107..R-118 (except R-114, reopened in #140, and the new R-117 Open confirmation). Manager: `v0.4.0` tagged locally on the rc.4 content (only the version bump and CHANGELOG on top; the R-114 fix goes into the next rc, it was not in what you tested). Push: `git push origin main`, then `git push origin v0.4.0`.
### A-020 [x] Cut v0.4.0-rc.2 now so the Ubuntu install fixes can be installed (R-108) — 2026-12-14 — requested by manager
- What: approve me to bump to `0.4.0-rc.2`, turn `[Unreleased]` into its section and tag `v0.4.0-rc.2` locally (not pushed). It carries the NTFS/FUSE exFAT detection, the clear unusable-drive error, the wait-for-drive behaviour on installed boxes, the guided `setup-drive.sh` (attached to the release) and the install wizard (R-107 install scripts too).
- Why: the release rule does not fire by itself (2 requirements since rc.1, no Breaking entry), but without a tag `setup-drive.sh` is not a release asset and your box would run the old detector on update. You hit the problem in practice.
- Risk: low. Only the installer scripts and the drive-selection code changed; an installed box without a drive now waits instead of using the SD card (data on an old `dev_drive` stays where it is; the Installation page explains moving it).
- Manager recommendation: approve.
- If approved: I cut the tag, tell you to run `git push origin main` then `git push origin v0.4.0-rc.2`. If denied: no tag; the fixes wait for the normal rule.
- zh title: 现在打 v0.4.0-rc.2，让 Ubuntu 安装修复可以装上（R-108）
- zh What: 批准我把版本升到 `0.4.0-rc.2`，把 `[Unreleased]` 变成对应小节，并在本地打 `v0.4.0-rc.2` 标签（不推送）。内容：NTFS / FUSE exFAT 识别、清晰的“硬盘不可用”错误、已安装设备等待硬盘、向导脚本 `setup-drive.sh`（作为发布附件）和安装向导（含 R-107 的安装脚本）。
- zh Why: 按发布规则不会自动触发（自 rc.1 起 2 项需求，无破坏性条目），但没有标签，`setup-drive.sh` 就不是发布附件，你的设备更新后仍会用旧的探测代码。你已经在实际中遇到了这个问题。
- zh Risk: 低。只改了安装脚本和选盘代码；没有硬盘的已安装设备现在会等待而不是用 SD 卡（旧 `dev_drive` 里的数据原地不动，Installation 页说明如何迁移）。
- zh 经理建议: 批准。
- zh If approved: 我打标签，并提醒你先 `git push origin main`，再 `git push origin v0.4.0-rc.2`。 zh If denied: 不打标签；修复等待常规规则。
- Owner note: APPROVED 2026-12-17 (issue #117) and again 2026-12-20 (issue #120, no note). v0.4.0-rc.2 was tagged on a0e2b45 on 2026-12-17; nothing new to do.

### A-021 [x] Recover the v0.4.0-rc.2 release: re-run the failed macOS job (owner action) — 2026-12-18 — requested by manager
- What: the GitHub release for `v0.4.0-rc.2` was never published. In run 50082497888 the two Linux builds passed, the macOS build (`aarch64-apple-darwin` on `macos-latest`) was cancelled after 15 minutes with no steps and no log ("The job was not acquired by Runner of type hosted even after multiple attempts", plus GitHub's notice about macOS arm64 capacity), and `publish` was skipped because it needs every build. So no release exists for rc.2: Linux boxes on `UPDATE_CHANNEL=beta` cannot see it either. Recovery, run by you (publishing is your call): `gh run rerun 50082497888 --failed` (or the Actions page, "Re-run failed jobs"). It re-runs only the macOS build and then `publish`. If the macOS runner is still unavailable, try again later. The tag is not touched.
- Why: rc.1's macOS job took about 6.5 minutes on 2026-12-14; this time GitHub had no macOS arm64 runner. It is infrastructure capacity, not our code (no compile step ran).
- Risk: low. A re-run uses the same tag and commit, so it builds exactly what you tagged. I have not seen it succeed; I will say "fixed" only after `gh run list -w release` shows success and the release exists.
- Manager recommendation: approve, then re-run now (and again later if the runner is busy).
- If approved: you run the command; I check the run and the release in my next session and tell you. If denied: rc.2 stays unpublished.
- zh title: 恢复 v0.4.0-rc.2 发布：重跑失败的 macOS 任务（由你执行）
- zh What: `v0.4.0-rc.2` 的 GitHub Release 没有发布。运行 50082497888 中两个 Linux 构建成功，macOS 构建（`macos-latest` 上的 `aarch64-apple-darwin`）等了 15 分钟后被取消，没有任何步骤和日志（“The job was not acquired by Runner of type hosted even after multiple attempts”，并附 GitHub 关于 macOS arm64 容量的提示），`publish` 因依赖全部构建而被跳过。所以 rc.2 没有任何发布：使用 `UPDATE_CHANNEL=beta` 的 Linux 设备也看不到它。恢复方法由你执行（发布由你决定）：`gh run rerun 50082497888 --failed`（或 Actions 页面的 “Re-run failed jobs”）。它只重跑 macOS 构建，然后运行 `publish`。若 macOS 运行器仍不可用，稍后再试。标签不会被改动。
- zh Why: rc.1 的 macOS 任务 2026-12-14 用了约 6.5 分钟；这次 GitHub 没有可用的 macOS arm64 运行器。这是基础设施容量问题，不是我们的代码（没有任何编译步骤运行）。
- zh Risk: 低。重跑使用同一标签和提交，构建的就是你打的标签。我还没看到它成功；只有在 `gh run list -w release` 显示成功且发布存在后，我才会说“已修复”。
- zh 经理建议: 批准，然后现在重跑（运行器忙就稍后再试）。
- zh If approved: 你执行命令；我在下一次会话检查运行和发布并告诉你。 zh If denied: rc.2 保持未发布。
- Owner note: APPROVED 2026-12-20 (issue #118, no note). Result checked 2026-12-20: run 50082497888 now shows build (aarch64-apple-darwin), both Linux builds and publish green; the owner installed v0.4.0-rc.2 on Ubuntu. Fixed.

### A-022 [x] Make the release workflow tolerate a missing macOS runner — choose a variant — 2026-12-18 — requested by manager
- What: pick one variant (name it in the issue note). I changed nothing in `.github/workflows/release.yml` yet. **Variant 1 (do nothing):** keep "all three builds or no release"; re-run by hand as in A-021. Safest, no code change; a macOS capacity outage delays Linux boxes too. **Variant 2 (pin the label):** use `macos-14` (or `macos-15`) instead of `macos-latest`. One-line change, nothing published differently. Honest limit: I could not verify that another label has separate capacity (GitHub's notice talks about "macOS arm64 runners" in general, so all arm64 labels may queue together). Cross-building `aarch64-apple-darwin` on an Intel macOS runner is also possible, but then the binary cannot run its own `--self-test` on the runner (so the build would no longer prove the macOS binary starts) and Intel labels are being retired; I do not recommend it. **Variant 3 (partial release, my recommendation together with a pin):** `fail-fast: false`, `publish` runs when at least one build passed (and the run was not cancelled by a person), and the release notes and the job summary list the missing targets in a warning. The workflow run itself ends red (the failed build is shown as failed, never as success). Linux boxes update normally: `make_manifest.py` builds the manifest from the tarballs that exist (dry-run with only the two Linux tarballs: manifest lists exactly those two targets), and the updater skips a manifest with no entry for the box's own target (`NoPackage`, test `min_from_and_missing_target` covers that branch for a manifest that lacks the box's target; the reverse shape of this case, not this exact one). macOS boxes simply do not see that version, and a fresh macOS install fails with "no package for this target" until the build is attached. To attach it later I would add a `workflow_dispatch` input `tag` to the workflow: it builds the macOS target for that existing tag, uploads the tarball with `gh release upload`, regenerates the manifest from all tarballs of the release and re-signs it (the release's `manifest.json` and `.minisig` are replaced; tags are never moved). Cost: a release can exist without macOS for a while, and the manifest of an existing release is replaced once more (same signing key, same code path as `publish`). I need your choice because it changes what gets published.
- Why: a single macOS capacity problem blocked the Linux release and nobody noticed for 9 hours.
- Risk: Variant 3 is the only one that publishes a partial release; its main risk is a mistake in the attach-later job, which only a real tag push (or a dispatch on a test tag) exercises: I cannot run GitHub Actions locally, and `actionlint` is not installed here, so the YAML would be reviewed by reading plus a Python YAML parse.
- Manager recommendation: Variant 3 (partial publish plus the attach-later input), with the `macos-14` pin added only if you want to try it. Until you choose, nothing changes.
- If approved: I name the variant in the next cycle's note and delegate the workflow change to backend-engineer (packaging), verify by review, YAML parse and a manifest dry-run, add a CHANGELOG entry, and tell you what only a real push can prove. If denied: Variant 1, the workflow stays as it is.
- zh title: 让发布工作流能容忍缺少 macOS 运行器 —— 请选择方案
- zh What: 请在议题备注里写明所选方案。我还没有改 `.github/workflows/release.yml`。**方案 1（不改）：**保持“三个构建都成功才发布”，按 A-021 手动重跑。最稳妥，不改代码；macOS 容量故障会连带拖住 Linux 设备。**方案 2（固定标签）：**用 `macos-14`（或 `macos-15`）代替 `macos-latest`。一行改动，发布内容不变。坦率的局限：我无法证实另一个标签有独立容量（GitHub 的提示泛指 “macOS arm64 运行器”，所有 arm64 标签可能一起排队）。也可以在 Intel macOS 运行器上交叉编译 `aarch64-apple-darwin`，但这样二进制无法在运行器上执行自己的 `--self-test`（构建就不再证明 macOS 二进制能启动），而且 Intel 标签正在下线；我不推荐。**方案 3（部分发布，我的推荐，可再加固定标签）：**`fail-fast: false`，只要至少一个构建成功且运行不是被人取消，`publish` 就运行，发布说明和任务摘要用醒目的警告列出缺少的目标。整个工作流运行仍然显示红色（失败的构建显示为失败，绝不显示成功）。Linux 设备正常更新：`make_manifest.py` 按已有的安装包生成清单（我用仅含两个 Linux 安装包的目录做了演练：清单恰好只有这两个目标），更新程序会跳过没有本机目标条目的清单（`NoPackage`，测试 `min_from_and_missing_target` 覆盖“清单缺少本机目标”这一分支；形状与本次相反，并非完全相同的情形）。macOS 设备只是看不到该版本，全新安装 macOS 会提示“没有此目标的安装包”，直到补上构建。事后补上的办法：给工作流加 `workflow_dispatch` 输入 `tag`，为该已有标签构建 macOS 目标，用 `gh release upload` 上传安装包，用该发布的全部安装包重新生成并重新签名清单（替换发布里的 `manifest.json` 和 `.minisig`；绝不移动标签）。代价：发布可能有一段时间没有 macOS，已有发布的清单会被再替换一次（同一签名密钥、与 `publish` 相同的代码路径）。因为这会改变发布内容，所以需要你选择。
- zh Why: 一个 macOS 容量问题挡住了 Linux 发布，而且 9 小时没人发现。
- zh Risk: 只有方案 3 会发布不完整的版本；主要风险是“事后补上”任务写错，只有真实的标签推送（或在测试标签上手动触发）才能验证：我无法在本地运行 GitHub Actions，这里也没有安装 `actionlint`，所以 YAML 只能靠阅读和 Python 解析检查。
- zh 经理建议: 方案 3（部分发布加事后补上的输入），只有你想试时才再加 `macos-14` 固定标签。在你选择之前不改任何东西。
- zh If approved: 我在下个周期的备注里写明所选方案，把工作流改动交给后端工程师（打包），通过阅读、YAML 解析和清单演练来验证，加 CHANGELOG 条目，并告诉你哪些只有真实推送才能证明。 zh If denied: 方案 1，工作流保持不变。
- Owner note: APPROVED 2026-12-20 (issue #119): "Variant 1: keep 'all platforms or no release', with re-run by hand (A-021 style). Add a check that the manifest lists exactly the three supported targets before publishing, and have the manager verify the finished release has all three pacakges. Don't ship a release without macOS. You can try the `macos-14` pin as an extra, but it must not change the all-or-nothing rule." → new requirement R-116.

### A-023 [!] No longer needed: v0.5.0-rc.1 carries the Google Maps fix (R-114) — 2026-12-21 — requested by manager
- What: **No longer needed (2026-12-22):** the release rule was met by the Breaking chat-key change, so I tagged `v0.5.0-rc.1` locally; it carries R-114 and R-119 (see A-026). You may deny this one or leave it. Old text: (updated 2026-12-22: you have pushed v0.4.0; the rc would now also carry R-119, quiet chat errors, and the box side of the LINE provider, which stays off unless the LINE keys are set (multi-app rework of R-068 in progress).) Approve me to bump to `0.4.1-rc.1`, turn `[Unreleased]` into its section and tag `v0.4.1-rc.1` locally (not pushed), once the browser e2e suite passes on it. It carries the R-114 fix (the Google loader now waits for Google's own `callback`, so the first map is built) and the R-117 confirmation before switching to Open.
- Why: my release rule waits for 5 requirements or a Breaking entry, and these are only 2. But you can only check the map fix with your real key on your box, and without a tag it never reaches the beta channel.
- Risk: low. Two small UI changes; no migration, no API change. Push order stays with you: `git push origin main`, then `v0.4.0`, then `v0.4.1-rc.1`.
- Manager recommendation: approve. Push v0.4.0 first, so stable boxes get it, then the rc for your beta box.
- If approved: I cut the tag and tell you the push commands. If denied: the fixes wait for the normal rule (5 requirements).
- zh title: 已不需要：v0.5.0-rc.1 已包含 Google 地图修复（R-114）
- zh What: **已不需要（2026-12-22）：**聊天设置项改名这一破坏性变更满足了发布规则，我已在本地打了 `v0.5.0-rc.1` 标签，其中包含 R-114 和 R-119（见 A-026）。这一项你可以拒绝或不理会。旧文字：（2026-12-22 更新：你已推送 v0.4.0；候选版现在还会包含 R-119 安静的聊天错误处理，以及 LINE 提供方的设备端，只有设置了 LINE 的密钥才会启用（R-068 多应用改造进行中）。）批准我把版本升到 `0.4.1-rc.1`，把 `[Unreleased]` 变成对应小节，并在浏览器 e2e 通过后在本地打 `v0.4.1-rc.1` 标签（不推送）。它只包含 R-114 修复（Google 加载器改为等待 Google 自己的 `callback`，第一张地图能正常建立）和 R-117 切换到开放前的确认。
- zh Why: 我的发布规则要等 5 项需求或一个破坏性条目，这里只有 2 项。但地图修复只能由你用真实密钥在你的设备上检查，没有标签就到不了 beta 通道。
- zh Risk: 低。两处小的界面改动；没有迁移，没有 API 变化。推送顺序由你决定：`git push origin main`，然后 `v0.4.0`，再 `v0.4.1-rc.1`。
- zh 经理建议: 批准。先推送 v0.4.0 让稳定通道设备更新，再推送候选版给你的 beta 设备。
- zh If approved: 我打标签并告诉你推送命令。 zh If denied: 修复等待常规规则（5 项需求）。
- Owner note: DENIED 2026-12-23 (issue #151), no note. Closed: v0.5.0-rc.1 carries R-114 and R-117.

### A-024 [ ] Track Cargo.lock and build releases with --locked — 2026-12-22 — requested by manager
- What: `Cargo.lock` is listed in `.gitignore`, so every fresh checkout, including the GitHub release runner, picks the newest compatible versions of every crate on the day it builds. I would (1) remove `Cargo.lock` from `.gitignore` and commit the lockfile the tests pass with today, (2) build releases with `cargo build --release --locked`, so a release contains exactly the tested versions, and (3) have the backend engineer replace the deprecated `rustls::crypto::ring::default_provider()` calls (3 places), which newer rustls 0.23.49 warns about. After that, crate updates happen only on purpose (`cargo update` in a task, tested, CHANGELOG line).
- Why: found today. The team's worktrees resolved rustls 0.23.49 while the main checkout has 0.23.46, so the same commit builds with different code in different places. A release could ship crate versions no test ever ran. Cargo's own guidance is to commit the lockfile for programs.
- Risk: low. No dependency is added or changed beyond what CI already picks; the lockfile adds one tracked file (~150 KB). The rustls change is a one-line call per place.
- Manager recommendation: approve.
- If approved: I delegate (1)-(3) to backend-engineer, check clippy is clean in a fresh worktree and that the release YAML parses, add a CHANGELOG line, and it ships with the next rc. If denied: nothing changes; release builds keep resolving versions on the day.
- zh title: 将 Cargo.lock 纳入版本控制，发布构建使用 --locked
- zh What: `Cargo.lock` 被写在 `.gitignore` 里，所以每次全新检出（包括 GitHub 发布运行器）都会在构建当天选用每个依赖库的最新兼容版本。我打算 (1) 把 `Cargo.lock` 从 `.gitignore` 移除，并提交今天测试通过时的锁文件；(2) 发布用 `cargo build --release --locked` 构建，使发布内容正是测试过的版本；(3) 让后端工程师替换已弃用的 `rustls::crypto::ring::default_provider()` 调用（3 处），较新的 rustls 0.23.49 会对其发出警告。之后依赖升级只会有意进行（在任务中 `cargo update`、测试并写 CHANGELOG）。
- zh Why: 今天发现：团队的工作树解析到 rustls 0.23.49，而主检出是 0.23.46，同一个提交在不同地方用不同代码构建。发布可能带上任何测试都没运行过的依赖版本。Cargo 官方建议程序项目提交锁文件。
- zh Risk: 低。除了 CI 本来就会选用的版本外，不新增也不更换依赖；只是多一个受版本控制的文件（约 150 KB）。rustls 的改动每处一行。
- zh 经理建议: 批准。
- zh If approved: 我把 (1)-(3) 交给后端工程师，在全新工作树里确认 clippy 无警告、发布 YAML 可解析，加 CHANGELOG 条目，随下一个候选版发布。 zh If denied: 什么都不变；发布构建继续在构建当天解析版本。

### A-025 [x] LINE real test next to Telegram: are your LINE and Cloudflare accounts ready? (R-068) — 2026-12-22 — requested by manager
- What: **Progress 2026-12-24: you paired LINE as admin for real** (source run of `agent/manager` on your Mac, Telegram and LINE both configured; the Telegram bot token is still the revoked one, so Telegram itself was not tested). Your setup problems are fixed on the LINE and Telegram Setup pages (pairing body, DNS at the parent provider, workers.dev note, webhook troubleshooting; report 2026-12-25). **Still to test:** a member link, an approval answered in one chat and updated in the other (needs a new Telegram token), a reset link, unlink one app, the quota card. Approve when those are done, or tell me what failed. (asked again 2026-12-22 after the multi-app rework passed with two fake providers.) LINE now runs **next to** Telegram: a box keeps Telegram working and adds LINE when the LINE keys are set. For the real test, on your own accounts, following the Setup page "LINE" (https://report.cia1099.cloudns.ch/setup/line/): (1) a LINE Official Account with a Messaging API channel (channel secret and a long-lived channel access token); (2) the relay deployed once on your Cloudflare account (free plans) at `line.<your-domain>`, with `LINE_CHANNEL_SECRET` and `BOX_KEY` stored as Worker secrets and the LINE webhook pointing at it; (3) a box running the reworked build (the next release candidate on the beta channel, or a source run of `agent/manager`): rename the Telegram key as the Setup page says (`CHAT_BOT_TOKEN` → `CHAT_TELEGRAM_BOT_TOKEN`, delete `CHAT_PROVIDER`) and add the three LINE lines (`CHAT_LINE_CHANNEL_ACCESS_TOKEN`, `CHAT_LINE_RELAY_URL`, `CHAT_LINE_RELAY_KEY`) to `/opt/cloud_home/.env`, then restart. Approve when it is set up (say in the note which box). Never paste a secret into an issue, chat or the repo.
- Why: everything is built and tested with fakes only (two fake apps at once). Only your accounts can prove the LINE webhook, the push, the buttons, the outcome follow-up and the quota reading, and that Telegram keeps working beside LINE.
- Risk: low. Telegram keeps running during the test; links are kept. Every LINE copy of a message counts against the free 200 a month.
- Manager recommendation: a source run or a second box first; your family box after it passes.
- If approved: the tester and I run the live checks with you (pair on each app, link a member on both, a new-device approval answered in one chat and updated in the other, a reset link, unlink one app, the quota card), fix what fails, then mark the LINE Setup page as working. If denied: everything stays built and tested with fakes; R-068 waits.
- zh title: LINE 与 Telegram 并行的真实测试：你的 LINE 与 Cloudflare 账号准备好了吗？（R-068）
- zh What: **2026-12-24 进展：你已真实完成 LINE 管理员配对**（在你的 Mac 上源码运行 `agent/manager`，同时配置了 Telegram 和 LINE；Telegram 机器人令牌仍是已吊销的那个，所以 Telegram 本身没有测试）。你在设置过程中遇到的问题已在 LINE 和 Telegram 设置页修好（配对请求体、上级 DNS 服务商的 DNS、workers.dev 说明、webhook 排错；报告 2026-12-25）。**还要测试：**成员绑定、在一个聊天里回答审批并看另一个聊天更新（需要新的 Telegram 令牌）、重置链接、解除一个应用、用量卡。这些做完后请批准，或告诉我哪里失败了。（多应用改造用两个假提供方测试通过后，于 2026-12-22 重新提问。）现在 LINE 与 Telegram **同时**运行：设备保留 Telegram，设置了 LINE 的密钥后再加上 LINE。真实测试请按设置页“LINE”（https://report.cia1099.cloudns.ch/setup/line/）在你自己的账号上准备：(1) 一个 LINE 官方账号及 Messaging API 频道（channel secret 和长期 channel access token）；(2) 在你的 Cloudflare 账号（免费方案）上部署一次中转服务到 `line.<your-domain>`，把 `LINE_CHANNEL_SECRET` 和 `BOX_KEY` 存为 Worker 密钥，并让 LINE webhook 指向它；(3) 一台运行改造后版本的设备（beta 频道的下一个候选版，或 `agent/manager` 的源码运行）：按设置页把 Telegram 的设置改名（`CHAT_BOT_TOKEN` → `CHAT_TELEGRAM_BOT_TOKEN`，删除 `CHAT_PROVIDER`），并在 `/opt/cloud_home/.env` 中加入三行 LINE 设置（`CHAT_LINE_CHANNEL_ACCESS_TOKEN`、`CHAT_LINE_RELAY_URL`、`CHAT_LINE_RELAY_KEY`），然后重启。准备好后请批准（在备注里写明是哪台设备）。切勿把任何密钥贴到议题、聊天或仓库里。
- zh Why: 目前一切都只用模拟环境（两个假应用同时运行）构建和测试过。只有你的账号能证明 LINE 的 webhook、推送、按钮、结果跟进消息和用量读取，以及 Telegram 在 LINE 旁边照常工作。
- zh Risk: 低。测试期间 Telegram 照常运行，绑定都保留。每条发到 LINE 的副本都计入每月免费 200 条。
- zh 经理建议: 先用源码运行或第二台设备，通过后再用家里的设备。
- zh If approved: 测试员和我与你一起做实测（在每个应用里配对、成员同时绑定两个应用、在一个聊天里回答新设备审批并看另一个聊天更新、重置链接、解除一个应用、用量卡），修复失败项，然后把 LINE 设置页标为可用。 zh If denied: 一切保持用模拟环境构建和测试；R-068 等待。
- Owner note: APPROVED 2026-12-25 (issue #156): "I tested real LINE and Telegram on a development build from source (agent/manager, run_dev.sh): admin pairing works on both apps. The real keys for both apps are on this dev Mac [in the chat settings file that run_dev.sh loads]. The team may use it for the live checks, only on this Mac: read it only through run_dev.sh, never print, copy, commit or quote the values, and never put them on the site. Keep LINE pushes few (the free plan allows 200 a month). When a check needs me to press a button or read a code in LINE or Telegram, ask me on the report site and tell me when." (The note's list of other checks tried was left as the template placeholder, so only admin pairing on both apps is recorded as tested.)

### A-026 [x] Approve stable v0.5.0 after you have tested v0.5.0-rc.1 on a box — 2026-12-22 — requested by manager
- What: **Candidate: `v0.5.0-rc.1`** (local tag on 5417c3b, not pushed; run `git push origin main`, then `git push origin v0.5.0-rc.1`, and test it on a box with `UPDATE_CHANNEL=beta`). Since v0.4.0 it adds: chat apps side by side (R-068 multi-app: Telegram and LINE at once, links per account and app, every message to every linked chat with the first answer winning, unlink per app, errors per app, Settings → Chat Apps and per-app Administration blocks); quiet, self-healing chat errors (R-119); the Google Maps loader fix (R-114); the New Accounts confirmation (R-117, done). **Breaking:** after the update, rename `CHAT_BOT_TOKEN` to `CHAT_TELEGRAM_BOT_TOKEN` and delete `CHAT_PROVIDER` in `/opt/cloud_home/.env` (copy-paste command on the Telegram Setup page); until then chat stays off. **Still in review or not real-tested:** R-114 and R-119 are in review; R-068's LINE is tested with fakes only (A-025), and Telegram after the rework also only with fakes, so please check Telegram on your box: one new-device approval and one reset link. Approve to let me tag stable `v0.5.0` on the tested commit (or on a newer rc if fixes land).
- Why: every release goes out as a release candidate first and as stable only after you approve (R-040). The release rule was met by the Breaking chat-key change.
- Risk: medium for chat: the Telegram path was reworked. Apart from R-114 and R-119 every other area is unchanged since v0.4.0. All suites pass on the tag (cargo 550, web app 594, browser e2e 386/386, update 100, install 460, drive setup 126).
- If approved: I tag `v0.5.0` locally on the approved commit (not pushed); you push it. If denied: tell me what failed; I fix it and cut rc.2.
- zh title: 在设备上测试 v0.5.0-rc.1 后批准稳定版 v0.5.0
- zh What: **候选版：`v0.5.0-rc.1`**（本地标签，位于 5417c3b，未推送；先运行 `git push origin main`，再运行 `git push origin v0.5.0-rc.1`，然后在设置了 `UPDATE_CHANNEL=beta` 的设备上测试）。相比 v0.4.0 新增：多个聊天应用同时运行（R-068 多应用：Telegram 与 LINE 同时运行，每个账户每个应用一条绑定，每条消息发到所有已绑定的聊天、先回答的为准，按应用解除绑定，按应用记录错误，设置里的“聊天应用”和管理页按应用分块）；安静、可自愈的聊天错误处理（R-119）；Google 地图加载修复（R-114）；新账户确认（R-117，已完成）。**破坏性变更：**更新后在 `/opt/cloud_home/.env` 中把 `CHAT_BOT_TOKEN` 改名为 `CHAT_TELEGRAM_BOT_TOKEN` 并删除 `CHAT_PROVIDER`（Telegram 设置页有可复制的命令）；改好之前聊天保持关闭。**仍待验收或未经真实测试：**R-114、R-119 待验收；R-068 的 LINE 只用模拟环境测过（A-025），改造后的 Telegram 也只用模拟环境测过，所以请在设备上检查 Telegram：一次新设备审批和一个重置链接。批准后我会在测试过的提交上打稳定版 `v0.5.0` 标签（如果有修复则用更新的候选版）。
- zh Why: 你规定每次发布先出候选版，经你批准后才出稳定版（R-040）。这次是聊天设置项改名这一破坏性变更满足了发布规则。
- zh Risk: 聊天部分为中等：Telegram 的流程经过改造；除 R-114 和 R-119 外，其他部分与 v0.4.0 相同。标签上的所有测试均通过（cargo 550、网页应用 594、浏览器 e2e 386/386、更新 100、安装 460、硬盘设置 126）。
- zh If approved: 我在批准的提交上本地打 `v0.5.0` 标签（不推送），由你推送。 zh If denied: 告诉我哪里失败了；我修复后出 rc.2。
- Owner note: APPROVED 2026-12-25 (issue #154): "Skip the rc. Tag stable v0.5.0 on the commit I tested (source run of agent/manager, 2026-12-25) with the Setup-page fixes. I tested LINE pairing and Telegram on that build." Done: version bump commit on top of that tree, `v0.5.0` tagged locally (not pushed).

### A-027 [!] Re-run the failed macOS job of the v0.5.0-rc.1 release — 2026-12-23 — requested by manager
- What: the release run for `v0.5.0-rc.1` (run 51091149756) failed: job `build (aarch64-apple-darwin, macos-latest)` says "The job was not acquired by Runner of type hosted even after multiple attempts" (GitHub had no macOS arm64 runner free). The two Linux builds passed, and `publish` was skipped, so there is no GitHub Release for v0.5.0-rc.1 yet. The fix is on GitHub, not in the code: open the run and tap "Re-run failed jobs" (or `gh run rerun 51091149756 --failed -R cia1099/cloud_home`). Approve after you have re-run it, or approve to tell me to wait for your re-run.
- Why: I may not re-run, push or publish releases. This is the same capacity failure as A-021; your rule (A-022) keeps "all platforms or no release", so the release waits for the macOS build.
- Risk: none for the code. If the runner stays busy, re-run later.
- Manager recommendation: re-run the failed jobs; then I check that the release lists all three packages (R-116).
- If approved: on the next cycle I check the new run and `gh release view v0.5.0-rc.1` for the three packages and report it. If denied: the rc stays unpublished; tell me what you want instead.
- zh title: 重新运行 v0.5.0-rc.1 发布中失败的 macOS 任务
- zh What: `v0.5.0-rc.1` 的发布运行（51091149756）失败：任务 `build (aarch64-apple-darwin, macos-latest)` 显示 "The job was not acquired by Runner of type hosted even after multiple attempts"（GitHub 当时没有空闲的 macOS arm64 运行器）。两个 Linux 构建通过，`publish` 被跳过，所以 v0.5.0-rc.1 还没有 GitHub Release。修复在 GitHub 上而不在代码里：打开该运行并点 "Re-run failed jobs"（或运行 `gh run rerun 51091149756 --failed -R cia1099/cloud_home`）。重新运行后请批准，或批准表示让我等待你重新运行。
- zh Why: 我不能重新运行、推送或发布版本。这与 A-021 是同一种容量故障；你的规则（A-022）要求“所有平台齐全才发布”，所以发布要等 macOS 构建。
- zh Risk: 对代码没有风险。如果运行器仍然繁忙，稍后再重新运行。
- zh 经理建议: 重新运行失败的任务；之后我检查发布是否列出全部三个安装包（R-116）。
- zh If approved: 下个周期我检查新的运行和 `gh release view v0.5.0-rc.1` 是否有三个安装包，并在报告中说明。 zh If denied: 候选版保持未发布；请告诉我你想怎么做。
- Owner note: DENIED 2026-12-25 (issue #155): "Skip v0.5.0-rc.1; I'm not re-running it." The rc stays unpublished; stable v0.5.0 replaces it (A-026).

### A-028 [x] LINE + Telegram hands-on check on your Mac, about 7 LINE messages (R-068) — 2026-12-25 — requested by manager
- What: the rest of the real test needs your phone, because only you can tap the buttons and read the codes. Do it whenever it suits you; the team prepared everything and does not need to be online. Start the box with `./run_dev.sh` on your Mac (it now includes today's LINE reserve change), use one member account that is not your admin account, and go through: (1) Settings → Chat Apps: connect **Telegram** and **LINE** for that member. (2) Sign in as that member from a private browser window (a new device): the approval arrives in both chats; tap Approve in **Telegram**, type the code; LINE should then get a short "Approved in Telegram" follow-up, and tapping the old LINE button answers "already decided" (that answer is a push, so it costs one LINE message). (3) Sign out, then "Forgot password?" for that member: the reset link arrives in both chats; open one. (4) Settings → Chat Apps: Unlink **LINE**; Telegram stays connected. Sign in once more from a new private window: only Telegram gets the request. (5) Administration → Chat → Monthly LINE Messages: the card shows the used count and "the last N messages are kept" (N = 5 for one or two members on LINE). This uses about 7 of the 200 free LINE messages.
- Found by the tester today (read-only, nothing sent): on your Mac's dev box **LINE is connected** (1 admin paired, 1 member linked, 9 of 200 used this month, reserve 5), but **Telegram shows "temporary failure" and 0 paired admins**, and it did not connect within a minute. Before step 1, check that the Telegram token in your chat settings file is the new one and pair Telegram as admin again if Administration shows no admin (Setup page "Telegram"). Say in your note if Telegram works for you.
- Why: your approval of A-025 allows the live checks, but each of these needs a tap or a code on your phone. Everything else (the quota reading, both apps connected) the tester checks read-only without sending anything.
- Risk: low. About 7 LINE pushes; nothing is deleted; your admin pairing stays.
- Manager recommendation: do all five in one sitting (about 10 minutes).
- If approved: approve with a note listing which steps worked and which failed (for example "1-5 ok" or "3 failed: no link in LINE"). I mark the LINE Setup page as working, set R-068 to review, and fix anything that failed. If denied: R-068 stays doing with fake-provider tests only; tell me what to change.
- zh title: 在你的 Mac 上实际操作检查 LINE + Telegram，约用 7 条 LINE 消息（R-068）
- zh What: 剩下的真实测试需要你的手机，因为只有你能点按钮、看验证码。你方便时再做即可；团队已准备好一切，不需要同时在线。在 Mac 上用 `./run_dev.sh` 启动设备（已包含今天的 LINE 预留改动），用一个不是管理员的成员账户，依次：(1) 设置 → 聊天应用：为该成员连接 **Telegram** 和 **LINE**。(2) 在浏览器隐私窗口里以该成员登录（新设备）：两个聊天都会收到审批请求；在 **Telegram** 里点批准并输入验证码；随后 LINE 应收到一条简短的“已在 Telegram 批准”跟进消息，再点 LINE 里的旧按钮会回答“已处理”（这条回答是推送，会用掉一条 LINE 消息）。(3) 退出登录，为该成员点“忘记密码？”：两个聊天都会收到重置链接；打开其中一个。(4) 设置 → 聊天应用：解除 **LINE**；Telegram 保持连接。再从新的隐私窗口登录一次：只有 Telegram 收到请求。(5) 管理 → 聊天 → 每月 LINE 消息：卡片显示已用条数和“保留最后 N 条”（LINE 上有一两位成员时 N = 5）。共约使用 200 条免费 LINE 消息中的 7 条。
- zh 测试员今天发现（只读，未发送任何消息）：你 Mac 上的开发设备里 **LINE 已连接**（1 位管理员已配对，1 位成员已绑定，本月已用 200 条中的 9 条，预留 5 条），但 **Telegram 显示“暂时故障”，已配对管理员为 0**，一分钟内也没有连上。第 1 步之前，请确认聊天设置文件里的 Telegram 令牌是新的；如果管理页显示没有管理员，请按设置页“Telegram”重新配对管理员。如果 Telegram 对你来说是正常的，请在备注里说明。
- zh Why: 你批准 A-025 允许做实测，但这些步骤每一步都需要在你手机上点按或输入验证码。其余部分（用量读取、两个应用都已连接）由测试员只读检查，不发送任何消息。
- zh Risk: 低。约 7 条 LINE 推送；不删除任何东西；你的管理员配对保持不变。
- zh 经理建议: 一次做完五步（约 10 分钟）。
- zh If approved: 批准时在备注里写明哪些步骤成功、哪些失败（例如“1-5 都正常”或“3 失败：LINE 里没有链接”）。我会把 LINE 设置页标为可用，把 R-068 设为待验收，并修复失败项。 zh If denied: R-068 保持进行中，只有模拟提供方测试；请告诉我要改什么。
- Owner note: ANSWERED 2026-12-31 through Q-R068-manager-1 (issue #163), option 3: all of them worked. "You're doing well this job. I had tested the functions. However, you can also test the real situations. Maybe I missed somthing I havn't noticed". The hands-on steps are not asked again; the tester does one more real check with the owner's keys on the dev Mac. APPROVED 2026-12-31 (issue #170): "all ok, I had setup LINE successfully".

### A-029 [ ] WeChat: try Tencent's personal bot for one week before building anything (proposed R-122) — 2026-12-26 — requested by manager
- What: choose the WeChat route. **A (recommended): a one-week trial of Tencent's personal bot (iLink / WeChat ClawBot)** with your family's real accounts, using a small throwaway script outside the product. Only if it passes do I add R-122 and build it. **B:** WeCom smart robot (buttons, can write first, but everyone installs WeCom and it needs a WebSocket). **C:** a trial of the official test account through a relay like LINE's (made for testing, several facts unknown). **D:** no WeChat; the family stays on Telegram and LINE. Full plan: report 2026-12-25-1840-wechat-plan.
- Why: no route does everything Telegram and LINE do. A is the only one that stays in ordinary WeChat and needs no company, domain, relay or fixed IP, and it uses the long poll you asked for. But it has no buttons, it can write first only for a limited time after a person's last message, and many users report this month that messages are accepted and never arrive. A week of real use answers that; documents cannot.
- Risk: low for the trial. Each tester scans a QR code and gets a bot chat in WeChat; a bot chat you already use with another AI tool may be replaced. I found no public terms page for the bot, so read the terms WeChat shows when you scan, and stop if they do not suit you. No password, reset link or real family data is sent in the trial.
- If approved: approve = A. To choose B or C, write the letter in the note. I then prepare the script and publish the steps on this site. If denied: D, no WeChat work; the research stays in plan/proposals/wechat.md.
- zh title: 微信：先试用腾讯的个人机器人一周，再决定是否开发（拟议 R-122）
- zh What: 选择微信接入方式。**A（推荐）：用家人的真实微信号试用腾讯的个人机器人（iLink / 微信 ClawBot）一周**，使用产品之外的一次性小脚本；通过后我才加入 R-122 并开发。**B：** 企业微信智能机器人（有按钮，可以主动发消息，但每个人都要安装企业微信，而且需要 WebSocket）。**C：** 试用官方接口测试号，经过类似 LINE 的中转（它是为测试准备的，有几项事实未知）。**D：** 不接入微信，家人继续用 Telegram 和 LINE。完整方案见报告 2026-12-25-1840-wechat-plan。
- zh Why: 没有一种方式能做到 Telegram 和 LINE 的全部功能。只有 A 留在普通微信里，不需要公司、域名、中转或固定 IP，并且使用你要求的长轮询。但它没有按钮，只能在对方最后一次发消息后的有限时间内主动发送，而且本月有许多用户反映消息被接受却没有送达。这一点文档回答不了，真实使用一周可以。
- zh Risk: 试用风险低。每位试用者扫一次二维码，微信里会出现一个机器人聊天；如果你已把它用于其他 AI 工具，原来的连接可能被替换。我没有找到该机器人的公开条款页面，请阅读扫码时微信显示的条款，不合适就停止。试用中不发送密码、重置链接或真实的家庭数据。
- zh If approved: 批准 = A。要选 B 或 C，请在备注里写字母。随后我准备脚本，并把步骤发布在本站。 zh If denied: 即 D，不做微信；研究记录保留在 plan/proposals/wechat.md。

### A-030 [x] Approve stable v0.6.0 after you have tested v0.6.0-rc.2 — 2026-12-30 — requested by manager
- What: **Candidate: `v0.6.0-rc.2`** (local tag, not pushed). To publish it, run `git push origin main`, then `git push origin v0.6.0-rc.2`. Please do not use `git push --tags`: it would also push `v0.6.0-rc.1`, which is skipped for good. **Please test at your home address:** (1) Copy Link in the Share dialog, then paste it; (2) *Download All* of a shared folder, as ZIP and as tar.gz; (3) the strip of small pictures on a public folder link and in Photos; (4) start a folder download and press Cancel or Esc; (5) the Upload menu, and any screen that looked wrong before; (6) one check on a real phone. **Breaking:** the *Allow downloads* switch is gone, and shares that had it off are stopped by the update; share the item again if people should still get it. In review: R-119, R-123, R-124, R-125, R-126. Known: closing *Add to Album* clears your photo selection (also in v0.5.0); on a Mac the `ditto` tool could not open a ZIP over 4 GB, so choose tar.gz for very large folders.
- Why: every release goes out as a release candidate first and as stable only after you approve (R-040). It also carries the fix for the Trash bug of v0.5.0 (A-031).
- Risk: medium: many screens changed. All suites pass on this code (backend 583, web app 715, browser 873, update 100, install 460, drive setup 126), but no real phone, Safari or Firefox was used.
- Manager recommendation: test the candidate, then approve.
- If approved: I tag `v0.6.0` locally on the tested code; you push it. If denied: tell me what failed; I fix it and cut rc.3.
- zh title: 测试 v0.6.0-rc.2 后批准稳定版 v0.6.0
- zh What: **候选版：`v0.6.0-rc.2`**（本地标签，未推送）。发布方法：先运行 `git push origin main`，再运行 `git push origin v0.6.0-rc.2`。请不要使用 `git push --tags`：它会同时推送已永久跳过的 `v0.6.0-rc.1`。**请在家庭地址上测试：**（1）在分享对话框中拷贝链接并粘贴；（2）对分享的文件夹“全部下载”，ZIP 和 tar.gz 各一次；（3）公开文件夹链接和“照片”中的缩略图条；（4）开始下载文件夹后按“取消”或 Esc；（5）上传菜单，以及之前显示不正常的界面；（6）用真实手机检查一次。**破坏性变更：**“允许下载”开关已移除，更新会停止之前关闭下载的分享；如仍需分享，请重新分享。待验收：R-119、R-123、R-124、R-125、R-126。已知问题：关闭“添加到相簿”会清除照片选择（v0.5.0 也有）；在 Mac 上 `ditto` 工具无法打开超过 4 GB 的 ZIP，非常大的文件夹请选择 tar.gz。
- zh Why: 你规定每次发布先出候选版，经你批准后才出稳定版（R-040）。此版本也包含 v0.5.0 回收站问题的修复（A-031）。
- zh Risk: 中等：许多界面有改动。此代码上的所有测试均通过（后端 583、网页应用 715、浏览器 873、更新 100、安装 460、硬盘设置 126），但没有使用真实手机、Safari 或 Firefox。
- zh 经理建议: 先测试候选版，再批准。
- zh If approved: 我在测试过的代码上本地打 `v0.6.0` 标签，由你推送。 zh If denied: 告诉我哪里失败了；我修复后出 rc.3。
- Owner note: APPROVED 2026-12-31 (issue #162): "Excellent! I had tested it in development built. Good job, I think we are ready to pubish stable version. Skip the beta versions". v0.6.0 is tagged locally on the product code of rc.2; rc.1 and rc.2 stay local and are not published.

### A-031 [!] Fix the Trash bug in the published version now (v0.5.1), or with v0.6.0? — 2026-12-29 — requested by manager
- What: the published v0.5.0 can erase a file that is not in the Trash. It happens when something is deleted, then the folder it was in is deleted, and then that folder is restored: the file comes back, but it is erased when the Trash is emptied or after 7 days. The fix is ready and tested for the next version. Options: **wait** (the fix comes with v0.6.0) or **patch** (I also prepare v0.5.1, which is v0.5.0 plus only this fix, as a local tag; you push it).
- Why: it is the one kind of fault a family drive must not have, and v0.6.0 still needs your test of the next candidate first.
- Risk: waiting: the bug stays in v0.5.0 until you publish v0.6.0. Patching: one more release for you to push and install; the change itself is small.
- Manager recommendation: wait, if you expect to test and publish v0.6.0 within a few days; otherwise patch. Until then, after restoring a folder, check for files you had deleted from it earlier: download a copy of any you want to keep and upload it again as a new file.
- If approved: name the option in the note (`wait` or `patch`); without a note I take **patch**. If denied: the fix comes with v0.6.0 only.
- zh title: 回收站问题：现在就为已发布版本出修复版（v0.5.1），还是随 v0.6.0 一起？
- zh What: 已发布的 v0.5.0 可能抹掉不在回收站里的文件。情形是：先删除某个文件，再删除它所在的文件夹，然后还原该文件夹：文件会回来，但在清空回收站时或 7 天后会被抹掉。修复已在下一版本中完成并通过测试。选项：**wait**（修复随 v0.6.0 发布）或 **patch**（我另外准备 v0.5.1，即 v0.5.0 只加这一项修复，打本地标签，由你推送）。
- zh Why: 这是家庭云盘最不该有的一类问题，而 v0.6.0 还需要你先测试下一个候选版。
- zh Risk: 等待：在你发布 v0.6.0 之前，v0.5.0 仍有此问题。出修复版：你要多推送并安装一个版本；改动本身很小。
- zh 经理建议: 如果几天内会测试并发布 v0.6.0，就等待；否则出修复版。在此之前，还原文件夹后请检查其中是否有你之前删除过的文件：想保留的请下载一份，再作为新文件上传。
- zh If approved: 请在备注中写明选项（`wait` 或 `patch`）；没有备注则按 **patch** 处理。 zh If denied: 修复只随 v0.6.0 发布。
- Owner note: DENIED 2026-12-31 (issue #161): "I will test in developing built, doesn't need to publish beta version". No v0.5.1; the Trash fix is in v0.6.0.

### A-032 [!] Let the team's file tools use its own temp folder — 2026-12-31 — requested by manager
- What: add `Read(//private/tmp/cloud_home_team/**)` and `Edit(//private/tmp/cloud_home_team/**)` to the allow list in `.claude/manager.settings.json`. Your disk rule sends every temp file to that folder, but in unattended runs the tools that read and write files are refused there. On 2026-12-31 this stopped the layout review of the folder upload halfway.
- Why: the two rules contradict each other. A worker that follows the disk rule cannot look at its own screenshots or correct its own script.
- Risk: low. The folder holds only the team's throwaway files and is emptied at each manager start. Nothing else in `/tmp` or on the Mac is opened up.
- Manager recommendation: approve. I do not change the team's own permissions myself, so please add the two lines, or say in the note that I may.
- If approved: write in the note "added" or "you may add them". If denied: reviews keep running without script files and save their pictures in `design/.scratch/`, which is slower.
- zh title: 允许团队的文件工具使用自己的临时文件夹
- zh What: 在 `.claude/manager.settings.json` 的允许列表中加入 `Read(//private/tmp/cloud_home_team/**)` 和 `Edit(//private/tmp/cloud_home_team/**)`。你的磁盘规则要求所有临时文件放在该文件夹，但在无人值守运行时，读写文件的工具在那里会被拒绝。2026-12-31 文件夹上传的布局审查因此中途停止。
- zh Why: 两条规则互相矛盾。遵守磁盘规则的成员无法查看自己的截图，也无法修改自己的脚本。
- zh Risk: 低。该文件夹只存放团队的一次性文件，每次经理启动时清空。`/tmp` 的其他部分和 Mac 上的其他内容都不会开放。
- zh 经理建议: 批准。我不会自行更改团队的权限，请你加入这两行，或在备注中写明我可以加。
- zh If approved: 请在备注里写“已添加”或“你可以添加”。 zh If denied: 审查继续不使用脚本文件，图片保存在 `design/.scratch/`，速度较慢。
- Owner note: DENIED 2027-01-01 (issue #180): "temp folder moved into the project". The folder is now `target/team_tmp`, so no extra permission is needed.

### A-033 [x] Approve stable v0.7.0 after you have tested v0.7.0-rc.1 — 2027-01-01 — requested by manager
- What: **Candidate: `v0.7.0-rc.1`** (local tag, not pushed). To publish it, run `git push origin main`, then `git push origin v0.7.0-rc.1`. You can also test it in a development build, as you did for v0.6.0. **Please test:** (1) drop a real folder from Google Drive onto Files, cancel halfway, then add it again: it must go on, not start over; (2) drop a small unzipped Google Takeout onto Photos and compare dates, places and albums; (3) sign in as two people in two tabs of one browser: the first tab must stop; (4) the new order of Settings; (5) pull the data drive while the box runs and plug it back in; (6) one check on a real phone. In review: R-068, R-120, R-121, R-127, R-128, R-129. **The database is converted** when this version first opens it; v0.6.0 can still open it after a rollback. Known in this candidate: a page that shows "The drive is not connected" needs *Try Again* after the drive is back (B-025); an upload cut off by pulling the drive leaves its unfinished copy until a restart (B-026); with six or more tabs open on a plain-http address the next one may not load (B-027). **All three were fixed on 2027-01-01, after the tag, so they are not in rc.1.** To get them into v0.7.0, write "with fixes" in the note: I then cut rc.2 for your test first.
- Why: every release goes out as a release candidate first and as stable only after you approve (R-040). It also stops uploads from reaching another person's account on a shared browser, and the server from stopping when the drive is pulled. Both faults are in v0.6.0.
- Risk: medium. All suites pass on this code (backend 630, web app 862, browser 980, update 100, install 460, drive setup 126). Not tested: a real Google export, a real USB drive being pulled, Linux for the pulled drive, a real phone, Safari itself. Saving is about 10 to 20 % slower when many people write at once, measured on a fast internal disk; a slow USB disk may show more.
- Manager recommendation: test the candidate, then approve.
- If approved: I tag `v0.7.0` locally on the tested code; you push it. If denied: tell me what failed; I fix it and cut rc.2.
- zh title: 测试 v0.7.0-rc.1 后批准稳定版 v0.7.0
- zh What: **候选版：`v0.7.0-rc.1`**（本地标签，未推送）。发布方法：先运行 `git push origin main`，再运行 `git push origin v0.7.0-rc.1`。你也可以像 v0.6.0 那样用开发版测试。**请测试：**（1）把 Google 云端硬盘的一个真实文件夹拖到“文件”，中途取消，再次添加：应当接着传，而不是从头开始；（2）把一个解压后的小型 Google Takeout 拖到“照片”，核对日期、地点和相簿；（3）在同一浏览器的两个标签页里用两个人的账户登录：第一个标签页必须停止；（4）设置的新顺序；（5）设备运行时拔下数据硬盘再插回；（6）用真实手机检查一次。待验收：R-068、R-120、R-121、R-127、R-128、R-129。**数据库会转换：**此版本首次打开数据库时自动进行；回滚后 v0.6.0 仍可打开。此候选版的已知问题：显示“硬盘未连接”的页面在硬盘恢复后需要点“重试”（B-025）；因拔盘中断的上传会留下未完成的副本，直到重启（B-026）；在普通 http 地址上打开六个或更多标签页时，下一个可能无法加载（B-027）。**这三个问题已于 2027-01-01 修复，但在打标签之后，因此不在 rc.1 中。**如果希望 v0.7.0 包含它们，请在备注中写“with fixes”：我会先出 rc.2 供你测试。
- zh Why: 你规定每次发布先出候选版，经你批准后才出稳定版（R-040）。此版本还修复了 v0.6.0 中的两个问题：在共用浏览器上，上传会进入别人的账户；拔下硬盘时服务器会停止。
- zh Risk: 中等。此代码上的所有测试均通过（后端 630、网页应用 862、浏览器 980、更新 100、安装 460、硬盘设置 126）。未测试：真实的 Google 导出数据、真实 USB 硬盘被拔下、Linux 上拔盘、真实手机、Safari 本身。多人同时写入时，保存大约慢 10% 到 20%（在快速内置硬盘上测得），较慢的 USB 硬盘可能差距更大。
- zh 经理建议: 先测试候选版，再批准。
- zh If approved: 我在测试过的代码上本地打 `v0.7.0` 标签，由你推送。 zh If denied: 告诉我哪里失败了；我修复后出 rc.2。
- Owner note: APPROVED 2027-01-01 (issue #179, empty note). "with fixes" was not written, so `v0.7.0` is the code of rc.1, without B-025, B-026 and B-027; those go into the next version (A-034).

### A-034 [ ] Three small fixes made after your test: cut v0.7.1-rc.1 now? — 2027-01-01 — requested by manager
- What: v0.7.0 is exactly the version you tested, so three fixes made after it are not inside: (1) a page that says "The drive is not connected" continues by itself when the drive is back; in v0.7.0 you press *Try Again*; (2) an upload cut off by pulling the drive leaves nothing behind; in v0.7.0 its unfinished copy stays until a restart; (3) more than six tabs load over plain http; in v0.7.0 the next one may stay blank. They are finished and tested. Approve means: I cut the candidate `v0.7.1-rc.1` with these three fixes now.
- Why: my release rule waits for 5 finished requirements before the next candidate, and only 4 have been finished since the last tag. Without your word the fixes wait for the next larger version.
- Risk: low. No setting and no database change. Checked with a disk image, not with a real USB drive.
- Manager recommendation: push v0.7.0 first, and approve this only if one of the three bothers you. Nothing is lost by waiting.
- If approved: I run all suites and tag `v0.7.1-rc.1` locally; you test and push it. If denied: the fixes come with the next larger version.
- zh title: 你测试之后又做了三个小修复：现在就出 v0.7.1-rc.1 吗？
- zh What: v0.7.0 与你测试的版本完全相同，因此不包含之后的三个修复：（1）显示“硬盘未连接”的页面在硬盘恢复后自动继续；v0.7.0 中需要点“重试”；（2）因拔盘中断的上传不留残余；v0.7.0 中未完成的副本会保留到重启；（3）在普通 http 地址上可以打开六个以上的标签页；v0.7.0 中下一个可能是空白。它们已完成并测试。批准表示：我现在就用这三个修复出候选版 `v0.7.1-rc.1`。
- zh Why: 我的发布规则要求完成 5 项需求后才出下一个候选版，而上次标签以来只完成了 4 项。没有你的决定，这些修复会等到下一个较大的版本。
- zh Risk: 低。不改设置，也不改数据库。使用磁盘映像检查过，没有用真实的 USB 硬盘。
- zh 经理建议: 先推送 v0.7.0；只有当其中某个问题困扰你时才批准。等待不会有任何损失。
- zh If approved: 我运行全部测试并在本地打 `v0.7.1-rc.1` 标签，由你测试和推送。 zh If denied: 这些修复随下一个较大的版本发布。
