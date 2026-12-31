//! 机器人消息文案（en / 简体 / 繁體）与发往聊天提供方的字段处理（打码、清洗）。
//!
//! 发往提供方的内容仅限：申请人的显示名、**打码后**的邮箱 / 手机号、申请时间、来源 IP、
//! 管理员标签与指令回复。绝不含密码、令牌、文件名、文件内容。

use chrono::Datelike;

use crate::config::ChatLanguage;
use crate::models::user::PROVIDER_EMAIL;

/// 邮箱打码：`alice@gmail.com` → `a***@gmail.com`。
fn mask_email(email: &str) -> String {
    match email.split_once('@') {
        Some((local, domain)) => {
            let first: String = local.chars().take(1).collect();
            format!("{first}***@{domain}")
        }
        None => "***".into(),
    }
}

/// 手机号打码：保留前 4 位（国家码）与末 3 位，其余换成 `*`。
fn mask_phone(phone: &str) -> String {
    let chars: Vec<char> = phone.chars().collect();
    if chars.len() <= 7 {
        return chars
            .iter()
            .enumerate()
            .map(|(i, c)| if i == 0 { *c } else { '*' })
            .collect();
    }
    let tail = chars.len() - 3;
    chars
        .iter()
        .enumerate()
        .map(|(i, c)| if i < 4 || i >= tail { *c } else { '*' })
        .collect()
}

/// 按配置对标识打码；`provider` 是 `email` 或 `phone`。
pub fn show_identifier(provider: &str, identifier: &str, mask: bool) -> String {
    match (mask, provider == PROVIDER_EMAIL) {
        (false, _) => identifier.to_string(),
        (true, true) => mask_email(identifier),
        (true, false) => mask_phone(identifier),
    }
}

/// 用户自填的显示名发给第三方前：去控制字符、截断。
pub fn clean_name(name: &str) -> String {
    name.chars().filter(|c| !c.is_control()).take(40).collect()
}

/// 应用在文案里的名字。
pub fn app_label(app: crate::models::chat::ChatApp) -> &'static str {
    match app {
        crate::models::chat::ChatApp::Telegram => "Telegram",
        crate::models::chat::ChatApp::Line => "LINE",
    }
}

/// 当前时间的展示格式（UTC，精确到分钟）。
pub fn fmt_time(rfc3339: &str) -> String {
    chrono::DateTime::parse_from_rfc3339(rfc3339)
        .map(|t| {
            t.with_timezone(&chrono::Utc)
                .format("%Y-%m-%d %H:%M UTC")
                .to_string()
        })
        .unwrap_or_else(|_| rfc3339.to_string())
}

/// 一种语言的文案集。
#[derive(Debug, Clone, Copy)]
pub struct Texts(pub ChatLanguage);

impl Texts {
    fn pick(self, en: String, hans: String, hant: String) -> String {
        match self.0 {
            ChatLanguage::En => en,
            ChatLanguage::ZhHans => hans,
            ChatLanguage::ZhHant => hant,
        }
    }

    pub fn approve_button(self) -> String {
        self.pick("Approve".into(), "批准".into(), "批准".into())
    }

    pub fn reject_button(self) -> String {
        self.pick("Reject".into(), "拒绝".into(), "拒絕".into())
    }

    pub fn new_registration(self, name: &str, ident: &str, time: &str, ip: &str) -> String {
        self.pick(
            format!(
                "New registration request\nName: {name}\nContact: {ident}\nTime: {time}\nFrom: {ip}"
            ),
            format!("新的注册申请\n名称：{name}\n联系方式：{ident}\n时间：{time}\n来源：{ip}"),
            format!("新的註冊申請\n名稱：{name}\n聯絡方式：{ident}\n時間：{time}\n來源：{ip}"),
        )
    }

    /// 注册模式被所有者改动时发给管理员的通知。
    pub fn registration_mode_changed(self, old: &str, new: &str) -> String {
        self.pick(
            format!("Registration mode changed: {old} -> {new}"),
            format!("注册模式已修改：{old} -> {new}"),
            format!("註冊模式已修改：{old} -> {new}"),
        )
    }

    pub fn burst_summary(self) -> String {
        self.pick(
            "Many registration requests arrived in a short time. Send /pending to review them."
                .into(),
            "短时间内收到多个注册申请。发送 /pending 逐个查看。".into(),
            "短時間內收到多個註冊申請。傳送 /pending 逐個查看。".into(),
        )
    }

    pub fn reminder(self, pending: usize) -> String {
        self.pick(
            format!("Reminder: {pending} registration request(s) have been waiting for more than 24 hours. Send /pending to review them."),
            format!("提醒：有 {pending} 个注册申请已等待超过 24 小时。发送 /pending 查看。"),
            format!("提醒：有 {pending} 個註冊申請已等待超過 24 小時。傳送 /pending 查看。"),
        )
    }

