# Cloud Home — Account approval and admin chat integration

Status: Phases A (R-060/R-061), B (R-063, chat core) and C (R-064, admin operations) are **implemented**; D–E are design
only (see sections 10 and 11 for what B and C do exactly). Chat apps (Telegram, LINE) run **side by side**: section 20 is the multi-app model and the API shapes the UI implements. Tracked in `SPEC.md` as R-060 … R-068.
Code comments follow the repo convention (Chinese); this document is English so the owner can review it.

## 1. Why

Cloud Home is a *private* drive. Today anyone who can reach `POST /auth/register` gets an active account and a
token immediately. The owner wants every new account to be **approved by an administrator** before it can touch
the home drive, and wants to do that from a chat app on their phone instead of calling the private `/admin/*`
endpoints (shared password + local network only) by hand.

Goals
- No account can sign in until an admin approves it (fail closed, including when the chat app is down).
- The admin approves / rejects with one tap in a chat app, from anywhere.
- The device never opens an inbound port for this (it sits behind a home router).
- The chat provider is replaceable: Telegram first, others later.
- Later phases expose the existing private admin operations and system alerts in the same chat.

Non-goals
- Chat as a channel for applicants (they are not in the chat; they see a "waiting for approval" state in the web app). Approved members may link their own chat, but that gives no admin power (section 13).
- Roles/permissions: every paired admin is equally powerful, as the shared admin password is today.
- Webhook-based providers (LINE etc.) in the first version — they need a public HTTPS endpoint (see R-068).

## 2. Account approval model

States (new): `pending` → `approved` | `rejected`. Separate from the existing *soft-delete* (`deleted_at`).

