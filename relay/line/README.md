# Cloud Home LINE relay

A very small Cloudflare Worker (+ D1 database) that lets a Cloud Home box use **LINE** as its chat app (R-068, contract in `spec/admin_chat.md` section 18).

LINE only delivers events by calling a public HTTPS webhook, and the box opens no inbound port. This relay is that public endpoint:

```
LINE --POST /webhook--> relay (checks X-Line-Signature, stores the event) <--GET /updates (long poll)-- box
```

- It keeps only events the box has not yet acknowledged (message text, button data, follow/unfollow), and drops them once the box acknowledges them, or after 24 hours (hourly cron). No profiles, no sent messages.
- The **channel secret** and the **box key** live only in Worker secrets. The **channel access token** never touches the relay: the box keeps it and talks to LINE directly to send.
- Nothing about your account (account id, domain, database id) is in this repository; fill in your own as below.

## Deploy (once, by the owner, on your own Cloudflare account)

Needs [bun](https://bun.sh) and a free Cloudflare account. Run everything in `relay/line/`.

1. `bun install`, then `bunx wrangler login`.
2. Create the database: `bunx wrangler d1 create cloud-home-line-relay`. Copy the printed `database_id` into `wrangler.toml` (replace `<your-d1-database-id>`; do not commit your real id if this repo is public).
3. Create the table: `bunx wrangler d1 migrations apply cloud-home-line-relay --remote`.
4. Set the two secrets (you are prompted for the value; nothing is written to disk):
   - `bunx wrangler secret put LINE_CHANNEL_SECRET` - "Channel secret" from the LINE Developers console (Basic settings of your Messaging API channel).
   - `bunx wrangler secret put BOX_KEY` - a long random string, e.g. `openssl rand -base64 32`. Put the same value in the box's `.env` as `CHAT_LINE_RELAY_KEY`.
5. `bun run deploy`.
6. Give it your domain: in the Cloudflare dashboard open Workers & Pages, this Worker, Settings, Domains & Routes, add custom domain `line.<your-domain>` (or uncomment `routes` in `wrangler.toml`). The domain must be on your Cloudflare account. The box's `.env` gets `CHAT_LINE_RELAY_URL=https://line.<your-domain>`.
7. In the LINE Developers console, Messaging API tab: set the **Webhook URL** to `https://line.<your-domain>/webhook`, turn **Use webhook** on, and press **Verify** (it should report success).
8. Check the box key from your computer (should print `{"cursor":"0","events":[]}`; a wrong key prints a 401):

   ```sh
   curl -H 'Authorization: Bearer <your box key>' 'https://line.<your-domain>/updates?timeout=0'
   ```

## Cost

The free plans of Workers and D1 are enough for one home box: the box polls once per ~25 seconds (about 3,500 requests a day). No paid service is used.

## Long poll and CPU time

`GET /updates` holds the request open for up to `timeout` seconds (the box sends 25, the Worker caps it at 25) and checks D1 once a second. Waiting on a timer is wall-clock time, not CPU time, so it does not count against the Worker's CPU limit; each check is one small D1 query, so one held request makes about 27 queries, which stays under the free plan's per-request subrequest allowance as far as we know. **This was not measured against a live Cloudflare account**: if you see `exceeded` errors in the Worker's logs, make the box poll with a shorter timeout (lower the `timeout=25` the box sends; the relay needs no change).

## Develop

```sh
bun install
bun run test        # vitest in a local Workers runtime (Miniflare); no network or account
bun run typecheck
```

`fixtures/events.json` is shared with the Rust tests of the box (`src/chat/line/tests.rs`): each case holds a LINE webhook body, the event this relay must return for it, and the update the box must make of it. Change the event shape in one place only, and both test suites tell you what else to change.