    /// LINE 每月额度用到 80% 时发给每位绑定了 LINE 的成员（以及没有成员绑定的管理员）的提示。
    pub fn quota_warning(self, resets_on: chrono::NaiveDate) -> String {
        let en = resets_on.format("%b %-d, %Y");
        let zh = format!(
            "{}年{}月{}日",
            resets_on.year(),
            resets_on.month(),
            resets_on.day()
        );
        self.pick(
            format!("Cloud Home has used most of this month's LINE messages. Reminders and sign-in alerts will pause soon, when only the last few messages are left for approvals and reset links. If the month's messages run out, approving a new device or a password reset by LINE has to wait until {en}."),
            format!("Cloud Home 本月的 LINE 消息已用掉大半。提醒和登录提醒很快会暂停，只给批准请求和重设链接留最后几条。如果本月的消息用完，通过 LINE 批准新设备或重设密码要等到 {zh}。"),
            format!("Cloud Home 本月的 LINE 訊息已用掉大半。提醒與登入通知很快會暫停，只替核准要求與重設連結留最後幾則。如果本月的訊息用完，透過 LINE 核准新裝置或重設密碼要等到 {zh}。"),
        )
    }

    /// 决定后追加在原消息末尾的一行。
    pub fn decided(self, approved: bool, by: &str, time: &str) -> String {
        match (approved, self.0) {
            (true, ChatLanguage::En) => format!("✅ Approved by {by} at {time}"),
            (false, ChatLanguage::En) => format!("❌ Rejected by {by} at {time}"),
            (true, ChatLanguage::ZhHans) => format!("✅ 已由 {by} 于 {time} 批准"),
            (false, ChatLanguage::ZhHans) => format!("❌ 已由 {by} 于 {time} 拒绝"),
            (true, ChatLanguage::ZhHant) => format!("✅ 已由 {by} 於 {time} 批准"),
            (false, ChatLanguage::ZhHant) => format!("❌ 已由 {by} 於 {time} 拒絕"),
        }
    }

    /// 点击时账户已被别人（或别的途径）决定。
    pub fn already_decided(self, line: &str) -> String {
        self.pick(
            format!("Already decided. {line}"),
            format!("已被处理。{line}"),
            format!("已被處理。{line}"),
        )
    }

    pub fn button_invalid(self) -> String {
        self.pick(
            "This button is no longer valid (used, expired or not yours). Send /pending to get fresh ones.".into(),
            "这个按钮已失效（已使用、已过期或不属于你）。发送 /pending 获取新的。".into(),
            "這個按鈕已失效（已使用、已過期或不屬於你）。傳送 /pending 取得新的。".into(),
        )
    }

    pub fn paired(self, label: &str) -> String {
        self.pick(
            format!("Paired. {label} will now receive registration requests."),
            format!("配对成功。{label} 之后会收到注册申请通知。"),
            format!("配對成功。{label} 之後會收到註冊申請通知。"),
        )
    }

    pub fn member_linked(self) -> String {
        self.pick(
            "Linked. This chat is now connected to your Cloud Home account.".into(),
            "绑定成功，此聊天已与你的 Cloud Home 账户关联。".into(),
            "綁定成功，此聊天已與你的 Cloud Home 帳戶關聯。".into(),
        )
    }

    pub fn member_link_invalid(self) -> String {
        self.pick(
            "This link code is invalid, expired or already used. Create a new one in Cloud Home."
                .into(),
            "绑定码无效、已过期或已使用。请在 Cloud Home 里重新生成。".into(),
            "綁定碼無效、已過期或已使用。請在 Cloud Home 裡重新產生。".into(),
        )
    }

    pub fn member_chat_taken(self) -> String {
        self.pick(
            "This chat is already linked to an account.".into(),
            "此聊天已绑定到某个账户。".into(),
            "此聊天已綁定到某個帳戶。".into(),
        )
    }

    pub fn reset_link(self, url: &str, minutes: i64) -> String {
        self.pick(
            format!(
                "Password reset for your Cloud Home account.\n{url}\nThe link works once and expires in {minutes} minutes. If you did not ask for it, ignore this message.\nTip: long-press the link and open it in your phone's normal browser (Safari or Chrome), not the chat app's built-in browser."
            ),
            format!(
                "Cloud Home 账户密码重置。\n{url}\n链接只能使用一次，{minutes} 分钟内有效。如果不是你本人申请，请忽略此消息。\n提示：请长按链接，用手机自带的浏览器（Safari 或 Chrome）打开，不要用聊天软件内置的浏览器。"
            ),
            format!(
                "Cloud Home 帳戶密碼重設。\n{url}\n連結只能使用一次，{minutes} 分鐘內有效。如果不是你本人申請，請忽略此訊息。\n提示：請長按連結，用手機內建的瀏覽器（Safari 或 Chrome）開啟，不要用聊天軟體內建的瀏覽器。"
            ),
        )
    }

    pub fn reset_done(self) -> String {
        self.pick(
            "Your Cloud Home password was changed and all devices were signed out. If this was not you, ask an administrator for help.".into(),
            "你的 Cloud Home 密码已修改，所有设备已退出登录。如果不是你本人操作，请联系管理员。".into(),
            "你的 Cloud Home 密碼已修改，所有裝置已登出。如果不是你本人操作，請聯絡管理員。".into(),
        )
    }

