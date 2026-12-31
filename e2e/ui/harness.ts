// Test harness: runs the real `cloud_home` binary (it serves the built ui/dist from disk in
// debug builds) in a throwaway directory, and drives it with a real Chromium via playwright-core.
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, webkit, type Browser } from 'playwright-core'

export const REPO = resolve(import.meta.dir, '../..')
export const ADMIN_PASSWORD = 'e2e-admin-pw-1234'
export const USER_PASSWORD = 'correct-horse-battery'
const READY = 'Cloud Home backend started'

export interface Server {
  url: string
  dir: string
  stop(signal?: NodeJS.Signals): void
  /** The box loses power (`kill`) and comes back on the same address with the same drive (`start`). */
  kill(): Promise<void>
  start(): Promise<void>
}

/** Starts the server on a free port. The port is confirmed by the server's own startup log line,
 *  and the start is retried on another port when the bind lost a race. */
export async function startServer(env: Record<string, string> = {}): Promise<Server> {
  const dir = mkdtempSync(join(tmpdir(), 'ch-ui-e2e-'))
  mkdirSync(join(dir, 'drive'))
  for (let attempt = 0; attempt < 5; attempt++) {
    const port = await freePort()
    let { child, started } = await spawnBox(dir, port, env)
    if (started) {
      const url = `http://127.0.0.1:${port}`
      // The registration mode lives in the database (a fresh box is open only until its first
      // account exists); the UI journeys register several accounts, so set it open the way the
      // owner would, through the admin endpoint.
      const password = env.ADMIN_PASSWORD ?? ADMIN_PASSWORD
      if (password) {
        const res = await fetch(`${url}/api/v1/admin/registration`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json', 'x-admin-password': password },
          body: JSON.stringify({ mode: 'open' }),
        })
        if (!res.ok) throw new Error(`could not set the registration mode: ${res.status}`)
      }
      return {
        url,
        dir,
        stop(signal) {
          child.kill(signal)
          rmSync(dir, { recursive: true, force: true })
        },
        async kill() {
          const gone = new Promise((done) => child.once('exit', done))
          child.kill('SIGKILL')
          await gone
        },
        async start() {
          ;({ child, started } = await spawnBox(dir, port, env))
          if (!started) throw new Error('cloud_home did not start again')
        },
      }
    }
  }
  rmSync(dir, { recursive: true, force: true })
  throw new Error('cloud_home did not start after 5 attempts')
}

/** Runs the box in `dir` on `port` until it says it serves; `started` is false when it exited first. */
async function spawnBox(dir: string, port: number, env: Record<string, string>): Promise<{ child: ChildProcess; started: boolean }> {
  const child: ChildProcess = spawn(join(REPO, 'target/debug/cloud_home'), [], {
    cwd: dir,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: process.env.PATH ?? '',
      SERVER_HOST: '127.0.0.1',
      SERVER_PORT: String(port),
      JWT_SECRET: 'e2e-throwaway-jwt-secret',
      ADMIN_PASSWORD,
      DEV_DRIVE_PATH: join(dir, 'drive'),
      VOLUMES_WATCH_PATH: join(dir, 'no-volumes'),
      LOG_DIR: join(dir, 'logs'),
      UPDATE_ROOT: join(dir, 'update'),
      // No CHAT_TELEGRAM_BOT_TOKEN and no CHAT_LINE_* keys: no chat app is on. A test that needs one passes the keys in `env`.
      ...env,
    },
  })
  let log = ''
  child.stdout?.on('data', (d) => (log += d))
  child.stderr?.on('data', (d) => (log += d))
  const started = await new Promise<boolean>((done) => {
    const timer = setInterval(() => {
      if (log.includes(READY)) (clearInterval(timer), done(true))
    }, 50)
    child.on('exit', () => (clearInterval(timer), done(false)))
  })
  return { child, started }
}

async function freePort(): Promise<number> {
  const l = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } })
  const port = l.port
  l.stop(true)
  return port
}

export type Engine = 'chromium' | 'webkit'
export const ENGINES: readonly Engine[] = ['chromium', 'webkit']

export async function launch(engine: Engine = 'chromium'): Promise<Browser> {
  return (engine === 'webkit' ? webkit : chromium).launch({ headless: true })
}
