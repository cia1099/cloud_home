// Shared stand-ins for Google sign-in. The Firebase popup is replaced by patching the lazily loaded SDK chunk
// (signInWithPopup). `googleKeys` signs ID tokens and serves their public key (`FIREBASE_KEYS_URL`), so the server
// under test verifies them for real.
import type { BrowserContext } from 'playwright-core'

/** What the replaced popup does: hands out an ID token, or fails with a Firebase error code. */
export type Popup = () => Promise<{ token: string } | { code: string }>

/** Replaces the Google popup of every page of the context: by `popup`, or by an instant fake ID token. */
export async function fakePopup(ctx: BrowserContext, popup: Popup = async () => ({ token: 'fake-id-token' })): Promise<void> {
  await ctx.exposeFunction('__googlePopup', popup)
  await ctx.route('**/assets/index.esm-*.js', async (route) => {
    const source = await (await route.fetch()).text()
    // The exported name is read from the chunk's own export list.
    const local = /(\w+) as signInWithPopup/.exec(source)?.[1]
    if (!local) return route.continue()
    await route.fulfill({
      contentType: 'text/javascript',
      body: `${source}\n${local}=async()=>{const answer=await window.__googlePopup();if(answer.code)throw answer;return{user:{getIdToken:async()=>answer.token}}};`,
    })
  })
}

const PROJECT = 'e2e-project'
const KID = 'e2e-key'
const base64url = (data: ArrayBuffer | string) => Buffer.from(data as string).toString('base64url')

export async function googleKeys() {
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }
  const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify'])
  const { n, e } = await crypto.subtle.exportKey('jwk', pair.publicKey)
  const keys = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => Response.json({ keys: [{ kty: 'RSA', alg: 'RS256', use: 'sig', kid: KID, n, e }] }, { headers: { 'Cache-Control': 'max-age=3600' } }),
  })
  return {
    env: {
      FIREBASE_PROJECT_ID: PROJECT,
      FIREBASE_API_KEY: 'FAKE_API_KEY',
      FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
      FIREBASE_APP_ID: 'fake-app',
      FIREBASE_KEYS_URL: `http://127.0.0.1:${keys.port}/`,
    },
    /** A token of a sign-in that happens now, by the Google account `sub`. */
    async token(sub: string, email: string): Promise<string> {
      const now = Math.floor(Date.now() / 1000)
      const claims = {
        iss: `https://securetoken.google.com/${PROJECT}`,
        aud: PROJECT,
        sub,
        iat: now,
        exp: now + 3600,
        auth_time: now,
        email,
        email_verified: true,
        name: email.split('@')[0],
        firebase: { sign_in_provider: 'google.com' },
      }
      const signed = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: KID }))}.${base64url(JSON.stringify(claims))}`
      const signature = await crypto.subtle.sign(algorithm.name, pair.privateKey, new TextEncoder().encode(signed))
      return `${signed}.${Buffer.from(signature).toString('base64url')}`
    },
    stop: () => keys.stop(true),
  }
}