    pub fn reset_admin_notice(self) -> String {
        self.pick(
            "An administrator created a one-time password reset link for your account. It was given to you directly; nothing changes unless it is used.".into(),
            "管理员为你的账户创建了一次性密码重置链接，并会直接交给你；不使用就不会有任何变化。".into(),
            "管理員為你的帳戶建立了一次性密碼重設連結，並會直接交給你；不使用就不會有任何變化。".into(),
        )
    }

    pub fn reset_admin_link(self, name: &str, url: &str, minutes: i64) -> String {
        self.pick(
            format!("One-time reset link for {name} (works once, {minutes} minutes). Pass it on privately:\n{url}\nTell them to open it in the phone's normal browser (Safari or Chrome), not the chat app's built-in browser."),
            format!("{name} 的一次性重置链接（仅一次，{minutes} 分钟内有效），请私下转交：\n{url}\n请提醒对方用手机自带的浏览器（Safari 或 Chrome）打开，不要用聊天软件内置的浏览器。"),
            format!("{name} 的一次性重設連結（僅一次，{minutes} 分鐘內有效），請私下轉交：\n{url}\n請提醒對方用手機內建的瀏覽器（Safari 或 Chrome）開啟，不要用聊天軟體內建的瀏覽器。"),
        )
    }

    pub fn reset_not_available(self) -> String {
        self.pick(
            "No reset link: the account is not active (waiting for approval, rejected or deleted) or has no password.".into(),
            "未创建重置链接：该账户未启用（待批准、已拒绝或已删除）或没有密码。".into(),
            "未建立重設連結：該帳戶未啟用（待批准、已拒絕或已刪除）或沒有密碼。".into(),
        )
    }

    pub fn session_button_invalid(self) -> String {
        self.pick(
            "This button is no longer valid (used, expired or not yours).".into(),
            "这个按钮已失效（已使用、已过期或不属于你）。".into(),
            "這個按鈕已失效（已使用、已過期或不屬於你）。".into(),
        )
    }

    pub fn yes_button(self) -> String {
        self.pick("Yes".into(), "是我".into(), "是我".into())
    }

    pub fn no_button(self) -> String {
        self.pick(
            "No, sign it out".into(),
            "不是我，登出".into(),
            "不是我，登出".into(),
        )
    }

    pub fn decline_button(self) -> String {
        self.pick("Decline".into(), "拒绝".into(), "拒絕".into())
    }

    pub fn send_reset_button(self) -> String {
        self.pick(
            "Send reset link".into(),
            "发送重置链接".into(),
            "傳送重設連結".into(),
        )
    }

    pub fn signin_alert(self, device: &str, ip: &str, time: &str) -> String {
        self.pick(
            format!("New sign-in to Cloud Home: {device}, {ip}, {time}.\nWas this you?"),
            format!("Cloud Home 新登录：{device}，{ip}，{time}。\n是你本人吗？"),
            format!("Cloud Home 新登入：{device}，{ip}，{time}。\n是你本人嗎？"),
        )
    }

    /// 回答结果后面附的一行：结果是什么、谁在哪个应用里、什么时候回答的（其它聊天里的副本据此知道结果从哪来）。
    /// `outcome` 是审计里的结果词；没有明确结果的（过期、失败、保留最后一种方式）用中性的「回答」。
    pub fn answered_in(self, outcome: &str, app: &str, time: &str) -> String {
        let (en, hans, hant) = match outcome {
            "approved" => ("Approved", "批准", "批准"),
            "declined" => ("Declined", "拒绝", "拒絕"),
            "confirmed" => ("Confirmed", "确认", "確認"),
            "denied" => ("Denied", "否认", "否認"),
            "removed" => ("Removed", "移除", "移除"),
            _ => ("Answered", "回答", "回答"),
        };
        self.pick(
            format!("{en} in {app} · {time}"),
            format!("已在 {app} 中{hans} · {time}"),
            format!("已在 {app} 中{hant} · {time}"),
        )
    }

    pub fn signin_confirmed(self) -> String {
        self.pick(
            "Thanks, noted. That sign-in stays active.".into(),
            "好的，已记录。该登录保持有效。".into(),
            "好的，已記錄。該登入保持有效。".into(),
        )
    }

    pub fn signin_denied(self) -> String {
        self.pick(
            "That sign-in was signed out. If it was not you, someone may know your password: reset it now.".into(),
            "该登录已被登出。如果不是你本人，说明可能有人知道你的密码，请立即重置。".into(),
            "該登入已被登出。如果不是你本人，代表可能有人知道你的密碼，請立即重設。".into(),
        )
    }

    pub fn approval_request(self, device: &str, ip: &str, time: &str, minutes: i64) -> String {
        self.pick(
            format!(
                "Someone is signing in to Cloud Home from a new device: {device}, {ip}, {time}.\nNothing happens until you tap Approve. The request expires in {minutes} minutes."
            ),
            format!(
                "有人正在用新设备登录 Cloud Home：{device}，{ip}，{time}。\n点「批准」之前不会有任何变化。请求 {minutes} 分钟后失效。"
            ),
            format!(
                "有人正在用新裝置登入 Cloud Home：{device}，{ip}，{time}。\n點「批准」之前不會有任何變化。請求 {minutes} 分鐘後失效。"
            ),
        )
    }

