# Cloud Home glossary

One source for UI wording, shared with the frontend engineer. Add a term here before it appears in a screen.

**Which table applies where**

| Table | Used by | Languages |
|---|---|---|
| A. Report site | `manager-site/` (public report site, R-001) | English, 简体中文 only |
| B, C, D | the web app in `ui/` (R-005, R-006 to R-013, R-062): the first, shorter draft | English, 简体中文, 繁體中文 |
| **E** | **the web app: the complete string table of the R-002 screens, same keys as `design/mockups/app/assets/i18n.js`. Where E and B/C/D differ, E wins** (it was written against the real screens) | English, 简体中文, 繁體中文 |
| **O** | Folder upload, Google Photos import, first run (R-120, R-121, R-128): `design/mockups/folder-import.html` | English, 简体中文, 繁體中文 |
| **M** | Shared folders (R-123): `design/mockups/shared-folder.html` | English, 简体中文, 繁體中文 |
| **K** | System Update and Administration (R-111, R-112): `design/mockups/admin-update.html` | English, 简体中文, 繁體中文 |
| **J** | Photos by place and map and the marquee selection (R-099, R-098): `design/mockups/media/assets/map-i18n.js` | English, 简体中文, 繁體中文 |

Rules

- **繁體中文 is written as real Traditional terminology for Taiwan** (what a Taiwanese user would say), not a character conversion of the Simplified text. Where the two differ in vocabulary, not just script, the row says so in the Notes column. Examples: 檔案 (not 文件), 資料夾, 上傳, 帳號 (not 賬戶), 軟體, 使用者, 登入.
- 简体中文 follows mainland usage: 文件, 文件夹, 上传, 账户, 登录.
- Chinese is not shorter than English in buttons and labels. Design and test with the longest string (listed in the "Longest" notes where it matters).
- English: sentence case for body text and messages, title case for buttons and menu items in the web app (Apple style: "Upload Files"), sentence case on the report site. Chinese has no case; no spaces between Chinese and numbers are required, but a thin space between Latin words and Chinese characters is not used.
- Punctuation: Simplified uses full-width `，。：；！？` and curly quotes “ ”. Traditional (Taiwan) uses full-width `，。：；！？` and corner quotes 「 」. Never mix.
- Numbers, dates and sizes are formatted with `Intl` for the active locale (`en`, `zh-Hans-CN`, `zh-Hant-TW`), not hard-coded.
- Names kept in Latin script in all languages: Cloud Home, GitHub, SQLite, SSE, ZIP, tar.gz, `v0.3.1-rc.2`, R-012, A-003.
- Error messages say what happened and what to do next, without apologising.

---

## A. Report site (English and 简体中文 only)

### A1. Status and priority

| Key | English | 简体中文 | Notes |
|---|---|---|---|
| status.todo | To do | 待办 | |
| status.doing | In progress | 进行中 | SPEC status `doing` |
| status.review | In review | 审核中 | |
| status.done | Done | 已完成 | |
| status.blocked | Blocked | 受阻 | the reason is shown next to it |
| status.dropped | Dropped | 已取消 | struck through, not counted |
| priority.p0 | P0 (must) | P0（必须） | |
| priority.p1 | P1 (should) | P1（应该） | |
| priority.p2 | P2 (nice to have) | P2（锦上添花） | |
| status.on_track | On track | 进展顺利 | report status chip |
| status.at_risk | At risk | 有风险 | |
| status.off_track | Off track | 已偏离计划 | |
| state.working | Working | 工作中 | role card |
| state.idle | Idle | 空闲 | |

### A2. Actions and navigation

| Key | English | 简体中文 | Notes |
|---|---|---|---|
| nav.overview | Overview | 概览 | |
| nav.reports | Reports | 报告 | |
| nav.timeline | Timeline | 时间线 | |
| nav.requirements | Requirements | 需求 | |
| nav.product | Product | 产品 | |
| nav.decisions | Decisions | 决策 | |
| nav.more | More | 更多 | phone tab bar |
| action.ask | Ask a question | 提问 | opens `[Q] ` issue |
| action.new_req | New requirement | 新需求 | `[ADD] ` issue |
| action.change | Change | 修改 | `[CHG R-nnn] ` issue |
| action.remove | Remove | 移除 | `[DEL R-nnn] ` issue |
| action.approve | Approve | 批准 | `[DECISION A-nnn] approve` |
| action.deny | Deny | 拒绝 | `[DECISION A-nnn] deny` |
| action.review | Review | 去处理 | banner button |
| action.read_report | Read the report | 阅读报告 | |
| action.view_table | View as table | 以表格查看 | burn-down |
| action.skip | Skip to content | 跳到正文 | |
| ui.language | Language | 语言 | switch label |
| ui.appearance | Appearance | 外观 | |
| ui.auto / light / dark | Auto / Light / Dark | 自动 / 浅色 / 深色 | |
| ui.close / prev / next | Close / Previous image / Next image | 关闭 / 上一张 / 下一张 | lightbox |
| ui.play / pause / replay | Play / Pause / Replay | 播放 / 暂停 / 重播 | walkthrough |
| ui.compare | Compare before and after | 对比前后效果 | slider name |
| ui.search_req | Search requirements | 搜索需求 | placeholder: `R-012, upload…` / `R-012、上传…` |

### A3. Decisions and requests

| Key | English | 简体中文 | Notes |
|---|---|---|---|
| decision.pending | pending decision | 待处理的决策 | |
| decision.n_waiting | {n} decisions are waiting for you | {n} 个决策在等你 | |
| decision.none | Nothing is waiting for your decision | 没有需要你决定的事 | |
| decision.caught_up | You are all caught up | 全部处理完毕 | |
| decision.what / why / risk | What / Why / Risk | 内容 / 原因 / 风险 | |
| decision.if_approved / denied | If approved / If denied | 批准后 / 拒绝后 | |
| decision.approved / denied | Approved / Denied | 已批准 / 已拒绝 | history chips |
| decision.history | History | 历史 | |
| decision.step1 | Tap Approve or Deny | 点“批准”或“拒绝” | |
| decision.step2 | Press Submit new issue | 按“Submit new issue” | GitHub's own button label stays English |
| decision.step3 | The manager picks it up | 经理在下个周期处理 | |
| decision.note | Opens a pre-filled issue on GitHub. Nothing is sent until you press Submit there. | 在 GitHub 上打开预填好的议题。你按下提交之前不会发送任何内容。 | |
| req.read_only | A read-only view of SPEC.md with live status. | 来自 SPEC.md 的只读视图，状态实时更新。 | |
| req.no_match | No requirement matches. | 没有匹配的需求。 | |
| req.done_of | {d} of {n} planned done | 计划内 {d}/{n} 已完成 | |

### A4. Roles and report vocabulary

| Key | English | 简体中文 | Notes |
|---|---|---|---|
| role.manager | Manager | 经理 | |
| role.backend | Backend engineer | 后端工程师 | |
| role.frontend | Frontend engineer | 前端工程师 | |
| role.designer | Designer | 设计师 | |
| role.tester | Tester | 测试工程师 | |
| area.site / web / backend / private / quality / release | Report site / Web app / Backend / Private access / Quality / Release | 报告网站 / 网页应用 / 后端 / 私有访问 / 质量 / 发布 | |
| report.milestone / weekly | Milestone / Weekly | 里程碑 / 周报 | |
| report.latest | Latest report | 最新报告 | |
| report.sample | Sample | 示例 | label on template and demo content |
| report.not_built | Not built yet | 尚未开发 | diagram module |
| report.built | Built | 已完成 | |
| kpi.tests_passing | Tests passing | 测试通过 | |
| kpi.latest_build | Latest build | 最新版本 | |
| kpi.pre_release | Pre-release | 预发布版 | |
| chart.burndown | Requirement burn-down | 需求燃尽图 | |
| chart.by_area | Progress by area | 按领域看进度 | |
| ota.check / download / verify / selftest / switch / restart / health / done | Check / Download / Verify / Self-test / Switch / Restart / Health check / Done or rolled back | 检查 / 下载 / 验证 / 自检 / 切换 / 重启 / 健康检查 / 完成或回滚 | |
| ota.rollback | If any step fails: the old version keeps running and the database copy from before the update is restored. | 任何一步失败：保持旧版本运行，并恢复更新前的数据库副本。 | |
| product.empty_title | The web app is not built yet. | 网页应用还没有开发。 | |
| product.empty_text | Screenshots and walkthroughs will appear here. | 截图和演示会出现在这里。 | |

---

## B. Web app: files and drive (English, 简体中文, 繁體中文)

| Key | English | 简体中文 | 繁體中文 (Taiwan) | Notes |
|---|---|---|---|---|
| app.name | Cloud Home | Cloud Home | Cloud Home | not translated |
| nav.files | Files | 文件 | 檔案 | |
| nav.recent | Recent | 最近 | 最近項目 | |
| nav.shared | Shared | 已分享 | 已分享 | |
| nav.trash | Trash | 回收站 | 垃圾桶 | TW: macOS and Google Drive use 垃圾桶, not 回收站 |
| nav.settings | Settings | 设置 | 設定 | |
| file | File | 文件 | 檔案 | |
| folder | Folder | 文件夹 | 資料夾 | |
| new_folder | New Folder | 新建文件夹 | 新增資料夾 | TW verb: 新增 |
| upload | Upload | 上传 | 上傳 | |
| upload_files | Upload Files | 上传文件 | 上傳檔案 | |
| upload_folder | Upload Folder | 上传文件夹 | 上傳資料夾 | |
| uploading_n | Uploading {n} items | 正在上传 {n} 个项目 | 正在上傳 {n} 個項目 | |
| upload_done | Upload complete | 上传完成 | 上傳完成 | |
| upload_cancel | Cancel upload | 取消上传 | 取消上傳 | |
| upload_failed | Upload failed | 上传失败 | 上傳失敗 | |
| renamed_as | Saved as “{name}” because that name was taken | 因名称已存在，已保存为“{name}” | 因名稱已存在，已儲存為「{name}」 | server adds `(1)` |
| download | Download | 下载 | 下載 | |
| download_zip | Download as ZIP | 下载为 ZIP | 下載為 ZIP | |
| download_targz | Download as tar.gz | 下载为 tar.gz | 下載為 tar.gz | |
| rename | Rename | 重命名 | 重新命名 | |
| move | Move | 移动 | 移動 | |
| copy | Copy | 复制 | 複製 | |
| delete | Move to Trash | 移到回收站 | 移至垃圾桶 | |
| delete_forever | Delete Forever | 永久删除 | 永久刪除 | |
| restore | Restore | 恢复 | 還原 | TW: 還原 |
| empty_trash | Empty Trash | 清空回收站 | 清空垃圾桶 | |
| trash_days_left | {n} days left | 还剩 {n} 天 | 剩下 {n} 天 | 7-day retention |
| share | Share | 分享 | 分享 | |
| share_link | Share link | 分享链接 | 分享連結 | TW: 連結 |
| copy_link | Copy Link | 复制链接 | 複製連結 | |
| link_expires | Link expires | 链接有效期 | 連結有效期限 | |
| revoke_link | Stop Sharing | 停止分享 | 停止分享 | |
| search | Search | 搜索 | 搜尋 | TW: 搜尋 |
| search_placeholder | Search files | 搜索文件 | 搜尋檔案 | |
| no_results | No results | 没有结果 | 沒有結果 | |
| sort_by | Sort by | 排序方式 | 排序方式 | |
| name / size / modified | Name / Size / Date Modified | 名称 / 大小 / 修改日期 | 名稱 / 大小 / 修改日期 | |
| view_grid / list | Grid / List | 网格 / 列表 | 格狀 / 清單 | TW: 清單 |
| select_all | Select All | 全选 | 全選 | |
| n_selected | {n} selected | 已选择 {n} 项 | 已選取 {n} 個項目 | TW: 選取 |
| preview | Preview | 预览 | 預覽 | |
| thumbnail | Thumbnail | 缩略图 | 縮圖 | |
| storage | Storage | 存储空间 | 儲存空間 | |
| storage_used | {used} of {total} used | 已使用 {used}（共 {total}） | 已使用 {used}（共 {total}） | |
| empty_folder | This folder is empty | 此文件夹为空 | 這個資料夾是空的 | invite: “Drop files here to upload” |
| drop_here | Drop files here to upload | 将文件拖到此处上传 | 將檔案拖曳到這裡上傳 | |
| loading | Loading… | 正在载入… | 載入中… | |
| offline | You are offline | 当前无网络连接 | 目前沒有網路連線 | TW: 網路 |
| retry | Try Again | 重试 | 重試 | |
| cancel | Cancel | 取消 | 取消 | |
| done | Done | 完成 | 完成 | |
| save | Save | 保存 | 儲存 | TW: 儲存 |
| undo | Undo | 撤销 | 復原 | TW: 復原 |

## C. Web app: account, sign-in, admin

| Key | English | 简体中文 | 繁體中文 (Taiwan) | Notes |
|---|---|---|---|---|
| sign_in | Sign In | 登录 | 登入 | |
| sign_out | Sign Out | 退出登录 | 登出 | |
| register | Create Account | 创建账户 | 建立帳號 | |
| account | Account | 账户 | 帳號 | TW: 帳號 |
| display_name | Display name | 显示名称 | 顯示名稱 | |
| email | Email | 邮箱 | 電子郵件 | |
| phone | Phone number | 手机号 | 手機號碼 | |
| email_or_phone | Email or phone number | 邮箱或手机号 | 電子郵件或手機號碼 | login identifier |
| password | Password | 密码 | 密碼 | |
| change_password | Change Password | 修改密码 | 變更密碼 | TW: 變更 |
| one_time_code | One-time code | 验证码 | 驗證碼 | |
| send_code | Send Code | 发送验证码 | 傳送驗證碼 | TW: 傳送 |
| verify | Verify | 验证 | 驗證 | |
| wrong_credentials | The email, phone number or password is not right. | 邮箱、手机号或密码不正确。 | 電子郵件、手機號碼或密碼不正確。 | |
| profile | Profile | 个人资料 | 個人資料 | |
| language | Language | 语言 | 語言 | picker lists 简体中文, 繁體中文, English by their own names |
| appearance | Appearance | 外观 | 外觀 | |
| admin | Administrator | 管理员 | 管理員 | |
| software_update | Software Update | 软件更新 | 軟體更新 | TW: 軟體 |
| current_version | Current version | 当前版本 | 目前版本 | TW: 目前 |
| update_available | Update available | 有可用更新 | 有可用的更新 | |
| release_notes | Release notes | 发行说明 | 版本資訊 | |
| install_update | Install Update | 安装更新 | 安裝更新 | |
| update_mode | Update mode | 更新方式 | 更新方式 | |
| manual / automatic | Manual / Automatic | 手动 / 自动 | 手動 / 自動 | |
| update_window | Update window | 更新时段 | 更新時段 | |
| channel | Channel | 渠道 | 發行管道 | |
| updating | Updating, reconnecting… | 正在更新，正在重新连接… | 正在更新，重新連線中… | calm, not an error (R-027) |
| new_version | A new version is available | 有新版本可用 | 有新版本可用 | |
| reload | Reload | 重新载入 | 重新載入 | |

## D. Approval states (R-062)

Screens: after registering in `approval` mode (`202`), and on login errors `403 ACCOUNT_PENDING` / `ACCOUNT_REJECTED`, `REGISTRATION_CLOSED`, `REGISTRATION_BUSY`. Tone: calm and plain, no blame, tell people what happens next.

| Key | English | 简体中文 | 繁體中文 (Taiwan) | Notes |
|---|---|---|---|---|
| approval.submitted_title | Request submitted | 请求已提交 | 申請已送出 | |
| approval.submitted_body | Your request is waiting for the administrator’s approval. You will be able to sign in once it is approved. | 你的请求正在等待管理员批准。批准后即可登录。 | 你的申請正在等待管理員核准，核准後即可登入。 | TW: 核准 for approve |
| approval.waiting | Waiting for approval | 等待批准 | 等待核准 | status line |
| approval.pending_title | Your account is pending | 账户待审核 | 帳號審核中 | `ACCOUNT_PENDING` |
| approval.pending_body | The administrator has not approved this account yet. Try signing in again later. | 管理员尚未批准此账户，请稍后再试。 | 管理員尚未核准這個帳號，請稍後再試。 | correct password, not yet approved |
| approval.rejected_title | Request not approved | 请求未获批准 | 申請未獲核准 | `ACCOUNT_REJECTED` (UI label "Rejected" = 已拒绝 / 已拒絕) |
| approval.rejected_body | The administrator did not approve this account. If you think this is a mistake, contact them directly. | 管理员没有批准此账户。如果你认为有误，请直接联系管理员。 | 管理員沒有核准這個帳號。如果你認為有誤，請直接聯絡管理員。 | no owner contact shown |
| approval.rejected_short | Rejected | 已拒绝 | 已拒絕 | |
| approval.approved_short | Approved | 已批准 | 已核准 | |
| approval.closed_title | Registration is closed | 暂不开放注册 | 目前不開放註冊 | `REGISTRATION_CLOSED` |
| approval.closed_body | This Cloud Home is not accepting new accounts. Ask the administrator for access. | 这台 Cloud Home 目前不接受新账户。请向管理员申请。 | 這台 Cloud Home 目前不接受新帳號，請向管理員申請。 | |
| approval.busy_title | Too many requests right now | 当前申请过多 | 目前申請人數過多 | `REGISTRATION_BUSY` |
| approval.busy_body | Please try again in a little while. | 请稍后再试。 | 請稍後再試。 | |
| approval.back_to_sign_in | Back to Sign In | 返回登录 | 返回登入 | |
| approval.admin_pending_n | {n} accounts waiting for approval | {n} 个账户等待批准 | {n} 個帳號等待核准 | admin badge |
| approval.approve / reject | Approve / Reject | 批准 / 拒绝 | 核准 / 拒絕 | admin buttons (report site uses 批准 / 拒绝 too) |

### Notes for Traditional Chinese reviewers

- 核准 is used for administrative approval (申請核准); 批准 is also understood, but 核准 is the usual Taiwan wording.
- 垃圾桶 (trash), 儲存 (save), 復原 (undo), 還原 (restore), 清單 (list), 連結 (link), 網路 (network), 軟體 (software), 登入 / 登出 are the Taiwan forms; do not substitute the mainland forms.
- Longest strings to test at 390px: `approval.pending_body`, `approval.rejected_body`, `renamed_as`, `trash_days_left`, `wrong_credentials`.

---

## E. Web app: complete string table (R-002)

Generated from `design/mockups/app/assets/i18n.js` by `bun design/mockups/app/tools/glossary.js`: edit the .js file and regenerate, do not hand-edit this table. Placeholders `{n}`, `{name}`, `{folder}`, `{date}`, `{size}` are filled by the app; dates, sizes and numbers go through `Intl` (never concatenate). Keys starting with `a11y.` are for screen readers only.

Wording decisions (Traditional is native Taiwan usage, not converted):

| Concept | English | 简体中文 | 繁體中文 (Taiwan) | Why |
|---|---|---|---|---|
| Approve (admin) | Approve | 批准 | 核准 | 核准 is the usual Taiwan administrative term |
| Pre-release | Pre-release | 预发布版 | 預先發行版 |  |
| Release notes | Release notes | 发行说明 | 版本資訊 | Taiwan software says 版本資訊 or 版本說明 |
| Sign-in methods | Ways to sign in | 登录方式 | 登入方式 | 登入 is the Taiwan verb |
| Documents (kind) | Documents | 文档 | 文件 | in Taiwan 文件 is a document; a file is 檔案 |
| Video, audio | Videos, Audio | 视频，音频 | 影片，音訊 |  |
| Network | no connection | 无网络连接 | 沒有網路連線 | 網路, not 网络 |
| Link | Link | 链接 | 連結 |  |
| Selected | selected | 已选择 | 已選取 | 選取 for selection |
| Software | Software Update | 软件更新 | 軟體更新 |  |
| Storage | Storage | 存储空间 | 儲存空間 |  |
| Disk | Drive | 硬盘 | 硬碟 |  |
| Text message | text message | 短信 | 簡訊 | 簡訊 is the Taiwan term; 短信 is mainland |
| Shared with you | Shared with You | 分享给你 | 與你分享 | Taiwan phrasing is 與你分享 (not 分享給你) |
| Mainland China | Mainland China | 中国大陆 | 中國大陸 | country list; 臺灣 is written with 臺 in Taiwan official usage |
| South Korea | South Korea | 韩国 | 南韓 | Taiwan says 南韓 |
| Australia | Australia | 澳大利亚 | 澳洲 | Taiwan says 澳洲 |
| Quotes | “ ” | “ ” | 「 」 | corner quotes in Traditional |