Schema (additive migration; all existing rows become `approved`):
- `users.approval_status TEXT NOT NULL DEFAULT 'approved'` (`pending|approved|rejected`)
- `users.approval_decided_at TEXT`, `users.approval_decided_by TEXT` (`bootstrap` | `admin-endpoint` | `chat:<provider>:<sender-id>`), `users.approval_note TEXT`
- `users.registered_ip TEXT` (shown to the admin; personal data, never leaves the device except in the admin's chat)

**Fail-closed representation:** `pending` and `rejected` accounts have `is_active = 0`. Every existing check
(`find_for_login`, `AuthUser` extractor) already refuses `is_active = 0`, so a code path that forgets the new column
still denies access. *Approve* sets `is_active = 1`. Restore/soft-delete logic must never reactivate a
non-`approved` account (restore requires `deleted_at`, which pending accounts do not have — add a test).

Registration mode, stored in the database only (`app_settings`, set on the Administration page or with `PUT /admin/registration`; R-117). With no stored value a box with no accounts and no paired chat admin is `open`, and the first account stores `approval` in the same transaction; a box that already has accounts (or a paired chat admin) is `approval`. Each change is audited (`admin.registration_mode`, old and new) and sent to the paired admins as a plain chat message:
| mode | behaviour of `POST /auth/register` |
|---|---|
| `open` | as today: active account, token + cookie, `201` |
| `approval` | account created `pending`; **no token, no cookie**; `202 {"status":"pending_approval"}` |
| `closed` | `403 REGISTRATION_CLOSED` |

**Bootstrap rule (owner decision):** in `approval` mode (a fresh box is `open`, so its first account is simply active; the bootstrap applies when the stored mode is `approval` and the table is empty) the first account is auto-approved
(`approved_by = bootstrap`) so the owner can get in — but **only if** the `users` table is completely empty
(soft-deleted rows count) **and** the caller's IP is loopback/private (same test as `AdminGuard`). Decided inside one
transaction so two simultaneous first registrations cannot both win. Once a chat admin is paired the bootstrap no longer applies (the owner already has an approval channel; R-090). A remote first registrant is `pending`.

Login behaviour: wrong credentials → `401` exactly as today (no state leaks). **Correct** password on a
`pending` account → `403 ACCOUNT_PENDING`; on a `rejected` account → `403 ACCOUNT_REJECTED`.

Abuse limits (all configurable, sane defaults): `REGISTER_RATE_PER_IP_PER_HOUR=5`, `PENDING_MAX=20`
(beyond it `429 REGISTRATION_BUSY`); a rejected applicant may register again with no cooldown and no cap on attempts
(owner decision 2026-11-27: the same account returns to `pending` as a fresh request, never with a token), and pending accounts older than `PENDING_EXPIRE_DAYS=14`
are auto-rejected by a background task (audited).

## 3. Private admin endpoints (single source of truth)

Same guard as today (`AdminGuard`: feature switch → local network → `X-Admin-Password`). The chat bot calls the
**same service functions**, not HTTP, so authority and audit are identical.
- `GET /admin/users?status=pending|approved|rejected|all` (extends the existing list; includes `approval_status`, `registered_ip`)
- `POST /admin/users/approve` `{identifier, note?}` and `POST /admin/users/reject` `{identifier, reason?}` — idempotent; deciding an already-decided account returns `409` with who decided.
- `POST /admin/chat/pairing` `{app}` → `{app, code, expires_at, bot_username, friend_link, link}` (one-time pairing code **for that app**, see §5; the three extra fields are for the Administration page's pairing dialog, see §19)
- `GET /admin/chat` → `{members_total, apps:[{app, enabled, state, state_since, connected, bot_username, agent_name, last_checked_at, quota, members_connected, unreachable_members, admins:[{id, label, masked_name, paired_at, unreachable}]}]}`, one entry per app (exact shape in §20); `POST /admin/chat/check[?app=]` re-checks the credentials and the quota now and returns the same body; `DELETE /admin/chat/admins/{id}` unpairs (a pairing belongs to one app).

## 4. Chat integration architecture

Provider-neutral core in `src/chat/`:
- `trait ChatProvider`: `send(to, Message) -> MessageRef`, `edit(MessageRef, Message)`, `next_updates() -> Vec<Update>`.
  `Message` = localized text + optional buttons. `Update` = `Command{sender, chat, name, args}` | `ButtonPress{sender, chat, message, token}`.
  Senders are the provider's **immutable numeric id**, never a username.
- `TelegramProvider`: Bot API over HTTPS with **long polling** (outbound only; no webhook, no inbound port). Uses the
  existing `reqwest` dependency; no large bot framework unless justified.
- `FakeProvider` (in-memory) for tests — the whole flow must be testable with no network.
- `outbox` table: notifications are queued and delivered with exponential backoff; the chat being down loses nothing,
  and the pending list is always available through the admin endpoints.

Configuration: each chat app turns on when its own keys are set and all configured apps run at the same time (section 20):
`CHAT_TELEGRAM_BOT_TOKEN` (Telegram); `CHAT_LINE_CHANNEL_ACCESS_TOKEN` + `CHAT_LINE_RELAY_URL` + `CHAT_LINE_RELAY_KEY` (LINE, section 18; setting only some of the three is a startup error naming the missing ones);
`CHAT_LANGUAGE=en|zh-Hans|zh-Hant` (default `en`), `CHAT_MASK_IDENTIFIERS=true`. With no app configured nothing changes except that approval is done with the admin endpoints.

### Flow (Phase B)
1. A registration becomes `pending` → each paired admin gets a message: display name, **masked** identifier
   (`a***@gmail.com`, `+886 9** *** 123`), time, source IP, and buttons **Approve** / **Reject**.
2. Tap → `ButtonPress`. The server verifies: sender is a paired admin; the chat is a private chat with the bot; the
   button token exists, is unexpired (24 h), unused, and bound to (that user, that action); the account is still
   `pending`. Then it executes through the service layer, writes the audit event, and **edits the original message**
   ("✅ Approved by <label> at <time>", buttons removed). A second tap, or the other admin tapping later, gets
   "already decided by …".
3. Button payloads are **opaque random tokens** mapped server-side; they contain no user id, identifier or action.
4. Bursts are coalesced: more than 5 registrations in 10 minutes → one summary message pointing at `/pending`.
5. Once a day, if anything has been pending > 24 h, one reminder digest.
6. Commands: `/start`, `/help`, `/pair <code>`, `/pending`, `/whoami`.

### Pairing (how an admin becomes an admin)
The operator calls `POST /admin/chat/pairing` (password + local network) → 8-character one-time code, valid 10 min,
stored hashed, single use. The admin sends `/pair <code>` to the bot → their provider id is stored in
`admin_chat_identities`. No numeric ids to look up by hand, and no way in without the private endpoint. Everyone else
who writes to the bot is **silently ignored** (audited, rate-limited) — the bot never reveals it exists to strangers.

## 5. Security requirements

- Only paired admins can do anything; authority is checked on **every** update, not at connection time.
- The bot token lives only in env/`.env` or `~/.config/cloud_home/`; redacted in `Config`'s `Debug`; never logged,
  never in the repo, reports, or the public report site. Document token rotation.
- Passwords, tokens, file names and file contents are never sent to the chat. Identifiers are masked by default
  (the provider is a third party; document exactly what is sent in `spec/admin_chat.md` and README).
- Replay, forgery and double-spend: tokens single-use, expiring, bound to user+action; decisions are idempotent and
  transactional (two admins tapping at once → exactly one wins).
- Destructive operations (Phase C: delete account, purge trash) need an explicit confirmation step (a short code or
  typing the account name); `purge` is irreversible and says so.
- Outage never grants access; `pending` stays `pending` until an admin acts, however the system fails.
- Audit events (existing `crate::audit!` conventions): `user.register` (result `pending|bootstrap|open`),
  `user.approve`, `user.reject`, `user.expire`, `chat.pair`, `chat.unpair`, `chat.command` (authorized/unauthorized,
  with provider + sender id, never message bodies), `chat.delivery` (failure after retries).

## 6. Phases

| Phase | Scope | SPEC ids |
|---|---|---|
| A — approval without chat | states, registration modes, bootstrap, login errors, admin approve/reject/list, limits, expiry, UI pending states, tests, docs | R-060, R-061, R-062, R-066 |
| B — chat core | provider trait, Telegram long polling, pairing, notification + buttons, callbacks, outbox, reminders, fake provider, tests | R-063, R-066 |
| C — admin operations | `/users`, `/delete`, `/restore`, `/purge`, `/status` with confirmations | R-064 |
| D — alerts | update available (tap to install, uses R-020), drive unplugged/plugged, low disk, repeated admin-auth failures | R-065 |
| E — more providers | LINE etc. (needs a public webhook decision) | R-068 |

Phase A ships first and is useful on its own (approval via the private endpoints).

## 7. Compatibility

- **Breaking API change (owner-approved 2026-11-23):** in `approval` mode `POST /auth/register` returns `202` with no
  token. Update `spec/backend.md`, `README.md`, `.env.example`, the OpenAPI annotations, CHANGELOG (`Changed`, marked
  Breaking) and the web app (R-006/R-062).
- Existing users are migrated to `approved`; existing sessions keep working.
- Dev databases: the migration is additive (new numbered file), no rewrite of existing migrations.

## 8. Acceptance (testable)

1. Fresh DB, local caller: first registration is approved and can log in; the second is `pending`, gets `202` and no token/cookie.
2. A remote caller registering first on an empty DB is `pending` (bootstrap needs local/private IP).
3. `pending`/`rejected` with the correct password → `403 ACCOUNT_PENDING` / `ACCOUNT_REJECTED`; wrong password → `401`; the account cannot obtain or use any token.
4. Approve via the admin endpoint → login works; approve is idempotent; reject then approve is allowed and audited.
5. Restore of a soft-deleted account never reactivates a `pending`/`rejected` account.
6. `closed` mode → `403`; rate limit and `PENDING_MAX` → `429`; a rejected applicant can register again at once (back to `pending`, no token); expiry task auto-rejects.
7. With `FakeProvider`: registration notifies all paired admins with masked identifiers; a button press by a paired admin approves and edits the message; by an unpaired sender is ignored and audited; replayed, expired and wrong-bound tokens are refused; two simultaneous presses → one decision.
8. Pairing: a code works once, expires after 10 min, wrong codes are rate-limited; `DELETE /admin/chat/admins/{id}` immediately revokes.
9. Chat outage: registrations still succeed as `pending`, notifications are delivered later by the outbox, nothing is approved implicitly.
10. No secret or unmasked identifier appears in logs; `Config` `Debug` redacts the bot token.
11. Live check (manual, needs a real bot token): the owner receives the message on their phone and the Approve button works end to end.
12. Web app: register shows "waiting for approval", login shows the pending/rejected message — in English, 简体中文 and 繁體中文.

## 9. Open items for the owner
- Create a Telegram bot with @BotFather and provide its token (needed only for the live check, R-063 acceptance 11).
- Chat language for the bot's messages (default English).
- Single admin or several? The design supports several; the default is whoever pairs.
- Defaults for the abuse limits above (5 registrations/hour/IP, 20 pending, 14-day expiry).

## 10. Phase B as built (R-063)

Code: `src/chat/` (`provider`, `telegram`, `pairing`, `outbox`, `dispatch`, `text`), `src/handlers/admin_chat.rs`,
migration `…0009_add_admin_chat.sql`. Config keys (all in `.env.example`): `CHAT_TELEGRAM_BOT_TOKEN`,
`CHAT_LANGUAGE`, `CHAT_MASK_IDENTIFIERS` (the LINE keys are in section 18).
No new crate: Telegram uses the existing `reqwest` (plain JSON over HTTPS `getUpdates` long polling, 30 s).

### Exactly what is sent to the chat provider

Only to chats of paired admins, and only this:
- **New registration message:** the applicant's display name (control characters removed, max 40 chars), the email and/or
  phone **masked** (`a***@gmail.com`, `+886******123`; `CHAT_MASK_IDENTIFIERS=false` sends them in full), the request time
  (UTC) and the source IP, plus the two buttons. The button payloads are random 32-hex tokens that mean nothing without
  the device's database.
- **After a decision:** the same message with one line appended ("Approved by <admin label> at <time>"), buttons removed.
- Replies to `/start /help /pair /pending /whoami` (admin label, provider and sender id for `/whoami`), a burst summary
  and a daily reminder (counts only).
- Never sent: passwords, session tokens, file names or contents, the bot token, pairing codes (the code is only shown
  to the operator by `POST /admin/chat/pairing` and typed into the chat by the admin, so the provider does see that one
  `/pair <code>` message; it is single-use and expires in 10 minutes).
- The provider also learns the admin's own account id and message traffic with the bot (inherent to using it).

### Behaviour details

- **Authorization is checked on every update** against `admin_chat_identities` (provider + immutable sender id) and
  requires a private chat with the bot. Unpairing therefore takes effect immediately and also deletes the admin's
  unused button tokens and queued messages (cascade).
- **Strangers get silence**, including for a wrong `/pair` code. Every ignored update is audited as `chat.command`
  `unauthorized` (at most 3 per sender per minute, so a spammer cannot flood the log). A successful pairing is the only
  thing a stranger can trigger. Wrong pairing codes are limited to 5 per sender and 20 in total per 10 minutes
  (in memory, reset by a restart).
- **Button tokens:** 16 random bytes, only the SHA-256 is stored, bound to (admin, applicant, action), valid 24 h, consumed
  by one atomic `UPDATE ... RETURNING`. Wrong admin, expired, used or unknown all look the same to the sender
  ("no longer valid, send /pending"). A press on an account that is no longer `pending` is answered with
  "Already decided. Approved/Rejected by <who> at <time>" and executes nothing. The decision itself is
  `approval_service::decide` (conditional UPDATE), so two admins tapping at once yield exactly one decision.
- **Outbox:** every notification is stored first and delivered by a background loop (every 15 s, or immediately after a
  registration). A failed send is retried with exponential backoff (30 s, 60 s, ... capped at 1 h); after 8 attempts the
  message is marked `failed` and audited as `chat.delivery`. A queued notification whose account was decided in the
  meantime is dropped instead of sent. Registration and approval never wait for the chat.
- **Burst coalescing:** per admin, the 6th and later registrations within 10 minutes are not sent one by one; one summary
  message points at `/pending`.
- **Daily reminder:** when any request has been pending for more than 24 h, each admin gets at most one reminder per 24 h.
- **`/pending`** re-sends every pending request (max 10) with fresh buttons, so an expired message is never a dead end.
- **Edits:** the original message(s) of all admins are edited when the decision is made from the chat. A decision made via
  `/admin/users/approve|reject` or by expiry does not edit old messages (the buttons then answer "Already decided").
- **Connection state:** `GET /admin/chat` reports `connected = true` after the last `getUpdates` succeeded.

### Token rotation

If the bot token leaks or you want to change it: in @BotFather send `/revoke` for the bot, put the new token in
`CHAT_TELEGRAM_BOT_TOKEN` (`.env` or the environment) and restart. Paired admins stay paired (they are keyed by their Telegram id).
The token appears nowhere else: `Config`'s `Debug` prints `<redacted>`, the provider strips URLs from network errors
before they are logged, and audit events never carry message bodies.

### Known limits

Pairing-code and unauthorized-audit rate limits live in memory. The bot answers in one configured language
(`CHAT_LANGUAGE`), not per user. Only Telegram is implemented (R-068 covers webhook-based providers).

## 11. Phase C as built (R-064)

Code: `src/chat/admin_ops.rs` (commands + confirmation), `src/services/admin_service.rs` (shared with the `/admin/*`
endpoints), texts in `src/chat/text.rs`. No migration, no new endpoint, no new config, no new crate.

| Command | Effect |
|---|---|
| `/users [pending\|approved\|rejected]` | up to 20 accounts: `name \| masked identifier \| status` (`, deleted` when soft-deleted) |
| `/status` | version, drive available or not, counts of active / pending / rejected / deleted accounts |
| `/restore <email\|phone> [email\|phone]` | restores a soft-deleted account at once (reversible, so no confirmation) |
| `/delete <identifier> [provider]` | soft-deletes: stages a confirmation, nothing happens yet |
| `/purge <identifier> [provider]` | empties that account's trash physically: stages a confirmation that says **IRREVERSIBLE** |
| `/reset <identifier> [provider]` | creates a one-time password reset link (15 minutes) and replies with it **in the admin chat only** (R-092, section 14) |
| `/unlink <identifier> [provider] [telegram|line]` | disconnects that member's chat in that app (default: the app the command came from; same disconnect as the member's *Disconnect*; *Approve new devices* turns off only when no link is left, and the reply says which app was disconnected), audit-logged; the member is told at the next sign-in (R-103, section 16) |
| `/confirm <code>` / `/cancel` | execute / drop the staged operation |

- **Same code as the endpoints.** Targets are resolved with `user_service::find_any` (an identifier matching several
  accounts is refused; add `email` or `phone`), execution is `admin_service::{delete_account, restore_account,
  purge_trash}`, which the `/admin/users/delete|restore` and `/admin/trash/purge` handlers also call. Audit events
  (`admin.user.delete`, `admin.user.restore`, `admin.trash.purge`) carry `actor` = `admin-endpoint` or
  `chat:<provider>:<sender-id>`. Purge checks the drive first and does nothing when it is unplugged.
- **Confirmation.** One short code (6 chars, same unambiguous alphabet as pairing) per admin: it is bound to the admin
  who asked, the target account id and the action; single-use; valid 2 minutes; held in memory only (a restart
  discards it, which fails safe). A newer `/delete` or `/purge` replaces the older one. Wrong code: the staged
  operation is cancelled, nothing runs, `chat.command` is audited as `invalid_confirmation` (no second guess). Expired
  or missing: nothing runs and the admin is told. Another admin's `/confirm` cannot use it.
- **Authorization** is the same as for every command: checked on each update against `admin_chat_identities`, private
  chat only; strangers and group chats get silence (audited as `unauthorized`). Unpairing therefore also kills any
  staged confirmation in effect.
- **What is sent to the provider** (in addition to section 10): account display names (cleaned, max 40 chars), masked
  identifiers (unless `CHAT_MASK_IDENTIFIERS=false`), approval status, counts, item counts and freed megabytes. Never
  file names or contents, and the audit log never records command arguments or the confirmation code.
- **Isolation.** These are the same cross-account operator powers as `/admin/*` (a paired admin is as powerful as the
  shared admin password), but each operation names exactly one account id: delete/restore touch only that account's
  rows, purge goes through `trash_service::empty(owner_id)` which filters every query by owner.

## 12. Phase D as built (R-065)

Code: `src/chat/alerts.rs`, texts in `src/chat/text.rs`, hooks in `src/tasks/drive_monitor.rs` and
`AdminGuard` (`src/handlers/admin.rs`); the update alert is driven by the existing `UpdateAvailable` event. Migration
`…0011_add_chat_update_tokens.sql` (one new table). No new endpoint, no new crate.

| Alert | Trigger | Switch (default on) | Flood protection |
|---|---|---|---|
| Update available | the updater finds a new version | `CHAT_ALERT_UPDATE` | once per version (24 h) |
| Drive unplugged / plugged | the mount monitor sees the data drive leave / return | `CHAT_ALERT_DRIVE` | at most 6 per 10 minutes in total |
| Low disk space | every 5 min, free space of the data drive < `CHAT_ALERT_DISK_FREE_PERCENT` (default 10, range 1-99) | `CHAT_ALERT_DISK` | at most one per 6 hours while it stays low |
| Repeated admin-auth failures | 5 failed admin-endpoint authentications (any reason) within 10 minutes | `CHAT_ALERT_ADMIN_AUTH` | after one alert, silent for 30 minutes |

Switching a type off sends nothing of that type. All limits are in memory (a restart resets them).

- **Tap to install.** The update message carries an "Install now" button. Its payload is a random 32-hex token stored
  only as a hash in `chat_update_tokens`, bound to the admin it was issued to and to the version, single-use, valid
  24 hours (same as approval tokens). On a tap: the token is consumed atomically (another admin's, a used, or an
  expired token is "no longer valid"); the version must still be the one the updater offers; then the same
  `Updater::install_in_background(false, "chat")` as `POST /update/install` runs, so the same preconditions apply (updates
  enabled, none already running, and it refuses while uploads/downloads are in progress instead of forcing). The admin
  gets a reply for each outcome and `chat.update` / `install` is audited. Every approved member can already update through
  `POST /update/install` (R-111), so the button grants nothing new.
- **Delivery.** Alerts are sent directly, not through the outbox: they are time-sensitive and the database lives on the
  data drive, so queueing a "drive unplugged" alert would fail exactly when it matters. Recipients are the paired
  admins read from the database; if that read fails, the last list read successfully is used.
- **What is sent** (in addition to sections 10-11): version number, drive state, free percentage and whole gigabytes,
  failure count and the caller's IP. No account data, no file names, no secrets; the admin password is never logged or
  sent.
- **Isolation.** Alerts are device-level and touch no user data; the only new table holds admin-bound update tokens.

## 13. Member chat link as built (R-091)

Code: `src/chat/member_link.rs`, `src/handlers/me_chat.rs`, migration `…0018_add_member_chat_link.sql` (tables `member_chat_links`, `member_link_codes`; since R-068 the links live in `member_app_links`, migration `…0028`, section 20). No new crate or config; the bot username is fetched once with Telegram `getMe`.

Any signed-in member (not only admins) can connect their own private chat with the bot to their account. This is **not** an admin channel: authorization of admin commands still reads only `admin_chat_identities`, so a linked member gets silence for every command except a valid `/start <code>`.

| Endpoint (JWT) | Result |
|---|---|
| `POST /me/chat/link` `{app}` | `{app, bot_username, code, link, friend_link, expires_at}`; Telegram `link` = `https://t.me/<bot>?start=<code>` (the UI renders the QR). Issuing a new code voids the account's older unused one **for that app**. `409` `CHAT_NOT_CONFIGURED` (that app is off) / `CHAT_ALREADY_LINKED` (already linked in that app) / `CHAT_UNAVAILABLE` |
| `GET /me/chat` | `{apps:[{app, enabled, linked, chat_name, linked_at, unreachable, bot_username, agent_name, state, stage}], all_unreachable}`; `chat_name` is masked (first character + `***`); exact shape in §20 |
| `DELETE /me/chat/{app}` | `{ok:true}`; unlinks that app and voids its unused codes; the other apps are untouched; idempotent |

- **Code:** 8 characters, same alphabet as pairing, stored only as a SHA-256 hash, 10 minutes, consumed by one atomic `UPDATE ... RETURNING`.
- **Bot side:** `/start <code>` in a **private** chat only; the same message in a group is ignored silently (the code is not consumed). One chat per account **per app** (`(user_id, app)` primary key) and one account per chat in an app (`UNIQUE(app, sender_id)`); a refused link (chat already linked) rolls back and leaves the code usable. Wrong, expired, used or unknown codes get a short refusal. Failed attempts count against the same limits as admin pairing (5 per sender, 20 total per 10 minutes); beyond them the bot is silent.
- **Isolation:** the endpoints take no id parameter and use only the authenticated user id; every query is scoped by `user_id`. Tables cascade when the account row is deleted.
- **Sent to the provider:** only the short replies (linked / invalid code / chat already linked). The audit event `chat.link` (`code_issued|linked|removed|refused`) never records the code.

## 14. Forgot password as built (R-092)

Code: `src/chat/reset.rs`, `/auth/forgot|reset` in `src/handlers/auth.rs`, `POST /admin/users/{id}/reset-link` in `src/handlers/admin.rs`, the `/reset` command in `src/chat/admin_ops.rs`, migration `…0019_add_password_reset.sql` (table `password_reset_tokens`). No new crate. `AdminEnv` gained `public_base_url` (`PUBLIC_BASE_URL`), used to build `<base>/reset/<token>`.

**Self service.** `POST /auth/forgot {identifier}` always answers `200 {ok:true}`. The handler only checks the per-IP limit (10 per 15 minutes, `429 RATE_LIMITED`, the one visible difference because it depends on the visitor) and spawns a background task, so the response time does not depend on the account. The task: look up the account; ignore it unless it is active, approved and not deleted; per-account limit (3 per 15 minutes, silent); needs a password credential; needs a member chat link (R-091); then it issues a token and the bot sends the link to that private chat. Every outcome is an audit event `auth.reset` (`link_sent` or `ignored` with a `reason`: `unknown_account`, `not_active`, `account_rate_limited`, `no_password`, `no_chat`); the identifier is masked.

**Token.** 32 random bytes (64 hex characters), stored as SHA-256, 15 minutes (admin links too, since R-103), single use, consumed by one `UPDATE ... RETURNING` guarded by "account active". A new token voids the account's older unused one. `GET /auth/reset/{token}/check` reads without consuming. Expired, used, unknown and deactivated-account tokens all give `409 RESET_LINK_INVALID`.

**Setting the password.** `POST /auth/reset {token, new_password}` (at least 8 characters, as registration): cheap token check first, then Argon2, then in one transaction: consume the token, write the new hash to the account's `password` identity, delete the account's other unused tokens. Afterwards every server-side session of the account is ended (R-094, `session_service::end`), so every earlier login token is rejected on its next request and live event streams are cut; the old password stops working, there is **no auto sign-in**, and the chat gets "password changed, all devices signed out".

**Admin path.** `POST /admin/users/{id}/reset-link` (same `AdminGuard` as the other `/admin/*` endpoints) and `/reset <identifier> [provider]` from a paired admin chat call the same `issue_admin_reset`: refused with `ACCOUNT_NOT_ACTIVE` for pending, rejected or deleted accounts and `NO_PASSWORD` for accounts with only a third-party sign-in. The link appears only in that response (or in the admin chat); a member who linked a chat is told that an administrator created a link, without the link. The admin never chooses or sees a password. A linked member (not an admin) who sends `/reset` gets silence like any other command.

**Isolation.** No endpoint takes a user id from the caller except the admin one (guarded by `AdminGuard`); the public ones act only on the account the token was issued to, and every query is keyed by token hash or by that `user_id`.

## 15. Devices, sessions and new-device alerts as built (R-094)

Code: `src/services/session_service.rs` (sessions, devices, user-agent label), `src/chat/devices.rs` (alerts, approval, button answers), `src/handlers/sessions.rs`, `sign_in` in `src/handlers/auth.rs`, migration `…0020_add_sessions.sql` (tables `sessions`, `user_devices`, `session_chat_tokens`; column `users.approve_new_devices`; drops `users.tokens_valid_after`). No new crate. Defaults chosen as the design asked: approval timeout 5 minutes, applies to password and Google sign-ins alike.

**Sessions.** The JWT is `{sub, sid, exp}`; `AuthUser` checks the session on every request (active, not expired, account active), so a signed-out, revoked or expired session gets `401` on its next request. Ending a session (`session_service::end`) broadcasts `ChangeEvent::SessionEnded`, which closes that session's `/events/stream` at once; a 30-second recheck and a recheck after a lagged broadcast are the backstop. Password reset ends every session of the account.

**Devices.** Random 32-byte `device_token` in a long-lived HttpOnly cookie, stored as SHA-256 per user (`user_devices(user_id, token_hash)`); no fingerprinting. Known device: silent. New device (no cookie, cookie unknown to that user, or forgotten by "No, sign it out"): alert or approval. An account's first device (registration, first Google sign-in) is remembered without alert.

**Alert (default).** The sign-in goes through; the member's linked private chat gets "New sign-in to Cloud Home: <browser> on <OS>, <IP>, <time>. Was this you?" with **Yes** and **No, sign it out**. Yes acknowledges (clears `is_new`). No ends the session, forgets the device, edits the message to "signed out" and adds **Send reset link**, whose button sends the R-092 reset link to the same private chat (subject to the reset account limit). Alerts are sent from a background task, limited to 5 messages per account per 15 minutes (silent skip, audit `rate_limited`), and audit-logged as `session.alert`.

**Approval mode.** On by default once a chat is linked (R-106: linking turns it on; accounts already linked were turned on by a migration); the person can turn it off. `PUT /me/settings {approve_new_devices:true}` needs a linked chat (`409 CHAT_NOT_LINKED`); disconnecting the chat turns it off. With it on, a correct password from a new device returns `202 {status:"pending_approval", request_id, expires_at, chat_name, device_label, ip}` and the chat gets **Approve** / **Decline**. The sign-in page polls `GET /auth/approval/{request_id}`: `pending`, then `code_required` after **Approve** (the chat shows a 4-digit code; section 16 — the token comes only from `POST .../code`), `declined`, `expired` (5 minutes, or three wrong codes; set lazily on poll and the chat message is edited), or `cancelled` (`POST .../cancel`, which also voids the chat request). `POST .../resend` needs 30 seconds since the last message, allows 3 resends and counts toward the 5-per-15-minutes account limit (`429 RATE_LIMITED`); old buttons die when a new message is sent. If the message cannot be sent the pending session is removed and login answers `409 CHAT_UNAVAILABLE`. If the chat provider is switched off the account signs in like any new device (no lock-out). Entering the right code remembers the device, so the next sign-in from it is silent.

**Who may press.** Button tokens are random 16-byte values, stored hashed, single use, bound to the session. The update must come from a private chat whose sender id is the one linked to the session's account (`member_chat_links`); anyone else, or a used/expired token, gets "no longer valid" and nothing changes. These buttons never reach the admin handler and carry no admin power.

**Isolation.** `/me/sessions*` and `/me/settings` use only the authenticated user id (another account's session id is `404`); approval endpoints are keyed by the secret `request_id`.

## 16. Security follow-ups as built (R-103)

Code: `src/chat/devices.rs` (approval code), `src/chat/methods.rs` (method notices and unlink approval), `src/chat/member_link.rs` (`admin_disconnect_member`), `src/handlers/methods.rs`, `src/services/oauth_service.rs` (`unlink`, `method_count`), migration `…0021_add_security_followups.sql`. No new crate.

**Approval code.** After **Approve** the chat message becomes "Approved. Type this code on the new device ...: 1234" (4 digits, valid 5 minutes from the tap, never share). The new device must `POST /auth/approval/{request_id}/code {code}`; only then is the session activated, the device remembered and the token issued. The code is stored as a per-session salted SHA-256, wrong guesses are counted atomically before comparing, three wrong ends the request (`APPROVAL_CODE_LOCKED`; the chat message says so), and a correct code removes the code from the chat message. The poll shows `code_required` with `attempts_left` in between. **Resend** (`POST /auth/approval/{id}/resend`) re-sends the Approve/Decline prompt (30 s apart, at most 3) and is refused once approved. Applies to every sign-in method because they share `sign_in`.

**Admin unlink.** `/unlink <identifier> [provider]` from a paired admin chat, or `DELETE /admin/users/{id}/chat`, runs the member's own disconnect, sets `users.chat_unlinked_by_admin_at` (shown as `UserResponse.chat_unlinked_by_admin` until dismissed or the member links again) and audits `chat.link removed_by_admin`. A linked member who sends `/unlink` gets silence like any other admin command.

**Method added.** Linking a sign-in method needs no extra check, but the member's chat gets a notice with **Not me, remove it** (24 h): it unlinks that method, signs out the session that added it and forgets its device. If the method is the only one left it is kept (the message says so) and the session is still signed out.

**Unlinking a method.** `DELETE /me/identities/{provider}`: with a linked chat the chat must **Approve** (5 min, one open request per account); a chat that cannot be reached is an error, never a fallback. Without a chat the session must have signed in or re-authenticated (`POST /me/reauth` with the password or a linked Google ID token) within 10 minutes. The last sign-in method can never be removed.

## 17. Failure kinds: quiet, self-healing chat errors as built (R-119)

The `ChatProvider` trait reports **what kind** of failure happened (`ChatError.kind: ErrorKind`); the chat core reacts to the kind and never to a provider's own codes. Every provider maps its errors to these kinds (Telegram in `telegram::classify`; LINE, R-068, does the same in `line::classify`, and reuses the fake-provider scenarios in `src/chat/error_tests.rs` through the `FaultInjector` test trait). Error texts never contain tokens or secrets.

| Kind | Telegram | Behaviour |
|---|---|---|
| `CredentialsRejected` | HTTP 401, 404 (malformed token) | One `error` log. Chat state `credentials_rejected`. Normal polling stops; the provider's `check_credentials` (Telegram `getMe`) runs every 15 min. The outbox is paused and **no attempt is counted**. One log line when the check passes again; then polling and delivery resume at once. |
| `Temporary { retry_after }` | network error, timeout, 429 (`parameters.retry_after`), 5xx, unparsable reply, **anything unknown** | Poll loop backs off 5 s, 10 s, ... up to 5 min (never shorter than a provider `retry_after`, capped at 1 h); state `temporary_failure`. Logs: the first failure, at most one "still failing" line per 10 min, one "recovered" line. The outbox keeps its per-message backoff and attempt count (`MAX_ATTEMPTS`). |
| `RecipientUnreachable` | HTTP 403 (bot blocked, user deactivated, kicked), 400 "chat not found"; LINE: 403 on a push or profile call, 400 with an invalid `to` | The recipient's `unreachable_at` is set (admin identity or member app link) and one audit event `chat.recipient unreachable` is written. Nothing more is sent to them (direct sends fail fast, queued outbox rows stay queued without counting attempts). The link is **not** removed and Approve New Devices is **not** turned off, so approval stays fail-closed. The flag clears automatically when that person messages the bot again in a private chat (audit `chat.recipient reachable`). |

API (additive, per app since R-068: these fields sit on each entry of `apps`): `GET /admin/chat` adds `state` (`off` | `ok` | `credentials_rejected` | `temporary_failure`) and `state_since` (RFC3339 of when the current non-ok state began, else null), and each admin gets `unreachable`. `GET /me/chat` adds `unreachable` (false when not linked). `GET /admin/users` items list each link with its `unreachable`. The state lives in memory and is recomputed after a restart; the unreachable flag is stored (migration `..026`, `unreachable_at` on `admin_chat_identities` and the member links).

## 18. LINE provider and its relay (R-068)

LINE is one of the chat apps that run side by side (section 20); it is on when its three keys are set. The chat core is provider-neutral; `src/chat/line.rs` implements `ChatProvider` for LINE.

**Facts about LINE below (endpoints, error codes, message limits) were written from memory of the LINE Messaging API reference: the live docs could not be opened in the session that built this. They are confined to `line::classify`, `line::line_message` and the paths in `line.rs`, and must be confirmed against the live docs before the first live test.**

### Why a relay

LINE only delivers events by POSTing to a public HTTPS webhook, and the box opens no inbound port. A small relay (`relay/line/`, a Cloudflare Worker + D1 database deployed once by the owner on their own Cloudflare account) receives the webhook and keeps the events; the box **polls the relay outbound** with the same contract as the Telegram long poll. The channel secret lives only in the Worker's secret store; the channel access token lives only on the box. Nothing reaches the box.

```
LINE platform --webhook--> relay (verifies X-Line-Signature, stores) <--GET /updates (long poll)-- box
box --push (channel access token)--> https://api.line.me/v2/bot/message/push
```

### Relay contract (box calls the relay)

`GET {CHAT_LINE_RELAY_URL}/updates?after=<cursor>&timeout=25`

- **Auth:** `Authorization: Bearer <CHAT_LINE_RELAY_KEY>` (the box key; a long random secret set as a Worker secret and in the box's `.env`). A missing or wrong key is `401`. The box treats `401` / `403` as "credentials rejected" (R-119), same as a revoked bot token.
- **`after`:** the cursor the box last received (`0` the first time). Passing it back **is the acknowledgement**: the relay deletes every event with a cursor `<= after` and returns only newer ones. The box sends the next poll only after it handled the previous batch, so delivery is at-least-once; a crash re-delivers at most one batch (pairing codes and button tokens are single-use, so a replay is harmless).
- **`timeout`:** seconds to hold the request open while there is nothing to return (the box sends `25`; the relay caps it at 25). `timeout=0` answers at once and is used by the box as a cheap key check (it passes the current cursor, so it never loses events). On timeout the relay answers `200` with an empty `events` list.
- **Response `200`:**

```json
{
  "cursor": "42",
  "events": [
    {
      "id": "01H...",            // LINE webhookEventId (relay de-duplicates redeliveries on it)
      "type": "message",         // "message" | "postback" | "follow" | "unfollow"
      "received_at": 1766400000, // seconds, when the relay stored it
      "user_id": "Uxxxxxxxx",    // source.userId; the immutable sender id (never a display name)
      "chat_type": "user",       // "user" | "group" | "room"
      "chat_id": "Uxxxxxxxx",    // reply target: userId for "user", groupId / roomId otherwise
      "text": "/pair ABCD2345",  // only for type "message" with a text message
      "data": "..."              // only for type "postback" (postback.data = the opaque button token)
    }
  ]
}
```

`cursor` is the cursor of the last event in `events` (unchanged `after` when empty); it is opaque to the box (the relay uses an increasing integer). Other LINE event types and non-text messages are not stored.
- **Errors:** `401`/`403` bad key; `429` with `Retry-After`; `5xx` and network errors are temporary (box backs off, R-119).

### What the relay does on a webhook (`POST /webhook`, LINE calls it)

1. Read the **raw** body; compute `base64(HMAC-SHA256(channel secret, body))`; compare in constant time with the `X-Line-Signature` header. Mismatch: `401`, nothing stored. Missing header: `401`.
2. For each event of the four types above, normalize to the shape above and insert it (unique on `webhookEventId`, so a redelivery is dropped). LINE's verify request (empty `events`) just gets `200`.
3. Answer `200` at once (LINE retries on non-2xx and expects a fast answer). A held long poll notices the new event on its next check (the Worker looks in D1 about once a second while it waits, so delivery to the box is at most ~1 s late). A malformed signed body is `400`; a bad `after` / `timeout` on `/updates` (not a non-negative integer) is `400`.
4. A redelivery that arrives after the box already acknowledged the original is stored again (the relay remembers an event id only while the event is stored); LINE redelivers only shortly after a failed answer, and the box's pairing codes and button tokens are single-use, so the repeat is harmless.

### Retention

Events are deleted when the box acknowledges them (`after`). Unacknowledged events are dropped after **24 hours** (the button tokens and codes inside them expire by then anyway). The relay keeps nothing else: no profiles, no sent messages. Message text is kept only until acknowledged.

### Box to LINE (direct, with the channel access token)

All calls send `Authorization: Bearer <CHAT_LINE_CHANNEL_ACCESS_TOKEN>`:

| Use | Call |
|---|---|
| Send | `POST https://api.line.me/v2/bot/message/push` body `{"to": <userId or groupId>, "messages": [one message]}`; response `{"sentMessages":[{"id": ...}]}`, whose `id` becomes `MessageRef.id` |
| Check credentials and read the basic id | `GET /v2/bot/info` (`basicId` such as `@cloudhome`, `displayName`) |
| Display name for pairing | `GET /v2/bot/profile/{userId}` (`displayName`); only called when someone sends `/pair` or a link code; failure falls back to `LINE` |
| Account name and basic id | `GET /v2/bot/info` (`displayName`, `basicId`), once, cached |
| Monthly quota | `GET /v2/bot/message/quota` (`type` `limited` + `value`, or `none`) and `GET /v2/bot/message/quota/consumption` (`totalUsage`); hourly and on Check Now (section 19) |
| Quota (next slice) | `GET /v2/bot/message/quota` (`{type: "limited"\|"none", value}`) and `GET /v2/bot/message/quota/consumption` (`{totalUsage}`) |

Message objects: no buttons = `{"type":"text","text"}` (limit 5000 characters, truncated with `…`). With buttons = a **flex** bubble (`altText` limited to 400 characters; a body text box; one `button` per core button in the footer whose action is `{"type":"postback","label"(max 20 characters),"data": <token>}`). Template buttons are not used because their body is limited to 160 characters and the approval text is longer. The box sends one message per push (a push of N messages counts N against the monthly quota).

Errors, mapped in `line::classify` (the only place that knows LINE codes):

| LINE | Kind |
|---|---|
| `401` (channel access token invalid, expired or revoked) | `CredentialsRejected` |
| `403` on a push / profile call (recipient blocked the account or is not a friend) | `RecipientUnreachable` |
| `400` whose message names the `to` property | `RecipientUnreachable` |
| `429` (rate limit, or the monthly allowance is used up; `Retry-After` honoured), `5xx`, network, anything else | `Temporary` |

### How the core's provider-neutral calls degrade on LINE

- **`edit`**: LINE cannot edit a sent message. `edit` sends a follow-up message in the same chat (for a decision: the original text plus the "Approved by ..." line, no buttons). The original stays with its buttons; the tokens are single-use, so a second tap answers "already decided".
- **`ack_button`**: nothing to answer; a no-op.
- **Commands**: `/pair <code>`, `/pending` and the others are plain text starting with `/`. LINE has no `start` parameter, so a member sends the link code as an ordinary message; a text that is exactly one code (8 letters / digits, spaces, hyphens and case ignored) is treated as `/start <code>`. Any other chat text is ignored. Groups and rooms are never private, so nothing in them is acted on.
- **Member link**: `MemberLinks` carries `friend_link` = `https://line.me/R/ti/p/<@basic-id>` (add the account, the QR) and `link` = `https://line.me/R/oaMessage/<@basic-id>/?<code>` (opens a chat with the code prefilled). The basic id comes from `/v2/bot/info`, so there is no config key for it.
- **Cursor**: kept in memory; after a restart the box asks from `0` and the relay returns whatever is still unacknowledged.

### Configuration

| Key | Meaning |
|---|---|
| `CHAT_LINE_CHANNEL_ACCESS_TOKEN` | LINE channel access token (long-lived); secret, redacted in `Debug`, never logged |
| `CHAT_LINE_RELAY_URL` | base URL of the relay, e.g. `https://line-relay.<your-domain>` |
| `CHAT_LINE_RELAY_KEY` | box key for the relay; secret, redacted, never logged |

Setting some but not all of the three keys fails the startup with a message naming the missing ones; setting none leaves LINE off. Rotating the token or the key needs a restart (like Telegram).

## 19. What the pages show: status fields, quota, friend stage (R-068, slice 3)

Everything here is provider-neutral where it can be (Telegram returns the same fields with the values below) and was designed in `design/chat-apps-spec.md` sections 5, 6 and 11. The UI never calls LINE; the box reads and counts.

### `GET /admin/chat` (and `POST /admin/chat/check`, same body)

These fields sit on each entry of `apps` (section 20) next to `app`, `enabled`, `connected`, `state`, `state_since`, `admins`:

| Field | Meaning |
|---|---|
| `bot_username`, `agent_name` | The bot / Official Account (`cloudhome`, `Cloud Home`; no `@`). Read once from the provider (`getMe`, `GET /v2/bot/info`) after the first successful poll and cached; `null` until then and when chat is off. The status endpoints only read the cache and never call the provider. |
| `last_checked_at` | RFC3339 of the last time the box talked to the provider (a poll or a credential check, success or failure); `null` before the first. "Last checked 14:05". |
| `members_connected`, `members_total` | Accounts with a chat link / usable accounts (approved, active, not deleted). A link of an account that is no longer usable is not counted. |
| `unreachable_members` | Account names (the same names the account list shows) whose linked chat is flagged unreachable (R-119). |
| `quota` | LINE only, `null` for Telegram and when chat is off; see below. |
| `admins[].masked_name` | The administrator's label masked like a member's (first character + `***`). |

`POST /admin/chat/check` (password + local network, like the other `/admin/chat` calls; `409` when the named app, or every app, is off) runs the credential check (the same one the 15-minute re-check uses, so a fixed token recovers at once) and re-reads the quota, then returns the status. It is the "Check Now" button.

### Monthly quota (LINE)

The free plan allows 200 messages a month; every message the box starts (a push) counts, including the follow-up that replaces an edit. The box reads `GET /v2/bot/message/quota` (`{"type":"limited","value":200}` or `{"type":"none"}`) and `GET /v2/bot/message/quota/consumption` (`{"totalUsage":N}`) on start, then hourly, and on **Check Now**; between reads it counts its own successful pushes, and the next read corrects the number. LINE counts months in Japan time (UTC+9), so the month rolls over there. A reading older than 3 hours is shown as `unavailable` and nothing is paused because of it.

```json
"quota": {
  "state": "known",            // "known" | "unavailable" | "unlimited"
  "limit": 200,                // null when unlimited / unavailable
  "used": 164,                 // null when unavailable
  "remaining": 36,             // known only
  "warn_at": 160,              // known only: the heads-up line
  "reserve_at": 180,           // known only: the reserve line (the tick on the meter)
  "resets_at": "2027-01-01",   // first of next month, Japan time, always present
  "updated_at": "2026-12-22T05:05:00+00:00"  // last successful read; null if never
}
```

The page derives its chip from these numbers: `unlimited` is "No monthly limit"; `known` is "Enough left" under `warn_at`, "Running low" from `warn_at`, "Used up" at `limit`; `unavailable` is "Unknown".

**Reserve rule** (design default; the thresholds are the two constants `WARN_PERCENT = 80` and `RESERVE_PERCENT = 90` in `src/chat/quota.rs`, so an owner answer to Q-R068-designer-1 / 2 is a one-line change; they are percentages of the limit, rounded up):

- at `warn_at` (160): once per calendar month each paired administrator gets one chat message ("Cloud Home has used 160 of 200 LINE messages this month. At 180, ..."), queued through the normal outbox. The "already sent this month" marker is `app_settings.chat_quota_notice_month` (survives a restart) and is only set when at least one administrator is paired;
- at `reserve_at` (180): the daily pending-registration reminder and the new-sign-in alert pause (a queued reminder is dropped, the alert is not sent; the sign-in itself is not affected; one `chat.quota paused` audit event per skipped message). Everything else keeps going: approval requests (registration and new-device), reset links, command replies, the quota heads-up, system alerts;
- at `limit` (200): LINE itself refuses (429), which the box treats as a temporary failure and retries with backoff; nothing special happens on the box.

### Pairing from the Administration page

`POST /admin/chat/pairing` and `DELETE /admin/chat/admins/{id}` already work from the unlocked Administration page: it sends `X-Admin-Password` from the local network like every other admin call. The pairing response gained `bot_username`, `friend_link` (LINE: `https://line.me/R/ti/p/@<id>`, the QR; Telegram `null`) and `link` (LINE: `https://line.me/R/oaMessage/@<id>/?%2Fpair%20<CODE>`, the phone button; Telegram `null`, the person types `/pair <CODE>`); all three are `null` when the provider cannot be reached for the profile (the code is still issued). There is **no push event** for "paired": the SSE stream belongs to signed-in members and the administrator list must not be broadcast to them, so the dialog polls `GET /admin/chat` while it is open and closes when `admins` grows (the new entry has `label`, `masked_name`, `paired_at`).

### `GET /me/chat` additions (on each entry of `apps`, section 20)

| Field | Meaning |
|---|---|
| `bot_username`, `agent_name` | As above (cached; `null` until first read). |
| `state` | The chat service's health: `off` (not configured), `ok`, `credentials_rejected` (the page shows "Chat is paused"), `temporary_failure`. Independent of `unreachable`, which is this member's own flag. |
| `stage` | Only while the account holds an unused, unexpired link code, else `null`: `awaiting_friend` (LINE: the account was not yet added), `awaiting_code` (LINE: the box saw a friend-add; Telegram: always this value, there is no friend step), `chat_in_use` (the code was sent from a chat that is already linked to another account; the code stays valid, so the person sends it from another account). |

**Friend stage.** LINE's `follow` event carries the new friend's id but nothing that says which Cloud Home account asked, so the box records it on the single waiting link code (`member_link_codes.friend_at`, migration `..027`) and, if two or more codes are waiting, on none. It is a hint for the page ("Friend added"), never a security input; binding still needs the code. `chat_in_use` is `member_link_codes.refused_at`. A new code for that app (`POST /me/chat/link`) starts again at `awaiting_friend`.

**Unfollow.** A `follow`/`unfollow` event from a one-to-one chat becomes `Update::Friend { following }`. `unfollow` (unfriended or blocked) is "recipient unreachable" for the linked member or administrator (R-119: the link stays, Approve New Devices stays on, nothing more is sent to them); `follow`, or any message from them, clears it. Events from groups and rooms are ignored.

### Not built (needs a product decision)

The "people who still need to connect {app}" list. The refused-link "Chat in use" state is `stage = chat_in_use` (there is no separate HTTP error: the refusal happens in the chat, not in an API call).

## 20. Every configured chat app runs at once (R-068 multi-app core)

Replaces the earlier "one chat app per box" model. Code: `src/chat/` (`mod.rs` holds one `Runtime` per enabled app), migration `…0028_multi_app_chat.sql`. Apps are `telegram` and `line` (`ChatApp`; the JSON and database name is the lowercase word).

### Turning apps on and off

An app is **enabled** when its keys are set (Telegram `CHAT_TELEGRAM_BOT_TOKEN`; LINE `CHAT_LINE_CHANNEL_ACCESS_TOKEN` + `CHAT_LINE_RELAY_URL` + `CHAT_LINE_RELAY_KEY`). The earlier single-choice provider key and the shared bot-token key no longer exist and are not read (see the Breaking note in `CHANGELOG.md`). All enabled apps run at once. Removing an app's keys turns it off: its admin pairings and member links **stay in the database**, nothing is sent to them and nothing is received from that app, and the status endpoints report the app with `enabled: false` and `state: "off"` (the links and pairings are still listed so the page can say "kept").

Each enabled app has its own polling loop, health state (`ok` / `credentials_rejected` / `temporary_failure`, with the R-119 backoff), bot profile cache and (LINE) quota. An app that has rejected credentials or is backing off never pauses another app's polling or its share of the delivery queue.

### Data

- `member_app_links(user_id, app, sender_id, chat_id, label, linked_at, unreachable_at)`: primary key `(user_id, app)` (one link per account per app), `UNIQUE(app, sender_id)` (one account per chat per app). The migration copies the rows of the old `member_chat_links` (with their app, so existing Telegram links are unchanged) and drops the old table.
- `admin_chat_identities` already is one row per `(provider, sender_id)`; an administrator pairs once per app.
- `chat_pairing_codes.app` and `member_link_codes.app`: a code is issued for one app and only works in that app (a code typed in Telegram links or pairs Telegram, never LINE). Unused codes are cleared by the migration (they live 10 minutes).
- `session_chat_messages(session_id, app, chat, msg)` and `method_change_messages(change_id, app, chat, msg)` hold the sent copy of every fanned-out button message (they replace the single `alert_chat` / `alert_msg` columns, which the migration drops after copying them).

### Fan-out

- **To a member:** new-device alerts, Approve / Decline requests (with the 4-digit code), login-method notices and unlink requests, password-reset links (and the "an administrator created a link" notice), the reset confirmation: sent to **every chat the account has linked on an enabled app and that is not marked unreachable**. A chat that fails does not stop the others.
- **To an administrator:** registration requests, bursts and daily reminders, registration-mode notices, system alerts, the LINE quota heads-up: sent to **every paired administrator on every enabled app**. The delivery queue skips an app that is off or has rejected credentials and a recipient who is unreachable, and a temporary failure in one app only postpones that app's rows.
- **Approve New Devices** stays on while the account has any link (also a link on an app that is off or unreachable): approval is fail-closed. If the account has links but none of them is on an enabled app, a new device is let in like when there is no chat (as with no app configured). If it has links on enabled apps but the approval request reaches none of them (all unreachable), the sign-in fails with `409 CHAT_UNAVAILABLE`. Unlinking the **last** link turns Approve New Devices off; unlinking one of several leaves it alone. `GET /me/chat` `all_unreachable` is true when the account is linked on at least one enabled app and every such link is unreachable (the R-119 notice).
- **LINE quota:** every successful LINE send of a fan-out is one push on the LINE counter (including the follow-up that replaces an edit); Telegram sends are not counted. Pausing reminders and new-sign-in alerts at the reserve line is **per app**: LINE's pause does not stop Telegram messages.

### First answer wins

A fanned-out request has one set of single-use button tokens shared by all copies. Whoever presses first (in any chat of that account) consumes the tokens atomically; the other buttons are marked used. The box then **edits every copy** to the outcome plus a line `<Outcome> in <App> · <time> UTC` (Approved, Declined, Confirmed, Denied or Removed; a neutral "Answered" when the request had no clear outcome, e.g. expired) (the 4-digit approval code is shown in every copy, they all belong to the same person), with no buttons. Telegram copies are edited in place. **LINE cannot edit a delivered message**, so its copy gets one short follow-up message with the same text (counted as a LINE push and allowed to use the quota reserve). A late tap on an old button answers "This button is no longer valid" (as a normal LINE push, which counts: the free reply-token answer needs the webhook reply token, which the relay does not carry yet, so it is not built; see the report). Registration requests to administrators work the same way through the existing decision rule: the first decision edits all admin copies, a later tap answers "Already decided" and changes nothing.

### Commands

`/pair <code>` pairs in the app where it is typed and only with a code issued for that app. `/start <code>` and (LINE) a bare code link in that app. `/unlink <account> [email|phone] [telegram|line]` removes the account's link in the named app, default the app the command was typed in. Replies always go to the app the command came from. `whoami` shows the app.

### API (Breaking; the UI ships with the box)

All paths keep their place under `/admin/chat*`, `/me/chat*`, `/admin/users*`. `app` is `"telegram"` or `"line"`; a wrong app name in a path is `400`.

`GET /admin/chat` (and `POST /admin/chat/check[?app=telegram|line]`, which re-checks the credentials and the LINE quota of that app or of every enabled app and returns the same body; `409` when the named app, or every app, is off):

```json
{
  "members_total": 5,
  "apps": [
    {
      "app": "telegram",
      "enabled": true,
      "state": "ok",                 // "off" | "ok" | "credentials_rejected" | "temporary_failure"
      "state_since": null,           // RFC3339 when a non-ok state began
      "connected": true,
      "bot_username": "cloudhome_bot",
      "agent_name": "Cloud Home",
      "last_checked_at": "2026-12-22T05:05:00+00:00",
      "quota": null,                 // LINE only (shape in section 19)
      "members_connected": 3,        // links in this app (usable accounts)
      "unreachable_members": ["Bob"],
      "admins": [{"id": "…", "label": "Ann", "masked_name": "A***", "paired_at": "…", "unreachable": false}]
    },
    {"app": "line", "enabled": false, "state": "off", "state_since": null, "connected": false,
     "bot_username": null, "agent_name": null, "last_checked_at": null, "quota": null,
     "members_connected": 1, "unreachable_members": [], "admins": []}
  ]
}
```

The array always has both apps in the order `telegram`, `line`. For an app that is off, `members_connected` and `admins` still count what is kept in the database (the page says "links kept").

`POST /admin/chat/pairing` body `{"app": "telegram"|"line"}` → `{app, code, expires_at, bot_username, friend_link, link}` (§19); `409` when that app is off. `DELETE /admin/chat/admins/{id}` → `{id, app, label}` (a pairing id belongs to exactly one app).

`GET /me/chat`:

```json
{
  "all_unreachable": false,
  "apps": [
    {"app": "telegram", "enabled": true, "linked": true, "chat_name": "M***", "linked_at": "…",
     "unreachable": false, "bot_username": "cloudhome_bot", "agent_name": "Cloud Home",
     "state": "ok", "stage": null},
    {"app": "line", "enabled": false, "linked": true, "chat_name": "M***", "linked_at": "…",
     "unreachable": false, "bot_username": null, "agent_name": null, "state": "off", "stage": null}
  ]
}
```

`enabled: false` with `linked: true` is the "link kept, app is off" row; an app with `enabled: false` and `linked: false` carries nothing the page needs to show. `state` is that app's health; `stage` (§19) is per app.

`POST /me/chat/link` body `{"app"}` → `{app, bot_username, code, link, friend_link, expires_at}`; `409 CHAT_NOT_CONFIGURED` when that app is off, `CHAT_ALREADY_LINKED` when the account already has a link in that app. `DELETE /me/chat/{app}` → `{ok: true}` (idempotent; only that app). `POST /me/chat/unlinked-notice/dismiss` is unchanged.

`DELETE /admin/users/{id}/chat/{app}` → `{user_id, app, was_linked}` (idempotent; sets the member's "an administrator removed your chat" notice when a link was removed). `GET /admin/users` items replace `chat_linked` / `chat_unreachable` with `chat_links: [{"app", "unreachable"}]` (one entry per link, including links on apps that are off).

Account isolation: every member query is scoped by the authenticated `user_id` (no id parameter on `/me/chat*`); admin endpoints stay behind `AdminGuard`; a button token is only consumed when the presser is one of the account's own linked chats in the app the press came from.