    /// 批准后聊天里显示的数字码；新设备输入它才算登录完成。
    pub fn approval_code(self, code: &str, minutes: i64) -> String {
        self.pick(
            format!(
                "Approved. Type this code on the new device to finish signing in:\n\n{code}\n\nIt works for {minutes} minutes. Never share it with anyone."
            ),
            format!(
                "已批准。请在新设备上输入这个数字码完成登录：\n\n{code}\n\n{minutes} 分钟内有效，不要告诉任何人。"
            ),
            format!(
                "已批准。請在新裝置上輸入這個數字碼完成登入：\n\n{code}\n\n{minutes} 分鐘內有效，不要告訴任何人。"
            ),
        )
    }

    /// 新设备输入了正确数字码、登录完成后，聊天里的请求改成这句（数字码随之抹掉）。
    pub fn approval_approved(self) -> String {
        self.pick(
            "Approved. The new device is signed in.".into(),
            "已批准，新设备已登录。".into(),
            "已批准，新裝置已登入。".into(),
        )
    }

    pub fn approval_code_failed(self) -> String {
        self.pick(
            "Too many wrong codes. The sign-in request was cancelled. If it was not you, reset your password.".into(),
            "数字码错误次数过多，登录请求已取消。如果不是你本人，请重置密码。".into(),
            "數字碼錯誤次數過多，登入請求已取消。如果不是你本人，請重設密碼。".into(),
        )
    }

    pub fn approval_declined(self) -> String {
        self.pick(
            "Declined. If it was not you, someone may know your password: reset it now.".into(),
            "已拒绝。如果不是你本人，说明可能有人知道你的密码，请立即重置。".into(),
            "已拒絕。如果不是你本人，代表可能有人知道你的密碼，請立即重設。".into(),
        )
    }

    pub fn approval_expired(self) -> String {
        self.pick(
            "This sign-in request is no longer valid (expired or cancelled).".into(),
            "该登录请求已失效（已过期或已取消）。".into(),
            "該登入請求已失效（已過期或已取消）。".into(),
        )
    }

    pub fn remove_method_button(self) -> String {
        self.pick(
            "Not me, remove it".into(),
            "不是我，移除".into(),
            "不是我，移除".into(),
        )
    }

    /// 登录方式在文案里的名字。
    pub fn provider_label(self, provider: &str) -> String {
        match provider {
            "google" => "Google".into(),
            "apple" => "Apple".into(),
            "password" => self.pick("Password".into(), "密码".into(), "密碼".into()),
            other => other.into(),
        }
    }

    pub fn first_password_code(self, code: &str, minutes: i64) -> String {
        self.pick(
            format!("Your code to set a Cloud Home password is {code}. It works once, for {minutes} minutes. If you did not ask for it, do not share it: someone is signed in to your account, so sign that device out in Settings, Devices."),
            format!("设置 Cloud Home 密码的验证码是 {code}，{minutes} 分钟内有效，只能用一次。如果不是你本人申请的，请勿告诉任何人：有人正登录着你的账户，请在「设置 · 设备」里把那台设备登出。"),
            format!("設定 Cloud Home 密碼的驗證碼是 {code}，{minutes} 分鐘內有效，只能用一次。如果不是你本人申請的，請勿告訴任何人：有人正登入著你的帳戶，請在「設定 · 裝置」裡把那台裝置登出。"),
        )
    }

    pub fn password_removed(self) -> String {
        self.pick(
            "The new password was removed and the session that set it was signed out. Check Settings, Devices for anything you do not recognise.".into(),
            "新设的密码已移除，设置它的会话也已登出。请到「设置 · 设备」检查有没有不认识的设备。".into(),
            "新設的密碼已移除，設定它的工作階段也已登出。請到「設定 · 裝置」檢查有沒有不認識的裝置。".into(),
        )
    }

    pub fn method_added(self, method: &str, device: &str, ip: &str, time: &str) -> String {
        self.pick(
            format!(
                "{method} sign-in was added to your Cloud Home account: {device}, {ip}, {time}.\nIf this was you, nothing to do. If not, tap the button: it removes {method} and signs that session out."
            ),
            format!(
                "你的 Cloud Home 账户新增了 {method} 登录方式：{device}，{ip}，{time}。\n如果是你本人，无需操作；如果不是，请点下面的按钮：会移除 {method} 并登出那条会话。"
            ),
            format!(
                "你的 Cloud Home 帳戶新增了 {method} 登入方式：{device}，{ip}，{time}。\n如果是你本人，無需操作；如果不是，請點下面的按鈕：會移除 {method} 並登出那條工作階段。"
            ),
        )
    }

    pub fn method_removed(self, method: &str) -> String {
        self.pick(
            format!("{method} sign-in was removed and the session that added it was signed out. Reset your password now: someone may know it."),
            format!("已移除 {method} 登录方式，并登出了添加它的会话。请立即重置密码：可能有人知道你的密码。"),
            format!("已移除 {method} 登入方式，並登出了新增它的工作階段。請立即重設密碼：可能有人知道你的密碼。"),
        )
    }