| Key | English | 简体中文 | 繁體中文 (Taiwan) |
|---|---|---|---|
| app.name | Cloud Home | Cloud Home | Cloud Home |
| nav.files | Files | 文件 | 檔案 |
| nav.shared | Shared | 已分享 | 已分享 |
| nav.trash | Trash | 回收站 | 垃圾桶 |
| nav.storage | Storage | 存储空间 | 儲存空間 |
| nav.settings | Settings | 设置 | 設定 |
| nav.admin | Administration | 管理 | 管理 |
| nav.sidebar | Sidebar | 侧边栏 | 側邊欄 |
| nav.main | Main navigation | 主导航 | 主要導覽 |
| a11y.skip | Skip to files | 跳到文件列表 | 跳到檔案清單 |
| a11y.more | More actions | 更多操作 | 更多動作 |
| a11y.select | Select | 选择 | 選取 |
| upload | Upload | 上传 | 上傳 |
| upload_files | Upload Files | 上传文件 | 上傳檔案 |
| upload_folder | Upload Folder | 上传文件夹 | 上傳資料夾 |
| new_folder | New Folder | 新建文件夹 | 新增資料夾 |
| search_placeholder | Search files | 搜索文件 | 搜尋檔案 |
| search_results_for | Results for “{q}” | “{q}”的搜索结果 | 「{q}」的搜尋結果 |
| search_found | {n} items found | 找到 {n} 个项目 | 找到 {n} 個項目 |
| clear | Clear | 清除 | 清除 |
| view_grid | Grid | 网格 | 格狀 |
| view_list | List | 列表 | 清單 |
| view_as | View as | 显示方式 | 檢視方式 |
| sort_by | Sort by | 排序方式 | 排序方式 |
| col.name | Name | 名称 | 名稱 |
| col.size | Size | 大小 | 大小 |
| col.modified | Date Modified | 修改日期 | 修改日期 |
| col.kind | Kind | 种类 | 種類 |
| folder | Folder | 文件夹 | 資料夾 |
| items_n | {n} items | {n} 个项目 | {n} 個項目 |
| n_selected | {n} selected | 已选择 {n} 项 | 已選取 {n} 個項目 |
| select_all | Select All | 全选 | 全選 |
| deselect | Deselect | 取消选择 | 取消選取 |
| open | Open | 打开 | 打開 |
| rename | Rename | 重命名 | 重新命名 |
| move | Move | 移动 | 移動 |
| copy | Copy | 复制 | 複製 |
| download | Download | 下载 | 下載 |
| share | Share | 分享 | 分享 |
| delete | Move to Trash | 移到回收站 | 移至垃圾桶 |
| moved_to_trash | {n} items moved to Trash | 已将 {n} 个项目移到回收站 | 已將 {n} 個項目移至垃圾桶 |
| undo | Undo | 撤销 | 復原 |
| empty_title | This folder is empty | 此文件夹为空 | 這個資料夾是空的 |
| empty_text | Drop files here, or use Upload to add photos, music, videos and documents. | 将文件拖到此处，或点“上传”添加照片、音乐、视频和文档。 | 將檔案拖曳到這裡，或使用「上傳」加入照片、音樂、影片與文件。 |
| drop_here | Drop files here to upload | 将文件拖到此处上传 | 將檔案拖曳到這裡上傳 |
| drop_into | They will be added to “{folder}” | 文件将添加到“{folder}” | 檔案將加入「{folder}」 |
| no_results | No results | 没有结果 | 沒有結果 |
| no_results_text | Nothing in your files matches “{q}”. Check the spelling or try a shorter word. | 你的文件中没有与“{q}”匹配的项目。请检查拼写，或换一个更短的词。 | 你的檔案中沒有符合「{q}」的項目。請檢查拼字，或試試較短的字詞。 |
| loading | Loading… | 正在载入… | 載入中… |
| error_load_title | Couldn’t load this folder | 无法载入此文件夹 | 無法載入這個資料夾 |
| error_load_text | The drive did not answer. Check that it is plugged in, then try again. | 硬盘没有响应。请确认已接好，然后重试。 | 硬碟沒有回應。請確認已接好，然後再試一次。 |
| error_drive_title | The drive is not connected | 硬盘未连接 | 硬碟未連接 |
| error_drive_text | Your files are safe. Plug the drive back in and Cloud Home will pick up where it left off. | 你的文件是安全的。重新接上硬盘后，Cloud Home 会自动继续。 | 你的檔案很安全。重新接上硬碟後，Cloud Home 會自動繼續。 |
| name_taken | An item with this name already exists here. Choose another name. | 此处已有同名项目，请换一个名称。 | 這裡已有同名項目，請換一個名稱。 |
| session_expired | Please sign in again | 请重新登录 | 請重新登入 |
| retry | Try Again | 重试 | 重試 |
| offline_title | You are offline | 当前无网络连接 | 目前沒有網路連線 |
| offline_text | You can keep browsing what is already loaded. Uploads wait and resume when you are back online. | 已载入的内容仍可浏览。上传会暂停，恢复连接后自动继续。 | 已載入的內容仍可瀏覽。上傳會暫停，恢復連線後自動繼續。 |
| offline_short | Offline. Changes will wait. | 无网络连接，更改将等待。 | 沒有網路連線，變更會等待。 |
| reconnected | Back online | 已恢复连接 | 已恢復連線 |
| cancel | Cancel | 取消 | 取消 |
| done | Done | 完成 | 完成 |
| close | Close | 关闭 | 關閉 |
| save | Save | 保存 | 儲存 |
| moved_n_to | Moved {n} items to {folder} | 已将 {n} 个项目移到“{folder}” | 已將 {n} 個項目移至「{folder}」 |
| moved_one_to | Moved “{name}” to {folder} | 已将“{name}”移到“{folder}” | 已將「{name}」移至「{folder}」 |
| drop_move_into | Move into {folder} | 移到“{folder}” | 移至「{folder}」 |
| drop_not_allowed | Can’t move a folder into itself | 无法将文件夹移到它自己里面 | 無法將資料夾移入它自己裡面 |
| discard | Discard | 放弃更改 | 捨棄更動 |
| keep_editing | Keep Editing | 继续编辑 | 繼續編輯 |
| unsaved_title | Save changes to “{name}”? | 要保存对“{name}”的更改吗？ | 要儲存對「{name}」的更動嗎？ |
| unsaved_text | Your changes are lost if you don’t save them. | 如果不保存，你的更改将会丢失。 | 如果不儲存，你的更動將會遺失。 |
| moved_partial | Moved {n} of {m} items to {folder} | 已将 {m} 个项目中的 {n} 个移到“{folder}” | 已將 {m} 個項目中的 {n} 個移至「{folder}」 |
| not_moved_exists | {k} not moved: the name already exists there. | {k} 个未移动：该位置已有同名项目。 | {k} 個未移動：該位置已有同名項目。 |
| name_slash | A name can’t contain “/”. | 名称不能包含“/”。 | 名稱不能包含「/」。 |
| sel_cleared | Selection cleared | 已取消选择 | 已取消選取 |
| move_title | Move {n} Items | 移动 {n} 个项目 | 移動 {n} 個項目 |
| move_title_one | Move “{name}” | 移动“{name}” | 移動「{name}」 |
| move_here | Move Here | 移到此处 | 移至此處 |
| folder_current | Current folder | 当前文件夹 | 目前的資料夾 |
| md_edit_hint | Editing | 编辑中 | 編輯中 |
| folder_name | Folder name | 文件夹名称 | 資料夾名稱 |
| untitled_folder | Untitled Folder | 未命名文件夹 | 未命名資料夾 |
| uploading_n | Uploading {n} items | 正在上传 {n} 个项目 | 正在上傳 {n} 個項目 |
| upload_done | Upload complete | 上传完成 | 上傳完成 |
| upload_done_n | {n} items uploaded | 已上传 {n} 个项目 | 已上傳 {n} 個項目 |
| upload_cancel | Cancel upload | 取消上传 | 取消上傳 |
| upload_cancelled | Cancelled | 已取消 | 已取消 |
| upload_failed | Upload failed | 上传失败 | 上傳失敗 |
| upload_failed_hint | Connection lost. Try again. | 连接中断，请重试。 | 連線中斷，請再試一次。 |
| upload_waiting | Waiting | 等待中 | 等待中 |
| upload_paused_offline | Paused, waiting for connection | 已暂停，等待网络连接 | 已暫停，等待網路連線 |
| upload_minimize | Minimize | 收起 | 收合 |
| upload_expand | Show details | 展开详情 | 展開詳細資料 |
| upload_remaining | {t} left | 还剩 {t} | 剩下 {t} |
| upload_to | to {folder} | 上传到 {folder} | 上傳至 {folder} |
| renamed_as | Saved as “{name}” because that name was taken | 因名称已存在，已保存为“{name}” | 因名稱已存在，已儲存為「{name}」 |
| clear_finished | Clear Finished | 清除已完成项 | 清除已完成項目 |
| preview | Preview | 预览 | 預覽 |
| prev | Previous | 上一个 | 上一個 |
| next | Next | 下一个 | 下一個 |
| n_of_m | {n} of {m} | 第 {n} 项，共 {m} 项 | 第 {n} 項，共 {m} 項 |
| play | Play | 播放 | 播放 |
| pause | Pause | 暂停 | 暫停 |
| volume | Volume | 音量 | 音量 |
| position | Playback position | 播放位置 | 播放位置 |
| fullscreen | Full Screen | 全屏 | 全螢幕 |
| info | Info | 信息 | 資訊 |
| media_error_title | This file can’t be played here | 无法在此播放此文件 | 無法在這裡播放這個檔案 |
| media_error_text | Your browser doesn’t support this format. You can still download it. | 你的浏览器不支持此格式，但仍可下载。 | 你的瀏覽器不支援這個格式，但仍可下載。 |
| download_n | Download {n} items | 下载 {n} 个项目 | 下載 {n} 個項目 |
| download_as | Download as | 下载格式 | 下載格式 |
| download_zip | ZIP | ZIP | ZIP |
| download_zip_hint | Opens everywhere. Best for Windows and phones. | 通用，适合 Windows 与手机。 | 通用，適合 Windows 與手機。 |
| download_targz | tar.gz | tar.gz | tar.gz |
| download_targz_hint | Smaller for many text files. Best for Mac and Linux. | 大量文本文件时更小，适合 Mac 与 Linux。 | 大量文字檔時更小，適合 Mac 與 Linux。 |
| download_includes | Includes {n} folders and everything inside them | 包含 {n} 个文件夹及其中所有内容 | 包含 {n} 個資料夾及其中所有內容 |
| download_size | About {size} | 约 {size} | 約 {size} |
| download_start | Download | 下载 | 下載 |
| download_preparing | Preparing your download… | 正在准备下载… | 正在準備下載… |
| download_started | Your download has started. It streams straight to your device, so it can begin before the archive is finished. | 下载已开始。内容会直接流式传输到你的设备，因此无需等待打包完成。 | 下載已開始。內容會直接串流到你的裝置，因此不必等待封存完成。 |
| trash_title | Trash | 回收站 | 垃圾桶 |
| trash_note | Items are deleted for good after 7 days. | 项目将在 7 天后永久删除。 | 項目會在 7 天後永久刪除。 |
| trash_days_left | {n} days left | 还剩 {n} 天 | 剩下 {n} 天 |
| trash_day_left | 1 day left | 还剩 1 天 | 剩下 1 天 |
| trash_today | Deletes today | 今天将被删除 | 今天將被刪除 |
| empty_trash | Empty Trash | 清空回收站 | 清空垃圾桶 |
| restore | Restore | 恢复 | 還原 |
| delete_forever | Delete Forever | 永久删除 | 永久刪除 |
| trash_from | from {folder} | 来自“{folder}” | 來自「{folder}」 |
| trash_empty_title | Trash is empty | 回收站是空的 | 垃圾桶是空的 |
| trash_empty_text | Items you delete wait here for 7 days before they are removed for good. | 你删除的项目会在这里保留 7 天，之后才会永久移除。 | 你刪除的項目會在這裡保留 7 天，之後才會永久移除。 |
| confirm_empty_title | Empty the Trash? | 要清空回收站吗？ | 要清空垃圾桶嗎？ |
| confirm_empty_text | {n} items ({size}) will be deleted for good. This can’t be undone. | {n} 个项目（{size}）将被永久删除，此操作无法撤销。 | {n} 個項目（{size}）將被永久刪除，此操作無法復原。 |
| confirm_delete_title | Delete “{name}” forever? | 要永久删除“{name}”吗？ | 要永久刪除「{name}」嗎？ |
| confirm_delete_text | This item will be removed from the drive right away. This can’t be undone. | 此项目会立即从硬盘中移除，无法撤销。 | 這個項目會立即從硬碟中移除，無法復原。 |
| restored_to | Restored to {folder} | 已恢复到 {folder} | 已還原到 {folder} |
| restored_many | Restored {n} items | 已恢复 {n} 个项目 | 已還原 {n} 個項目 |
| confirm_delete_many_title | Delete {n} items forever? | 要永久删除 {n} 个项目吗？ | 要永久刪除 {n} 個項目嗎？ |
| confirm_delete_many_text | These items will be removed from the drive right away. This can’t be undone. | 这些项目会立即从硬盘中移除，无法撤销。 | 這些項目會立即從硬碟中移除，無法復原。 |
| stop_sharing_many_title | Stop sharing {n} items? | 要停止分享 {n} 个项目吗？ | 要停止分享 {n} 個項目嗎？ |
| stop_sharing_many_text | Links stop working right away, and the people they were shared with will no longer see these items. | 链接会立即失效，被分享的人将不再看到这些项目。 | 連結會立即失效，被分享的對象將不再看到這些項目。 |
| restored_root | Original folder was deleted. Restored to Files. | 原文件夹已删除，已恢复到“文件”。 | 原本的資料夾已刪除，已還原到「檔案」。 |
| from_folder | from {folder} | 来自 {folder} | 來自 {folder} |
| shared_title | Shared by You | 你分享的内容 | 你分享的內容 |
| shared_empty_title | Nothing is shared | 还没有分享任何内容 | 尚未分享任何內容 |
| shared_empty_text | Choose a file or folder, then Share, to make a link anyone can open. | 选择文件或文件夹，再点“分享”，即可生成任何人都能打开的链接。 | 選取檔案或資料夾，再按「分享」，即可產生任何人都能打開的連結。 |
| share_link | Share link | 分享链接 | 分享連結 |
| share_create | Create Link | 创建链接 | 建立連結 |
| copy_link | Copy Link | 复制链接 | 複製連結 |
| link_copied | Link copied | 链接已复制 | 連結已複製 |
| link_expires | Link expires | 链接有效期 | 連結有效期限 |
| exp_1d | After 1 day | 1 天后 | 1 天後 |
| exp_7d | After 7 days | 7 天后 | 7 天後 |
| exp_30d | After 30 days | 30 天后 | 30 天後 |
| exp_never | Never | 永不过期 | 永不過期 |
| share_folder_note | Files you add to this folder later are included automatically. | 以后添加到此文件夹的文件也会自动包含在内。 | 之後加入這個資料夾的檔案也會自動包含在內。 |
| anyone_with_link | Anyone with the link can open it | 任何拿到链接的人都能打开 | 任何拿到連結的人都能打開 |
| revoke_link | Stop Sharing | 停止分享 | 停止分享 |
| revoke_title | Stop sharing “{name}”? | 要停止分享“{name}”吗？ | 要停止分享「{name}」嗎？ |
| revoke_text | The link will stop working right away. | 该链接会立即失效。 | 該連結會立即失效。 |
| expires_on | Expires {date} | {date} 到期 | {date} 到期 |
| expired | Expired | 已过期 | 已過期 |
| never_expires | Never expires | 永不过期 | 永不過期 |
| opened_n | Opened {n} times | 已被打开 {n} 次 | 已被開啟 {n} 次 |
| shared_by | Shared by {name} | {name} 分享的文件 | {name} 分享的檔案 |
| public_note | You don’t need an account to open this. | 无需账户即可打开。 | 不需要帳號即可打開。 |
| public_gone_title | This link isn’t available | 此链接已不可用 | 這個連結已無法使用 |
| public_gone_text | It may have expired or been turned off by the person who shared it. | 它可能已过期，或已被分享者关闭。 | 它可能已過期，或已被分享者關閉。 |
| storage_used | {used} of {total} used | 已使用 {used}（共 {total}） | 已使用 {used}（共 {total}） |
| storage_free | {free} available | 可用 {free} | 可用 {free} |
| storage_drive | Drive | 硬盘 | 硬碟 |
| storage_drive_name | Home SSD | 家用 SSD | 家用 SSD |
| storage_online | Connected | 已连接 | 已連接 |
| storage_yours | Your files | 你的文件 | 你的檔案 |
| storage_by_kind | By kind | 按种类 | 依種類 |
| kind.photos | Photos | 照片 | 照片 |
| kind.videos | Videos | 视频 | 影片 |
| kind.audio | Audio | 音频 | 音訊 |
| kind.documents | Documents | 文档 | 文件 |
| kind.other | Other | 其他 | 其他 |
| kind.trash | In Trash | 回收站中 | 垃圾桶中 |
| storage_low | Less than 10% of the drive is free | 硬盘可用空间不足 10% | 硬碟可用空間不足 10% |
| storage_manage | Review large files | 查看大文件 | 檢視大型檔案 |
| sign_in | Sign In | 登录 | 登入 |
| sign_in_title | Sign in to Cloud Home | 登录 Cloud Home | 登入 Cloud Home |
| sign_in_sub | Your family’s files, on your own drive. | 你们家的文件，存放在自己的硬盘上。 | 你們家的檔案，存放在自己的硬碟上。 |
| sign_out | Sign Out | 退出登录 | 登出 |
| register | Create Account | 创建账户 | 建立帳號 |
| register_title | Create your account | 创建你的账户 | 建立你的帳號 |
| register_sub | Use an email or a phone number. You can add the other later. | 使用邮箱或手机号。另一项以后可再添加。 | 使用電子郵件或手機號碼，另一項之後可再加入。 |
| email_or_phone | Email or phone number | 邮箱或手机号 | 電子郵件或手機號碼 |
| email | Email | 邮箱 | 電子郵件 |
| phone | Phone number | 手机号 | 手機號碼 |
| display_name | Display name | 显示名称 | 顯示名稱 |
| password | Password | 密码 | 密碼 |
| password_hint | At least 8 characters | 至少 8 个字符 | 至少 8 個字元 |
| show_password | Show password | 显示密码 | 顯示密碼 |
| hide_password | Hide password | 隐藏密码 | 隱藏密碼 |
| optional | Optional | 选填 | 選填 |
| no_account | New here? | 还没有账户？ | 還沒有帳號？ |
| have_account | Already have an account? | 已有账户？ | 已有帳號？ |
| wrong_credentials | The email, phone number or password is not right. | 邮箱、手机号或密码不正确。 | 電子郵件、手機號碼或密碼不正確。 |
| field_required | Enter your email or phone number. | 请输入邮箱或手机号。 | 請輸入電子郵件或手機號碼。 |
| approval.submitted_title | Request submitted | 请求已提交 | 申請已送出 |
| approval.submitted_body | Your request is waiting for the administrator’s approval. You will be able to sign in once it is approved. | 你的请求正在等待管理员批准。批准后即可登录。 | 你的申請正在等待管理員核准，核准後即可登入。 |
| approval.waiting | Waiting for approval | 等待批准 | 等待核准 |
| approval.pending_title | Your account is pending | 账户待审核 | 帳號審核中 |
| approval.pending_body | The administrator has not approved this account yet. Try signing in again later. | 管理员尚未批准此账户，请稍后再试。 | 管理員尚未核准這個帳號，請稍後再試。 |
| approval.rejected_title | Request not approved | 请求未获批准 | 申請未獲核准 |
| approval.rejected_body | The administrator did not approve this account. If you think this is a mistake, contact them directly. | 管理员没有批准此账户。如果你认为有误，请直接联系管理员。 | 管理員沒有核准這個帳號。如果你認為有誤，請直接聯絡管理員。 |
| approval.closed_title | Registration is closed | 暂不开放注册 | 目前不開放註冊 |
| approval.closed_body | This Cloud Home is not accepting new accounts. Ask the administrator for access. | 这台 Cloud Home 目前不接受新账户。请向管理员申请。 | 這台 Cloud Home 目前不接受新帳號，請向管理員申請。 |
| approval.busy_title | Too many requests right now | 当前申请过多 | 目前申請人數過多 |
| approval.busy_body | Please try again in a little while. | 请稍后再试。 | 請稍後再試。 |
| approval.back_to_sign_in | Back to Sign In | 返回登录 | 返回登入 |
| approval.step1 | Request sent | 请求已发送 | 申請已送出 |
| approval.step2 | Administrator reviews | 管理员审核 | 管理員審核 |
| approval.step3 | You can sign in | 你可以登录 | 你可以登入 |
| approval.pending_n | {n} accounts waiting for approval | {n} 个账户等待批准 | {n} 個帳號等待核准 |
| approval.approve | Approve | 批准 | 核准 |
| approval.reject | Reject | 拒绝 | 拒絕 |
| approval.registered | Registered {date} | {date} 注册 | {date} 註冊 |
| account | Account | 账户 | 帳號 |
| profile | Profile | 个人资料 | 個人資料 |
| language | Language | 语言 | 語言 |
| appearance | Appearance | 外观 | 外觀 |
| ap_auto | Automatic | 自动 | 自動 |
| ap_light | Light | 浅色 | 淺色 |
| ap_dark | Dark | 深色 | 深色 |
| sign_in_methods | Ways to sign in | 登录方式 | 登入方式 |
| verified | Verified | 已验证 | 已驗證 |
| not_verified | Not verified | 未验证 | 未驗證 |
| verify | Verify | 验证 | 驗證 |
| add | Add | 添加 | 加入 |
| change | Change | 更改 | 變更 |
| remove | Remove | 移除 | 移除 |
| change_password | Change Password | 修改密码 | 變更密碼 |
| current_password | Current password | 当前密码 | 目前的密碼 |
| new_password | New password | 新密码 | 新密碼 |
| one_time_code | One-time code | 验证码 | 驗證碼 |
| send_code | Send Code | 发送验证码 | 傳送驗證碼 |
| code_sent_to | We sent a 6-digit code to {to}. | 我们已向 {to} 发送 6 位验证码。 | 我們已將 6 位數驗證碼傳送到 {to}。 |
| code_resend_in | Send again in {s} s | {s} 秒后可重新发送 | {s} 秒後可重新傳送 |
| keep_one | Keep at least one email address or phone number. | 至少保留一个邮箱或手机号。 | 至少要保留一個電子郵件或手機號碼。 |
| saved | Saved | 已保存 | 已儲存 |
| danger_zone | Sessions | 登录会话 | 登入工作階段 |
| managed_by_admin | Managed by the administrator | 由管理员管理 | 由管理員管理 |
| admin_title | Administration | 管理 | 管理 |
| software_update | Software Update | 软件更新 | 軟體更新 |
| current_version | Current version | 当前版本 | 目前版本 |
| latest_version | Latest version | 最新版本 | 最新版本 |
| up_to_date | Cloud Home is up to date | Cloud Home 已是最新版本 | Cloud Home 已是最新版本 |
| checked_at | Last checked {t} | 上次检查：{t} | 上次檢查：{t} |
| update_available | Update available | 有可用更新 | 有可用的更新 |
| update_covers | One version covers the server and this web app. Both update together. | 服务器与此网页应用是同一个版本，会一起更新。 | 伺服器與這個網頁 App 是同一個版本，會一併更新。 |
| release_notes | Release notes | 发行说明 | 版本資訊 |
| install_update | Install Update | 安装更新 | 安裝更新 |
| check_now | Check Now | 立即检查 | 立即檢查 |
| checking | Checking for updates… | 正在检查更新… | 正在檢查更新… |
| phase.downloading | Downloading {pct}% | 正在下载 {pct}% | 正在下載 {pct}% |
| phase.installing | Verifying and installing | 正在验证并安装 | 正在驗證並安裝 |
| phase.restarting | Restarting | 正在重新启动 | 正在重新啟動 |
| phase.waiting | Waiting for the new version to come back… | 正在等待新版本恢复… | 正在等待新版本恢復… |
| phase.done | Updated to {v} | 已更新到 {v} | 已更新至 {v} |
| phase.failed | The update didn’t finish | 更新未能完成 | 更新未能完成 |
| phase.failed_text | Cloud Home went back to the version that worked. Nothing was lost. {err} | Cloud Home 已回到可正常运行的旧版本，没有丢失任何内容。{err} | Cloud Home 已回到可正常運作的舊版本，沒有遺失任何內容。{err} |
| busy_transfers | {n} transfers are running. Installing will interrupt them. | 有 {n} 个传输正在进行，安装会中断它们。 | 有 {n} 個傳輸正在進行，安裝會中斷它們。 |
| install_anyway | Install Anyway | 仍然安装 | 仍要安裝 |
| update_mode | Update mode | 更新方式 | 更新方式 |
| manual | Manual | 手动 | 手動 |
| automatic | Automatic | 自动 | 自動 |
| update_window | Update window | 更新时段 | 更新時段 |
| update_window_hint | Automatic updates only start in this window. | 自动更新只会在此时段开始。 | 自動更新只會在這個時段開始。 |
| channel | Channel | 渠道 | 發行管道 |
| ch_stable | Stable | 稳定版 | 穩定版 |
| ch_pre | Pre-release | 预发布版 | 預先發行版 |
| ch_hint | Pre-release builds arrive sooner and may have rough edges. | 预发布版更早到达，但可能不够完善。 | 預先發行版較早推出，但可能不夠完善。 |
| accounts | Accounts | 账户 | 帳號 |
| registration_mode | New accounts | 新账户 | 新帳號 |
| new_version | A new version is available | 有新版本可用 | 有新版本可用 |
| new_version_text | Reload to switch to {v}. Your uploads are not interrupted. | 重新载入即可切换到 {v}，不会中断你的上传。 | 重新載入即可切換至 {v}，不會中斷你的上傳。 |
| reload | Reload | 重新载入 | 重新載入 |
| later | Later | 稍后 | 稍後 |
| reload_after_upload | Will reload when your upload finishes | 上传完成后将自动重新载入 | 上傳完成後會自動重新載入 |
| updating | Updating, reconnecting… | 正在更新，正在重新连接… | 正在更新，重新連線中… |
| updating_text | Cloud Home is restarting with the new version. This usually takes under a minute. | Cloud Home 正在以新版本重新启动，通常不到一分钟。 | Cloud Home 正以新版本重新啟動，通常不到一分鐘。 |
| updating_retry | Trying again in {s} s | {s} 秒后重试 | {s} 秒後重試 |
| sse_reconnecting | Reconnecting… | 正在重新连接… | 重新連線中… |
| shared_with_title | Shared with You | 分享给你的内容 | 與你分享的內容 |
| shared_with_lede | Files and folders other people on this Cloud Home shared with you. | 这台 Cloud Home 上其他人分享给你的文件和文件夹。 | 這台 Cloud Home 上其他人與你分享的檔案與資料夾。 |
| shared_with_empty_title | Nothing has been shared with you | 还没有人分享内容给你 | 目前沒有人與你分享內容 |
| shared_with_empty_text | When someone shares a file or folder with you, it appears here. | 有人把文件或文件夹分享给你时，会显示在这里。 | 有人與你分享檔案或資料夾時，會顯示在這裡。 |
| shared_from | From {name} | 来自 {name} | 來自 {name} |
| shared_on | Shared {date} | {date} 分享 | {date} 分享 |
| shared_new | New | 新 | 新 |
| shared_tabs | Shared items | 分享的内容 | 分享的內容 |
| aud_label | Who can open it | 谁可以打开 | 誰可以打開 |
| aud_link | Anyone with the link | 任何拥有链接的人 | 任何擁有連結的人 |
| aud_people | Specific people | 指定的人 | 指定的對象 |
| aud_people_hint | They see it under Shared with You. No link is created. | 他们会在“分享给你的内容”中看到，不会生成链接。 | 他們會在「與你分享的內容」中看到，不會產生連結。 |
| shared_with_names | Shared with {names}. | 已分享给 {names}。 | 已與 {names} 分享。 |
| aud_none_chosen | Choose at least one person | 请至少选择一个人 | 請至少選擇一位 |
| phone_change_title | Change Phone Number | 更改手机号 | 變更手機號碼 |
| country_region | Country or Region | 国家或地区 | 國家或地區 |
| country_search | Search countries and regions | 搜索国家和地区 | 搜尋國家與地區 |
| country_suggested | Suggested | 推荐 | 建議 |
| country_all | All Countries and Regions | 所有国家和地区 | 所有國家與地區 |
| country_none | No matching country or region | 没有匹配的国家或地区 | 沒有符合的國家或地區 |
| phone_hint | We’ll send a code by text message to confirm it. | 我们会发送短信验证码来确认。 | 我們會傳送簡訊驗證碼來確認。 |
| phone_bad | This number doesn’t look right for {country}. Check the digits. | 这个号码与{country}的格式不符，请检查数字。 | 這個號碼與{country}的格式不符，請檢查數字。 |
| phone_exists | This number is already used by another account. | 这个号码已被其他账户使用。 | 這個號碼已被其他帳號使用。 |
| id_placeholder | name@example.com or +1 555 0134 | name@example.com 或 +86 138… | name@example.com 或 +886 912… |
| c.US | United States | 美国 | 美國 |
| c.CA | Canada | 加拿大 | 加拿大 |
| c.GB | United Kingdom | 英国 | 英國 |
| c.AU | Australia | 澳大利亚 | 澳洲 |
| c.CN | Mainland China | 中国大陆 | 中國大陸 |
| c.HK | Hong Kong | 中国香港 | 香港 |
| c.MO | Macao | 中国澳门 | 澳門 |
| c.TW | Taiwan | 中国台湾 | 臺灣 |
| c.JP | Japan | 日本 | 日本 |
| c.KR | South Korea | 韩国 | 南韓 |
| c.SG | Singapore | 新加坡 | 新加坡 |
| c.MY | Malaysia | 马来西亚 | 馬來西亞 |
| c.DE | Germany | 德国 | 德國 |
| c.FR | France | 法国 | 法國 |

Longest strings to test at 390 px in each language: `approval.rejected_body`, `approval.submitted_body`, `renamed_as`, `phase.failed_text`, `confirm_empty_text`, `download_targz_hint`, `ch_hint`, `upload_paused_offline`, `no_results_text`.

## G. Photos mode and media player (R-076, R-077, navigation of R-078)

Same keys as `design/mockups/media/assets/i18n.js`. Plural keys end in `_one` and `_other` (English only has a real distinction; both Chinese columns use the same text; use `Intl.PluralRules`). `{n}`, `{name}`, `{t}` and so on are placeholders. Traditional Chinese uses Taiwan wording and is written, not converted: 影片 (not 視頻), 子母畫面 (picture in picture), 全螢幕, 字幕, 倒轉 / 快轉 (rewind / fast-forward 10 seconds), 資料夾, 垃圾桶, 個人收藏 (Favorites), 資料庫 (Library), 相簿 (Albums), 演出者 (artist), 專輯, 鍵盤快速鍵, 緩衝. Simplified uses 视频 where a word for video appears in running text, 画中画, 全屏, 后退 / 前进, 文件夹, 回收站. Mode names: **Drive** is 云盘 / 雲端硬碟, **Photos** is 照片 / 照片; "Drive" is the mode name only, the sidebar item inside Drive mode stays Files (文件 / 檔案).

