# API overview

The web app uses the same HTTP API you can call yourself. Base path: `/api/v1`. Interactive documentation (OpenAPI, generated from the code) is served by the box at `/docs`, and the schema at `/openapi.json`. The complete reference of every endpoint, field and rule is [`spec/backend.md`](https://github.com/cia1099/cloud_home/blob/main/spec/backend.md); the update system is described in [`spec/update.md`](https://github.com/cia1099/cloud_home/blob/main/spec/update.md) and the chat integration in [`spec/admin_chat.md`](https://github.com/cia1099/cloud_home/blob/main/spec/admin_chat.md).

## Conventions

- **Authentication.** After `POST /auth/login` the server sets an HttpOnly `auth_token` cookie (browsers) and also returns the token. Programs send `Authorization: Bearer <token>` instead. If both are present, the cookie wins.
- **Account check.** A request may carry `X-Account-Id: <user id>`. If it is not the id of the signed-in account, the box answers `409 ACCOUNT_CHANGED` and does nothing. The web app sends it so that a tab left open while another tab signed in as somebody else cannot write into that account.
- **Responses.** Success: `{ "data": ... }`. Errors: `{ "error": { "code": "SOME_CODE", "message": "..." } }`. Treat the `code` as the stable part and the message as human text.
- **Bodies.** JSON, except uploads, which are `multipart/form-data` and streamed to the drive. Downloads stream and support `Range` requests.
- **Live updates.** `GET /events/stream` is a server-sent events stream (cookie auth) with events such as usage, file changes, update status and shares.
- **Administration.** Endpoints under `/admin/` take the shared password in an `X-Admin-Password` header and only answer callers on the loopback or a private network. They answer 404 when no `ADMIN_PASSWORD` is set.

## Main groups

| Group | Endpoints (under `/api/v1`) |
|---|---|
| Accounts | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `GET /auth/providers` |
| Profile | `PATCH /me`, `POST /me/password`; an account with no password sets its first one with `POST /me/password/first` (needs a new Google sign-in, or the code that `POST /me/password/first/code` sends to the linked chat); email and phone changes under `/me/identifier/...` |
| Files | `GET /files` (list a folder, `?parent_id=`), `POST /files/upload` (multipart; optional `modified_at` in RFC 3339 keeps the original date; `taken_at`, `latitude`, `longitude` set an image's date and place; a camera date within 24 hours of `taken_at` is kept; a full drive answers `507 INSUFFICIENT_STORAGE` and stores nothing), `GET /files/{id}`, `GET /files/{id}/download`, `PATCH /files/{id}` (rename), `POST /files/{id}/move`, `DELETE /files/{id}` (to the Trash), `POST /folders` |
| Search | `GET /search?q=` |
| Trash | `GET /trash`, `POST /trash/{id}/restore`, `DELETE /trash/{id}`, `DELETE /trash` |
| Sharing | `POST /shares`, `GET /shares`, `PATCH /shares/{id}`, `DELETE /shares/{id}`, `GET /shares/received`, `GET /users/directory`, and the public pages `GET /public/shares/{token}` (no sign-in). The pictures inside a public folder link have small versions at `GET /public/shares/{token}/files/{file_id}/thumbnail?size=` with `64`, `128` or `256`. A shared folder is listed with `GET /public/shares/{token}/files` or `GET /shares/received/{id}/files` (`?parent_id=` for a subfolder), its files are under `…/files/{file_id}/…`, and downloading a folder gives one ZIP or, with `?format=tar.gz`, one tar.gz |
| Forgot password | `POST /auth/forgot`, `GET /auth/reset/{token}/check`, `POST /auth/reset` (no sign-in needed) |
| Chat link | `POST /me/chat/link`, `GET /me/chat`, `DELETE /me/chat` (connect your own Telegram chat) |
| Devices | `GET /me/sessions`, `DELETE /me/sessions/{id}`, `POST /me/sessions/sign-out-others`, `PUT /me/settings` (`approve_new_devices`); a new device waiting for approval polls `GET /auth/approval/{request_id}` (also `/resend`, `/cancel`), and after *Approve* in the chat submits the 4-digit code shown there to `POST /auth/approval/{request_id}/code`; `POST /me/sessions/seen` |
| Sign-in methods | `DELETE /me/identities/{provider}` (approved in the linked chat, or a recent sign-in / `POST /me/reauth` with the password or a new Google sign-in without a chat; the last method is never removed), `GET /me/identities/unlink-requests/{id}`; `DELETE /admin/users/{id}/chat` (admin) |
| Space | `GET /usage` (also `max_upload_bytes`, the largest file that can be uploaded), `GET /usage/breakdown` |
| Drive | `GET /drives`, `GET /health` (no sign-in; `needs_first_account` is `true` only while the box has no account) |
| This box's address | `GET /system/address` (signed-in approved member): `{hostname, port, lan_ips, mdns_name}`, the home-network addresses of the box only, never the public domain |
| Administration | `/admin/users` (list, approve, reject, delete, restore, `/{id}/reset-link`), `/admin/trash/purge`, `/admin/registration` (get, set the registration mode), `/admin/chat` (all with `X-Admin-Password`) |
| Software update | `GET /update`, `POST /update/check`, `POST /update/install` (signed-in approved member); `PUT /update/settings` and `force` on install also need `X-Admin-Password` |

## A first call

```sh
BASE=http://127.0.0.1:8080/api/v1
curl -s "$BASE/health"
curl -s -c cookies.txt -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"identifier":"you@example.com","password":"your password"}'
curl -s -b cookies.txt "$BASE/files"
```

Cloud Home is pre-release and the API may still change; a change that breaks callers is marked **Breaking** in the [changelog](https://github.com/cia1099/cloud_home/blob/main/CHANGELOG.md).