    pub fn method_kept_last(self, method: &str) -> String {
        self.pick(
            format!("The session that added {method} was signed out. {method} could not be removed because it is now the only way to sign in to this account: reset your password to regain control."),
            format!("添加 {method} 的会话已被登出。但 {method} 现在是该账户仅剩的登录方式，无法移除：请重置密码以夺回控制权。"),
            format!("新增 {method} 的工作階段已被登出。但 {method} 現在是該帳戶僅剩的登入方式，無法移除：請重設密碼以奪回控制權。"),
        )
    }

    pub fn unlink_request(
        self,
        method: &str,
        device: &str,
        ip: &str,
        time: &str,
        minutes: i64,
    ) -> String {
        self.pick(
            format!("Someone asked to remove {method} sign-in from your Cloud Home account: {device}, {ip}, {time}.\nNothing changes until you tap Approve. The request expires in {minutes} minutes."),
            format!("有人请求移除你 Cloud Home 账户的 {method} 登录方式：{device}，{ip}，{time}。\n点「批准」之前不会有任何变化。请求 {minutes} 分钟后失效。"),
            format!("有人請求移除你 Cloud Home 帳戶的 {method} 登入方式：{device}，{ip}，{time}。\n點「批准」之前不會有任何變化。請求 {minutes} 分鐘後失效。"),
        )
    }

    pub fn unlink_done(self, method: &str) -> String {
        self.pick(
            format!("Approved. {method} sign-in was removed."),
            format!("已批准，{method} 登录方式已移除。"),
            format!("已批准，{method} 登入方式已移除。"),
        )
    }

    pub fn unlink_failed(self, method: &str) -> String {
        self.pick(
            format!("{method} could not be removed: it is no longer linked, or it is the only way to sign in."),
            format!("无法移除 {method}：它已经不在了，或者它是仅剩的登录方式。"),
            format!("無法移除 {method}：它已經不在了，或者它是僅剩的登入方式。"),
        )
    }

    pub fn reset_offer_sent(self) -> String {
        self.pick(
            "A password reset link was sent to this chat.".into(),
            "密码重置链接已发到此聊天。".into(),
            "密碼重設連結已傳送到此聊天。".into(),
        )
    }

    pub fn already_paired(self) -> String {
        self.pick(
            "This chat is already paired.".into(),
            "此账号已经配对。".into(),
            "此帳號已經配對。".into(),
        )
    }

    pub fn help(self) -> String {
        self.pick(
            "Cloud Home admin bot\n/pending - list registration requests\n/users [pending|approved|rejected] - list accounts\n/status - drive and account summary\n/delete <account> - delete an account (asks to confirm)\n/restore <account> - restore a deleted account\n/reset <account> - create a one-time password reset link\n/unlink <account> [telegram|line] - disconnect the account's chat in that app (default: the app you are writing from)\n/purge <account> - empty an account's trash for good (asks to confirm)\n/confirm <code> - confirm the last delete or purge\n/cancel - cancel it\n/whoami - show who you are\n/help - this message".into(),
            "Cloud Home 管理员机器人\n/pending - 查看待处理的注册申请\n/users [pending|approved|rejected] - 列出账户\n/status - 硬盘与账户概况\n/delete <账户> - 删除账户（需确认）\n/restore <账户> - 还原已删除的账户\n/reset <账户> - 创建一次性密码重置链接\n/unlink <账户> [telegram|line] - 解除该账户在该应用里的聊天绑定（默认是你发指令的这个应用）\n/purge <账户> - 彻底清空该账户的回收站（需确认）\n/confirm <确认码> - 确认刚才的删除或清空\n/cancel - 取消\n/whoami - 查看你的身份\n/help - 显示本帮助".into(),
            "Cloud Home 管理員機器人\n/pending - 查看待處理的註冊申請\n/users [pending|approved|rejected] - 列出帳戶\n/status - 硬碟與帳戶概況\n/delete <帳戶> - 刪除帳戶（需確認）\n/restore <帳戶> - 還原已刪除的帳戶\n/reset <帳戶> - 建立一次性密碼重設連結\n/unlink <帳戶> [telegram|line] - 解除該帳戶在該應用程式裡的聊天綁定（預設是你發指令的這個應用程式）\n/purge <帳戶> - 徹底清空該帳戶的資源回收筒（需確認）\n/confirm <確認碼> - 確認剛才的刪除或清空\n/cancel - 取消\n/whoami - 查看你的身份\n/help - 顯示本說明".into(),
        )
    }

    pub fn usage(self, cmd: &str) -> String {
        self.pick(
            format!("Usage: /{cmd} <email or phone> [email|phone]"),
            format!("用法：/{cmd} <邮箱或手机号> [email|phone]"),
            format!("用法：/{cmd} <信箱或手機號> [email|phone]"),
        )
    }

    pub fn users_usage(self) -> String {
        self.pick(
            "Usage: /users [pending|approved|rejected]".into(),
            "用法：/users [pending|approved|rejected]".into(),
            "用法：/users [pending|approved|rejected]".into(),
        )
    }