Where a key repeats a key of table E (`close`, `cancel`, `download`, `share`, `undo`, `retry`, `loading`, `nav.*`) the text is identical; table E wins if they ever diverge.

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| close | Close | 关闭 | 關閉 |
| cancel | Cancel | 取消 | 取消 |
| download | Download | 下载 | 下載 |
| share | Share | 分享 | 分享 |
| undo | Undo | 撤销 | 復原 |
| retry | Try Again | 重试 | 重試 |
| loading | Loading… | 正在载入… | 載入中… |
| mode.label | Mode | 模式 | 模式 |
| mode.drive | Drive | 云盘 | 雲端硬碟 |
| mode.photos | Photos | 照片 | 照片 |
| nav.photos | Photos | 照片 | 照片 |
| nav.albums | Albums | 相簿 | 相簿 |
| nav.explore | Explore | 探索 | 探索 |
| nav.library | Library | 资料库 | 資料庫 |
| nav.favorites | Favorites | 个人收藏 | 個人收藏 |
| nav.hidden | Hidden | 已隐藏 | 已隱藏 |
| nav.files | Files | 文件 | 檔案 |
| nav.shared | Shared | 已分享 | 已分享 |
| nav.trash | Trash | 回收站 | 垃圾桶 |
| nav.settings | Settings | 设置 | 設定 |
| nav.main | Main navigation | 主导航 | 主要導覽 |
| ph.stub | Designed with the collections requirement (R-078). Only its place in the navigation is drawn here. | 由合集需求（R-078）另行设计，此处只展示它在导航中的位置。 | 由相簿需求（R-078）另行設計，此處只呈現它在導覽中的位置。 |
| ph.drive_stub | This is the existing file browser. | 这里是现有的文件浏览器。 | 這裡是現有的檔案瀏覽器。 |
| ph.drive_stub_link | Open the file browser mockup | 打开文件浏览器原型 | 開啟檔案瀏覽器原型 |
| ph.title | Photos | 照片 | 照片 |
| zoom.label | Zoom | 缩放 | 縮放 |
| zoom.days | Days | 日 | 日 |
| zoom.months | Months | 月 | 月 |
| zoom.years | Years | 年 | 年 |
| ph.select | Select | 选择 | 選取 |
| ph.done | Done | 完成 | 完成 |
| ph.upload | Upload Photos | 上传照片 | 上傳照片 |
| ph.count_one | {n} photo | {n} 张照片 | {n} 張照片 |
| ph.count_other | {n} photos | {n} 张照片 | {n} 張照片 |
| ph.selected | {n} selected | 已选择 {n} 项 | 已選取 {n} 個項目 |
| ph.deselect | Deselect | 取消选择 | 取消選取 |
| ph.select_photo | Select {name} | 选择 {name} | 選取 {name} |
| ph.select_day | Select all photos from {label} | 选择 {label} 的全部照片 | 選取 {label} 的所有照片 |
| ph.show_in_folder | Show in Folder | 在文件夹中显示 | 在資料夾中顯示 |
| ph.trash | Move to Trash | 移到回收站 | 移至垃圾桶 |
| ph.trashed_one | {n} photo moved to Trash | 已将 {n} 张照片移到回收站 | 已將 {n} 張照片移至垃圾桶 |
| ph.trashed_other | {n} photos moved to Trash | 已将 {n} 张照片移到回收站 | 已將 {n} 張照片移至垃圾桶 |
| ph.new_one | {n} new photo | {n} 张新照片 | {n} 張新照片 |
| ph.new_other | {n} new photos | {n} 张新照片 | {n} 張新照片 |
| ph.timeline | Timeline | 时间线 | 時間軸 |
| ph.timeline_hint | Drag to jump to a date | 拖动以跳到某个日期 | 拖曳以跳至某個日期 |
| ph.loading_grid | Loading photos | 正在载入照片 | 正在載入照片 |
| ph.empty_title | No Photos Yet | 还没有照片 | 尚無照片 |
| ph.empty_text | Pictures from all of your folders appear here. Upload photos, or add pictures to any folder. | 所有文件夹中的图片都会显示在这里。上传照片，或把图片放进任意文件夹。 | 所有資料夾中的圖片都會顯示在這裡。上傳照片，或把圖片放進任何資料夾。 |
| ph.error_title | Can’t Load Photos | 无法载入照片 | 無法載入照片 |
| ph.error_text | Cloud Home didn’t answer. Check that the drive is connected, then try again. | Cloud Home 没有响应。请确认硬盘已连接，然后重试。 | Cloud Home 沒有回應。請確認硬碟已連接，然後重試。 |
| ph.offline | You’re offline. Showing the photos already loaded. | 当前无网络连接，仅显示已载入的照片。 | 目前沒有網路連線，僅顯示已載入的照片。 |
| ph.drop_title | Drop photos to upload | 将照片拖到此处上传 | 將照片拖曳到這裡上傳 |
| ph.drop_text | They will be added to the Photos folder. | 它们会添加到“照片”文件夹。 | 它們會加入「照片」資料夾。 |
| ph.drop_reject | Only pictures can be added in Photos. Other files were skipped. | 在“照片”中只能添加图片，其他文件已跳过。 | 在「照片」中只能加入圖片，其他檔案已略過。 |
| ph.heic | HEIC | HEIC | HEIC |
| ph.range_sep |  –  |  –  |  –  |
| lb.prev | Previous photo | 上一张 | 上一張 |
| lb.next | Next photo | 下一张 | 下一張 |
| lb.strip | Photos in this view | 当前视图中的照片 | 目前檢視中的照片 |
| lb.info | Info | 信息 | 資訊 |
| lb.more | More | 更多 | 更多 |
| lb.taken | Date taken | 拍摄日期 | 拍攝日期 |
| lb.name | Name | 名称 | 名稱 |
| lb.folder | Folder | 文件夹 | 資料夾 |
| lb.size | Size | 大小 | 大小 |
| lb.dims | Dimensions | 尺寸 | 尺寸 |
| lb.src_exif | From the camera’s data | 来自相机数据 | 來自相機資料 |
| lb.src_modified | From the file’s modified date | 来自文件修改日期 | 來自檔案修改日期 |
| lb.src_uploaded | From the upload date | 来自上传日期 | 來自上傳日期 |
| lb.heic_title | This photo can’t be shown yet | 暂时无法显示这张照片 | 暫時無法顯示這張照片 |
| lb.heic_text | HEIC pictures aren’t supported in the browser. Download {name} to open it on your device. | 浏览器不支持 HEIC 图片。请下载 {name}，在你的设备上打开。 | 瀏覽器不支援 HEIC 圖片。請下載 {name}，在你的裝置上開啟。 |
| lb.removed | This photo was removed. | 这张照片已被移除。 | 這張照片已被移除。 |
| lb.fail | Can’t load the full-size photo. | 无法载入原尺寸照片。 | 無法載入原尺寸照片。 |
| lb.offline | Offline. The full-size photo isn’t available. | 无网络连接，无法显示原尺寸照片。 | 沒有網路連線，無法顯示原尺寸照片。 |
| pl.play | Play | 播放 | 播放 |
| pl.pause | Pause | 暂停 | 暫停 |
| pl.back10 | Back 10 seconds | 后退 10 秒 | 倒轉 10 秒 |
| pl.fwd10 | Forward 10 seconds | 前进 10 秒 | 快轉 10 秒 |
| pl.seconds | {n} s | {n} 秒 | {n} 秒 |
| pl.seek | Position | 播放位置 | 播放位置 |
| pl.volume | Volume | 音量 | 音量 |
| pl.mute | Mute | 静音 | 靜音 |
| pl.unmute | Unmute | 取消静音 | 取消靜音 |
| pl.speed | Playback Speed | 播放速度 | 播放速度 |
| pl.normal | Normal | 正常 | 正常 |
| pl.speed_set | Speed {s}× | 速度 {s}× | 速度 {s}× |
| pl.subs | Subtitles | 字幕 | 字幕 |
| pl.subs_off | Off | 关闭 | 關閉 |
| pl.subs_hint | Files next to the video with the same name appear here (.srt, .vtt). | 与视频同名、放在同一文件夹的字幕文件会显示在这里（.srt、.vtt）。 | 與影片同名、放在同一個資料夾的字幕檔會顯示在這裡（.srt、.vtt）。 |
| pl.subs_none | No subtitle files found next to this video. | 这段视频旁没有字幕文件。 | 這部影片旁沒有字幕檔。 |
| pl.pip | Picture in Picture | 画中画 | 子母畫面 |
| pl.fullscreen | Full Screen | 全屏 | 全螢幕 |
| pl.exit_fullscreen | Exit Full Screen | 退出全屏 | 結束全螢幕 |
| pl.shortcuts | Keyboard Shortcuts | 键盘快捷键 | 鍵盤快速鍵 |
| pl.autoplay | Autoplay Next | 自动播放下一个 | 自動播放下一個 |
| pl.next | Next | 下一个 | 下一個 |
| pl.prev | Previous | 上一个 | 上一個 |
| pl.next_in | Next: {name} in {n} s | {n} 秒后播放：{name} | {n} 秒後播放：{name} |
| pl.resumed | Resumed at {t} | 已从 {t} 继续播放 | 已從 {t} 繼續播放 |
| pl.start_over | Start Over | 从头开始 | 從頭開始 |
| pl.buffering | Buffering | 正在缓冲 | 緩衝中 |
| pl.more | More | 更多 | 更多 |
| pl.cant_title | This format can’t be played in the browser | 浏览器无法播放此格式 | 瀏覽器無法播放此格式 |
| pl.cant_text | Browsers can’t play {fmt} files. Download {name} and open it in a media player on your device. | 浏览器无法播放 {fmt} 文件。请下载 {name}，用设备上的播放器打开。 | 瀏覽器無法播放 {fmt} 檔案。請下載 {name}，用裝置上的播放器開啟。 |
| pl.cant_detail | Container {c} · Video {v} | 封装 {c} · 视频 {v} | 封裝 {c} · 影像 {v} |
| pl.download_size | Download ({size}) | 下载（{size}） | 下載（{size}） |
| pl.err_title | Can’t Load the Video | 无法载入视频 | 無法載入影片 |
| pl.err_text | The connection was interrupted. Check your network, then try again. | 连接中断。请检查网络，然后重试。 | 連線中斷。請檢查網路，然後重試。 |
| pl.live_playing | Playing | 正在播放 | 正在播放 |
| pl.live_paused | Paused | 已暂停 | 已暫停 |
| pl.live_subs | Subtitles: {l} | 字幕：{l} | 字幕：{l} |
| pl.unknown_artist | Unknown Artist | 未知艺人 | 未知演出者 |
| pl.unknown_album | Unknown Album | 未知专辑 | 未知專輯 |
| sc.playback | Playback | 播放 | 播放 |
| sc.seek | Seek | 跳转 | 跳轉 |
| sc.volume | Volume | 音量 | 音量 |
| sc.view | View | 显示 | 顯示 |
| sc.files | Files | 文件 | 檔案 |
| sc.play_pause | Play or pause | 播放或暂停 | 播放或暫停 |
| sc.back10 | Back 10 seconds | 后退 10 秒 | 倒轉 10 秒 |
| sc.fwd10 | Forward 10 seconds | 前进 10 秒 | 快轉 10 秒 |
| sc.back5 | Back 5 seconds | 后退 5 秒 | 倒轉 5 秒 |
| sc.fwd5 | Forward 5 seconds | 前进 5 秒 | 快轉 5 秒 |
| sc.jump | Jump to 0 % to 90 % | 跳到 0% 至 90% | 跳至 0% 到 90% |
| sc.start_end | Start or end | 开头或结尾 | 開頭或結尾 |
| sc.vol_up | Volume up | 调高音量 | 調高音量 |
| sc.vol_down | Volume down | 调低音量 | 調低音量 |
| sc.mute | Mute or unmute | 静音或取消静音 | 靜音或取消靜音 |
| sc.fullscreen | Full screen | 全屏 | 全螢幕 |
| sc.speed_down | Slower | 减慢速度 | 減慢速度 |
| sc.speed_up | Faster | 加快速度 | 加快速度 |
| sc.subs | Subtitles on or off | 开启或关闭字幕 | 開啟或關閉字幕 |
| sc.pip | Picture in Picture | 画中画 | 子母畫面 |
| sc.next | Next file | 下一个文件 | 下一個檔案 |
| sc.prev | Previous file | 上一个文件 | 上一個檔案 |
| sc.show | Show this list | 显示此列表 | 顯示此列表 |
| sc.close | Close the player | 关闭播放器 | 關閉播放器 |

### G2. Photo collections (R-078)

Same keys as `design/mockups/media/assets/i18n.js` (block "collections"). `{name}`, `{n}`, `{size}`, `{path}`, `{g}`, `{keep}`, `{done}`, `{total}` are placeholders; `_one`/`_other` are plural pairs as in G. User data (album and file names) is inserted escaped and never translated.

Terminology choices (Traditional follows Apple Taiwan and everyday Taiwanese usage, written as Traditional, not converted):

| Concept | 简体中文 | 繁體中文 (Taiwan) | Note |
|---|---|---|---|
| album | 相簿 | 相簿 | same word |
| smart album | 智能相簿 | 智慧型相簿 | 智能 (CN) vs 智慧型 (TW) |
| favorites | 收藏 | 個人收藏 | TW matches Apple Photos; verb button is 加入個人收藏 |
| duplicates | 重复项 | 重複項目 | 項目, not 项 |
| screenshots | 屏幕截图 | 螢幕截圖 | 屏幕 vs 螢幕 |
| trash | 回收站 | 垃圾桶 | as in table E |
| on this day | 往年今日 | 歷年今日 | |
| animated | 动图 | 動態圖片 | |
| large photos | 大文件照片 | 大檔案照片 | 文件 vs 檔案; means 10 MB or more |
| condition | 条件 | 條件 | smart album filter |
| save | 保存 | 儲存 | |
| create | 创建 | 建立 | |
| new | 新建 | 新增 | |
| add (to album) | 添加 | 加入 | |
| camera | 相机 | 相機 | |
| place | 地点 | 地點 | |
| reorder | 调整顺序 | 調整順序 | |
| quotes | “ ” | 「 」 | never mix |

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| nav.duplicates | Duplicates | 重复项 | 重複項目 |
| nav.largest | Largest Photos | 最大的照片 | 最大的照片 |
| nav.photo_settings | Photos Settings | 照片设置 | 照片設定 |
| lib.cleanup | Clean Up | 清理 | 清理 |
| co.back | Back | 返回 | 返回 |
| co.new | New | 新建 | 新增 |
| al.new | New Album | 新建相簿 | 新增相簿 |
| al.new_menu | New Album… | 新建相簿… | 新增相簿… |
| al.new_smart | New Smart Album… | 新建智能相簿… | 新增智慧型相簿… |
| al.mine | My Albums | 我的相簿 | 我的相簿 |
| al.smart | Smart Albums | 智能相簿 | 智慧型相簿 |
| al.smart_badge | Smart Album | 智能相簿 | 智慧型相簿 |
| al.name | Name | 名称 | 名稱 |
| al.name_ph | Untitled Album | 未命名相簿 | 未命名相簿 |
| al.name_required | Enter a name. | 请输入名称。 | 請輸入名稱。 |
| al.create | Create | 创建 | 建立 |
| al.create_with_sel_one | {n} selected photo will be added. | 将添加已选的 {n} 张照片。 | 將加入已選取的 {n} 張照片。 |
| al.create_with_sel_other | {n} selected photos will be added. | 将添加已选的 {n} 张照片。 | 將加入已選取的 {n} 張照片。 |
| al.rename | Rename | 重命名 | 重新命名 |
| al.rename_title | Rename Album | 重命名相簿 | 重新命名相簿 |
| al.delete | Delete Album… | 删除相簿… | 刪除相簿… |
| al.delete_title | Delete “{name}”? | 删除“{name}”？ | 刪除「{name}」？ |
| al.delete_text | The photos stay in your library and in Drive. Only the album is removed. | 照片会保留在资料库和云盘中，只会移除相簿。 | 照片會保留在資料庫和雲端硬碟中，只會移除相簿。 |
| al.delete_btn | Delete Album | 删除相簿 | 刪除相簿 |
| al.deleted | Album “{name}” deleted | 已删除相簿“{name}” | 已刪除相簿「{name}」 |
| al.empty_title | No Albums Yet | 还没有相簿 | 尚無相簿 |
| al.empty_text | Group photos into albums. An album is a shortcut: your files never move. | 把照片整理进相簿。相簿只是快捷方式，文件不会移动。 | 將照片整理到相簿。相簿只是捷徑，檔案不會移動。 |
| al.error_title | Can’t Load Albums | 无法载入相簿 | 無法載入相簿 |
| al.error_text | Cloud Home didn’t answer. Try again in a moment. | Cloud Home 没有响应，请稍后重试。 | Cloud Home 沒有回應，請稍後再試。 |
| al.offline | You’re offline. Albums can be viewed but not changed. | 当前无网络连接，相簿只能查看，无法更改。 | 目前沒有網路連線，相簿只能檢視，無法變更。 |
| al.loading | Loading albums | 正在载入相簿 | 正在載入相簿 |
| al.empty_album_title | This Album Is Empty | 这个相簿是空的 | 這個相簿是空的 |
| al.empty_album_text | Add photos from your library. They stay where they are. | 从资料库添加照片，它们不会移动位置。 | 從資料庫加入照片，它們不會移動位置。 |
| al.cover | Cover | 封面 | 封面 |
| al.pick_hint | Select photos to add. | 选择要添加的照片。 | 選取要加入的照片。 |
| al.add_photos | Add Photos | 添加照片 | 加入照片 |
| al.pick_title | Add Photos to “{name}” | 添加照片到“{name}” | 加入照片到「{name}」 |
| al.add_n_one | Add {n} Photo | 添加 {n} 张 | 加入 {n} 張 |
| al.add_n_other | Add {n} Photos | 添加 {n} 张 | 加入 {n} 張 |
| al.arrange | Arrange | 调整顺序 | 調整順序 |
| al.arrange_hint | Drag photos to reorder. With the keyboard, press Space to pick one up, the arrow keys to move it, and Space to drop it. | 拖动照片以调整顺序。使用键盘时，按空格键拿起，用方向键移动，再按空格键放下。 | 拖曳照片以調整順序。使用鍵盤時，按空白鍵拿起，用方向鍵移動，再按空白鍵放下。 |
| al.picked | Picked up {name}, position {n} of {total} | 已拿起 {name}，第 {n} 张，共 {total} 张 | 已拿起 {name}，第 {n} 張，共 {total} 張 |
| al.moved | Position {n} of {total} | 第 {n} 张，共 {total} 张 | 第 {n} 張，共 {total} 張 |
| al.dropped | Dropped at position {n} | 已放在第 {n} 位 | 已放在第 {n} 位 |
| al.grip | Drag to reorder | 拖动以调整顺序 | 拖曳以調整順序 |
| al.make_cover | Make Album Cover | 设为相簿封面 | 設為相簿封面 |
| al.reset_cover | Use First Photo as Cover | 用第一张照片作封面 | 使用第一張照片作為封面 |
| al.cover_set | Album cover updated | 已更新相簿封面 | 已更新相簿封面 |
| al.remove | Remove from Album | 从相簿中移除 | 從相簿中移除 |
| al.removed_one | {n} photo removed from “{name}” | 已从“{name}”移除 {n} 张照片 | 已從「{name}」移除 {n} 張照片 |
| al.removed_other | {n} photos removed from “{name}” | 已从“{name}”移除 {n} 张照片 | 已從「{name}」移除 {n} 張照片 |
| al.add_to | Add to Album | 添加到相簿 | 加入相簿 |
| al.picker_title | Add to Album | 添加到相簿 | 加入相簿 |
| al.picker_in | Already added | 已添加 | 已加入 |
| al.picker_smart_note | Smart albums fill themselves and aren’t listed. | 智能相簿会自动更新，不在此列出。 | 智慧型相簿會自動更新，不在此列出。 |
| al.added_one | {n} photo added to “{name}” | 已将 {n} 张照片添加到“{name}” | 已將 {n} 張照片加入「{name}」 |
| al.added_other | {n} photos added to “{name}” | 已将 {n} 张照片添加到“{name}” | 已將 {n} 張照片加入「{name}」 |
| al.already | Already in “{name}” | 已在“{name}”中 | 已在「{name}」中 |
| al.show_album | Show Album | 查看相簿 | 檢視相簿 |
| al.picker_fail | Couldn’t add to the album. Try again. | 无法添加到相簿，请重试。 | 無法加入相簿，請重試。 |
| fav.add | Favorite | 收藏 | 加入個人收藏 |
| fav.remove | Remove from Favorites | 取消收藏 | 從個人收藏中移除 |
| fav.added_one | {n} photo added to Favorites | 已将 {n} 张照片加入收藏 | 已將 {n} 張照片加入個人收藏 |
| fav.added_other | {n} photos added to Favorites | 已将 {n} 张照片加入收藏 | 已將 {n} 張照片加入個人收藏 |
| fav.removed_one | {n} photo removed from Favorites | 已将 {n} 张照片移出收藏 | 已將 {n} 張照片移出個人收藏 |
| fav.removed_other | {n} photos removed from Favorites | 已将 {n} 张照片移出收藏 | 已將 {n} 張照片移出個人收藏 |
| fav.empty_title | No Favorites Yet | 还没有收藏 | 尚無個人收藏 |
| fav.empty_text | Mark a photo with the heart and it will be kept here. | 用心形标记照片，它就会出现在这里。 | 以愛心標記照片，它就會出現在這裡。 |
| hid.hide | Hide | 隐藏 | 隱藏 |
| hid.unhide | Unhide | 取消隐藏 | 取消隱藏 |
| hid.hidden_one | {n} photo hidden | 已隐藏 {n} 张照片 | 已隱藏 {n} 張照片 |
| hid.hidden_other | {n} photos hidden | 已隐藏 {n} 张照片 | 已隱藏 {n} 張照片 |
| hid.unhidden_one | {n} photo unhidden | 已取消隐藏 {n} 张照片 | 已取消隱藏 {n} 張照片 |
| hid.unhidden_other | {n} photos unhidden | 已取消隐藏 {n} 张照片 | 已取消隱藏 {n} 張照片 |
| hid.note | Hidden photos stay out of Photos, Explore and Favorites. They aren’t locked: anyone signed in to your account can open this page. | 已隐藏的照片不会出现在“照片”、“探索”和“收藏”中。它们并未加锁：登录你账户的人都能打开此页面。 | 已隱藏的照片不會出現在「照片」、「探索」和「個人收藏」中。它們並未上鎖：登入你帳號的人都能開啟此頁面。 |
| hid.empty_title | Nothing Hidden | 没有隐藏的照片 | 沒有已隱藏的照片 |
| hid.empty_text | Photos you hide appear here. They stay in their folders. | 你隐藏的照片会显示在这里，它们仍在原文件夹中。 | 你隱藏的照片會顯示在這裡，它們仍在原資料夾中。 |
| coll.empty_title | No Photos Here | 这里没有照片 | 這裡沒有照片 |
| coll.error_title | Can’t Load This Page | 无法载入此页面 | 無法載入此頁面 |
| coll.error_text | Cloud Home didn’t answer. Check that the drive is connected, then try again. | Cloud Home 没有响应。请确认硬盘已连接，然后重试。 | Cloud Home 沒有回應。請確認硬碟已連接，然後重試。 |
| ex.categories | Categories | 分类 | 分類 |
| ex.places | Places | 地点 | 地點 |
| ex.cameras | Cameras | 相机 | 相機 |
| ex.folders | Folders | 文件夹 | 資料夾 |
| ex.see_all | See All | 查看全部 | 查看全部 |
| ex.show_less | Show Less | 收起 | 收合 |
| ex.top_level | Top level of Drive | 云盘顶层 | 雲端硬碟最上層 |
| ex.places_note | Places are worked out on your Cloud Home from GPS data. Coordinates are never sent anywhere else. | 地点由你的 Cloud Home 根据 GPS 数据推算，坐标不会发送到别处。 | 地點由你的 Cloud Home 根據 GPS 資料推算，座標不會傳送到其他地方。 |
| ex.scanning | Still reading details from your photos. Cameras and places appear as they’re found. | 仍在读取照片信息，相机和地点会陆续出现。 | 仍在讀取照片資訊，相機和地點會陸續出現。 |
| ex.empty_title | Nothing to Explore Yet | 暂无可探索的内容 | 尚無可探索的內容 |
| ex.empty_text | Categories, places and cameras appear as Cloud Home reads your photos. | Cloud Home 读取照片后，这里会出现分类、地点和相机。 | Cloud Home 讀取照片後，這裡會出現分類、地點和相機。 |
| ex.error_title | Can’t Load Explore | 无法载入“探索” | 無法載入「探索」 |
| ex.loading | Loading Explore | 正在载入“探索” | 正在載入「探索」 |
| ex.save_smart | Save as Smart Album… | 存为智能相簿… | 儲存為智慧型相簿… |
| cat.on_this_day | On This Day | 往年今日 | 歷年今日 |
| cat.screenshots | Screenshots | 屏幕截图 | 螢幕截圖 |
| cat.panoramas | Panoramas | 全景照片 | 全景照片 |
| cat.animated | Animated | 动图 | 動態圖片 |
| cat.large | Large Photos | 大文件照片 | 大檔案照片 |
| cat.hint.on_this_day | Photos taken on this date in earlier years. | 往年同月同日拍摄的照片。 | 往年同月同日拍攝的照片。 |
| cat.hint.screenshots | Screen captures, found by file name or size. | 根据文件名或尺寸识别的屏幕截图。 | 依檔名或尺寸辨識的螢幕截圖。 |
| cat.hint.panoramas | Photos at least 2.5 times wider than tall. | 宽度至少是高度 2.5 倍的照片。 | 寬度至少是高度 2.5 倍的照片。 |
| cat.hint.animated | GIFs and animated WebP images. | GIF 和动画 WebP 图片。 | GIF 與動畫 WebP 圖片。 |
| cat.hint.large | Photos of 10 MB or more. | 10 MB 或更大的照片。 | 10 MB 以上的照片。 |
| sm.edit | Edit Smart Album… | 编辑智能相簿… | 編輯智慧型相簿… |
| sm.new_title | New Smart Album | 新建智能相簿 | 新增智慧型相簿 |
| sm.edit_title | Edit Smart Album | 编辑智能相簿 | 編輯智慧型相簿 |
| sm.intro | A smart album collects the photos that match your conditions and keeps itself up to date. | 智能相簿会收集符合条件的照片，并自动保持最新。 | 智慧型相簿會收集符合條件的照片，並自動保持最新。 |
| sm.conditions | Conditions | 条件 | 條件 |
| sm.date | Date | 日期 | 日期 |
| sm.from | Start | 开始 | 開始 |
| sm.to | End | 结束 | 結束 |
| sm.date_bad | The end date is before the start date. | 结束日期早于开始日期。 | 結束日期早於開始日期。 |
| sm.any | Any | 不限 | 不限 |
| sm.camera | Camera | 相机 | 相機 |
| sm.place | Place | 地点 | 地點 |
| sm.category | Category | 分类 | 分類 |
| sm.folder | Folder | 文件夹 | 資料夾 |
| sm.folder_hint | Includes subfolders. | 包含子文件夹。 | 包含子資料夾。 |
| sm.favorites | Favorites only | 仅限收藏 | 僅限個人收藏 |
| sm.need_one | Choose at least one condition. | 请至少选择一项条件。 | 請至少選擇一項條件。 |
| sm.matches_one | {n} photo matches | 有 {n} 张照片符合 | 有 {n} 張照片符合 |
| sm.matches_other | {n} photos match | 有 {n} 张照片符合 | 有 {n} 張照片符合 |
| sm.matches_none | No photos match yet. The album fills as photos arrive. | 暂时没有符合的照片，有新照片时相簿会自动更新。 | 目前沒有符合的照片，有新照片時相簿會自動更新。 |
| sm.save | Save | 保存 | 儲存 |
| sm.updates | Updates itself | 自动更新 | 自動更新 |
| sm.cant_edit | Smart albums fill themselves. To change what’s in this one, edit its conditions. | 智能相簿会自动填充。要改变其中的内容，请编辑它的条件。 | 智慧型相簿會自動填入。要改變其中的內容，請編輯它的條件。 |
| du.title | Duplicates | 重复项 | 重複項目 |
| du.summary_one | {n} group · {size} can be freed | {n} 组 · 可释放 {size} | {n} 組 · 可釋出 {size} |
| du.summary_other | {n} groups · {size} can be freed | {n} 组 · 可释放 {size} | {n} 組 · 可釋出 {size} |
| du.intro | Exact copies, matched by content. Nothing is moved until you confirm. | 内容完全相同的副本。确认之前不会移动任何内容。 | 內容完全相同的副本。確認之前不會移動任何內容。 |
| du.group | {n} identical photos · {size} each | {n} 张相同的照片 · 每张 {size} | {n} 張相同的照片 · 每張 {size} |
| du.keep | Keep | 保留 | 保留 |
| du.oldest | Oldest | 最早 | 最早 |
| du.keep_pick | Keep {name} | 保留 {name} | 保留 {name} |
| du.clean_group_one | Move {n} Other to Trash… | 将另外 {n} 张移到回收站… | 將其他 {n} 張移至垃圾桶… |
| du.clean_group_other | Move {n} Others to Trash… | 将另外 {n} 张移到回收站… | 將其他 {n} 張移至垃圾桶… |
| du.clean_all | Clean Up All… | 全部清理… | 全部清理… |
| du.confirm_title_one | Move {n} duplicate to Trash? | 将 {n} 张重复的照片移到回收站？ | 將 {n} 張重複的照片移至垃圾桶？ |
| du.confirm_title_other | Move {n} duplicates to Trash? | 将 {n} 张重复的照片移到回收站？ | 將 {n} 張重複的照片移至垃圾桶？ |
| du.confirm_text | “{keep}” stays in your library. The others go to the Trash, where you can restore them for 7 days. They also leave their albums until restored. | “{keep}”会保留在资料库中，其余照片移到回收站，7 天内可以还原；还原前它们也会离开所在的相簿。 | 「{keep}」會保留在資料庫中，其餘照片移至垃圾桶，7 天內可以還原；還原前它們也會離開所在的相簿。 |
| du.confirm_all_text | {g} groups. One photo is kept in each group. The {n} others go to the Trash, where you can restore them for 7 days. | 共 {g} 组。每组保留一张，其余 {n} 张移到回收站，7 天内可以还原。 | 共 {g} 組。每組保留一張，其餘 {n} 張移至垃圾桶，7 天內可以還原。 |
| du.progress | Moving {done} of {total} to Trash… | 正在移动 {done}/{total} 张到回收站… | 正在移動 {done}/{total} 張至垃圾桶… |
| du.freed | {size} will be freed when the Trash is emptied. | 清空回收站后将释放 {size}。 | 清空垃圾桶後將釋出 {size}。 |
| du.partial | Some photos couldn’t be moved. Try again. | 部分照片无法移动，请重试。 | 部分照片無法移動，請重試。 |
| du.empty_title | No Duplicates | 没有重复项 | 沒有重複項目 |
| du.empty_text | Every photo in your library is unique. | 资料库中的每张照片都是独一无二的。 | 資料庫中的每張照片都是獨一無二的。 |
| du.error_title | Can’t Check for Duplicates | 无法查找重复项 | 無法檢查重複項目 |
| du.loading | Looking for duplicates | 正在查找重复项 | 正在尋找重複項目 |
| du.cap | Showing the 200 groups that free the most space. | 仅显示最能释放空间的 200 组。 | 僅顯示最能釋出空間的 200 組。 |
| lg.title | Largest Photos | 最大的照片 | 最大的照片 |
| lg.intro | The photos that take up the most space. | 占用空间最多的照片。 | 佔用空間最多的照片。 |
| lg.show_more | Show More | 显示更多 | 顯示更多 |
| lg.loading | Loading the largest photos | 正在载入最大的照片 | 正在載入最大的照片 |
| fh.title | Hide from Photos | 在“照片”中隐藏 | 在「照片」中隱藏 |
| fh.caption | Pictures in this folder and its subfolders won’t appear in Photos. They stay in Drive. | 此文件夹及其子文件夹中的图片不会显示在“照片”中，仍保留在云盘里。 | 此資料夾及其子資料夾中的圖片不會顯示在「照片」中，仍保留在雲端硬碟裡。 |
| fh.menu_show | Show in Photos | 在“照片”中显示 | 在「照片」中顯示 |
| fh.toast_on | “{name}” is hidden from Photos | “{name}”已在“照片”中隐藏 | 「{name}」已在「照片」中隱藏 |
| fh.toast_off | “{name}” shows in Photos again | “{name}”重新显示在“照片”中 | 「{name}」重新顯示在「照片」中 |
| fh.inherited | Hidden because “{name}” is hidden. | 因“{name}”已隐藏而隐藏。 | 因「{name}」已隱藏而隱藏。 |
| fh.fail | Couldn’t change this folder. Try again. | 无法更改此文件夹，请重试。 | 無法變更此資料夾，請重試。 |
| fh.info | Folder Info | 文件夹信息 | 資料夾資訊 |
| st.photos | Photos | 照片 | 照片 |
| st.upload_sec | Uploading from Photos | 从“照片”上传 | 從「照片」上傳 |
| st.upload_folder | Upload Folder | 上传文件夹 | 上傳資料夾 |
| st.upload_folder_val | Photos (top level of Drive) | Photos（云盘顶层） | Photos（雲端硬碟最上層） |
| st.upload_folder_hint | Pictures you upload in Photos are saved here, so they show in Drive too. The folder is created the first time you upload. | 在“照片”中上传的图片会保存在此文件夹，在云盘中同样可见。首次上传时会自动创建。 | 在「照片」中上傳的圖片會儲存在此資料夾，在雲端硬碟中同樣看得到。第一次上傳時會自動建立。 |
| st.by_month | Sort into Year and Month Folders | 按年月分文件夹 | 依年月分資料夾 |
| st.by_month_hint | New uploads go to {path}, based on the date taken. Files already in Drive aren’t moved. | 新上传的图片会按拍摄日期存入 {path}，云盘中已有的文件不会移动。 | 新上傳的圖片會依拍攝日期存入 {path}，雲端硬碟中既有的檔案不會移動。 |
| st.show_in_drive | Show in Drive | 在云盘中显示 | 在雲端硬碟中顯示 |
| st.saved | Saved | 已保存 | 已儲存 |
| st.fail | Couldn’t save. Try again. | 无法保存，请重试。 | 無法儲存，請重試。 |

