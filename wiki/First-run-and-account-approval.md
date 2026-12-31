# First run and account approval

## The first account

A new box starts open: the **first account** is active as soon as it registers, and the box then switches itself to approval, so every later account waits for you. That first account is your administrator account in practice: register it yourself, right after the install, from a device at home. (If you set the registration mode to approval before any account exists, the first account is approved automatically only when the person registering is on the same machine or the home network.) The mode is kept in the box's database, not in `.env`; you change it with the New Accounts switch on the Administration page. If a later account stays pending and you cannot approve it behind a reverse proxy, see [Installation](Installation#troubleshooting). A member who opens the Administration page from outside is refused and is shown the box's home address with a QR code, to open at home.

1. Open the box's address in a browser. A box that has no account yet opens on **Create the first account** (from the version after 0.6.0; in 0.6.0 choose **Create account** on the sign-in page).
2. Enter a name (a display name, not unique, you can change it later), an email address or a phone number, and a password. You sign in with the email or phone, not with the name.
3. You are signed in. Upload something to try it.

An empty box with no stored mode is open, so whoever registers first becomes active at once, whether they are at home or remote, and the box then stores approval. Register the first account yourself before you make the box reachable from outside, or a stranger who finds the address first becomes the first account.

Email and phone are stored as **unverified**. There is no mail or SMS service yet, so verification codes are written to the log instead of being sent. Keep this in mind when you choose which address to give.

## Letting family members in

In approval mode (what the box switches to after the first account) every other account waits for your approval:

1. A family member opens the address and registers. They see "waiting for approval" and cannot sign in yet. (Signing in with the right password tells them the account is still waiting.)
2. You approve the request, in one of two ways:
   - **From the chat app**: the request arrives in Telegram with Approve and Deny buttons. See [Chat approvals with Telegram](Chat-approvals-with-Telegram). This is the easiest.
   - **From the command line**, with the administrator password (below).
3. The person can sign in. A denied person may apply again at any time; the same account goes back to waiting as a new request.

The other registration modes skip approval: `open` lets everyone who can reach the box in at once, `closed` stops new accounts. Change the mode with the New Accounts switch on the Administration page (it needs `ADMIN_PASSWORD` and a caller on the box or the home network); each change is logged and sent to your chat when one is connected. A mode set in an old `.env` as `REGISTRATION_MODE` is no longer read.

Requests nobody decides are rejected automatically after `PENDING_EXPIRE_DAYS` (14 by default), and at most `PENDING_MAX` (20) can wait at once.

## Approving with the administrator password

Set `ADMIN_PASSWORD` in `.env` and restart. The administrator endpoints then work from the box itself or your home network (they refuse other addresses even with the right password). Send the password in the `X-Admin-Password` header:

```sh
BASE=http://127.0.0.1:8080/api/v1
curl "$BASE/admin/users?status=pending" -H "X-Admin-Password: $ADMIN_PASSWORD"
curl -X POST "$BASE/admin/users/approve" -H "X-Admin-Password: $ADMIN_PASSWORD" \
  -H 'Content-Type: application/json' -d '{"identifier":"member@example.com"}'
```

`/admin/users/reject` takes the same body. The same password unlocks the **Administration** page of the web app, where you approve or reject requests, remove and restore members, empty a member's Trash for good, and see how much of the drive each member uses. Software updates are on the separate **System Update** page, open to every member (see [Updates and rollback](Updates-and-rollback)).

## Everyday admin tasks

- **Remove an account** (soft delete) and **restore** it: `POST /admin/users/delete` and `/admin/users/restore`, or `/delete` and `/restore` in the chat.
- **Empty someone's Trash for good**: `POST /admin/trash/purge`. This cannot be undone.
- Every person's files are separate. The administrator password gives power over accounts, not a way to browse people's files in the app.

The full list of administrator endpoints is in [API overview](API-overview).