    pub fn users_header(self, shown: usize, total: usize) -> String {
        self.pick(
            format!("{total} account(s) (showing {shown}):"),
            format!("共 {total} 个账户（显示 {shown} 个）："),
            format!("共 {total} 個帳戶（顯示 {shown} 個）："),
        )
    }

    pub fn no_users(self) -> String {
        self.pick(
            "No accounts match.".into(),
            "没有符合的账户。".into(),
            "沒有符合的帳戶。".into(),
        )
    }

    pub fn status_summary(
        self,
        version: &str,
        drive_ok: bool,
        active: usize,
        pending: usize,
        rejected: usize,
        deleted: usize,
    ) -> String {
        let drive = match (drive_ok, self.0) {
            (true, ChatLanguage::En) => "connected",
            (false, ChatLanguage::En) => "NOT available",
            (true, ChatLanguage::ZhHans) => "已连接",
            (false, ChatLanguage::ZhHans) => "不可用",
            (true, ChatLanguage::ZhHant) => "已連接",
            (false, ChatLanguage::ZhHant) => "不可用",
        };
        self.pick(
            format!("Cloud Home v{version}\nDrive: {drive}\nAccounts: {active} active, {pending} pending, {rejected} rejected, {deleted} deleted"),
            format!("Cloud Home v{version}\n硬盘：{drive}\n账户：{active} 个可用，{pending} 个待批准，{rejected} 个已拒绝，{deleted} 个已删除"),
            format!("Cloud Home v{version}\n硬碟：{drive}\n帳戶：{active} 個可用，{pending} 個待批准，{rejected} 個已拒絕，{deleted} 個已刪除"),
        )
    }

    /// `last` 为真表示这是该账户最后一个聊天绑定，「新设备需批准」随之关闭。
    pub fn chat_unlinked(self, name: &str, app: &str, last: bool) -> String {
        let (en, hans, hant) = if last {
            (
                " No chat is left, so \"Approve new devices\" is now off for that account.",
                "已没有其它聊天绑定，该账户的「新设备需批准」已关闭。",
                "已沒有其它聊天綁定，該帳戶的「新裝置需批准」已關閉。",
            )
        } else {
            ("", "", "")
        };
        self.pick(
            format!("Disconnected {app} for \"{name}\".{en}"),
            format!("已解除「{name}」在 {app} 的聊天绑定。{hans}"),
            format!("已解除「{name}」在 {app} 的聊天綁定。{hant}"),
        )
    }

    pub fn no_chat_to_unlink(self, name: &str) -> String {
        self.pick(
            format!("\"{name}\" has no chat connected. Nothing changed."),
            format!("「{name}」没有绑定聊天，没有做任何改动。"),
            format!("「{name}」沒有綁定聊天，沒有做任何變更。"),
        )
    }

    pub fn account_not_found(self) -> String {
        self.pick(
            "No such account.".into(),
            "找不到这个账户。".into(),
            "找不到這個帳戶。".into(),
        )
    }

    pub fn account_ambiguous(self) -> String {
        self.pick(
            "That identifier matches more than one account. Add \"email\" or \"phone\" after it."
                .into(),
            "该标识命中多个账户。请在后面加上 email 或 phone。".into(),
            "該標識命中多個帳戶。請在後面加上 email 或 phone。".into(),
        )
    }

    pub fn confirm_delete(self, name: &str, ident: &str, code: &str, minutes: u64) -> String {
        self.pick(
            format!("Delete account \"{name}\" ({ident})?\nIts files move to the trash and the account is disabled; /restore brings it back.\nTo proceed send /confirm {code} within {minutes} minutes, or /cancel."),
            format!("删除账户「{name}」（{ident}）？\n其文件会进入回收站，账户被停用；之后可用 /restore 还原。\n请在 {minutes} 分钟内发送 /confirm {code} 继续，或发送 /cancel 取消。"),
            format!("刪除帳戶「{name}」（{ident}）？\n其檔案會進入資源回收筒，帳戶被停用；之後可用 /restore 還原。\n請在 {minutes} 分鐘內傳送 /confirm {code} 繼續，或傳送 /cancel 取消。"),
        )
    }

    pub fn confirm_purge(self, name: &str, ident: &str, code: &str, minutes: u64) -> String {
        self.pick(
            format!("PURGE the trash of \"{name}\" ({ident})?\nThis permanently deletes every file in that account's trash from the drive. It is IRREVERSIBLE and cannot be undone.\nTo proceed send /confirm {code} within {minutes} minutes, or /cancel."),
            format!("彻底清空「{name}」（{ident}）的回收站？\n这会把该账户回收站里的所有文件从硬盘上永久删除，无法恢复。\n请在 {minutes} 分钟内发送 /confirm {code} 继续，或发送 /cancel 取消。"),
            format!("徹底清空「{name}」（{ident}）的資源回收筒？\n這會把該帳戶資源回收筒裡的所有檔案從硬碟上永久刪除，無法復原。\n請在 {minutes} 分鐘內傳送 /confirm {code} 繼續，或傳送 /cancel 取消。"),
        )
    }

