// LINE 中继（R-068，契约见 spec/admin_chat.md §18）：
// LINE 把 webhook 投到这里，盒子再用 GET /updates 长轮询取走。盒子不开任何入站端口。

export interface Env {
  DB: D1Database;
  /** LINE 控制台的 Channel secret，只存在 Worker secret 里。 */
  LINE_CHANNEL_SECRET: string;
  /** 盒子轮询用的密钥，只存在 Worker secret 里。 */
  BOX_KEY: string;
}

/** 长轮询最长等待（秒）；盒子请求 25。 */
const MAX_TIMEOUT_S = 25;
/** 长轮询里检查 D1 的间隔。 */
const POLL_INTERVAL_MS = 1000;
/** 未确认事件的保留时间（秒）。 */
const RETENTION_S = 24 * 60 * 60;
/** 单次最多返回的事件数。 */
const BATCH_LIMIT = 100;

type Json = Record<string, unknown>;

/** 盒子看到的事件（与 src/chat/line.rs 的 RelayEvent 一一对应）。 */
interface RelayEvent {
  id: string;
  type: "message" | "postback" | "follow" | "unfollow";
  user_id?: string;
  chat_type: "user" | "group" | "room";
  chat_id?: string;
  text?: string;
  data?: string;
}

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const nowS = () => Math.floor(Date.now() / 1000);

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v !== "" ? v : undefined;

/** 常量时间比较：两边先做 SHA-256 再比，长度不同也不泄漏。 */
async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

/** 校验 X-Line-Signature：base64(HMAC-SHA256(channel secret, 原始 body))。 */
async function signatureValid(
  secret: string,
  body: ArrayBuffer,
  header: string | null,
): Promise<boolean> {
  if (!header) return false;
  let sig: Uint8Array;
  try {
    sig = Uint8Array.from(atob(header), (c) => c.charCodeAt(0));
  } catch {
    return false;
  }
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  // verify 本身是常量时间比较。
  return crypto.subtle.verify("HMAC", key, sig, body);
}

/** 把一条 LINE 事件归一成盒子的事件；不认识的类型、非文本消息、缺 webhookEventId 一律返回 null。 */
function normalize(raw: unknown): RelayEvent | null {
  if (typeof raw !== "object" || raw === null) return null;
  const ev = raw as Json;
  const id = str(ev.webhookEventId);
  const type = ev.type;
  if (!id) return null;
  const source = (ev.source ?? {}) as Json;
  const chatType = source.type;
  if (chatType !== "user" && chatType !== "group" && chatType !== "room") return null;
  const userId = str(source.userId);
  const chatId =
    chatType === "user" ? userId : str(chatType === "group" ? source.groupId : source.roomId);

  const out: RelayEvent = { id, type: type as RelayEvent["type"], chat_type: chatType };
  if (userId) out.user_id = userId;
  if (chatId) out.chat_id = chatId;

  switch (type) {
    case "message": {
      const msg = (ev.message ?? {}) as Json;
      const text = msg.type === "text" ? str(msg.text) : undefined;
      if (!text) return null;
      out.text = text;
      return out;
    }
    case "postback": {
      const data = str(((ev.postback ?? {}) as Json).data);
      if (!data) return null;
      out.data = data;
      return out;
    }
    case "follow":
    case "unfollow":
      return out;
    default:
      return null;
  }
}

/** POST /webhook：验签、归一、去重入库，立刻回 200。 */
async function webhook(req: Request, env: Env): Promise<Response> {
  const body = await req.arrayBuffer();
  if (!(await signatureValid(env.LINE_CHANNEL_SECRET, body, req.headers.get("x-line-signature")))) {
    return json({ error: "bad signature" }, 401);
  }
  let parsed: Json;
  try {
    parsed = JSON.parse(new TextDecoder().decode(body)) as Json;
  } catch {
    return json({ error: "bad json" }, 400);
  }
  const events = Array.isArray(parsed.events) ? parsed.events : [];
  const at = nowS();
  const stmts = events.flatMap((raw) => {
    const ev = normalize(raw);
    if (!ev) return [];
    // event_id 唯一：LINE 重投的同一事件被丢弃。
    return [
      env.DB.prepare(
        "INSERT OR IGNORE INTO events (event_id, received_at, payload) VALUES (?, ?, ?)",
      ).bind(ev.id, at, JSON.stringify(ev)),
    ];
  });
  if (stmts.length > 0) await env.DB.batch(stmts);
  return json({});
}

/** GET /updates：游标即确认；有新事件立刻返回，否则每秒查一次 D1，直到 timeout。 */
async function updates(req: Request, env: Env): Promise<Response> {
  const auth = req.headers.get("authorization") ?? "";
  if (!(await safeEqual(auth, `Bearer ${env.BOX_KEY}`))) {
    return json({ error: "unauthorized" }, 401);
  }
  const url = new URL(req.url);
  const afterRaw = url.searchParams.get("after") ?? "0";
  const timeoutRaw = url.searchParams.get("timeout") ?? "0";
  if (!/^\d{1,15}$/.test(afterRaw) || !/^\d{1,4}$/.test(timeoutRaw)) {
    return json({ error: "bad parameters" }, 400);
  }
  const after = Number(afterRaw);
  const deadline = Date.now() + Math.min(Number(timeoutRaw), MAX_TIMEOUT_S) * 1000;

  await env.DB.prepare("DELETE FROM events WHERE cursor <= ?").bind(after).run();
  for (;;) {
    const { results } = await env.DB.prepare(
      "SELECT cursor, received_at, payload FROM events WHERE cursor > ? ORDER BY cursor LIMIT ?",
    )
      .bind(after, BATCH_LIMIT)
      .all<{ cursor: number; received_at: number; payload: string }>();
    if (results.length > 0) {
      return json({
        cursor: String(results[results.length - 1].cursor),
        events: results.map((r) => ({ ...(JSON.parse(r.payload) as Json), received_at: r.received_at })),
      });
    }
    const left = deadline - Date.now();
    if (left <= 0) return json({ cursor: String(after), events: [] });
    await sleep(Math.min(POLL_INTERVAL_MS, left));
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname === "/webhook" && req.method === "POST") return webhook(req, env);
    if (pathname === "/updates" && req.method === "GET") return updates(req, env);
    return json({ error: "not found" }, 404);
  },

  /** Cron：删掉超过 24 小时仍未确认的事件。 */
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    await env.DB.prepare("DELETE FROM events WHERE received_at < ?")
      .bind(nowS() - RETENTION_S)
      .run();
  },
} satisfies ExportedHandler<Env>;
