// Reads the archives the browser saved: a ZIP from its central directory (the server streams entries with data
// descriptors), a tar.gz by unpacking it with the system `tar`, as a person would.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'

/** name → bytes of every file in the archive. */
export function readTarGz(archive: Buffer): Map<string, Buffer> {
  const dir = mkdtempSync(join(tmpdir(), 'ch-ui-e2e-tar-'))
  try {
    writeFileSync(join(dir, 'a.tar.gz'), archive)
    mkdirSync(join(dir, 'out'))
    execFileSync('tar', ['-xzf', join(dir, 'a.tar.gz'), '-C', join(dir, 'out')])
    const files = readdirSync(join(dir, 'out'), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    // macOS stores names composed or not as it likes: compare composed
    return new Map(files.map((f) => [join(f.parentPath, f.name).slice(join(dir, 'out').length + 1).normalize(), readFileSync(join(f.parentPath, f.name))]))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** name → bytes, for stored and deflated entries of a classic (not zip64) archive. */
export function readZip(zip: Buffer): Map<string, Buffer> {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06'))
  if (end < 0) throw new Error('not a ZIP file')
  const count = zip.readUInt16LE(end + 10)
  let at = zip.readUInt32LE(end + 16)
  const out = new Map<string, Buffer>()
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('bad central directory')
    const method = zip.readUInt16LE(at + 10)
    const size = zip.readUInt32LE(at + 20)
    const nameLength = zip.readUInt16LE(at + 28)
    const local = zip.readUInt32LE(at + 42)
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength)
    const data = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const raw = zip.subarray(data, data + size)
    out.set(name, method === 0 ? Buffer.from(raw) : inflateRawSync(raw))
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return out
}