    pub fn nothing_to_confirm(self) -> String {
        self.pick(
            "Nothing is waiting for confirmation.".into(),
            "没有等待确认的操作。".into(),
            "沒有等待確認的操作。".into(),
        )
    }

    pub fn confirmation_expired(self) -> String {
        self.pick(
            "That confirmation expired. Nothing was changed.".into(),
            "确认已过期，没有做任何改动。".into(),
            "確認已過期，沒有做任何變更。".into(),
        )
    }

    pub fn confirmation_wrong(self) -> String {
        self.pick(
            "Wrong code. The pending operation was cancelled and nothing was changed.".into(),
            "确认码不对。待确认的操作已取消，没有做任何改动。".into(),
            "確認碼不對。待確認的操作已取消，沒有做任何變更。".into(),
        )
    }

    pub fn cancelled(self) -> String {
        self.pick("Cancelled.".into(), "已取消。".into(), "已取消。".into())
    }

    pub fn account_deleted(self, name: &str, items: u64) -> String {
        self.pick(
            format!("Deleted \"{name}\" ({items} item(s) moved to the trash)."),
            format!("已删除「{name}」（{items} 个项目进入回收站）。"),
            format!("已刪除「{name}」（{items} 個項目進入資源回收筒）。"),
        )
    }

    pub fn account_restored(self, name: &str, items: u64) -> String {
        self.pick(
            format!("Restored \"{name}\" ({items} item(s) brought back)."),
            format!("已还原「{name}」（还原 {items} 个项目）。"),
            format!("已還原「{name}」（還原 {items} 個項目）。"),
        )
    }

    pub fn trash_purged(self, name: &str, items: u64, bytes: u64) -> String {
        let mb = bytes as f64 / 1_048_576.0;
        self.pick(
            format!("Purged the trash of \"{name}\": {items} item(s), {mb:.1} MB freed."),
            format!("已清空「{name}」的回收站：{items} 个项目，释放 {mb:.1} MB。"),
            format!("已清空「{name}」的資源回收筒：{items} 個項目，釋放 {mb:.1} MB。"),
        )
    }

    pub fn drive_unavailable(self) -> String {
        self.pick(
            "The drive is not available. Nothing was changed.".into(),
            "硬盘不可用，没有做任何改动。".into(),
            "硬碟不可用，沒有做任何變更。".into(),
        )
    }

    pub fn not_done(self) -> String {
        self.pick(
            "Not done: the account is not in a state where this applies (already deleted, not deleted, or not approved).".into(),
            "未执行：该账户当前状态不适用此操作（已删除、未删除或未通过审批）。".into(),
            "未執行：該帳戶目前狀態不適用此操作（已刪除、未刪除或未通過審批）。".into(),
        )
    }

    pub fn whoami(self, label: &str, provider: &str, id: &str) -> String {
        self.pick(
            format!("You are admin \"{label}\" ({provider}:{id})."),
            format!("你是管理员「{label}」（{provider}:{id}）。"),
            format!("你是管理員「{label}」（{provider}:{id}）。"),
        )
    }

    // ---- 告警（R-065） ----

    pub fn install_button(self) -> String {
        self.pick("Install now".into(), "立即安装".into(), "立即安裝".into())
    }

    pub fn update_available(self, version: &str) -> String {
        self.pick(
            format!("Update available: Cloud Home {version}. Tap the button to install it; the service restarts afterwards."),
            format!("有新版本：Cloud Home {version}。点击按钮即可安装，安装后服务会重启。"),
            format!("有新版本：Cloud Home {version}。點擊按鈕即可安裝，安裝後服務會重啟。"),
        )
    }

    pub fn update_started(self, version: &str) -> String {
        self.pick(
            format!("Installing {version}. The service will restart in a moment."),
            format!("正在安装 {version}，服务稍后会重启。"),
            format!("正在安裝 {version}，服務稍後會重啟。"),
        )
    }

    pub fn update_gone(self) -> String {
        self.pick(
            "That update is no longer the one on offer. Nothing was installed.".into(),
            "该更新已不是当前可装的版本，没有安装任何东西。".into(),
            "該更新已不是目前可裝的版本，沒有安裝任何東西。".into(),
        )
    }

    pub fn update_busy(self, transfers: usize) -> String {
        self.pick(
            format!(
                "Not installed: {transfers} upload/download(s) are in progress. Try again later."
            ),
            format!("未安装：有 {transfers} 个上传/下载正在进行，请稍后再试。"),
            format!("未安裝：有 {transfers} 個上傳/下載正在進行，請稍後再試。"),
        )
    }

    pub fn update_refused(self) -> String {
        self.pick(
            "Not installed: online updates are disabled or an update is already running.".into(),
            "未安装：在线更新未启用，或已有更新正在进行。".into(),
            "未安裝：線上更新未啟用，或已有更新正在進行。".into(),
        )
    }

