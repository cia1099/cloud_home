import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import worker, { type Env } from "../src/index";
import fixture from "../fixtures/events.json";

const e = env as unknown as Env;
const SECRET = "test-channel-secret";
const KEY = "test-box-key";

async function sign(body: string, secret = SECRET): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  return btoa(String.fromCharCode(...mac));
}

async function post(body: string, signature?: string | null): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const sig = signature === undefined ? await sign(body) : signature;
  if (sig !== null) headers["x-line-signature"] = sig;
  return worker.fetch(new Request("https://relay/webhook", { method: "POST", headers, body }), e);
}

function poll(query: string, key: string | null = KEY): Promise<Response> {
  const headers: Record<string, string> = {};
  if (key !== null) headers.authorization = `Bearer ${key}`;
  return worker.fetch(new Request(`https://relay/updates?${query}`, { headers }), e);
}

interface Batch {
  cursor: string;
  events: Record<string, unknown>[];
}

const count = async () =>
  (await e.DB.prepare("SELECT COUNT(*) AS n FROM events").first<{ n: number }>())!.n;

const textEvent = (id: string, text = "hi") =>
  JSON.stringify({
    destination: "Ubot",
    events: [
      {
        type: "message",
        webhookEventId: id,
        source: { type: "user", userId: "U1" },
        message: { type: "text", id: "1", text },
      },
    ],
  });

beforeEach(async () => {
  await e.DB.exec("DELETE FROM events");
});

describe("webhook signature", () => {
  it("accepts a valid signature and stores the event", async () => {
    const res = await post(textEvent("E1"));
    expect(res.status).toBe(200);
    expect(await count()).toBe(1);
  });

  it("rejects a wrong signature and stores nothing", async () => {
    const body = textEvent("E1");
    const res = await post(body, await sign(body, "another-secret"));
    expect(res.status).toBe(401);
    expect(await count()).toBe(0);
  });

  it("rejects a signature of a different body", async () => {
    const res = await post(textEvent("E1"), await sign(textEvent("E2")));
    expect(res.status).toBe(401);
    expect(await count()).toBe(0);
  });

  it("rejects a missing header", async () => {
    const res = await post(textEvent("E1"), null);
    expect(res.status).toBe(401);
    expect(await count()).toBe(0);
  });

  it("rejects a header that is not base64", async () => {
    const res = await post(textEvent("E1"), "!!not base64!!");
    expect(res.status).toBe(401);
  });

  it("answers 200 to LINE's verify request (no events)", async () => {
    const res = await post(JSON.stringify({ destination: "Ubot", events: [] }));
    expect(res.status).toBe(200);
    expect(await count()).toBe(0);
  });

  it("rejects a signed body that is not JSON", async () => {
    expect((await post("not json")).status).toBe(400);
  });
});

describe("normalisation (shared fixture with the box tests)", () => {
  for (const c of fixture.cases) {
    it(c.name, async () => {
      expect((await post(JSON.stringify(c.webhook))).status).toBe(200);
      const batch = (await (await poll("after=0&timeout=0")).json()) as Batch;
      // received_at 由中继盖章，其余字段必须与夹具逐字段相同。
      const got = batch.events.map(({ received_at, ...rest }) => {
        expect(typeof received_at).toBe("number");
        return rest;
      });
      expect(got).toEqual(c.expected.map((x) => x.event));
    });
  }
});

describe("dedup", () => {
  it("drops a redelivered event with the same webhookEventId", async () => {
    await post(textEvent("E1"));
    await post(textEvent("E1"));
    await post(textEvent("E1", "changed"));
    expect(await count()).toBe(1);
    const batch = (await (await poll("after=0&timeout=0")).json()) as Batch;
    expect(batch.events).toHaveLength(1);
    expect(batch.events[0].text).toBe("hi");
  });

  it("keeps two events of one request that differ", async () => {
    const body = JSON.stringify({
      events: [
        { type: "follow", webhookEventId: "A", source: { type: "user", userId: "U1" } },
        { type: "follow", webhookEventId: "B", source: { type: "user", userId: "U2" } },
      ],
    });
    await post(body);
    expect(await count()).toBe(2);
  });
});