## H. Folder colors (R-081)

Used by `design/mockups/folder-colors/index.html` and `design/folder-colors-spec.md`. The colour names are the accessible names of the swatches and are always shown as text. Traditional uses Taiwan wording (資料夾, 顏色, 復原, 移至垃圾桶), not converted from Simplified.

| Key | English | 简体中文 | 繁體中文 | Notes |
|---|---|---|---|---|
| fc.title | Folder Color | 文件夹颜色 | 資料夾顏色 | group label of the picker, menu row and panel field |
| fc.color | Color | 颜色 | 顏色 | list column header |
| fc.none | None | 无 | 無 | removes the colour; the folder shows the default blue |
| fc.red | Red | 红色 | 紅色 | palette id `red` |
| fc.orange | Orange | 橙色 | 橙色 | `orange` |
| fc.yellow | Yellow | 黄色 | 黃色 | `yellow` |
| fc.green | Green | 绿色 | 綠色 | `green` |
| fc.blue | Blue | 蓝色 | 藍色 | `blue` |
| fc.purple | Purple | 紫色 | 紫色 | `purple` |
| fc.gray | Gray | 灰色 | 灰色 | `gray`; US spelling in English |
| fc.set | Color set to {c} | 颜色已设为{c} | 顏色已設為「{c}」 | toast with Undo; {c} is the colour name above |
| fc.cleared | Color removed | 已移除颜色 | 已移除顏色 | toast with Undo |
| fc.fail | Couldn’t change the color. Try again. | 无法更改颜色，请重试。 | 無法變更顏色，請重試。 | toast, nothing changes |
| fc.offline | You are offline. Colors can’t be changed. | 当前无网络连接，无法更改颜色。 | 目前沒有網路連線，無法變更顏色。 | picker disabled, shown under it |
| a11y.fc.item | {kind} {name}, {c} | {kind} {name}，{c} | {kind} {name}，{c} | row/tile label when coloured; omitted when None. Reuses `folder`, “Move to Trash”, “Undo”, “Done” from table E |
| fc.folder | Folder | 文件夹 | 資料夾 | accessible name prefix |
| fc.done | Done | 完成 | 完成 | phone sheet button |

## I. Chat link, password reset, devices, sign-in methods (R-091 to R-094)

Generated from `design/mockups/chat-security/i18n.js` by `bun design/mockups/chat-security/tools/glossary.js`: edit the .js file and regenerate, do not hand-edit the tables. Placeholders `{name}`, `{date}`, `{time}`, `{n}`, `{device}`, `{ip}`, `{link}`, `{provider}` are filled by the app (dates and times through `Intl`). Words reused from other tables (Cancel, Sign In, Sign Out, Done, Copy, Password, New password, Try Again, Change Password) keep their wording from table E. `⏎` marks a line break in a bot message.

Wording decisions (Traditional is native Taiwan usage, not converted):

| Concept | English | 简体中文 | 繁體中文 (Taiwan) | Why |
|---|---|---|---|---|
| Device | device | 设备 | 裝置 | 裝置 is the Taiwan term; 設備 reads as equipment |
| Connect (a chat) | Connect / Disconnect | 连接 / 断开连接 | 連接 / 中斷連接 | for the chat; 連結 is kept for “link” of sign-in methods and for a URL, so the two never collide |
| Link (a sign-in method) | Link / Unlink | 关联 / 取消关联 | 連結 / 解除連結 | Taiwan account pages say 連結帳號; a URL is 連結 too, which is why the chat uses 連接 |
| Approve (a sign-in) | Approve / Decline | 批准 / 拒绝 | 核准 / 拒絕 | same 核准 as account approval in table E |
| Private chat | private chat | 私聊 | 私人聊天 | Telegram Taiwan uses 聊天; 私聊 is the common mainland wording |
| Group | group | 群组 | 群組 |  |
| Bot | bot | 机器人 | 機器人 |  |
| Alert (new sign-in) | alert | 提醒 | 通知 | Taiwan says 通知 for a message that tells you something happened |
| QR code | QR code | 二维码 | QR code | Taiwan keeps the Latin name; 二維條碼 is formal and rarely used |
| Reset (password) | reset | 重设 | 重設 |  |
| Sign out (a device) | Sign Out | 退出登录 | 登出 | reuses table E; “Sign Out Everywhere Else” = 退出其他所有设备 / 登出其他所有裝置 |
| Sign-in methods (this page) | Sign-in Methods | 登录方法 | 登入方法 | new page of R-093. Table E’s “Ways to sign in” (email and phone list) is renamed “Email and Phone” (邮箱和手机号 / 電子郵件與手機號碼) so the two never share a name |
| Hide My Email | Hide My Email | 隐藏邮件地址 | 隱藏我的電子郵件地址 | the names Apple itself uses in each region |
| Owner (of the box) | owner | 所有者 | 擁有者 | the person who set up this Cloud Home |

### I1. Settings page (Security group)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| cs.st.security | Security | 安全 | 安全性 |
| cs.st.chat_off | Get reset links and sign-in alerts in a private chat | 在私聊中接收重设链接和登录提醒 | 在私人聊天中接收重設連結與登入通知 |
| cs.st.chat_on | Connected: {name} | 已连接：{name} | 已連接：{name} |
| cs.st.chat_unset | Not set up on this Cloud Home | 此 Cloud Home 尚未设置 | 此 Cloud Home 尚未設定 |
| cs.st.dev_n | Signed in on {n} devices | 已在 {n} 台设备上登录 | 已在 {n} 台裝置上登入 |
| cs.st.mt_sub | Password and Google | 密码和 Google | 密碼與 Google |
| cs.st.email_phone | Email and Phone | 邮箱和手机号 | 電子郵件與手機號碼 |

### I2. Connect Telegram (R-091)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| cs.chat.title | Connect Telegram | 连接 Telegram | 連接 Telegram |
| cs.chat.lead | Get password reset links and sign-in alerts in a private chat with the Cloud Home bot. | 在与 Cloud Home 机器人的私聊中接收重设密码链接和登录提醒。 | 在與 Cloud Home 機器人的私人聊天中接收重設密碼連結與登入通知。 |
| cs.chat.benefit1 | A reset link if you forget your password | 忘记密码时收到重设链接 | 忘記密碼時收到重設連結 |
| cs.chat.benefit2 | An alert when a new device signs in | 新设备登录时收到提醒 | 有新裝置登入時收到通知 |
| cs.chat.benefit3 | Optional: new devices wait for your approval | 可选：新设备需经你批准才能登录 | 可選：新裝置須經你核准才能登入 |
| cs.chat.step1 | Scan the code with your phone camera. | 用手机相机扫描二维码。 | 用手機相機掃描 QR code。 |
| cs.chat.step2 | Telegram opens the bot. Tap Start. | Telegram 会打开机器人，点按“开始”。 | Telegram 會開啟機器人，點一下「開始」。 |
| cs.chat.step3 | This page updates by itself. | 此页面会自动更新。 | 此頁面會自動更新。 |
| cs.chat.qr_alt | QR code that opens the Cloud Home bot in Telegram. The same link is behind Open Telegram. | 在 Telegram 中打开 Cloud Home 机器人的二维码，与“打开 Telegram”按钮是同一个链接。 | 在 Telegram 中開啟 Cloud Home 機器人的 QR code，與「開啟 Telegram」按鈕是同一個連結。 |
| cs.chat.cant_scan | Can’t scan? | 无法扫描？ | 無法掃描？ |
| cs.chat.manual | Open the bot and send it this message. | 打开机器人并发送这条消息。 | 開啟機器人並傳送這則訊息。 |
| cs.chat.bot | Bot | 机器人 | 機器人 |
| cs.chat.code | Code | 连接码 | 連接碼 |
| cs.chat.msg | Message | 消息 | 訊息 |
| cs.chat.open | Open Telegram | 打开 Telegram | 開啟 Telegram |
| cs.chat.open_hint | Opens the bot on this phone. Tap Start there. | 在这部手机上打开机器人，然后点按“开始”。 | 在這支手機上開啟機器人，然後點一下「開始」。 |
| cs.chat.show_qr | Show QR Code for Another Device | 为另一台设备显示二维码 | 為另一台裝置顯示 QR code |
| cs.chat.valid | Valid for {time} | 有效时间 {time} | 有效時間 {time} |
| cs.chat.new_code | Get New Code | 获取新连接码 | 取得新連接碼 |
| cs.chat.waiting | Waiting for you to tap Start in Telegram… | 正在等待你在 Telegram 中点按“开始”… | 正在等待你在 Telegram 中點一下「開始」… |
| cs.chat.private_only | Use a private chat with the bot. Groups are ignored. | 请使用与机器人的私聊，群组会被忽略。 | 請使用與機器人的私人聊天，群組會被忽略。 |
| cs.chat.expired_t | This code has expired | 连接码已过期 | 連接碼已過期 |
| cs.chat.expired_x | A code works for 10 minutes and only once. Get a new one to try again. | 连接码有效期 10 分钟，且只能使用一次。请获取新的连接码重试。 | 連接碼有效 10 分鐘，且只能使用一次。請取得新的連接碼再試一次。 |
| cs.chat.refused_t | That chat is already connected to another account | 该聊天已连接到另一个账户 | 該聊天已連接到另一個帳號 |
| cs.chat.refused_x | A Telegram chat can belong to one Cloud Home account. Use a different Telegram account, or disconnect it from the other account first. | 一个 Telegram 聊天只能属于一个 Cloud Home 账户。请换一个 Telegram 账号，或先在另一个账户中断开连接。 | 一個 Telegram 聊天只能屬於一個 Cloud Home 帳號。請換一個 Telegram 帳號，或先在另一個帳號中中斷連接。 |
| cs.chat.linked_t | Connected | 已连接 | 已連接 |
| cs.chat.private_chat | Private chat with {bot} | 与 {bot} 的私聊 | 與 {bot} 的私人聊天 |
| cs.chat.since | Connected {date} | 连接于 {date} | 連接於 {date} |
| cs.chat.masked_note | Only part of the name is shown, to protect your privacy. | 为保护隐私，仅显示部分名称。 | 為保護隱私，僅顯示部分名稱。 |
| cs.chat.disconnect | Disconnect | 断开连接 | 中斷連接 |
| cs.chat.disc_t | Disconnect Telegram? | 断开 Telegram 连接？ | 要中斷 Telegram 連接嗎？ |
| cs.chat.disc_x | You will stop getting reset links and sign-in alerts. “Approve New Devices” will be turned off. | 你将不再收到重设链接和登录提醒，“批准新设备”也会一并关闭。 | 你將不再收到重設連結與登入通知，「核准新裝置」也會一併關閉。 |
| cs.chat.connected_toast | Telegram connected | 已连接 Telegram | 已連接 Telegram |
| cs.chat.disconnected_toast | Telegram disconnected | 已断开 Telegram 连接 | 已中斷 Telegram 連接 |
| cs.chat.off_t | Chat is not set up | 尚未设置聊天功能 | 尚未設定聊天功能 |
| cs.chat.off_x | The owner of this Cloud Home needs to set up the Telegram bot before accounts can connect. Ask them to do it; nothing is needed from you. | 需要由这台 Cloud Home 的所有者先设置 Telegram 机器人，账户才能连接。请告诉他们，你这边无需任何操作。 | 需要由這台 Cloud Home 的擁有者先設定 Telegram 機器人，帳號才能連接。請告訴他們，你這邊不需要做任何事。 |
| cs.chat.off_admin | As an administrator you can set it up on the Cloud Home itself. The setup guide shows how. | 作为管理员，你可以在 Cloud Home 主机上设置。设置指南会告诉你怎么做。 | 身為管理員，你可以在 Cloud Home 主機上設定。設定指南會告訴你怎麼做。 |
| cs.chat.guide | Setup Guide | 设置指南 | 設定指南 |
| cs.chat.load_err | Couldn’t load the chat connection. | 无法载入聊天连接状态。 | 無法載入聊天連接狀態。 |

### I3. Devices (R-094)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| cs.dev.title | Devices | 设备 | 裝置 |
| cs.dev.lead | Where you are signed in. Sign out any you don’t recognise. | 你登录过的位置。不认识的设备可以退出登录。 | 你已登入的位置。不認得的裝置可以登出。 |
| cs.dev.this | This device | 本设备 | 這台裝置 |
| cs.dev.active_now | Active now | 正在使用 | 使用中 |
| cs.dev.last_active | Last active {when} | 最近活动 {when} | 最近使用 {when} |
| cs.dev.signed_in | Signed in {date} | 登录于 {date} | 登入於 {date} |
| cs.dev.new_chip | New sign-in | 新登录 | 新登入 |
| cs.dev.not_you | Not you? Sign it out and change your password. | 不是你？请退出该设备并修改密码。 | 不是你嗎？請登出該裝置並變更密碼。 |
| cs.dev.signout_others | Sign Out Everywhere Else | 退出其他所有设备 | 登出其他所有裝置 |
| cs.dev.so_t | Sign out {n} other devices? | 要退出其他 {n} 台设备吗？ | 要登出其他 {n} 台裝置嗎？ |
| cs.dev.so_x | They are signed out at once and must sign in again. This device stays signed in. | 它们会立即退出登录，需要重新登录。本设备保持登录。 | 它們會立即登出，需要重新登入。這台裝置會維持登入。 |
| cs.dev.so_toast | Signed out {device} | 已退出 {device} | 已登出 {device} |
| cs.dev.so_all_toast | Signed out {n} other devices | 已退出其他 {n} 台设备 | 已登出其他 {n} 台裝置 |
| cs.dev.via | Signed in with {method} | 通过{method}登录 | 以{method}登入 |
| cs.dev.alerts_on | New sign-ins are sent to your Telegram chat. | 新的登录会发送到你的 Telegram 聊天。 | 新的登入會傳送到你的 Telegram 聊天。 |
| cs.dev.alerts_off | Without a connected chat, new sign-ins only appear here. | 未连接聊天时，新的登录只会显示在这里。 | 未連接聊天時，新的登入只會顯示在這裡。 |
| cs.dev.approve | Approve New Devices | 批准新设备 | 核准新裝置 |
| cs.dev.approve_x | A device you haven’t used before waits until you tap Approve in your chat. | 没用过的新设备要等你在聊天中点按“批准”才能登录。 | 沒用過的新裝置要等你在聊天中點一下「核准」才能登入。 |
| cs.dev.approve_need | Connect Telegram first, so you can always approve. | 请先连接 Telegram，这样你才能随时批准。 | 請先連接 Telegram，這樣你才能隨時核准。 |
| cs.dev.approve_toast | New devices now need your approval | 新设备现在需要你的批准 | 新裝置現在需要你的核准 |
| cs.dev.load_err | Couldn’t load your devices. | 无法载入设备列表。 | 無法載入裝置列表。 |
| cs.dev.offline | You are offline. Devices can’t be changed. | 当前无网络连接，无法更改设备。 | 目前沒有網路連線，無法變更裝置。 |

### I4. Waiting for approval, sign-in side (R-094)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| cs.ap.title | Approve this sign-in in your chat | 请在聊天中批准此次登录 | 請在聊天中核准這次登入 |
| cs.ap.x | We sent a request to your Telegram chat ({name}). Open it and tap Approve. | 我们已向你的 Telegram 聊天（{name}）发送了请求。打开后点按“批准”。 | 我們已向你的 Telegram 聊天（{name}）傳送要求。開啟後點一下「核准」。 |
| cs.ap.for | Sign-in from {device} | 来自 {device} 的登录 | 來自 {device} 的登入 |
| cs.ap.remaining | Waiting, {time} left | 等待中，剩余 {time} | 等待中，剩下 {time} |
| cs.ap.resend | Send Again | 重新发送 | 重新傳送 |
| cs.ap.cancel | Cancel Sign-In | 取消登录 | 取消登入 |
| cs.ap.ok_t | Approved | 已批准 | 已核准 |
| cs.ap.ok_x | Signing you in… | 正在为你登录… | 正在為你登入… |
| cs.ap.no_t | Sign-in was declined | 登录已被拒绝 | 登入已被拒絕 |
| cs.ap.no_x | The request was declined in your chat. If this wasn’t you, reset your password. | 该请求在聊天中被拒绝。如果不是你本人，请重设密码。 | 該要求已在聊天中被拒絕。如果不是你本人，請重設密碼。 |
| cs.ap.to_t | No answer in time | 未在时限内收到回复 | 未在時限內收到回覆 |
| cs.ap.to_x | Nothing was approved within 5 minutes, so this sign-in was cancelled. Sign in again to send a new request. | 5 分钟内没有批准，此次登录已取消。重新登录即可发送新请求。 | 5 分鐘內沒有核准，這次登入已取消。重新登入即可傳送新要求。 |
| cs.ap.reset | Reset Password | 重设密码 | 重設密碼 |
| cs.back_signin | Back to Sign In | 返回登录 | 返回登入 |

### I5. Forgot password (R-092)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| cs.fg.title | Forgot password? | 忘记密码？ | 忘記密碼？ |
| cs.fg.sub | Enter your email or phone number. If the account has a connected chat, we send a reset link there. | 输入邮箱或手机号。如果该账户已连接聊天，我们会把重设链接发送到那里。 | 輸入電子郵件或手機號碼。若該帳號已連接聊天，我們會把重設連結傳送到那裡。 |
| cs.fg.send | Send Reset Link | 发送重设链接 | 傳送重設連結 |
| cs.fg.sent_t | Check your chat | 请查看你的聊天 | 請查看你的聊天 |
| cs.fg.sent_x | If this account has a connected chat, a reset link was sent. The link works for 15 minutes. | 如果该账户已连接聊天，重设链接已发送。链接 15 分钟内有效。 | 若該帳號已連接聊天，重設連結已傳送。連結 15 分鐘內有效。 |
| cs.fg.sent_alt | No chat connected? Sign in with Google or Apple if you linked one, or ask an administrator for a one-time link. | 没有连接聊天？如果关联过 Google 或 Apple，可以用它登录；或向管理员索取一次性链接。 | 沒有連接聊天？若已連結 Google 或 Apple，可用它登入；或向管理員索取一次性連結。 |
| cs.fg.resend_in | Send again in {s} s | {s} 秒后可再次发送 | {s} 秒後可再次傳送 |
| cs.fg.limit | Too many attempts. Try again in a few minutes. | 尝试次数过多，请几分钟后再试。 | 嘗試次數過多，請幾分鐘後再試。 |

### I6. Set a new password (R-092)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| cs.rs.title | Set a new password | 设置新密码 | 設定新密碼 |
| cs.rs.sub | Choose a password you don’t use anywhere else. | 请选择一个未在其他地方使用过的密码。 | 請選擇一組沒有在其他地方使用過的密碼。 |
| cs.rs.confirm | Confirm password | 确认密码 | 確認密碼 |
| cs.rs.mismatch | The passwords don’t match. | 两次输入的密码不一致。 | 兩次輸入的密碼不一致。 |
| cs.rs.short | Use at least 8 characters. | 请至少使用 8 个字符。 | 請至少使用 8 個字元。 |
| cs.rs.save | Set Password | 设置密码 | 設定密碼 |
| cs.rs.done_t | Password changed | 密码已修改 | 密碼已變更 |
| cs.rs.done_x | You were signed out on every other device, and your chat got a confirmation. Sign in with the new password. | 其他所有设备已退出登录，聊天中也收到了确认消息。请用新密码登录。 | 其他所有裝置都已登出，聊天中也收到了確認訊息。請用新密碼登入。 |
| cs.rs.bad_t | This link doesn’t work | 此链接已失效 | 此連結已失效 |
| cs.rs.bad_x | It has expired or was already used. A reset link works for 15 minutes, once. | 它已过期或已被使用。重设链接 15 分钟内有效，且只能使用一次。 | 它已過期或已使用過。重設連結 15 分鐘內有效，且只能使用一次。 |
| cs.rs.request_new | Request a New Link | 重新申请链接 | 重新申請連結 |