    pub fn drive_unplugged(self) -> String {
        self.pick(
            "The data drive was unplugged. Writes are refused until it is back.".into(),
            "数据盘已被拔出，接回之前写入操作会被拒绝。".into(),
            "資料碟已被拔出，接回之前寫入操作會被拒絕。".into(),
        )
    }

    pub fn drive_plugged(self) -> String {
        self.pick(
            "The data drive is back.".into(),
            "数据盘已重新接上。".into(),
            "資料碟已重新接上。".into(),
        )
    }

    pub fn low_disk(self, free_percent: u64, free_gb: u64) -> String {
        self.pick(
            format!("Low disk space: {free_percent}% free ({free_gb} GB left) on the data drive."),
            format!("磁盘空间不足：数据盘仅剩 {free_percent}%（约 {free_gb} GB）。"),
            format!("磁碟空間不足：資料碟僅剩 {free_percent}%（約 {free_gb} GB）。"),
        )
    }

    pub fn admin_auth_failures(self, count: usize, minutes: u64, ip: &str) -> String {
        self.pick(
            format!("Security: {count} failed admin-endpoint sign-ins in {minutes} minutes (latest from {ip})."),
            format!("安全提醒：{minutes} 分钟内管理端点验证失败 {count} 次（最近一次来自 {ip}）。"),
            format!("安全提醒：{minutes} 分鐘內管理端點驗證失敗 {count} 次（最近一次來自 {ip}）。"),
        )
    }

    pub fn no_pending(self) -> String {
        self.pick(
            "No registration requests are waiting.".into(),
            "没有待处理的注册申请。".into(),
            "沒有待處理的註冊申請。".into(),
        )
    }

    pub fn pending_header(self, shown: usize, total: usize) -> String {
        self.pick(
            format!("{total} request(s) waiting (showing {shown}):"),
            format!("共 {total} 个待处理（显示 {shown} 个）："),
            format!("共 {total} 個待處理（顯示 {shown} 個）："),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_email_and_phone() {
        assert_eq!(mask_email("alice@gmail.com"), "a***@gmail.com");
        assert_eq!(mask_phone("+886912345123"), "+886******123");
        assert_eq!(mask_phone("+12345"), "+*****");
        assert_eq!(show_identifier("email", "bob@x.org", true), "b***@x.org");
        assert_eq!(show_identifier("email", "bob@x.org", false), "bob@x.org");
        assert!(!show_identifier("phone", "+886912345123", true).contains("91234"));
    }

    #[test]
    fn names_are_cleaned_before_leaving_the_device() {
        assert_eq!(clean_name("a\nb\u{7}c"), "abc");
        assert_eq!(clean_name(&"x".repeat(100)).chars().count(), 40);
    }

    #[test]
    fn decided_line_is_localized() {
        assert!(
            Texts(ChatLanguage::En)
                .decided(true, "Ann", "T")
                .starts_with("✅ Approved by Ann")
        );
        assert!(
            Texts(ChatLanguage::ZhHans)
                .decided(false, "Ann", "T")
                .contains("拒绝")
        );
        assert!(
            Texts(ChatLanguage::ZhHant)
                .decided(false, "Ann", "T")
                .contains("拒絕")
        );
    }

    #[test]
    fn answered_line_names_the_outcome() {
        let en = Texts(ChatLanguage::En);
        assert_eq!(
            en.answered_in("approved", "LINE", "14:05"),
            "Approved in LINE · 14:05"
        );
        assert_eq!(
            en.answered_in("declined", "Telegram", "14:05"),
            "Declined in Telegram · 14:05"
        );
        assert_eq!(
            en.answered_in("confirmed", "LINE", "t"),
            "Confirmed in LINE · t"
        );
        assert_eq!(en.answered_in("denied", "LINE", "t"), "Denied in LINE · t");
        assert_eq!(
            en.answered_in("removed", "LINE", "t"),
            "Removed in LINE · t"
        );
        assert_eq!(en.answered_in("stale", "LINE", "t"), "Answered in LINE · t");
        assert_eq!(
            Texts(ChatLanguage::ZhHans).answered_in("approved", "LINE", "t"),
            "已在 LINE 中批准 · t"
        );
        assert_eq!(
            Texts(ChatLanguage::ZhHant).answered_in("declined", "LINE", "t"),
            "已在 LINE 中拒絕 · t"
        );
    }

    #[test]
    fn admin_help_and_unlink_reply_mention_the_app() {
        for lang in [ChatLanguage::En, ChatLanguage::ZhHans, ChatLanguage::ZhHant] {
            let t = Texts(lang);
            assert!(t.help().contains("[telegram|line]"));
            let last = t.chat_unlinked("Ann", "LINE", true);
            let more = t.chat_unlinked("Ann", "LINE", false);
            assert!(last.contains("LINE") && more.contains("LINE"));
            assert!(last.len() > more.len(), "只有最后一个绑定才提到审批关闭");
        }
        assert!(
            Texts(ChatLanguage::En)
                .chat_unlinked("Ann", "LINE", true)
                .contains("is now off")
        );
        assert!(
            !Texts(ChatLanguage::En)
                .chat_unlinked("Ann", "LINE", false)
                .contains("Approve new devices")
        );
    }
}
