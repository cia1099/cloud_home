// Prints glossary section I (chat link, password reset, devices, sign-in methods) as Markdown, generated from ../i18n.js.
// Run: bun design/mockups/chat-security/tools/glossary.js > /tmp/i.md   and replace section I of design/glossary.md with it.
const fs = require('fs');
const path = require('path');
global.window = global;
(0, eval)(fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8'));
const esc = s => s.replace(/\|/g, '\\|').replace(/\n/g, ' ⏎ ');
const groups = [
  ['cs.st.', 'I1. Settings page (Security group)'],
  ['cs.chat.', 'I2. Connect Telegram (R-091)'],
  ['cs.dev.', 'I3. Devices (R-094)'],
  [/^cs\.(ap\.|back_signin)/, 'I4. Waiting for approval, sign-in side (R-094)'],
  ['cs.fg.', 'I5. Forgot password (R-092)'],
  ['cs.rs.', 'I6. Set a new password (R-092)'],
  ['cs.ad.', 'I7. Administration: one-time reset link (R-092)'],
  ['cs.mt.', 'I8. Sign-in methods (R-093)'],
  ['cs.lc.', 'I9. Linking by password on the sign-in side (R-093)'],
  ['bot.', 'I10. Messages the bot sends (language of the account)'],
];
const out = ['## I. Chat link, password reset, devices, sign-in methods (R-091 to R-094)', ''];
out.push('Generated from `design/mockups/chat-security/i18n.js` by `bun design/mockups/chat-security/tools/glossary.js`: edit the .js file and regenerate, do not hand-edit the tables. Placeholders `{name}`, `{date}`, `{time}`, `{n}`, `{device}`, `{ip}`, `{link}`, `{provider}` are filled by the app (dates and times through `Intl`). Words reused from other tables (Cancel, Sign In, Sign Out, Done, Copy, Password, New password, Try Again, Change Password) keep their wording from table E. `⏎` marks a line break in a bot message.', '');
out.push('Wording decisions (Traditional is native Taiwan usage, not converted):', '');
out.push('| Concept | English | 简体中文 | 繁體中文 (Taiwan) | Why |', '|---|---|---|---|---|');
[
  ['Device', 'device', '设备', '裝置', '裝置 is the Taiwan term; 設備 reads as equipment'],
  ['Connect (a chat)', 'Connect / Disconnect', '连接 / 断开连接', '連接 / 中斷連接', 'for the chat; 連結 is kept for “link” of sign-in methods and for a URL, so the two never collide'],
  ['Link (a sign-in method)', 'Link / Unlink', '关联 / 取消关联', '連結 / 解除連結', 'Taiwan account pages say 連結帳號; a URL is 連結 too, which is why the chat uses 連接'],
  ['Approve (a sign-in)', 'Approve / Decline', '批准 / 拒绝', '核准 / 拒絕', 'same 核准 as account approval in table E'],
  ['Private chat', 'private chat', '私聊', '私人聊天', 'Telegram Taiwan uses 聊天; 私聊 is the common mainland wording'],
  ['Group', 'group', '群组', '群組', ''],
  ['Bot', 'bot', '机器人', '機器人', ''],
  ['Alert (new sign-in)', 'alert', '提醒', '通知', 'Taiwan says 通知 for a message that tells you something happened'],
  ['QR code', 'QR code', '二维码', 'QR code', 'Taiwan keeps the Latin name; 二維條碼 is formal and rarely used'],
  ['Reset (password)', 'reset', '重设', '重設', ''],
  ['Sign out (a device)', 'Sign Out', '退出登录', '登出', 'reuses table E; “Sign Out Everywhere Else” = 退出其他所有设备 / 登出其他所有裝置'],
  ['Sign-in methods (this page)', 'Sign-in Methods', '登录方法', '登入方法', 'new page of R-093. Table E’s “Ways to sign in” (email and phone list) is renamed “Email and Phone” (邮箱和手机号 / 電子郵件與手機號碼) so the two never share a name'],
  ['Hide My Email', 'Hide My Email', '隐藏邮件地址', '隱藏我的電子郵件地址', 'the names Apple itself uses in each region'],
  ['Owner (of the box)', 'owner', '所有者', '擁有者', 'the person who set up this Cloud Home'],
].forEach(r => out.push('| ' + r.join(' | ') + ' |'));
out.push('');
const used = new Set();
for (const [prefix, title] of groups) {
  const keys = Object.keys(K).filter(k => (prefix instanceof RegExp ? prefix.test(k) : k.startsWith(prefix)) && !used.has(k));
  if (!keys.length) continue;
  keys.forEach(k => used.add(k));
  out.push('### ' + title, '', '| Key | English | 简体中文 | 繁體中文 |', '|---|---|---|---|');
  keys.forEach(k => out.push('| ' + k + ' | ' + K[k].map(esc).join(' | ') + ' |'));
  out.push('');
}
console.log(out.join('\n'));