### I7. Administration: one-time reset link (R-092)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| cs.ad.accounts | Accounts | 账户 | 帳號 |
| cs.ad.active | Active | 正常 | 正常 |
| cs.ad.waiting | Waiting for approval | 等待批准 | 等待核准 |
| cs.ad.chat_yes | Chat connected | 已连接聊天 | 已連接聊天 |
| cs.ad.chat_no | No chat | 未连接聊天 | 未連接聊天 |
| cs.ad.make_menu | Create Reset Link | 创建重设链接 | 建立重設連結 |
| cs.ad.dlg_t | Create a reset link for {name}? | 为 {name} 创建重设链接？ | 要為 {name} 建立重設連結嗎？ |
| cs.ad.dlg_x | You get a one-time link to pass on, for example in person. You never see or choose their password. | 你会得到一个一次性链接，可以当面转交。你不会看到，也不会设置对方的密码。 | 你會得到一個一次性連結，可以當面轉交。你不會看到，也不會設定對方的密碼。 |
| cs.ad.make | Create Link | 创建链接 | 建立連結 |
| cs.ad.ready_t | Link ready | 链接已生成 | 連結已產生 |
| cs.ad.ready_x | Shown only once. It works for {time}, one time. Send it to {name} yourself; Cloud Home does not. | 仅显示这一次，{time} 内有效，只能使用一次。请你自己把它发给 {name}，Cloud Home 不会代发。 | 僅顯示這一次，{time} 內有效，只能使用一次。請你自行把它傳給 {name}，Cloud Home 不會代為傳送。 |
| cs.ad.notified | {name}’s chat was told that a reset link was created. | 已在 {name} 的聊天中通知链接已创建。 | 已在 {name} 的聊天中通知連結已建立。 |
| cs.ad.no_pending | Not available while the account waits for approval. | 账户等待批准期间不可用。 | 帳號等待核准期間無法使用。 |
| cs.ad.close_warn | Copy the link first. It can’t be shown again. | 请先复制链接，它不会再次显示。 | 請先複製連結，它不會再次顯示。 |
| cs.ad.link_copied | Link copied | 链接已复制 | 連結已複製 |

### I8. Sign-in methods (R-093)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| cs.mt.title | Sign-in Methods | 登录方法 | 登入方法 |
| cs.mt.lead | Every way you can get into this account. Keep at least one. | 进入此账户的所有方式，至少保留一种。 | 進入此帳號的所有方式，至少保留一種。 |
| cs.mt.pw_x | Stored on this Cloud Home. Works even without internet. | 保存在这台 Cloud Home 上，没有网络也能使用。 | 儲存在這台 Cloud Home 上，沒有網路也能使用。 |
| cs.mt.pw_none | No password yet | 尚未设置密码 | 尚未設定密碼 |
| cs.mt.apple_x | Hide My Email addresses work too. | 也支持“隐藏邮件地址”。 | 也支援「隱藏我的電子郵件地址」。 |
| cs.mt.link | Link | 关联 | 連結 |
| cs.mt.unlink | Unlink | 取消关联 | 解除連結 |
| cs.mt.linked | Linked | 已关联 | 已連結 |
| cs.mt.not_linked | Not linked | 未关联 | 未連結 |
| cs.mt.last_t | Your only way to sign in | 这是你唯一的登录方式 | 這是你唯一的登入方式 |
| cs.mt.last_x | Link another method first, then you can unlink this one. | 请先关联另一种方式，才能取消这一种。 | 請先連結另一種方式，才能解除這一種。 |
| cs.mt.unlink_t | Unlink {provider}? | 取消关联 {provider}？ | 要解除 {provider} 的連結嗎？ |
| cs.mt.unlink_x | You can still sign in with {others}. Your files stay as they are. | 你仍可用{others}登录，文件不受影响。 | 你仍可用{others}登入，檔案不受影響。 |
| cs.mt.unlinked_toast | {provider} unlinked | 已取消关联 {provider} | 已解除 {provider} 的連結 |
| cs.mt.linked_toast | {provider} linked | 已关联 {provider} | 已連結 {provider} |
| cs.mt.chat_told | Your chat is told whenever a method is added. | 添加登录方式时，会在聊天中通知你。 | 新增登入方法時，會在聊天中通知你。 |
| cs.mt.taken | This {provider} account is already linked to another Cloud Home account. | 此 {provider} 账号已关联到另一个 Cloud Home 账户。 | 此 {provider} 帳號已連結到另一個 Cloud Home 帳號。 |
| cs.mt.google | Google | Google | Google |
| cs.mt.apple | Apple | Apple | Apple |
| cs.mt.password | Password | 密码 | 密碼 |
| cs.mt.set_pw_x | Set a password to sign in without Google or Apple. | 设置密码后，不用 Google 或 Apple 也能登录。 | 設定密碼後，不用 Google 或 Apple 也能登入。 |
| cs.mt.pw_set_lead | Choose a password for this account. | 为此账户设置一个密码。 | 為此帳號設定一組密碼。 |

### I9. Linking by password on the sign-in side (R-093)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| cs.lc.title | Link {provider} to your account | 将 {provider} 关联到你的账户 | 將 {provider} 連結到你的帳號 |
| cs.lc.x | An account for {email} already exists here. Enter its password once to link {provider}. After that, either way works. | 此处已有 {email} 的账户。输入一次该账户的密码即可关联 {provider}，之后两种方式都能登录。 | 這裡已有 {email} 的帳號。輸入一次該帳號的密碼即可連結 {provider}，之後兩種方式都能登入。 |
| cs.lc.why | This confirms the account is yours. | 这样可确认该账户是你的。 | 這樣可確認該帳號是你的。 |
| cs.lc.btn | Link and Sign In | 关联并登录 | 連結並登入 |
| cs.lc.wrong | That password is not right. | 密码不正确。 | 密碼不正確。 |

### I10. Messages the bot sends (language of the account)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| bot.linked | Connected. This chat is now linked to {name} on Cloud Home. I will send reset links and sign-in alerts here. | 已连接。此聊天已关联到 Cloud Home 上的 {name}，重设链接和登录提醒会发到这里。 | 已連接。此聊天已連結到 Cloud Home 上的 {name}，重設連結與登入通知會傳送到這裡。 |
| bot.refused | This chat is already connected to another Cloud Home account. | 此聊天已连接到另一个 Cloud Home 账户。 | 此聊天已連接到另一個 Cloud Home 帳號。 |
| bot.expired | This code has expired. Get a new one in Cloud Home under Settings, Connect Telegram. | 此连接码已过期。请在 Cloud Home 的“设置”>“连接 Telegram”中获取新的。 | 此連接碼已過期。請在 Cloud Home 的「設定」>「連接 Telegram」中取得新的。 |
| bot.reset | Reset your Cloud Home password: {link} ⏎ The link works for 15 minutes, once. If you didn’t ask for it, ignore this message. | 重设你的 Cloud Home 密码：{link} ⏎ 链接 15 分钟内有效，只能使用一次。如果不是你申请的，请忽略此消息。 | 重設你的 Cloud Home 密碼：{link} ⏎ 連結 15 分鐘內有效，只能使用一次。若不是你申請的，請忽略此訊息。 |
| bot.alert | New sign-in: {device}, {ip}, {time}. Was this you? | 新的登录：{device}，{ip}，{time}。是你本人吗？ | 新的登入：{device}，{ip}，{time}。是你本人嗎？ |
| bot.yes | Yes | 是我 | 是我 |
| bot.no | No, Sign It Out | 不是我，退出登录 | 不是我，登出該裝置 |
| bot.alert_no | That session is signed out. Want to set a new password? | 该登录已退出。要设置新密码吗？ | 該登入已登出。要設定新密碼嗎？ |
| bot.alert_yes | Thanks. Marked as yours. | 好的，已标记为你本人。 | 好的，已標示為你本人。 |
| bot.send_reset | Send Reset Link | 发送重设链接 | 傳送重設連結 |
| bot.approve_q | Approve this sign-in? {device}, {ip}, {time}. Nothing happens until you tap Approve. | 批准此次登录？{device}，{ip}，{time}。你点按“批准”之前不会有任何变化。 | 要核准這次登入嗎？{device}，{ip}，{time}。你點一下「核准」之前不會有任何變化。 |
| bot.approve | Approve | 批准 | 核准 |
| bot.decline | Decline | 拒绝 | 拒絕 |
| bot.approved | Approved. The device is signing in. | 已批准，该设备正在登录。 | 已核准，該裝置正在登入。 |
| bot.reset_done | Your password was changed and your other devices were signed out. If this wasn’t you, tell an administrator. | 你的密码已修改，其他设备已退出登录。如果不是你本人，请告知管理员。 | 你的密碼已變更，其他裝置已登出。若不是你本人，請告知管理員。 |
| bot.method_added | {provider} was linked to your account. | {provider} 已关联到你的账户。 | {provider} 已連結到你的帳號。 |
| bot.admin_reset | An administrator created a one-time reset link for your account. | 管理员为你的账户创建了一个一次性重设链接。 | 管理員為你的帳號建立了一個一次性重設連結。 |

---

## J. Photos by place and map, and marquee selection (R-099, R-098)

Same keys as `design/mockups/media/assets/map-i18n.js`. Plural keys end in `_one` and `_other` (both Chinese columns use the same text; use `Intl.PluralRules`). `{n}`, `{place}`, `{provider}`, `{country}` are placeholders; place names come from the server in the UI language and are never translated by the app. Traditional Chinese uses Taiwan wording and is written, not converted: 地圖 (map), 地點 (place), 供應商 (provider), 金鑰 (key), 瀏覽器 (browser), 網路 (network), 資訊 (info), 選取 (select), 開啟 (turn on, open). Simplified uses 地图, 地点, 提供方, 密钥, 浏览器, 网络, 信息, 选择, 开启. Provider names: Google Maps is Google 地图 / Google 地圖, AMap is 高德地图 / 高德地圖. Keys `card.*` (place card and Directions, CHG 2026-12-09): 路線 is Taiwan wording for Directions (as in Apple Maps Taiwan), 查詢 for look up, 取得 for get, 網路連線 for connection. `map.privacy` was extended to mention a clicked spot. The selection count of the marquee reuses the existing "{n} selected" string of table E (no new string). "View" here is the name of the By Date / By Place / Map control, not the Grid / List switch of the file browser.

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| view | View | 视图 | 檢視 |
| by_date | By Date | 按日期 | 依日期 |
| by_place | By Place | 按地点 | 依地點 |
| map | Map | 地图 | 地圖 |
| zoom | Zoom | 缩放 | 縮放 |
| days | Days | 日 | 日 |
| months | Months | 月 | 月 |
| years | Years | 年 | 年 |
| photos | Photos | 照片 | 照片 |
| photos_one | {n} photo | {n} 张照片 | {n} 張照片 |
| photos_other | {n} photos | {n} 张照片 | {n} 張照片 |
| no_location | No Location | 无位置信息 | 沒有位置資訊 |
| no_location_hint | These photos have no GPS data. | 这些照片没有 GPS 数据。 | 這些照片沒有 GPS 資料。 |
| elsewhere | Elsewhere in {country} | {country}的其他地点 | {country}的其他地點 |
| info | Info | 信息 | 資訊 |
| trash | Move to Trash | 移到回收站 | 移至垃圾桶 |
| map.intro_title | See where your photos were taken | 查看照片的拍摄地点 | 查看照片的拍攝地點 |
| map.privacy | Your browser loads the map from {provider}, which can see the area you look at and any spot you click for its name or directions; Cloud Home never sends the locations of your photos to anyone. | 地图由你的浏览器从 {provider} 载入，{provider} 能看到你查看的区域，以及你点按以获取名称或路线的位置；Cloud Home 绝不会把照片的位置发送给任何人。 | 地圖由你的瀏覽器從 {provider} 載入，{provider} 能看到你查看的區域，以及你點按以取得名稱或路線的位置；Cloud Home 絕不會把照片的位置傳送給任何人。 |
| map.turn_on | Turn On Map | 开启地图 | 開啟地圖 |
| map.not_now | Not Now | 暂不 | 暫時不要 |
| map.intro_alt | By Place keeps working without the map. | 没有地图时，“按地点”仍可使用。 | 沒有地圖時，「依地點」仍可使用。 |
| map.zoom_in | Zoom In | 放大 | 放大 |
| map.zoom_out | Zoom Out | 缩小 | 縮小 |
| map.fit | Show All Photos | 显示全部照片 | 顯示全部照片 |
| map.show_n_one | Show {n} Photo | 显示 {n} 张照片 | 顯示 {n} 張照片 |
| map.show_n_other | Show {n} Photos | 显示 {n} 张照片 | 顯示 {n} 張照片 |
| map.pin_one | {place}, {n} photo | {place}，{n} 张照片 | {place}，{n} 張照片 |
| map.pin_other | {place}, {n} photos | {place}，{n} 张照片 | {place}，{n} 張照片 |
| map.in_view_one | {n} place in view | 当前显示 {n} 处 | 目前顯示 {n} 處 |
| map.in_view_other | {n} places in view | 当前显示 {n} 处 | 目前顯示 {n} 處 |
| map.region | Map of your photos | 照片地图 | 照片地圖 |
| map.loading | Loading map… | 正在载入地图… | 載入地圖中… |
| map.err_title | The map can’t be shown | 无法显示地图 | 無法顯示地圖 |
| map.err_text | Your photos are fine. Check your connection, or ask an administrator to check the map key. You can still browse by place. | 你的照片不受影响。请检查网络连接，或请管理员检查地图密钥。你仍可按地点浏览。 | 你的照片不受影響。請檢查網路連線，或請管理員檢查地圖金鑰。你仍可依地點瀏覽。 |
| map.err_place | Browse by Place | 按地点浏览 | 依地點瀏覽 |
| map.retry | Try Again | 重试 | 重試 |
| map.offline | You’re offline. The map background can’t load, but your photos are still here. | 你已离线。无法载入地图底图，但照片仍然可用。 | 你已離線。無法載入地圖底圖，但照片仍然可用。 |
| map.empty_title | No photo has a location yet | 还没有带位置的照片 | 還沒有帶位置資訊的照片 |
| map.empty_text | Photos taken with location turned on appear here. | 开启定位拍摄的照片会显示在这里。 | 開啟定位拍攝的照片會顯示在這裡。 |
| map.noloc_chip_one | {n} photo has no location | {n} 张照片没有位置信息 | {n} 張照片沒有位置資訊 |
| map.noloc_chip_other | {n} photos have no location | {n} 张照片没有位置信息 | {n} 張照片沒有位置資訊 |
| map.attrib | Map data by {provider} | 地图数据由 {provider} 提供 | 地圖資料由 {provider} 提供 |
| lb.place | Place | 地点 | 地點 |
| lb.coords | Coordinates | 坐标 | 座標 |
| lb.open_map | Open in Map | 在地图中打开 | 在地圖中開啟 |
| card.label | Place details | 地点详情 | 地點詳細資料 |
| card.here_one | {n} photo here | 此处有 {n} 张照片 | 此處有 {n} 張照片 |
| card.here_other | {n} photos here | 此处有 {n} 张照片 | 此處有 {n} 張照片 |
| card.nearby_one | {n} photo nearby | 附近有 {n} 张照片 | 附近有 {n} 張照片 |
| card.nearby_other | {n} photos nearby | 附近有 {n} 张照片 | 附近有 {n} 張照片 |
| card.see_all | See All | 查看全部 | 查看全部 |
| card.directions | Directions | 路线 | 路線 |
| card.dir_provider | Opens {provider} with your location as the start. | 在 {provider} 中打开，以你的当前位置为起点。 | 在 {provider} 中開啟，以你的目前位置為起點。 |
| card.dir_geo | Opens your maps app. | 打开你的地图 App。 | 開啟你的地圖 App。 |
| card.empty_title | No photos here | 这里没有照片 | 這裡沒有照片 |
| card.empty_text | None of your photos were taken near this spot. | 附近没有你拍摄的照片。 | 附近沒有你拍攝的照片。 |
| card.looking_up | Looking up the address… | 正在查找地址… | 正在查詢地址… |
| card.lookup_failed | The address couldn’t be found. | 无法获取地址。 | 無法取得地址。 |
| card.lookup_offline | The address needs a connection. | 查看地址需要网络连接。 | 查看地址需要網路連線。 |
| card.near | Near {place} | {place}附近 | {place}附近 |
| card.spot | Selected Spot | 所选位置 | 所選位置 |
| card.spot_aria | Selected spot on the map | 地图上所选的位置 | 地圖上所選的位置 |
| card.photo_of | Photo {i} of {n} | 第 {i} 张，共 {n} 张 | 第 {i} 張，共 {n} 張 |
| card.crosshair | Press Enter to see details for the centre of the map. | 按 Enter 键查看地图中心的详情。 | 按下 Return 鍵查看地圖中央的詳細資料。 |
| card.opened | Place details for {place} | {place}的地点详情 | {place}的地點詳細資料 |
| lb.show_on_map | Show on Map | 在地图上显示 | 在地圖上顯示 |
| lb.map_aria | Map of where this photo was taken | 此照片拍摄位置的地图 | 此照片拍攝位置的地圖 |
| lb.camera | Camera | 相机 | 相機 |
| lb.size | Size | 大小 | 大小 |
| set.title | Settings | 设置 | 設定 |
| set.photos | Photos | 照片 | 照片 |
| set.map_toggle | Show photos on a map | 在地图上显示照片 | 在地圖上顯示照片 |
| set.provider | Map provider | 地图提供方 | 地圖供應商 |
| set.provider_fixed | This Cloud Home uses {provider}. | 此 Cloud Home 使用 {provider}。 | 此 Cloud Home 使用 {provider}。 |
| set.google | Google Maps | Google 地图 | Google 地圖 |
| set.amap | AMap | 高德地图 | 高德地圖 |
| set.group_note | By Place works without maps. | “按地点”无需地图。 | 「依地點」不需要地圖。 |
| set.none_title | No map provider is set up | 尚未设置地图提供方 | 尚未設定地圖供應商 |
| set.none_member | Ask an administrator to add one. Your photos can still be grouped by place. | 请管理员添加一个。照片仍可按地点分组。 | 請管理員新增一個。照片仍可依地點分組。 |
| set.none_admin | Add a map key on your Cloud Home. The setup guide lists the steps. Your photos can still be grouped by place. | 在你的 Cloud Home 上添加地图密钥，设置指南列出了步骤。照片仍可按地点分组。 | 在你的 Cloud Home 上新增地圖金鑰，設定指南列出了步驟。照片仍可依地點分組。 |
| set.guide | Open Setup Guide | 打开设置指南 | 開啟設定指南 |
| nav.albums | Albums | 相簿 | 相簿 |
| nav.explore | Explore | 探索 | 探索 |
| nav.library | Library | 资料库 | 資料庫 |
| nav.settings | Settings | 设置 | 設定 |

### J2. Split view of the Map (CHG 2026-12-10)

Keys `split.*` of `map-i18n.js`. Taiwan wording is written, not converted: 選取 (select), 取消選取 (deselect), 加入相簿 (add to album), 復原 (undo), 移至垃圾桶, 照片面板 (sheet, shown as a panel), 展開 (open), 醒目標示 (highlight), 此區域 (this area), 含位置資訊 (with location information). 简体 uses 选择, 取消选择, 添加到相簿, 撤销, 突出显示, 此区域, 带位置. Reused unchanged: `map.fit` (Show All Photos), `map.noloc_chip_*`, `select`, `download`, `share`, `trash`.

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| split.in_area_one | {n} photo in this area | 此区域有 {n} 张照片 | 此區域有 {n} 張照片 |
| split.in_area_other | {n} photos in this area | 此区域有 {n} 张照片 | 此區域有 {n} 張照片 |
| split.grid_label | Photos in this area | 此区域的照片 | 此區域的照片 |
| split.select_area | Select All in This Area | 选择此区域的全部照片 | 選取此區域的所有照片 |
| split.select_all | Select All | 全选 | 全選 |
| split.selected | {n} selected | 已选择 {n} 项 | 已選取 {n} 個項目 |
| split.outside_one | {n} selected photo is outside this area | 有 {n} 张已选照片在此区域之外 | 有 {n} 張已選取的照片在此區域之外 |
| split.outside_other | {n} selected photos are outside this area | 有 {n} 张已选照片在此区域之外 | 有 {n} 張已選取的照片在此區域之外 |
| split.outside_fit | Show them | 显示 | 顯示 |
| split.deselect | Deselect | 取消选择 | 取消選取 |
| split.add_album | Add to Album | 添加到相簿 | 加入相簿 |
| split.more | More | 更多 | 更多 |
| split.empty_title | No photos in this area | 此区域没有照片 | 此區域沒有照片 |
| split.empty_text | Move the map or zoom out to find photos. | 移动或缩小地图以查找照片。 | 移動或縮小地圖以尋找照片。 |
| split.loading | Loading photos… | 正在载入照片… | 正在載入照片… |
| split.err_banner | The map can't be shown. Showing all photos with a location. | 无法显示地图。正在显示所有带位置的照片。 | 無法顯示地圖。正在顯示所有含位置資訊的照片。 |
| split.hl_live | {n} photos at {place} are highlighted in the photo grid. | {place}的 {n} 张照片已在照片区中突出显示。 | {place}的 {n} 張照片已在照片區中醒目標示。 |
| split.pin_sel | {place}, {n} photos, {k} selected | {place}，{n} 张照片，已选择 {k} 张 | {place}，{n} 張照片，已選取 {k} 張 |
| split.select_these | Select These Photos | 选择这些照片 | 選取這些照片 |
| split.grabber | Photos sheet | 照片面板 | 照片面板 |
| split.snap_collapsed | Collapsed | 已收起 | 已收合 |
| split.snap_half | Half open | 展开一半 | 展開一半 |
| split.snap_full | Fully open | 完全展开 | 完全展開 |
| split.divider | Resize map and photos | 调整地图与照片的宽度 | 調整地圖與照片的寬度 |
| split.trashed_one | {n} photo moved to Trash | 已将 {n} 张照片移到回收站 | 已將 {n} 張照片移至垃圾桶 |
| split.trashed_other | {n} photos moved to Trash | 已将 {n} 张照片移到回收站 | 已將 {n} 張照片移至垃圾桶 |
| split.undo | Undo | 撤销 | 復原 |
| split.photo_n | Photo {i} | 第 {i} 张照片 | 第 {i} 張照片 |
| split.at_place | Photo at the open place | 已打开地点的照片 | 已開啟地點的照片 |

## Selection hints (R-105)

| Key | English | 简体中文 | 繁體中文 |
|---|---|---|---|
| sel.hint_slide | Slide across photos to select more | 滑过照片即可继续选择 | 滑過照片即可繼續選取 |
| sel.hint_slide_items | Slide across items to select more | 滑过项目即可继续选择 | 滑過項目即可繼續選取 |

Shown once per device on touch after the first press-and-hold select (`sel.hint_slide` in Photos and the Map grid, `sel.hint_slide_items` in Drive). Longest: the English string, about 250 px at 15 px, fits one line on a 390 px phone with the close button.

## K. System Update and Administration (R-111, R-112)

Source: `design/mockups/admin-update.html` (every key below is in its `K` table). Spec: `design/admin-update-spec.md`. Reused unchanged from earlier tables: `restore`, `undo`, `cancel`, `retry`, `reload`, `approval.*`, `cs.ad.*` (reset link dialog), `admin.acct.unlink*` (chat link). Taiwan terms: 儲存空間, 磁碟, 檔案, 垃圾桶, 核准, 還原, 復原, 設定說明, 管理員密碼, 解鎖, 鎖定. Longest strings to test at 390 px in each language: `up.busy_x`, `ad.remote_x`, `ad.off_x`, `ad.del_foot`, `ad.deleted_gone`, `ad.purge_x`, `up.keep`, and the member name "Alexandria Konstantinopoulou-Papadimitriou".

