import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { Env } from "../src/index";

type Migrations = Parameters<typeof applyD1Migrations>[1];

// 每个测试文件开始前建表（测试库是本地的 Miniflare D1）。
const e = env as unknown as Env & { TEST_MIGRATIONS: Migrations };
await applyD1Migrations(e.DB, e.TEST_MIGRATIONS);