describe("GET /updates", () => {
  it("401 without a key and with a wrong key", async () => {
    expect((await poll("timeout=0", null)).status).toBe(401);
    expect((await poll("timeout=0", "wrong")).status).toBe(401);
  });

  it("401 even for the other endpoint's credentials (the channel secret is not a box key)", async () => {
    expect((await poll("timeout=0", SECRET)).status).toBe(401);
  });

  it("timeout=0 answers at once, empty, echoing the cursor", async () => {
    const t = Date.now();
    const res = await poll("after=7&timeout=0");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ cursor: "7", events: [] });
    expect(Date.now() - t).toBeLessThan(900);
  });

  it("400 on malformed parameters", async () => {
    expect((await poll("after=abc")).status).toBe(400);
    expect((await poll("timeout=-1")).status).toBe(400);
  });

  it("returns events in order with an increasing cursor", async () => {
    await post(textEvent("E1", "one"));
    await post(textEvent("E2", "two"));
    const batch = (await (await poll("after=0&timeout=0")).json()) as Batch;
    expect(batch.events.map((x) => x.text)).toEqual(["one", "two"]);
    expect(Number(batch.cursor)).toBeGreaterThan(0);
  });

  it("the cursor passed back acknowledges: events up to it are deleted", async () => {
    await post(textEvent("E1", "one"));
    await post(textEvent("E2", "two"));
    const first = (await (await poll("after=0&timeout=0")).json()) as Batch;
    const firstCursor = Number(first.cursor);
    expect(await count()).toBe(2);

    // 只确认到第一条之前的游标：第二条仍在。
    const row = await e.DB.prepare("SELECT MIN(cursor) AS c FROM events").first<{ c: number }>();
    const partial = (await (await poll(`after=${row!.c}&timeout=0`)).json()) as Batch;
    expect(partial.events.map((x) => x.text)).toEqual(["two"]);
    expect(await count()).toBe(1);

    const done = (await (await poll(`after=${firstCursor}&timeout=0`)).json()) as Batch;
    expect(done).toEqual({ cursor: String(firstCursor), events: [] });
    expect(await count()).toBe(0);
  });

  it("unacknowledged events are returned again (at-least-once)", async () => {
    await post(textEvent("E1"));
    const a = (await (await poll("after=0&timeout=0")).json()) as Batch;
    const b = (await (await poll("after=0&timeout=0")).json()) as Batch;
    expect(b).toEqual(a);
  });

  it("long poll returns early when an event arrives", async () => {
    const t = Date.now();
    const pending = poll("after=0&timeout=20");
    setTimeout(() => void post(textEvent("E1", "late")), 300);
    const batch = (await (await pending).json()) as Batch;
    expect(batch.events.map((x) => x.text)).toEqual(["late"]);
    expect(Date.now() - t).toBeLessThan(5000);
  });

  it("long poll with nothing to return ends at the timeout with an empty batch", async () => {
    const t = Date.now();
    const res = await poll("after=3&timeout=1");
    expect(await res.json()).toEqual({ cursor: "3", events: [] });
    expect(Date.now() - t).toBeGreaterThanOrEqual(900);
  });
});

describe("retention", () => {
  it("cron deletes unacknowledged events older than 24 h and keeps newer ones", async () => {
    const now = Math.floor(Date.now() / 1000);
    const ins = (id: string, at: number) =>
      e.DB.prepare("INSERT INTO events (event_id, received_at, payload) VALUES (?, ?, '{}')").bind(id, at);
    await e.DB.batch([
      ins("old", now - 24 * 3600 - 60),
      ins("fresh", now - 23 * 3600),
    ]);
    await worker.scheduled({} as ScheduledController, e);
    const left = await e.DB.prepare("SELECT event_id FROM events").all<{ event_id: string }>();
    expect(left.results.map((r) => r.event_id)).toEqual(["fresh"]);
  });
});

describe("routing", () => {
  it("404 elsewhere, and GET /webhook is not a webhook", async () => {
    expect((await worker.fetch(new Request("https://relay/"), e)).status).toBe(404);
    expect((await worker.fetch(new Request("https://relay/webhook"), e)).status).toBe(404);
  });
});