| Key | English | 简体中文 | 繁體中文 | Note |
|---|---|---|---|---|
| nav.files | Files | 文件 | 檔案 |  |
| nav.shared | Shared | 已分享 | 已分享 |  |
| nav.trash | Trash | 回收站 | 垃圾桶 |  |
| nav.storage | Storage | 存储空间 | 儲存空間 |  |
| nav.settings | Settings | 设置 | 設定 |  |
| nav.system | System | 系统 | 系統 | Group label above System Update and Administration |
| nav.update | System Update | 系统更新 | 系統更新 | Sidebar (Drive mode), Settings > System on phone; TW 系統更新 (iOS TW says 軟體更新, kept for the older admin card `software_update`, now removed) |
| nav.admin | Administration | 管理 | 管理 |  |
| nav.admin_short | Admin | 管理 | 管理 | Only the 76 px icon rail, where "Administration" does not fit; the full name stays the `aria-label` |
| nav.sidebar | Sidebar | 侧边栏 | 側邊欄 |  |
| nav.main | Main navigation | 主导航 | 主要導覽 |  |
| update_dot | Update available | 有可用更新 | 有可用的更新 |  |
| cancel | Cancel | 取消 | 取消 |  |
| done | Done | 完成 | 完成 |  |
| retry | Try Again | 重试 | 重試 |  |
| undo | Undo | 撤销 | 復原 |  |
| restore | Restore | 恢复 | 還原 |  |
| copy | Copy | 复制 | 複製 |  |
| copied | Copied | 已复制 | 已複製 |  |
| loading | Loading… | 正在载入… | 載入中… |  |
| password | Password | 密码 | 密碼 |  |
| reload | Reload | 重新载入 | 重新載入 |  |
| offline_short | Offline. Changes will wait. | 无网络连接，更改将等待。 | 沒有網路連線，變更會等待。 |  |
| up.title | System Update | 系统更新 | 系統更新 |  |
| up.uptodate | Cloud Home is up to date | Cloud Home 已是最新版本 | Cloud Home 已是最新版本 |  |
| up.version_checked | Version {v} · Last checked {t} | 版本 {v} · 上次检查：{t} | 版本 {v} ・ 上次檢查：{t} |  |
| up.check | Check for Updates | 检查更新 | 檢查更新 |  |
| up.checking | Checking for updates… | 正在检查更新… | 正在檢查更新… |  |
| up.checking_x | You have version {v}. | 当前版本 {v}。 | 目前版本 {v}。 |  |
| up.avail | Cloud Home {v} is ready to install | Cloud Home {v} 可供安装 | Cloud Home {v} 可供安裝 |  |
| up.avail_x | You have version {v}. | 当前版本 {v}。 | 目前版本 {v}。 |  |
| up.install | Install Update | 安装更新 | 安裝更新 |  |
| up.whats_new | What’s New | 更新内容 | 更新內容 |  |
| up.notes_link | Read the Release Notes | 查看发行说明 | 查看版本資訊 |  |
| up.covers | One version covers the server and this web app. Both update together. | 服务器与此网页应用是同一个版本，会一起更新。 | 伺服器與這個網頁 App 是同一個版本，會一併更新。 |  |
| up.last | Last update installed by {name} on {date}. | 上次更新由 {name} 于 {date} 安装。 | 上次更新由 {name} 於 {date} 安裝。 |  |
| up.confirm_t | Install {v} now? | 现在安装 {v}？ | 現在安裝 {v}？ |  |
| up.confirm_x | Cloud Home restarts for about a minute, for everyone. No uploads or downloads are running right now. | Cloud Home 会重新启动，约需一分钟，所有成员都会受到影响。目前没有正在进行的上传或下载。 | Cloud Home 會重新啟動，約需一分鐘，所有成員都會受到影響。目前沒有進行中的上傳或下載。 |  |
| up.install_short | Install | 安装 | 安裝 |  |
| up.busy_t | Transfers are running | 正在传输文件 | 正在傳輸檔案 |  |
| up.busy_x | {n} uploads or downloads are in progress. Install when they finish, so nobody loses work. | 有 {n} 个上传或下载正在进行。请等它们完成后再安装，以免任何人的传输中断。 | 有 {n} 個上傳或下載正在進行。請等它們完成後再安裝，以免任何人的傳輸中斷。 |  |
| up.busy_force | Install Anyway… | 仍然安装… | 仍要安裝… | Shows a lock icon; opens the password sheet |
| up.busy_force_hint | Needs the administrator password. | 需要管理员密码。 | 需要管理員密碼。 |  |
| up.force_t | Install anyway? | 仍然安装？ | 要仍然安裝嗎？ |  |
| up.force_x | {n} transfers are running. Installing will interrupt them. | 有 {n} 个传输正在进行，安装会中断它们。 | 有 {n} 個傳輸正在進行，安裝會中斷它們。 |  |
| up.force_go | Install Anyway | 仍然安装 | 仍要安裝 |  |
| up.dl | Downloading {pct}% | 正在下载 {pct}% | 正在下載 {pct}% |  |
| up.ins | Verifying and installing | 正在验证并安装 | 正在驗證並安裝 |  |
| up.rst | Restarting | 正在重新启动 | 正在重新啟動 |  |
| up.working | Installing {v} | 正在安装 {v} | 正在安裝 {v} |  |
| up.by | Started by {name} | 由 {name} 发起 | 由 {name} 啟動 |  |
| up.keep | You can keep using Cloud Home until it restarts. If anything goes wrong, it goes back to the version that worked. | 重新启动之前你可以继续使用 Cloud Home。如果出现问题，会自动回到可正常运行的版本。 | 重新啟動之前你可以繼續使用 Cloud Home。若發生問題，會自動回到可正常運作的版本。 |  |
| up.reconnect | Updating, reconnecting… | 正在更新，正在重新连接… | 正在更新，重新連線中… |  |
| up.reconnect_x | Cloud Home is restarting with the new version. This usually takes under a minute. | Cloud Home 正在以新版本重新启动，通常不到一分钟。 | Cloud Home 正以新版本重新啟動，通常不到一分鐘。 |  |
| up.retry_in | Trying again in {s} s | {s} 秒后重试 | {s} 秒後重試 |  |
| up.done | Updated to {v} | 已更新到 {v} | 已更新至 {v} | TW 更新至 as in `phase.done` |
| up.done_x | Installed by {name}. Reload to start using it. | 由 {name} 安装。重新载入即可开始使用。 | 由 {name} 安裝。重新載入即可開始使用。 |  |
| up.fail | The update didn’t finish | 更新未能完成 | 更新未能完成 |  |
| up.fail_x | Cloud Home went back to the version that worked. Nothing was lost. | Cloud Home 已回到可正常运行的旧版本，没有丢失任何内容。 | Cloud Home 已回到可正常運作的舊版本，沒有遺失任何內容。 |  |
| up.err | Can’t check for updates | 无法检查更新 | 無法檢查更新 |  |
| up.err_x | Cloud Home couldn’t reach the update server. Your files are fine. Try again in a moment. | Cloud Home 无法连接到更新服务器，你的文件不受影响。请稍后再试。 | Cloud Home 無法連線到更新伺服器，你的檔案不受影響。請稍後再試。 |  |
| up.off | Updates are turned off | 更新已关闭 | 更新已關閉 |  |
| up.off_x | This Cloud Home was set up without updates. Ask the administrator. | 这台 Cloud Home 设置为不接收更新。请联系管理员。 | 這台 Cloud Home 設定為不接收更新。請聯絡管理員。 |  |
| up.offline_x | You’re offline. Check and Install are available again when the connection returns. | 你已离线。恢复连接后即可检查和安装。 | 你已離線。連線恢復後即可檢查與安裝。 |  |
| up.settings | Update Settings | 更新设置 | 更新設定 |  |
| up.mode | Update mode | 更新方式 | 更新方式 |  |
| up.manual | Manual | 手动 | 手動 |  |
| up.auto | Automatic | 自动 | 自動 |  |
| up.window | Update window | 更新时段 | 更新時段 |  |
| up.window_hint | Automatic updates only start in this window. | 自动更新只会在此时段开始。 | 自動更新只會在這個時段開始。 |  |
| up.channel | Channel | 渠道 | 發行管道 | TW 發行管道 (as in the existing admin string) |
| up.stable | Stable | 稳定版 | 穩定版 |  |
| up.pre | Pre-release | 预发布版 | 預先發行版 |  |
| up.channel_hint | Pre-release builds arrive sooner and may have rough edges. | 预发布版更早到达，但可能不够完善。 | 預先發行版較早推出，但可能不夠完善。 |  |
| up.locked | Only the administrator can change these. | 只有管理员可以更改这些设置。 | 只有管理員可以變更這些設定。 |  |
| up.unlock | Unlock… | 解锁… | 解鎖… |  |
| up.unlocked | Unlocked in this tab | 已在此标签页解锁 | 已在此分頁解鎖 |  |
| up.relock | Lock | 锁定 | 鎖定 |  |
| up.saved | Saved | 已保存 | 已儲存 |  |
| pw.title | Administrator Password | 管理员密码 | 管理員密碼 | Same words as the old `admin.gate.title` |
| pw.x_settings | Enter it to change the update settings. Cloud Home stays unlocked in this tab until you lock it or close the tab. | 输入后即可更改更新设置。在你锁定或关闭此标签页之前，Cloud Home 会保持解锁。 | 輸入後即可變更更新設定。在你鎖定或關閉此分頁之前，Cloud Home 會保持解鎖。 |  |
| pw.x_admin | Enter the administrator password to manage members and storage. Cloud Home stays unlocked in this tab until you lock it or close the tab. | 输入管理员密码即可管理成员和存储空间。在你锁定或关闭此标签页之前，Cloud Home 会保持解锁。 | 輸入管理員密碼即可管理成員與儲存空間。在你鎖定或關閉此分頁之前，Cloud Home 會保持解鎖。 |  |
| pw.x_force | Enter it to install while transfers are running. | 输入后即可在传输进行时安装。 | 輸入後即可在傳輸進行時安裝。 |  |
| pw.wrong | That password is not right. | 密码不正确。 | 密碼不正確。 |  |
| pw.go | Unlock | 解锁 | 解鎖 |  |
| pw.ask | Ask whoever set up Cloud Home for the administrator password. | 请向设置这台 Cloud Home 的人索取管理员密码。 | 請向設定這台 Cloud Home 的人索取管理員密碼。 |  |
| ad.storage | Storage | 存储空间 | 儲存空間 |  |
| ad.free_big | {free} free | 剩余 {free} | 剩餘 {free} |  |
| ad.of | of {total} | 共 {total} | 共 {total} |  |
| ad.k_files | Files | 文件 | 檔案 |  |
| ad.k_trash | Trash | 回收站 | 垃圾桶 |  |
| ad.k_other | Other on the drive | 磁盘上的其他内容 | 磁碟上的其他內容 | TW 磁碟 not 磁盤 |
| ad.k_free | Free | 可用 | 可用 |  |
| ad.low | Less than 10% of the drive is free. | 磁盘剩余空间不足 10%。 | 磁碟剩餘空間不足 10%。 |  |
| ad.members | Members | 成员 | 成員 |  |
| ad.waiting | Waiting for Approval | 等待批准 | 等待核准 |  |
| ad.inactive | Rejected and Deleted | 已拒绝和已删除 | 已拒絕與已刪除 |  |
| ad.sort | Sort by | 排序方式 | 排序方式 | Menu button label, then the chosen option |
| ad.s_used | Storage Used | 已用空间 | 已用空間 |  |
| ad.s_name | Name | 名称 | 名稱 |  |
| ad.s_files | Number of Files | 文件数量 | 檔案數量 |  |
| ad.you | You | 你 | 你 | Chip on the row of the signed-in account |
| ad.pending | Pending | 待批准 | 待核准 |  |
| ad.rejected | Rejected | 已拒绝 | 已拒絕 |  |
| ad.deleted | Deleted | 已删除 | 已刪除 |  |
| ad.n_files | {n} files | {n} 个文件 | {n} 個檔案 |  |
| ad.trash_sz | Trash {size} | 回收站 {size} | 垃圾桶 {size} |  |
| ad.bar_label | {name}: {used}, {files} in files and {trash} in Trash | {name}：{used}，文件 {files}，回收站 {trash} | {name}：{used}，檔案 {files}，垃圾桶 {trash} |  |
| ad.requested | Requested {d} | {d} 申请 | {d} 申請 |  |
| ad.rejected_on | Rejected {d} | {d} 已拒绝 | {d} 已拒絕 |  |
| ad.deleted_keep | Deleted {d}. Files are kept until {u}. | {d} 删除。文件保留到 {u}。 | {d} 刪除。檔案保留至 {u}。 | {d} and {u} are short dates (Dec 20 / 12月20日) |
| ad.deleted_gone | Deleted {d}. The files were removed, so restoring brings back an empty account. | {d} 删除。文件已清除，恢复后将得到一个空账户。 | {d} 刪除。檔案已清除，還原後會得到一個空的帳號。 |  |
| ad.approve | Approve | 批准 | 核准 | Same as `approval.approve` (TW 核准) |
| ad.reject | Reject | 拒绝 | 拒絕 | Same as `approval.reject` |
| ad.more | More actions for {name} | {name} 的更多操作 | {name} 的更多動作 |  |
| ad.reset | Create Reset Link… | 创建重设链接… | 建立重設連結… |  |
| ad.unlink | Remove Chat Link | 移除聊天连接 | 移除聊天連接 |  |
| ad.empty_trash | Empty Trash… | 清空回收站… | 清空垃圾桶… |  |
| ad.erase | Erase Files Permanently… | 永久清除文件… | 永久清除檔案… | Only for a deleted member; for an active member the same action is `ad.empty_trash` |
| ad.delete | Delete Member… | 删除成员… | 刪除成員… |  |
| ad.delete_self | You can’t delete the account you’re signed in with. | 不能删除你当前登录的账户。 | 無法刪除你目前登入的帳號。 |  |
| ad.no_trash | Trash is empty. | 回收站是空的。 | 垃圾桶是空的。 |  |
| ad.del_t | Delete {name}? | 删除 {name}？ | 要刪除 {name} 嗎？ | Dialog title; the zh-Hant form uses 要…嗎？ like the other confirmations |
| ad.del_1 | {name} can no longer sign in. | {name} 将无法再登录。 | {name} 將無法再登入。 |  |
| ad.del_2 | {n} files ({size}) move to Trash and are removed for good after 7 days. | {n} 个文件（{size}）会移到回收站，7 天后永久删除。 | {n} 個檔案（{size}）會移到垃圾桶，7 天後永久刪除。 |  |
| ad.del_3 | Their share links stop working, and come back if you restore the account. | 他们的分享链接会失效，恢复账户后自动重新生效。 | 他們的分享連結會失效，還原帳號後自動恢復。 |  |
| ad.del_foot | You can restore {name} until {u}. After that the account still comes back, but empty. | 在 {u} 之前可以恢复 {name}；之后账户仍可恢复，但内容为空。 | 在 {u} 之前都可以還原 {name}；之後帳號仍可還原，但內容會是空的。 |  |
| ad.del_go | Delete Member | 删除成员 | 刪除成員 |  |
| ad.deleted_toast | {name} was deleted | 已删除 {name} | 已刪除 {name} |  |
| ad.restored_toast | {name} was restored | 已恢复 {name} | 已還原 {name} |  |
| ad.approved_toast | {name} was approved and can sign in now | 已批准 {name}，对方现在可以登录 | 已核准 {name}，對方現在可以登入 |  |
| ad.rejected_toast | {name} was rejected | 已拒绝 {name} | 已拒絕 {name} |  |
| ad.purge_t | Erase {name}’s files permanently? | 永久清除 {name} 的文件？ | 要永久清除 {name} 的檔案嗎？ |  |
| ad.trash_t | Empty {name}’s Trash permanently? | 永久清空 {name} 的回收站？ | 要永久清空 {name} 的垃圾桶嗎？ |  |
| ad.purge_x | This removes {size} ({n} files) from the drive right away. It can’t be undone. | 这会立即从磁盘上清除 {size}（{n} 个文件），无法撤销。 | 這會立即從磁碟上清除 {size}（{n} 個檔案），無法復原。 |  |
| ad.purge_del | The account stays deleted. If you restore it later, it will be empty. | 账户仍保持已删除状态。之后恢复时，账户将是空的。 | 帳號仍維持已刪除狀態。之後還原時，帳號會是空的。 |  |
| ad.purge_act | Their files in use are not touched. | 正在使用的文件不受影响。 | 使用中的檔案不受影響。 |  |
| ad.type_to | Type {name} to confirm | 输入 {name} 以确认 | 輸入 {name} 以確認 |  |
| ad.purge_go | Erase Permanently | 永久清除 | 永久清除 |  |
| ad.purged_toast | Freed {size} | 已释放 {size} | 已釋放 {size} |  |
| ad.reset_t | Create a reset link for {name}? | 为 {name} 创建重设链接？ | 要為 {name} 建立重設連結嗎？ |  |
| ad.reset_x | You get a one-time link to pass on, for example in person. You never see or choose their password. | 你会得到一个一次性链接，可以当面转交。你不会看到，也不会设置对方的密码。 | 你會得到一個一次性連結，可以當面轉交。你不會看到，也不會設定對方的密碼。 |  |
| ad.reset_go | Create Link | 创建链接 | 建立連結 |  |
| ad.err | Couldn’t load the members | 无法载入成员 | 無法載入成員 |  |
| ad.err_x | Your files are fine. Try again in a moment. | 你的文件不受影响，请稍后再试。 | 你的檔案不受影響，請稍後再試。 |  |
| ad.offline_x | You’re offline. Showing what was loaded; changes are paused. | 你已离线。显示的是已载入的内容，更改已暂停。 | 你已離線。顯示的是已載入的內容，變更已暫停。 |  |
| ad.remote_t | Administration isn’t available from here | 无法在此处使用管理功能 | 無法從這裡使用管理功能 |  |
| ad.remote_x | For safety, Cloud Home only opens Administration to devices on your home network, and this connection looks like it comes from outside. If you are at home, a proxy in front of Cloud Home may be hiding your address. | 为了安全，Cloud Home 只向家庭网络内的设备开放管理功能，而此连接看起来来自网络之外。如果你在家，可能是 Cloud Home 前面的代理隐藏了你的地址。 | 為了安全，Cloud Home 只對家用網路內的裝置開放管理功能，而這個連線看起來來自網路之外。如果你在家，可能是 Cloud Home 前方的代理伺服器隱藏了你的位址。 |  |
| ad.remote_ip | Cloud Home sees this connection as {ip}. | Cloud Home 看到的此连接地址是 {ip}。 | Cloud Home 看到的這個連線位址是 {ip}。 |  |
| ad.off_t | Administration is turned off | 管理功能已关闭 | 管理功能已關閉 |  |
| ad.off_x | No administrator password is set for this Cloud Home. Add this line to its settings file, then restart Cloud Home and come back. | 这台 Cloud Home 还没有设置管理员密码。请把下面这一行加入它的设置文件，然后重新启动 Cloud Home 再回来。 | 這台 Cloud Home 尚未設定管理員密碼。請把下面這一行加入它的設定檔，然後重新啟動 Cloud Home 再回來。 |  |
| ad.help | Open Setup Help | 打开设置帮助 | 開啟設定說明 | TW 說明 not 帮助 |
| ad.lock | Lock | 锁定 | 鎖定 |  |
| ad.locked_toast | Administration locked | 已锁定管理 | 已鎖定管理 |  |

## K2. Registration switch, refused Administration, archive downloads (R-117, R-118, R-113)

Source: `design/mockups/admin-update.html` (keys in its `K` table, prefixes `rg.`, `ho.`, `dl.`). Spec: `design/admin-update-spec.md` sections 10 to 12. Taiwan wording is written as Taiwan terminology: 註冊, 核准, 帳號, 家用網路 (not 家庭網路), 位址 (not 地址), 檔案, 資料夾, 儲存, 分享選單, 重試.

| Key | English | 简体中文 | 繁體中文 | Note |
|---|---|---|---|---|
| rg.title | New Accounts | 新账户 | 新帳號 | group title (same as `registration_mode`) |
| rg.open | Open | 开放 | 開放 | mode |
| rg.appr | Needs Approval | 需要批准 | 需要核准 | mode; TW 核准 |
| rg.closed | Closed | 已关闭 | 已關閉 | mode |
| rg.open_x | Anyone who can reach this Cloud Home can create an account and sign in at once. | 任何能访问这台 Cloud Home 的人都可以创建账户，并立即登录。 | 任何連得上這台 Cloud Home 的人都可以建立帳號，並立即登入。 | |
| rg.appr_x | Anyone can ask for an account. They can sign in once you approve them. | 任何人都可以申请账户，你批准后才能登录。 | 任何人都可以申請帳號，經你核准後才能登入。 | |
| rg.closed_x | No one can create an account. People who already have one are not affected. | 任何人都不能创建账户，已有账户的人不受影响。 | 任何人都無法建立帳號，已有帳號的人不受影響。 | |
| rg.notice | Registration is open. Anyone who can reach this Cloud Home can create an account. Choose Needs Approval once your family has joined. | 目前开放注册。任何能访问这台 Cloud Home 的人都可以创建账户。家人都加入后，建议改为“需要批准”。 | 目前開放註冊。任何連得上這台 Cloud Home 的人都可以建立帳號。家人都加入後，建議改為「需要核准」。 | amber notice while open |
| rg.foot | A new Cloud Home starts open and changes itself to Needs Approval as soon as the first account exists. Only you can change this, from the home network. | 新安装的 Cloud Home 起初是开放的，创建第一个账户后会自动改为“需要批准”。只有你能在家庭网络中更改。 | 新安裝的 Cloud Home 起初為開放狀態，建立第一個帳號後會自動改為「需要核准」。只有你能在家用網路中變更。 | |
| rg.toast | New accounts: {mode} | 新账户：{mode} | 新帳號：{mode} | with Undo |
| rg.err | Couldn’t change this. Nothing was changed. Try again. | 无法更改，设置没有变化。请重试。 | 無法變更，設定沒有任何改變。請再試一次。 | |
| ho.title | At home, open this address | 在家里，请打开这个地址 | 在家裡，請開啟這個位址 | |
| ho.main | Home address | 家庭网络地址 | 家用網路位址 | |
| ho.ip | If that doesn’t open, use | 打不开时，改用 | 打不開時，請改用 | |
| ho.qr | QR code for the home address. Scan it with a phone on the home network. | 家庭网络地址的二维码。请用连着家庭网络的手机扫描。 | 家用網路位址的 QR code。請用連上家用網路的手機掃描。 | aria-label; TW keeps QR code |
| ho.why | This address is plain HTTP and works on the home network only. The public web address does not count as home, because anyone on the internet can reach it. | 这个地址是普通的 HTTP，只在家庭网络内可用。公开网址不算“在家”，因为互联网上的任何人都能访问它。 | 這個位址是一般的 HTTP，只能在家用網路內使用。公開網址不算「在家」，因為網際網路上的任何人都連得到。 | |
| ho.ext | Opens the Setup guide on the report site | 在报告站点中打开设置指南 | 在報告網站中開啟設定指南 | external link hint |
| dl.group | Downloads | 下载 | 下載 | |
| dl.row | Download as archive above | 超过此大小时下载为 ZIP | 超過此大小時下載為 ZIP | Settings row |
| dl.sub | Smaller sets are saved as separate files. This device only. | 较小的文件集会逐个保存。仅用于这台设备。 | 較小的檔案集會逐一儲存。僅適用於這台裝置。 | |
| dl.prep_t | Preparing {n} items | 正在准备 {n} 个项目 | 正在準備 {n} 個項目 | phone sheet |
| dl.prep_x | Keep this page open until it is ready. | 请保持此页面打开，直到准备完成。 | 請保持此頁面開啟，直到準備完成。 | |
| dl.prep_p | {a} of {n} items · {s} of {t} | {a} / {n} 个项目 · {s} / {t} | {a} / {n} 個項目 · {s} / {t} | |
| dl.ready_t | Ready to save {n} items | 可以保存 {n} 个项目了 | 可以儲存 {n} 個項目了 | |
| dl.ready_x | Your device needs one more tap to open its share sheet. Choose where to save them there. | 你的设备需要再点一下，才能打开分享菜单。请在其中选择保存位置。 | 你的裝置需要再點一下，才能開啟分享選單。請在其中選擇儲存位置。 | TW 分享選單 |
| dl.share | Share | 分享 | 分享 | button |
| dl.shared | Shared {n} items | 已分享 {n} 个项目 | 已分享 {n} 個項目 | toast |
| dl.pick_t | Save {n} files to a folder | 将 {n} 个文件保存到文件夹 | 將 {n} 個檔案儲存到資料夾 | desktop |
| dl.pick_x | Choose a folder on this computer. Each file is saved there as soon as it arrives. | 选择这台电脑上的一个文件夹，文件会逐个保存到其中。 | 選擇這台電腦上的資料夾，檔案會逐一儲存到其中。 | |
| dl.pick_go | Choose a Folder… | 选择文件夹… | 選擇資料夾… | |
| dl.zip | Download as ZIP Instead | 改为下载 ZIP | 改為下載 ZIP | |
| dl.zip_toast | Your ZIP download has started. | 已开始下载 ZIP。 | 已開始下載 ZIP。 | |
| dl.run_t | Saving to “{f}” | 正在保存到“{f}” | 正在儲存到「{f}」 | |
| dl.run_n | {a} of {n} files | {a} / {n} 个文件 | {a} / {n} 個檔案 | |
| dl.keep | Files already saved stay in the folder. | 已保存的文件会留在该文件夹中。 | 已儲存的檔案會保留在該資料夾中。 | |
| dl.done_t | Saved {n} files to “{f}” | 已将 {n} 个文件保存到“{f}” | 已將 {n} 個檔案儲存到「{f}」 | |
| dl.fail_t | {x} files could not be saved | 有 {x} 个文件无法保存 | 有 {x} 個檔案無法儲存 | |
| dl.fail_x | The other {s} were saved to “{f}”. | 其余 {s} 个已保存到“{f}”。 | 其餘 {s} 個已儲存到「{f}」。 | |
| dl.retry | Retry | 重试 | 重試 | per-row |
| dl.retry_all | Retry Failed | 重试失败项 | 重試失敗的項目 | |
| dl.r_conn | Connection lost | 连接中断 | 連線中斷 | |
| dl.r_disk | Couldn’t write to the folder | 无法写入该文件夹 | 無法寫入該資料夾 | |
| dl.saved / dl.wait / dl.failed | Saved / Waiting / Failed | 已保存 / 等待中 / 失败 | 已儲存 / 等待中 / 失敗 | row status words (screen readers) |

## L. Chat apps: Telegram and LINE side by side (R-068)

Generated from the strings in `design/mockups/line-link/index.html` (object `K`); the mockup is the source: change the string there, then regenerate this table. Spec: `design/chat-apps-spec.md`. Placeholders `{app}`, `{apps}`, `{others}`, `{name}`, `{date}`, `{time}`, `{n}`, `{m}`, `{r}`, `{bot}`, `{id}`, `{names}` are filled by the app (`{app}` is `Telegram` or `LINE`; `{apps}` and `{others}` are lists built with `Intl.ListFormat`). Keys ending `.line` or `.tg` are the per-app variants of one string (the frontend picks by `app`). Words reused from tables E and I keep their wording (Cancel, Try Again, Done, Copy, Remove Chat Link 移除聊天连接 / 移除聊天連接). Telegram connect strings `tg.*` mirror table I; table I wins where they differ. Retired with the one-app design: `st.cell_tg`, `st.cell_tg_sub`, `ln.disc`, `ln.disc_t`, `ln.disc_x`, `ln.toast_off`, `ln.off_t`, `ln.off_x`, `ln.err`, `ln.open_line`.

### L1. Terms

| Term | English | 简体中文 | 繁體中文 (Taiwan) | Note |
|---|---|---|---|---|
| Chat app | chat app | 聊天应用 | 通訊軟體 | generic noun for Telegram, LINE and later ones; Taiwan: 通訊軟體 (not 應用程式) |
| Official Account | Official Account | 官方账号 | 官方帳號 | LINE’s own name; Taiwan LINE writes 官方帳號 |
| Bot | bot | 机器人 | 機器人 | Telegram |
| Friend (add) | Add as Friend | 添加好友 | 加入好友 | Taiwan LINE button is 加入; mainland 添加 |
| Block | blocked | 屏蔽 | 封鎖 | LINE Taiwan: 封鎖 |
| Token | access token | 访问令牌 | 存取權杖 | Taiwan: 權杖 (not 令牌); keep “Channel access token” in English where it names a console field |
| Unlink (member) | Unlink | 解除连接 | 解除連接 | member’s verb on a chat app card; replaces “Disconnect” |
| Pair (administrator) | Pair / Unpair | 配对 / 取消配对 | 配對 / 取消配對 | admin identity in a chat; Connect (連接) stays for members |
| Off (app) | Off | 已关闭 | 已關閉 | the box has no keys for the app; different from Paused (keys rejected) |
| Paused | Paused | 已暂停 | 已暫停 | keys rejected; checked again every 15 minutes |
| Verification code | code on the new device | 验证码 | 驗證碼 | the 4-digit approval code |

### L2. Strings

| Key | English | 简体中文 | 繁體中文 (Taiwan) |
|---|---|---|---|
| st.sec | Security | 安全 | 安全性 |
| st.dev | Devices | 设备 | 裝置 |
| st.dev_s | Signed in on 3 devices | 已在 3 台设备上登录 | 已在 3 台裝置上登入 |
| st.mt | Sign-in Methods | 登录方式 | 登入方式 |
| st.mt_s | Password and Google | 密码和 Google | 密碼與 Google |
| ln.title | Connect LINE | 连接 LINE | 連接 LINE |
| ln.lead | Get password reset links and sign-in alerts in a chat with the Cloud Home Official Account. | 在与 Cloud Home 官方账号的聊天中接收重设密码链接和登录提醒。 | 在與 Cloud Home 官方帳號的聊天中接收重設密碼連結與登入通知。 |
| ln.s1 | Add Cloud Home as a friend | 添加 Cloud Home 为好友 | 加入 Cloud Home 為好友 |
| ln.s1_x | Scan the code with your phone camera. LINE opens the Official Account. Tap Add. | 用手机相机扫描二维码。LINE 会打开官方账号，点按“添加”。 | 用手機相機掃描 QR code。LINE 會開啟官方帳號，點一下「加入」。 |
| ln.s1_x_ph | LINE opens the Official Account. Tap Add. | LINE 会打开官方账号，点按“添加”。 | LINE 會開啟官方帳號，點一下「加入」。 |
| ln.s2 | Send the code in the chat | 在聊天中发送连接码 | 在聊天中傳送連接碼 |
| ln.s2_x | Send just the code as a message. Upper or lower case both work. | 只发送连接码这一条消息，大小写均可。 | 只傳送連接碼這一則訊息，大小寫皆可。 |
| ln.add | Add as Friend | 添加好友 | 加入好友 |
| ln.added | Friend added | 已添加好友 | 已加入好友 |
| ln.send | Send Code in LINE | 在 LINE 中发送连接码 | 在 LINE 中傳送連接碼 |
| ln.send_hint | Opens the chat with the code filled in. Tap Send in LINE. | 打开聊天并填好连接码，在 LINE 中点按“发送”。 | 開啟聊天並填入連接碼，在 LINE 中點一下「傳送」。 |
| ln.open_pc | Open LINE on This Computer | 在此电脑上打开 LINE | 在這台電腦上開啟 LINE |
| ln.show_qr | Show QR Code for Another Device | 为另一台设备显示二维码 | 為另一台裝置顯示 QR code |
| ln.qr_alt | QR code that opens the Cloud Home Official Account in LINE. The same link is behind Add as Friend. | 在 LINE 中打开 Cloud Home 官方账号的二维码，与“添加好友”按钮是同一个链接。 | 在 LINE 中開啟 Cloud Home 官方帳號的 QR code，與「加入好友」按鈕是同一個連結。 |
| ln.cant | Can’t scan? | 无法扫描？ | 無法掃描？ |
| ln.oa | Official Account | 官方账号 | 官方帳號 |
| ln.oa_x | Search for this ID in LINE and add it, or open the link. | 在 LINE 中搜索这个 ID 并添加，或打开链接。 | 在 LINE 中搜尋這個 ID 並加入，或開啟連結。 |
| ln.valid | Valid for {time} | 有效时间 {time} | 有效時間 {time} |
| ln.newcode | Get New Code | 获取新连接码 | 取得新連接碼 |
| ln.copy | Copy Code | 复制连接码 | 複製連接碼 |
| ln.wait | Waiting for you to send the code in LINE… | 正在等待你在 LINE 中发送连接码… | 正在等待你在 LINE 中傳送連接碼… |
| ln.one2one | Use the one-to-one chat. Groups and rooms are ignored. | 请使用一对一聊天，群组和多人聊天会被忽略。 | 請使用一對一聊天，群組與多人聊天室會被忽略。 |
| ln.exp_t | This code has expired | 连接码已过期 | 連接碼已過期 |
| ln.exp_x | A code works for 10 minutes and only once. Get a new one to try again. | 连接码有效期 10 分钟，且只能使用一次。请获取新的连接码重试。 | 連接碼有效 10 分鐘，且只能使用一次。請取得新的連接碼再試一次。 |
| ln.ref_t | That chat is already connected to another account | 该聊天已连接到另一个账户 | 該聊天已連接到另一個帳號 |
| ln.ref_x | A LINE account can belong to one Cloud Home account. Use a different LINE account, or disconnect it from the other account first. | 一个 LINE 账号只能属于一个 Cloud Home 账户。请换一个 LINE 账号，或先在另一个账户中断开连接。 | 一個 LINE 帳號只能屬於一個 Cloud Home 帳號。請換一個 LINE 帳號，或先在另一個帳號中中斷連接。 |
| ln.on_t | Connected | 已连接 | 已連接 |
| ln.chat_with | Chat with {bot} | 与 {bot} 的聊天 | 與 {bot} 的聊天 |
| ln.since | Connected {date} | 连接于 {date} | 連接於 {date} |
| ln.masked | Only part of the name is shown, to protect your privacy. | 出于隐私保护，只显示名称的一部分。 | 為保護你的隱私，只顯示名稱的一部分。 |
| ln.b1 | A reset link if you forget your password | 忘记密码时收到重设链接 | 忘記密碼時收到重設連結 |
| ln.b2 | An alert when a new device signs in | 新设备登录时收到提醒 | 有新裝置登入時收到通知 |
| ln.b3 | Optional: new devices wait for your approval | 可选：新设备需经你批准才能登录 | 可選：新裝置須經你核准才能登入 |
| ln.disc_n | Cloud Home stays in your LINE friends. You can remove it there yourself. | Cloud Home 仍会留在你的 LINE 好友列表中，你可以自行在 LINE 中删除。 | Cloud Home 仍會留在你的 LINE 好友名單中，你可以自行在 LINE 中刪除。 |
| nt.unr_t | Cloud Home can’t reach you in {app} | Cloud Home 无法在 {app} 中联系你 | Cloud Home 無法在 {app} 中聯絡你 |
| nt.unr_x.line | You may have blocked or removed the Official Account. Add it again or unblock it, then send it any message. This notice goes away by itself. | 你可能已屏蔽或删除了该官方账号。请重新添加或解除屏蔽，然后向它发送任意消息。此提示会自动消失。 | 你可能已封鎖或刪除了該官方帳號。請重新加入或解除封鎖，然後傳送任何訊息給它。此提示會自動消失。 |
| nt.unr_x.tg | You may have blocked the bot. Open it and tap Start, or reconnect. This notice goes away by itself. | 你可能已屏蔽了该机器人。请打开它并点按“开始”，或重新连接。此提示会自动消失。 | 你可能已封鎖了該機器人。請開啟它並點一下「開始」，或重新連接。此提示會自動消失。 |
| nt.unr_x2 | “Approve New Devices” is on, so new devices can’t sign in until this is fixed. | “批准新设备”已开启，在此问题解决前，新设备无法登录。 | 「核准新裝置」已開啟，在此問題解決前，新裝置無法登入。 |
| nt.cred_t.line | LINE rejected the access token | LINE 拒绝了访问令牌 | LINE 拒絕了存取權杖 |
| nt.cred_t.tg | Telegram rejected the bot token | Telegram 拒绝了机器人令牌 | Telegram 拒絕了機器人權杖 |
| nt.cred_fix.line | Issue a new channel access token in the LINE Developers Console and enter it in Cloud Home’s settings. | 请在 LINE Developers Console 中重新签发 Channel access token，并填入 Cloud Home 的设置。 | 請在 LINE Developers Console 重新發行 Channel access token，並填入 Cloud Home 的設定。 |
| nt.cred_fix.tg | Create a new token with BotFather and enter it in Cloud Home’s settings. | 请通过 BotFather 创建新的令牌，并填入 Cloud Home 的设置。 | 請透過 BotFather 建立新的權杖，並填入 Cloud Home 的設定。 |
| nt.checked | Last checked {time} | 上次检查 {time} | 上次檢查 {time} |
| nt.check_now | Check Now | 立即检查 | 立即檢查 |
| nt.help | Open Setup Help | 打开设置帮助 | 開啟設定說明 |
| nt.unra_t | Some chats can’t be reached | 有些聊天无法送达 | 有些聊天無法送達 |
| nt.unra_x.line | {names} blocked or removed the Official Account, so nothing is sent to them. It clears when they message it again. | {names} 已屏蔽或删除官方账号，因此不会向其发送任何消息。对方再次向它发送消息后会自动恢复。 | {names} 已封鎖或刪除官方帳號，因此不會傳送任何訊息給對方。對方再次傳送訊息給它後會自動恢復。 |
| nt.unra_x.tg | {names} blocked the bot, so nothing is sent to them. It clears when they message the bot again. | {names} 已屏蔽机器人，因此不会向其发送任何消息。对方再次向机器人发送消息后会自动恢复。 | {names} 已封鎖機器人，因此不會傳送任何訊息給對方。對方再次傳送訊息給機器人後會自動恢復。 |
| nt.chip_unr | Can’t reach | 无法送达 | 無法送達 |
| ad.title | Administration | 管理 | 管理 |
| ad.app_sub.line | Official Account {id} | 官方账号 {id} | 官方帳號 {id} |
| ad.app_sub.tg | Bot {id} | 机器人 {id} | 機器人 {id} |
| ad.ok | Working | 运行正常 | 運作正常 |
| ad.paused | Paused | 已暂停 | 已暫停 |
| ad.members | Members connected | 已连接的成员 | 已連接的成員 |
| ad.members_v | {n} of {m} | {n} / {m} | {n} / {m} |
| ad.admins | Administrators in chat · {app} | 聊天中的管理员 · {app} | 聊天中的管理員 · {app} |
| ad.admins_x | Administrators get approval requests and new-account alerts here. | 管理员会在这里收到批准请求和新账户提醒。 | 管理員會在這裡收到核准要求與新帳號通知。 |
| ad.pair | Pair an Administrator | 配对管理员 | 配對管理員 |
| ad.pair_s | One-time code, valid for 10 minutes | 一次性配对码，10 分钟内有效 | 一次性配對碼，10 分鐘內有效 |
| ad.unpair | Unpair | 取消配对 | 取消配對 |
| ad.unpair_t | Unpair {name}? | 取消配对 {name}？ | 取消配對 {name}？ |
| ad.unpair_x | {name} stops getting approval requests in {app}. They can be paired again with a new code. | {name} 将不再在 {app} 中收到批准请求，之后可用新的配对码重新配对。 | {name} 將不再於 {app} 收到核准要求，之後可用新的配對碼重新配對。 |
| ad.toast_unpair | {name} unpaired | 已取消配对 {name} | 已取消配對 {name} |
| ad.toast_pair | {name} is paired | 已配对 {name} | 已配對 {name} |
| pd.lead | The person who will approve does this once, on their phone. | 将要负责批准的人在自己的手机上操作一次。 | 將負責核准的人在自己的手機上操作一次。 |
| pd.s1 | Add Cloud Home as a friend in LINE. | 在 LINE 中添加 Cloud Home 为好友。 | 在 LINE 中加入 Cloud Home 為好友。 |
| pd.s2 | Send this message in the chat. | 在聊天中发送这条消息。 | 在聊天中傳送這則訊息。 |
| pd.send | Send Pairing Message in LINE | 在 LINE 中发送配对消息 | 在 LINE 中傳送配對訊息 |
| pd.wait | Waiting for the message… | 正在等待消息… | 正在等待訊息… |
| pd.only | Only the person who sends the code is paired. Anyone else who writes to the account is ignored. | 只有发送此配对码的人会被配对，其他人发来的消息都会被忽略。 | 只有傳送此配對碼的人會被配對，其他人傳來的訊息都會被忽略。 |
| pd.copy | Copy Message | 复制消息 | 複製訊息 |
| pd.close | Done | 完成 | 完成 |
| q.title | Monthly LINE Messages | 每月 LINE 消息额度 | 每月 LINE 訊息額度 |
| q.used | {n} of {m} used | 已用 {n} / {m} 条 | 已使用 {n} / {m} 則 |
| q.left | {n} left | 剩余 {n} 条 | 剩餘 {n} 則 |
| q.resets | Resets on {date} | 将于 {date} 重置 | 將於 {date} 重置 |
| q.free | The free LINE plan includes {m} messages a month. Cloud Home’s answers to a message someone sends it don’t count. | LINE 免费方案每月包含 {m} 条消息。Cloud Home 回复他人发来的消息不计入。 | LINE 免費方案每月包含 {m} 則訊息。Cloud Home 回覆他人傳來的訊息不計入。 |
| q.chip_ok | Enough left | 余量充足 | 額度充足 |
| q.chip_warn | Running low | 即将用完 | 即將用完 |
| q.chip_out | Used up | 已用完 | 已用完 |
| q.chip_unk | Unknown | 未知 | 未知 |
| q.warn_t | Running low on LINE messages | LINE 消息额度即将用完 | LINE 訊息額度即將用完 |
| q.warn_x | {n} of {m} used. At {r}, Cloud Home pauses reminders and sign-in alerts to keep the last messages for approvals and reset links. | 已用 {n} / {m} 条。为把最后的消息留给批准请求和重设链接，Cloud Home 会在用到 {r} 条时暂停提醒和登录提醒。 | 已使用 {n} / {m} 則。為了把最後的訊息留給核准要求與重設連結，Cloud Home 會在用到 {r} 則時暫停提醒與登入通知。 |
| q.out_t | No LINE messages left this month | 本月的 LINE 消息已用完 | 本月的 LINE 訊息已用完 |
| q.out_x | LINE delivers nothing more until {date}. Approval requests and reset links can’t be sent, so new devices that need approval can’t sign in. People already signed in are not affected. | 在 {date} 之前，LINE 不会再送达消息。批准请求和重设链接无法发送，需要批准的新设备将无法登录，已登录的人不受影响。 | 在 {date} 之前，LINE 不會再送出訊息。核准要求與重設連結無法傳送，需要核准的新裝置將無法登入，已登入的人不受影響。 |
| q.what | What happens when they run out | 用完之后会怎样 | 用完之後會如何 |
| q.b0 | At {n} used, administrators in chat get one message. | 用到 {n} 条时，聊天中的管理员会收到一条消息。 | 用到 {n} 則時，聊天中的管理員會收到一則訊息。 |
| q.b1 | At {r} used, reminders and sign-in alerts pause. Approval requests and reset links keep going. | 用到 {r} 条时，提醒和登录提醒暂停，批准请求和重设链接继续发送。 | 用到 {r} 則時，提醒與登入通知暫停，核准要求與重設連結繼續傳送。 |
| q.b2 | At {m} used, nothing more is sent until {date}. | 用到 {m} 条时，在 {date} 之前不再发送任何消息。 | 用到 {m} 則時，在 {date} 之前不再傳送任何訊息。 |
| q.b3 | If someone is locked out, use Remove Chat Link on their account. A paid LINE plan raises the limit. | 如有人无法登录，请在其账户上使用“移除聊天连接”。付费的 LINE 方案可提高上限。 | 如有人無法登入，請在其帳號上使用「移除聊天連接」。付費的 LINE 方案可提高上限。 |
| q.unk_t | LINE usage unavailable | 无法读取 LINE 用量 | 無法讀取 LINE 用量 |
| q.unk_x | Cloud Home couldn’t read this month’s count from LINE. It tries again every hour. Sending is not affected. | Cloud Home 无法从 LINE 读取本月用量，会每小时重试一次，发送不受影响。 | Cloud Home 無法從 LINE 讀取本月用量，會每小時重試一次，傳送不受影響。 |
| q.unl_x | Your LINE plan has no cap on messages. {n} sent this month. | 你的 LINE 方案没有消息上限，本月已发送 {n} 条。 | 你的 LINE 方案沒有訊息上限，本月已傳送 {n} 則。 |
| q.unl_t | No monthly limit | 每月无上限 | 每月無上限 |
| q.upd | Updated {time} | 更新于 {time} | 更新於 {time} |
| b.linked | Connected. This chat is now linked to {name} on Cloud Home. I will send reset links and sign-in alerts here. | 已连接。此聊天已关联到 Cloud Home 上的 {name}，重设链接和登录提醒会发到这里。 | 已連接。此聊天已連結到 Cloud Home 上的 {name}，重設連結與登入通知會傳到這裡。 |
| b.paired | Paired. You are now an administrator for Cloud Home. I will send approval requests here. | 配对成功。你现在是 Cloud Home 的管理员，批准请求会发到这里。 | 配對成功。你現在是 Cloud Home 的管理員，核准要求會傳到這裡。 |
| b.bad | That code didn’t work. It may have expired. Get a new one in Settings. | 这个连接码无效，可能已过期。请在“设置”中获取新的连接码。 | 這組連接碼無效，可能已過期。請在「設定」中取得新的連接碼。 |
| b.quota | Cloud Home has used {n} of {m} LINE messages this month. At {r}, reminders and sign-in alerts pause. Approvals and reset links keep working. The count resets on {date}. | Cloud Home 本月已用 {n} / {m} 条 LINE 消息。用到 {r} 条时，提醒和登录提醒会暂停，批准请求和重设链接照常发送。额度将于 {date} 重置。 | Cloud Home 本月已使用 {n} / {m} 則 LINE 訊息。用到 {r} 則時，提醒與登入通知會暫停，核准要求與重設連結照常傳送。額度將於 {date} 重置。 |
| st.cell | Chat Apps | 聊天应用 | 通訊軟體 |
| st.cell_none | Get reset links and sign-in alerts in a chat | 在聊天中接收重设链接和登录提醒 | 在聊天中接收重設連結與登入通知 |
| st.cell_on | Connected: {apps} | 已连接：{apps} | 已連接：{apps} |
| st.cell_off | Not set up on this Cloud Home | 这台 Cloud Home 尚未设置 | 這台 Cloud Home 尚未設定 |
| ap.title | Chat Apps | 聊天应用 | 通訊軟體 |
| ap.lead | Cloud Home sends every message to each chat app you connect. Answer in any one of them; the others update. | Cloud Home 会把每条消息发到你连接的每个聊天应用。在其中任意一个里回复即可，其他的会同步更新。 | Cloud Home 會把每則訊息傳到你連接的每個通訊軟體。在其中任一個回覆即可，其他的會同步更新。 |
| ap.connect | Connect | 连接 | 連接 |
| ap.unlink | Unlink | 解除连接 | 解除連接 |
| ap.not_linked | Not connected | 未连接 | 未連接 |
| ap.sub_on | {name} · Connected {date} | {name} · 连接于 {date} | {name} · 連接於 {date} |
| ap.off_x | {app} is turned off on this Cloud Home, so nothing is sent there. Your link is kept and works again if the owner turns it back on. | 这台 Cloud Home 已关闭 {app}，不会向它发送消息。你的连接会保留，所有者重新开启后即可继续使用。 | 這台 Cloud Home 已關閉 {app}，不會傳送訊息到該處。你的連接會保留，擁有者重新開啟後即可繼續使用。 |
| ap.paused_x | {app} is paused: Cloud Home can’t send there right now. Your administrator can see why on the Administration page. Your other chat apps still get every message. | {app} 已暂停：Cloud Home 暂时无法向它发送消息。管理员可在“管理”页面查看原因。你的其他聊天应用仍会收到每一条消息。 | {app} 已暫停：Cloud Home 暫時無法傳送訊息到該處。管理員可在「管理」頁面查看原因。你的其他通訊軟體仍會收到每一則訊息。 |
| ap.unr_t | Cloud Home can’t reach you in any chat app | Cloud Home 在任何聊天应用中都无法联系你 | Cloud Home 在任何通訊軟體中都無法聯絡你 |
| ap.unr_x | Every connected app is blocked or removed, so no message reaches you. Fix one of them below, or connect another app. This notice goes away by itself. | 每个已连接的应用都被屏蔽或删除了，没有任何消息能送达你。请在下方修复其中一个，或连接另一个应用。此提示会自动消失。 | 每個已連接的軟體都被封鎖或刪除了，沒有任何訊息能送達你。請在下方修復其中一個，或連接另一個軟體。此提示會自動消失。 |
| ap.appr | Approve New Devices | 批准新设备 | 核准新裝置 |
| ap.appr_on | Stays on while at least one chat app is connected. | 只要还连接着一个聊天应用，就会保持开启。 | 只要還連接著一個通訊軟體，就會保持開啟。 |
| ap.appr_off | Connect a chat app first, so you can always approve. | 请先连接一个聊天应用，这样你随时都能批准。 | 請先連接一個通訊軟體，這樣你隨時都能核准。 |
| ap.none_t | Chat is not set up | 聊天尚未设置 | 聊天尚未設定 |
| ap.none_x | The owner of this Cloud Home needs to set up a chat app (Telegram or LINE) before accounts can connect. Ask them to do it; nothing is needed from you. | 需要由这台 Cloud Home 的所有者先设置聊天应用（Telegram 或 LINE），账户才能连接。请告诉他们，你这边无需任何操作。 | 需要由這台 Cloud Home 的擁有者先設定通訊軟體（Telegram 或 LINE），帳號才能連接。請告訴他們，你這邊無需任何操作。 |
| ap.err | Couldn’t load your chat apps | 无法载入你的聊天应用 | 無法載入你的通訊軟體 |
| ap.unl_t | Unlink {app}? | 解除 {app} 的连接？ | 解除 {app} 的連接？ |
| ap.unl_more | You will stop getting messages in {app}. {others} stays connected. | 你将不再在 {app} 中收到消息，{others} 仍保持连接。 | 你將不再於 {app} 收到訊息，{others} 仍保持連接。 |
| ap.unl_last | This is your last chat app. You will stop getting reset links and sign-in alerts, and “Approve New Devices” will be turned off. | 这是你的最后一个聊天应用。你将不再收到重设链接和登录提醒，“批准新设备”会被关闭。 | 這是你的最後一個通訊軟體。你將不再收到重設連結與登入通知，「核准新裝置」會被關閉。 |
| ap.unl_n.tg | The bot stays in your Telegram chats. You can delete the chat there yourself. | 机器人仍会留在你的 Telegram 聊天中，你可以自行在 Telegram 中删除。 | 機器人仍會留在你的 Telegram 聊天中，你可以自行在 Telegram 中刪除。 |
| ap.toast_unl | {app} unlinked | 已解除 {app} 的连接 | 已解除 {app} 的連接 |
| ap.toast_conn | {app} connected | 已连接 {app} | 已連接 {app} |
| tg.title | Connect Telegram | 连接 Telegram | 連接 Telegram |
| tg.lead | Get password reset links and sign-in alerts in a private chat with the Cloud Home bot. | 在与 Cloud Home 机器人的私聊中接收重设密码链接和登录提醒。 | 在與 Cloud Home 機器人的私人聊天中接收重設密碼連結與登入通知。 |
| tg.s1 | Open the bot and tap Start | 打开机器人并点按“开始” | 開啟機器人並點一下「開始」 |
| tg.s1_x | Scan the code with your phone camera. Telegram opens the bot. Tap Start. | 用手机相机扫描二维码。Telegram 会打开机器人，点按“开始”。 | 用手機相機掃描 QR code。Telegram 會開啟機器人，點一下「開始」。 |
| tg.s1_x_ph | Telegram opens the bot. Tap Start. | Telegram 会打开机器人，点按“开始”。 | Telegram 會開啟機器人，點一下「開始」。 |
| tg.open | Open Telegram | 打开 Telegram | 開啟 Telegram |
| tg.open_pc | Open Telegram on This Computer | 在此电脑上打开 Telegram | 在這台電腦上開啟 Telegram |
| tg.wait | Waiting for you to tap Start in Telegram… | 正在等待你在 Telegram 中点按“开始”… | 正在等待你在 Telegram 中點一下「開始」… |
| tg.bot | Bot | 机器人 | 機器人 |
| tg.bot_x | Search for this name in Telegram and open it, then tap Start. | 在 Telegram 中搜索这个名称并打开，然后点按“开始”。 | 在 Telegram 中搜尋這個名稱並開啟，然後點一下「開始」。 |
| tg.chat_with | Private chat with {bot} | 与 {bot} 的私聊 | 與 {bot} 的私人聊天 |
| nt.pause_t | {app} is paused | {app} 已暂停 | {app} 已暫停 |
| nt.cred_x | {app} is paused. Cloud Home checks again every 15 minutes and resumes by itself once it works. | {app} 已暂停。Cloud Home 每 15 分钟重新检查一次，恢复正常后会自动继续。 | {app} 已暫停。Cloud Home 每 15 分鐘重新檢查一次，恢復正常後會自動繼續。 |
| nt.others_ok | Your other chat apps keep working. | 你的其他聊天应用不受影响。 | 你的其他通訊軟體不受影響。 |
| ad.chat | Chat Apps | 聊天应用 | 通訊軟體 |
| ad.none_t | No chat app is set up | 尚未设置任何聊天应用 | 尚未設定任何通訊軟體 |
| ad.none_x | Set up Telegram or LINE to give people reset links and sign-in alerts in a chat. Both can run at the same time. | 设置 Telegram 或 LINE，让大家在聊天中接收重设链接和登录提醒。两者可以同时运行。 | 設定 Telegram 或 LINE，讓大家在聊天中接收重設連結與登入通知。兩者可以同時運作。 |
| ad.chip_off | Off | 已关闭 | 已關閉 |
| ad.off_x | No keys are set for {app} on this Cloud Home, so nothing is sent there. The {n} links people made are kept and work again when the app is turned on. | 这台 Cloud Home 没有设置 {app} 的密钥，因此不会向它发送任何消息。大家已建立的 {n} 个连接会保留，重新开启后即可继续使用。 | 這台 Cloud Home 沒有設定 {app} 的金鑰，因此不會傳送任何訊息到該處。大家已建立的 {n} 個連接會保留，重新開啟後即可繼續使用。 |
| ad.unreach | Members who can’t be reached | 无法送达的成员 | 無法送達的成員 |
| ad.people | Chat links | 聊天连接 | 聊天連接 |
| ad.people_x | Each person can connect Telegram and LINE. Removing one link keeps the other. | 每个人都可以同时连接 Telegram 和 LINE。移除其中一个连接，另一个会保留。 | 每個人都可以同時連接 Telegram 和 LINE。移除其中一個連接，另一個會保留。 |
| ad.remove | Remove Chat Link | 移除聊天连接 | 移除聊天連接 |
| ad.rm_t | Remove the {app} link for {name}? | 移除 {name} 的 {app} 连接？ | 移除 {name} 的 {app} 連接？ |
| ad.rm_x | {name} stops getting messages in {app}. Other chat apps are not affected. “Approve New Devices” is turned off only if this was their last link. | {name} 将不再在 {app} 中收到消息，其他聊天应用不受影响。只有当这是其最后一个连接时，“批准新设备”才会被关闭。 | {name} 將不再於 {app} 收到訊息，其他通訊軟體不受影響。只有當這是其最後一個連接時，「核准新裝置」才會被關閉。 |
| ad.toast_rm | {app} link removed for {name} | 已移除 {name} 的 {app} 连接 | 已移除 {name} 的 {app} 連接 |
| ms.title | Chat messages | 聊天消息 | 聊天訊息 |
| ms.cap1 | A member connects LINE | 成员连接 LINE | 成員連接 LINE |
| ms.cap2 | Administrator pairing | 管理员配对 | 管理員配對 |
| ms.cap3 | Quota heads-up (LINE only, sent to administrators) | 额度提醒（仅 LINE，发给管理员） | 額度提醒（僅 LINE，傳給管理員） |
| ms.req | Someone is signing in to Cloud Home from a new device: {device}, {ip}, {time}.<br>Nothing happens until you tap Approve. The request expires in {minutes} minutes. | 有人正在用新设备登录 Cloud Home：{device}，{ip}，{time}。<br>点「批准」之前不会有任何变化。请求 {minutes} 分钟后失效。 | 有人正在用新裝置登入 Cloud Home：{device}，{ip}，{time}。<br>點「批准」之前不會有任何變化。請求 {minutes} 分鐘後失效。 |
| ms.code | Approved. Type this code on the new device to finish signing in:<br><br>{code}<br><br>It works for {minutes} minutes. Never share it with anyone. | 已批准。请在新设备上输入这个数字码完成登录：<br><br>{code}<br><br>{minutes} 分钟内有效，不要告诉任何人。 | 已批准。請在新裝置上輸入這個數字碼完成登入：<br><br>{code}<br><br>{minutes} 分鐘內有效，不要告訴任何人。 |
| ms.approve | Approve | 批准 | 批准 |
| ms.decline | Decline | 拒绝 | 拒絕 |
| ms.done | Approved in {app} · {time} | 已在 {app} 批准 · {time} | 已在 {app} 批准 · {time} |
| ms.done_no | Declined in {app} · {time} | 已在 {app} 拒绝 · {time} | 已在 {app} 拒絕 · {time} |
| ms.edited | edited | 已编辑 | 已編輯 |
| ms.stale | Already approved in {app} at {time}. Nothing more to do. | 已在 {app} 中于 {time} 批准，无需再操作。 | 已在 {app} 於 {time} 核准，無需再操作。 |
| ms.cap_req | The request goes to every linked chat | 请求会发到每个已连接的聊天 | 要求會傳到每個已連接的聊天 |
| ms.cap_won | Approved in {app}: the other chat is updated and its buttons stop working | 在 {app} 中批准：另一个聊天随之更新，按钮失效 | 在 {app} 核准：另一個聊天隨之更新，按鈕失效 |
| ms.cap_no | Declined in one chat: the other chats get the same outcome line and no code is issued | 在一个聊天中拒绝：其他聊天收到同样的结果行，不会签发数字码 | 在一個聊天中拒絕：其他聊天收到同樣的結果行，不會簽發數字碼 |
| ms.cap_late | A late tap on the old LINE buttons | 点按 LINE 中已失效的旧按钮 | 點按 LINE 中已失效的舊按鈕 |
| ms.note_line | LINE cannot edit a message it has delivered. The LINE copy keeps its text and gets one short follow-up; a later tap on its buttons is answered with the line above (a reply, so it is free). See Q-R068-designer-4. | LINE 无法编辑已送达的消息。LINE 中的那条消息保持原样，并追加一条简短的后续消息；之后再点它的按钮，会收到上面这句回复（属于回复，不计额度）。见 Q-R068-designer-4。 | LINE 無法編輯已送達的訊息。LINE 中的那則訊息維持原樣，並追加一則簡短的後續訊息；之後再點它的按鈕，會收到上面這句回覆（屬於回覆，不計額度）。見 Q-R068-designer-4。 |
| ms.note_tg | Telegram edits the original message in place. | Telegram 会就地编辑原消息。 | Telegram 會就地編輯原訊息。 |

## M. Shared folders (R-123)

Mockup: `design/mockups/shared-folder.html`, spec: `design/shared-folder-spec.md`. Keys are suggestions; `share.folder_note` is `share_folder_note` in section E. Words already in the app (Download, Close, Date Modified, link gone, load error) are reused, not repeated here.

| Key | English | 简体中文 | 繁體中文 (Taiwan) |
|---|---|---|---|
| sf.shared_by_folder | Shared by {name} | {name} 分享的文件夹 | {name} 分享的資料夾 |
| sf.from | From {name} | 来自 {name} | 來自 {name} |
| sf.count.one | 1 file | 1 个文件 | 1 個檔案 |
| sf.count.other | {n} files | {n} 个文件 | {n} 個檔案 |
| sf.count.none | No files | 没有文件 | 沒有檔案 |
| sf.download_all | Download All | 全部下载 | 全部下載 |
| sf.download_this | Download This Folder | 下载此文件夹 | 下載此資料夾 |
| sf.download_folder_label | Download the folder “{name}” | 下载文件夹“{name}” | 下載資料夾「{name}」 |
| sf.each_own | Each folder is saved as its own archive. | 每个文件夹会分别打包为一个压缩文件。 | 每個資料夾會各自打包成一個壓縮檔。 |
| sf.started | Your download has started. | 已开始下载。 | 已開始下載。 |
| sf.preparing | Preparing… | 正在准备… | 正在準備… |
| download.received | {size} received | 已接收 {size} | 已接收 {size} |
| error.DOWNLOAD_INCOMPLETE | The download did not finish. The connection may have dropped, or this device may not have enough free space. | 下载没有完成。可能是网络连接中断，或这台设备的可用空间不足。 | 下載沒有完成。可能是網路連線中斷，或這台裝置的可用空間不足。 |
| sf.busy | Cloud Home is busy preparing other downloads. Try again in a minute. | Cloud Home 正在准备其他下载，请一分钟后再试。 | Cloud Home 正在準備其他下載，請一分鐘後再試。 |
| sf.empty.title | Nothing here yet | 这里还没有内容 | 這裡還沒有內容 |
| sf.empty.text | Files added to this folder will appear here. | 添加到此文件夹的文件会显示在这里。 | 加入這個資料夾的檔案會顯示在這裡。 |
| sf.item_gone | That item is no longer in this folder. The list has been updated. | 该项目已不在此文件夹中，列表已更新。 | 該項目已不在這個資料夾中，列表已更新。 |
| sf.folder_gone.title | This folder isn’t here anymore | 此文件夹已不在这里 | 這個資料夾已不在這裡 |
| sf.folder_gone.text | It may have been moved or deleted. | 它可能已被移动或删除。 | 它可能已被移動或刪除。 |
| sf.folder_gone.back | Go to “{name}” | 前往“{name}” | 前往「{name}」 |
| sf.ended.title | This is no longer shared with you | 此内容已不再分享给你 | 這項內容已不再與你分享 |
| sf.ended.text | The share may have expired or been stopped by its owner. | 分享可能已过期，或已被所有者停止。 | 分享可能已過期，或已被擁有者停止。 |
| sf.back_to | Back to “{name}” | 返回“{name}” | 返回「{name}」 |
| share.folder_note | Files you add to this folder later are included automatically. | 以后添加到此文件夹的文件也会自动包含在内。 | 之後加入這個資料夾的檔案也會自動包含在內。 |

## N. Copying (R-123)

Rules: `design/system.md` section 28. *Link copied* is `link_copied` (链接已复制 / 連結已複製) everywhere, one wording for every link.

| Key | English | 简体中文 | 繁體中文 (Taiwan) |
|---|---|---|---|
| copy.press_mac | Press Cmd+C to copy | 按 Cmd+C 复制 | 按 Cmd+C 複製 |
| copy.press_other | Press Ctrl+C to copy | 按 Ctrl+C 复制 | 按 Ctrl+C 複製 |
| copy.press_touch | Press and hold to copy | 长按即可复制 | 長按即可複製 |
| copy.field | Link to copy | 要复制的链接 | 要複製的連結 |
| copy.field_text | Text to copy | 要复制的文本 | 要複製的文字 |

## O. Folder upload, Google Photos import, first run (R-120, R-121, R-128)

Spec: `design/import-spec.md` and `design/app-spec.md` section 8 (first run). Same keys and texts as the `NEW` object in `design/mockups/folder-import.html`; `.one` / `.other` are plural forms, Chinese has the same text for both apart from the number. Everything not listed is reused: `upload.*`, `nav.favorites`, `st.show_in_drive`, `cancel`, `done`, `retry`.

Terms: **Google Photos** is Google 相册 (Simplified) and Google 相簿 (Taiwan), as Google names it. **Takeout** stays in Latin script. **Already there** means "same file, not sent again": 已存在 in both; never 已跳过 / 已略過, which sounds like a loss. **Google’s data** (Google 的数据 / Google 的資料) is the wording for the JSON files; "JSON" does not appear in the app. Videos are 视频 / 影片, *import* is 导入 / 匯入, *unzip* is 解压 / 解壓縮.

### O1. Uploads

| Key | English | 简体中文 | 繁體中文 (Taiwan) |
|---|---|---|---|
| upload.scan.title | Reading “{name}”… | 正在读取“{name}”… | 正在讀取「{name}」… |
| upload.scan.title_many | Reading the dropped items… | 正在读取拖入的项目… | 正在讀取拖入的項目… |
| upload.scan.found.one | 1 file found | 已找到 1 个文件 | 已找到 1 個檔案 |
| upload.scan.found.other | {n} files found | 已找到 {n} 个文件 | 已找到 {n} 個檔案 |
| upload.scan.stop | Stop reading | 停止读取 | 停止讀取 |
| upload.check.title | Checking what is already there… | 正在检查哪些文件已存在… | 正在檢查哪些檔案已存在… |
| upload.merge | New files go into the existing folder. | 新文件会放入现有文件夹。 | 新檔案會放入現有的資料夾。 |
| upload.keep_open | Keep this tab open | 请保持标签页打开 | 請保持分頁開啟 |
| upload.there | {n} already there | {n} 个已存在 | {n} 個已存在 |
| upload.sum.done | {n} uploaded | {n} 个已上传 | {n} 個已上傳 |
| upload.sum.failed | {n} failed | {n} 个失败 | {n} 個失敗 |
| upload.sum.large | {n} too large | {n} 个过大 | {n} 個過大 |
| upload.sum.cancelled | {n} cancelled | {n} 个已取消 | {n} 個已取消 |
| upload.sum.renamed | {n} saved under a new name | {n} 个以新名称保存 | {n} 個以新名稱儲存 |
| upload.sum.folders.one | 1 folder created | 已创建 1 个文件夹 | 已建立 1 個資料夾 |
| upload.sum.folders.other | {n} folders created | 已创建 {n} 个文件夹 | 已建立 {n} 個資料夾 |
| upload.large.one | 1 file is over {limit} and is left out: {names} | 1 个文件超过 {limit}，不会上传：{names} | 1 個檔案超過 {limit}，不會上傳：{names} |
| upload.large.other | {n} files are over {limit} and are left out: {names} | {n} 个文件超过 {limit}，不会上传：{names} | {n} 個檔案超過 {limit}，不會上傳：{names} |
| upload.more | {n} more | 另外 {n} 个 | 另外 {n} 個 |
| upload.title.there | Everything is already there | 所有文件都已存在 | 所有檔案都已存在 |
| upload.title.partial.one | 1 file was not uploaded | 1 个文件未上传 | 1 個檔案未上傳 |
| upload.title.partial.other | {n} files were not uploaded | {n} 个文件未上传 | {n} 個檔案未上傳 |
| upload.title.paused | Upload paused | 上传已暂停 | 上傳已暫停 |
| upload.paused.drive | The drive is not connected. The upload continues when it is back. | 硬盘未连接，重新接好后会继续上传。 | 硬碟未連接，重新接好後會繼續上傳。 |
| upload.paused.box | Cloud Home can’t be reached. The upload continues when it is back. | 无法连接到 Cloud Home，恢复后会继续上传。 | 無法連線到 Cloud Home，恢復後會繼續上傳。 |
| upload.paused.offline | Waiting for the network connection. | 正在等待网络连接。 | 正在等待網路連線。 |
| upload.paused.full | The drive is full. Make room, then try again. | 硬盘已满。请先腾出空间，再重试。 | 硬碟已滿。請先騰出空間，再試一次。 |
| upload.continue | Continue | 继续 | 繼續 |
| upload.details | Details | 详细信息 | 詳細資訊 |
| upload.details.title | Upload Details | 上传详细信息 | 上傳詳細資訊 |
| upload.details.failed | Failed | 失败 | 失敗 |
| upload.details.large | Over {limit} | 超过 {limit} | 超過 {limit} |
| upload.details.renamed | Saved under a new name | 以新名称保存 | 以新名稱儲存 |
| upload.details.renamed_why | A file with this name but another size was already there. Both are kept. | 已有同名但大小不同的文件，两个文件都会保留。 | 已有同名但大小不同的檔案，兩個檔案都會保留。 |
| upload.retry_failed | Retry Failed | 重试失败的项目 | 重試失敗的項目 |
| upload.cancel_all.resume | Uploaded files stay. To continue later, add the same folder again. | 已上传的文件会保留。以后想继续时，再次添加同一个文件夹即可。 | 已上傳的檔案會保留。之後想繼續時，再次加入同一個資料夾即可。 |
| upload.announce | {percent} done | 已完成 {percent} | 已完成 {percent} |
| error.FILE_UNREADABLE | This file can’t be read. It may have been moved or changed. | 无法读取这个文件，它可能已被移动或修改。 | 無法讀取這個檔案，它可能已被移動或修改。 |

### O2. Google Photos import

| Key | English | 简体中文 | 繁體中文 (Taiwan) |
|---|---|---|---|
| gp.title | Import from Google Photos | 从 Google 相册导入 | 從 Google 相簿匯入 |
| gp.intro | Everything goes into Photos. Nothing already in Cloud Home is replaced. | 所有内容会添加到“照片”。Cloud Home 中已有的内容不会被替换。 | 所有內容會加入「照片」。Cloud Home 中既有的內容不會被取代。 |
| gp.reading | Reading Google’s data… {done} of {n} | 正在读取 Google 的数据… {done} / {n} | 正在讀取 Google 的資料… {done} / {n} |
| gp.photos | Photos | 照片 | 照片 |
| gp.videos | Videos | 视频 | 影片 |
| gp.videos.sub | Stored next to the photos. They show in Drive, not in Photos. | 与照片存放在一起，在云盘中显示，不在“照片”中显示。 | 與照片存放在一起，在雲端硬碟中顯示，不在「照片」中顯示。 |
| gp.albums | Albums | 相簿 | 相簿 |
| gp.albums.exist.one | 1 added to an existing album | 其中 1 个并入已有的相簿 | 其中 1 個併入既有的相簿 |
| gp.albums.exist.other | {n} added to existing albums | 其中 {n} 个并入已有的相簿 | 其中 {n} 個併入既有的相簿 |
| gp.favorites | Favorites | 个人收藏 | 個人收藏 |
| gp.there | Already there | 已存在 | 已存在 |
| gp.there.sub | Photos and videos that are not uploaded again | 不会重复上传的照片和视频 | 不會重複上傳的照片和影片 |
| gp.size | To upload | 需要上传 | 需要上傳 |
| gp.size.sub | {free} free on the drive | 硬盘可用空间 {free} | 硬碟可用空間 {free} |
| gp.note.data | Dates and places come from Google’s data. Descriptions are not imported. | 日期和地点取自 Google 的数据。说明文字不会导入。 | 日期和地點取自 Google 的資料。說明文字不會匯入。 |
| gp.note.time | A large library takes hours. Keep this tab open and the computer awake. You can stop and continue later. | 照片较多时需要几个小时。请保持此标签页打开，并让电脑保持唤醒。你可以随时停止，以后再继续。 | 照片較多時需要幾個小時。請保持這個分頁開啟，並讓電腦保持喚醒。你可以隨時停止，之後再繼續。 |
| gp.import | Import | 导入 | 匯入 |
| gp.missing.title | Parts of the export seem to be missing | 导出内容似乎不完整 | 匯出內容似乎不完整 |
| gp.missing.zips.one | 1 Takeout zip file is not unzipped. | 1 个 Takeout zip 文件还没有解压。 | 1 個 Takeout zip 檔案還沒有解壓縮。 |
| gp.missing.zips.other | {n} Takeout zip files are not unzipped. | {n} 个 Takeout zip 文件还没有解压。 | {n} 個 Takeout zip 檔案還沒有解壓縮。 |
| gp.missing.nojson.one | 1 photo or video has no Google data. | 1 个照片或视频没有 Google 的数据。 | 1 個照片或影片沒有 Google 的資料。 |
| gp.missing.nojson.other | {n} photos and videos have no Google data. | {n} 个照片和视频没有 Google 的数据。 | {n} 個照片和影片沒有 Google 的資料。 |
| gp.missing.nomedia.one | 1 data file has no photo or video. | 1 个数据文件没有对应的照片或视频。 | 1 個資料檔沒有對應的照片或影片。 |
| gp.missing.nomedia.other | {n} data files have no photo or video. | {n} 个数据文件没有对应的照片或视频。 | {n} 個資料檔沒有對應的照片或影片。 |
| gp.missing.fix | Better: unzip every Takeout file and drop all the folders together. Photos imported without Google’s data keep their own date, even if you import again. | 建议先解压所有 Takeout 文件，再将所有文件夹一起拖入。没有 Google 数据的照片会保留自己的日期，再次导入也不会改变。 | 建議先將所有 Takeout 檔案解壓縮，再把所有資料夾一起拖入。沒有 Google 資料的照片會保留自己的日期，再次匯入也不會改變。 |
| gp.nodata | There is no Google data in this folder. Albums, favorites, places and corrected dates can’t be imported. | 这个文件夹中没有 Google 的数据，无法导入相簿、个人收藏、地点和修正过的日期。 | 這個資料夾中沒有 Google 的資料，無法匯入相簿、個人收藏、地點和修正過的日期。 |
| gp.space | There is not enough space. The import needs {need}, and the drive has {free} free. | 空间不足。导入需要 {need}，硬盘可用空间为 {free}。 | 空間不足。匯入需要 {need}，硬碟可用空間為 {free}。 |
| gp.zip.title | Unzip the Takeout files first | 请先解压 Takeout 文件 | 請先將 Takeout 檔案解壓縮 |
| gp.zip.text | These are the zip files from Google. Unzip all of them, then drop all the folders onto Photos together. | 这些是 Google 提供的 zip 文件。请全部解压，然后将所有文件夹一起拖到“照片”中。 | 這些是 Google 提供的 zip 檔案。請全部解壓縮，然後把所有資料夾一起拖到「照片」中。 |
| gp.zip.ok | OK | 好 | 好 |
| gp.name | Google Photos | Google 相册 | Google 相簿 |
| gp.active.one | Importing 1 item | 正在导入 1 个项目 | 正在匯入 1 個項目 |
| gp.active.other | Importing {n} items | 正在导入 {n} 个项目 | 正在匯入 {n} 個項目 |
| gp.progress | {done} of {n} items | {done} / {n} 个项目 | {done} / {n} 個項目 |
| gp.finishing | Adding albums… | 正在添加相簿… | 正在加入相簿… |
| gp.paused | Import paused | 导入已暂停 | 匯入已暫停 |
| gp.stopped | Import stopped | 导入已停止 | 匯入已停止 |
| gp.done | Import finished | 导入完成 | 匯入完成 |
| gp.partial.one | Finished, 1 item failed | 导入完成，1 个项目失败 | 匯入完成，1 個項目失敗 |
| gp.partial.other | Finished, {n} items failed | 导入完成，{n} 个项目失败 | 匯入完成，{n} 個項目失敗 |
| gp.imported.one | 1 item imported | 已导入 1 个项目 | 已匯入 1 個項目 |
| gp.imported.other | {n} items imported | 已导入 {n} 个项目 | 已匯入 {n} 個項目 |
| gp.show_summary | Show Summary | 显示摘要 | 顯示摘要 |
| gp.stop | Stop the import | 停止导入 | 停止匯入 |
| gp.stop.title | Stop the import? | 要停止导入吗？ | 要停止匯入嗎？ |
| gp.stop.text | What is already in Cloud Home stays there. Albums and favorites are added at the end, so they are still missing. To continue later, add the Takeout folder in Photos again. | 已进入 Cloud Home 的内容会保留。相簿和个人收藏在最后才添加，因此目前还没有。以后想继续时，请在“照片”中再次添加 Takeout 文件夹。 | 已進入 Cloud Home 的內容會保留。相簿和個人收藏在最後才加入，因此目前還沒有。之後想繼續時，請在「照片」中再次加入 Takeout 資料夾。 |
| gp.stop.keep | Keep Importing | 继续导入 | 繼續匯入 |
| gp.stop.confirm | Stop Import | 停止导入 | 停止匯入 |
| gp.sum.title | Google Photos Import | Google 相册导入 | Google 相簿匯入 |
| gp.sum.nojson | Without Google’s data | 没有 Google 数据 | 沒有 Google 資料 |
| gp.sum.nojson.sub | Imported with the date in the photo or of the file | 已导入，使用照片或文件自身的日期 | 已匯入，使用照片或檔案本身的日期 |
| gp.sum.failed | Failed | 失败 | 失敗 |
| gp.sum.trash | In Google’s Trash | 在 Google 的回收站中 | 在 Google 的垃圾桶中 |
| gp.sum.other | Other files | 其他文件 | 其他檔案 |
| gp.sum.left_out | Not imported | 未导入 | 未匯入 |
| gp.sum.desc.one | 1 description was not imported. It is still in the Takeout folder. | 1 条说明文字未导入，仍保留在 Takeout 文件夹中。 | 1 則說明文字未匯入，仍保留在 Takeout 資料夾中。 |
| gp.sum.desc.other | {n} descriptions were not imported. They are still in the Takeout folder. | {n} 条说明文字未导入，仍保留在 Takeout 文件夹中。 | {n} 則說明文字未匯入，仍保留在 Takeout 資料夾中。 |
| gp.sum.album_failed | Album “{name}” | 相簿“{name}” | 相簿「{name}」 |
| gp.set.hint | Choose the unzipped Takeout folder, or drop it onto Photos. | 选择解压后的 Takeout 文件夹，或将它拖到“照片”中。 | 選擇解壓縮後的 Takeout 資料夾，或把它拖到「照片」中。 |
| gp.set.choose | Choose Folder… | 选择文件夹… | 選擇資料夾… |
| photos.src.import | From Google Photos | 来自 Google 相册 | 來自 Google 相簿 |

### O3. First run

| Key | English | 简体中文 | 繁體中文 (Taiwan) |
|---|---|---|---|
| auth.first.title | Welcome to Cloud Home | 欢迎使用 Cloud Home | 歡迎使用 Cloud Home |
| auth.first.sub | Create the first account. | 创建第一个账户。 | 建立第一個帳號。 |
| auth.first.none | There is no account on this Cloud Home yet. Create the first one. | 这台 Cloud Home 上还没有账户，请先创建第一个账户。 | 這台 Cloud Home 上還沒有帳號，請先建立第一個帳號。 |

## P. First password (R-129)

Reused as they are: `account.password.new`, `auth.password.hint`, `account.password.short`, `account.code.*`, `oauth.continue_google`, `oauth.err.popup_blocked`, `methods.reauth.title`, `files.cancel`, `share.done`, `error.CHAT_UNAVAILABLE`. The keys `error.*` and `methods.reauth.*` are general: the unlink dialog shows them too.

| Key | English | 简体中文 | 繁體中文 (Taiwan) |
|---|---|---|---|
| pwset.set | Set | 设置 | 設定 |
| pwset.title | Set Password | 设置密码 | 設定密碼 |
| pwset.text | You can then also sign in with {to} and this password. To set it, confirm that it’s you. | 设置后，你也可以用 {to} 和此密码登录。设置前需要确认是你本人。 | 設定後，你也可以用 {to} 和這組密碼登入。設定前需要確認是你本人。 |
| pwset.use_chat | Get a Code in Your Chat Instead | 改用聊天中的验证码 | 改用聊天中的驗證碼 |
| pwset.use_google | Use Google Instead | 改用 Google 确认 | 改用 Google 確認 |
| pwset.code_sent | We sent a 6-digit code to your chat. It works for 5 minutes. | 我们已将 6 位验证码发送到你的聊天，5 分钟内有效。 | 我們已將 6 位數驗證碼傳送到你的聊天，5 分鐘內有效。 |
| pwset.code_used_up | Too many wrong codes. Send a new one. | 验证码输错次数过多，请重新发送。 | 驗證碼輸入錯誤次數過多，請重新傳送。 |
| pwset.chat_gone | No chat is connected to this account any more. | 此账户已没有连接的聊天。 | 此帳號已沒有連接的聊天。 |
| pwset.no_way | A password can’t be set right now: Google sign-in is not available on this Cloud Home and no chat can be reached. Ask the owner of this Cloud Home for help. | 现在无法设置密码：这台 Cloud Home 无法使用 Google 登录，也没有可用的聊天。请联系这台 Cloud Home 的所有者。 | 目前無法設定密碼：這台 Cloud Home 無法使用 Google 登入，也沒有可用的聊天。請聯絡這台 Cloud Home 的擁有者。 |
| pwset.done | Password set | 密码已设置 | 密碼已設定 |
| error.GOOGLE_ACCOUNT_MISMATCH | This is not the Google account linked to your Cloud Home account. Try again and choose the linked one. | 这不是你的 Cloud Home 账户所关联的 Google 账号。请重试并选择已关联的账号。 | 這不是你的 Cloud Home 帳號所連結的 Google 帳號。請再試一次，並選擇已連結的帳號。 |
| error.CHAT_LINK_TOO_NEW | This chat was connected after you signed in, so it can’t confirm it’s you yet. Sign out, sign in again and try once more. | 此聊天是在你登录之后才连接的，暂时不能用来确认身份。请退出登录，重新登录后再试。 | 這個聊天是在你登入之後才連接的，暫時不能用來確認身分。請登出並重新登入後再試一次。 |
| error.PASSWORD_ALREADY_SET | This account already has a password. | 此账户已有密码。 | 此帳號已有密碼。 |
| methods.reauth.google_old | That Google sign-in is too old. Continue with Google again. | 这次 Google 登录已过期，请重新通过 Google 继续。 | 這次 Google 登入已過期，請再次使用 Google 繼續。 |
| methods.reauth.google_failed | Google couldn’t confirm that it’s you. Try again. | Google 无法确认是你本人，请重试。 | Google 無法確認是你本人，請再試一次。 |
| methods.reauth.google_off | Google sign-in is not available right now. Try again later. | Google 登录暂时无法使用，请稍后再试。 | Google 登入暫時無法使用，請稍後再試。 |
| error.ACCOUNT_CHANGED | This browser is now signed in to another account, so this tab stopped. Anything still waiting here was not sent. | 此浏览器已登录另一个账户，因此这个标签页已停止。尚未发送的内容没有上传。 | 此瀏覽器已登入另一個帳號，因此這個分頁已停止。尚未傳送的內容並未上傳。 |
