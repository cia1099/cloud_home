import type { Collected, Picked } from '../upload/collect'
import { each } from '../upload/each'
import { sameName } from '../upload/match'

/**
 * Reads a Google Photos export (design/import-spec.md section 3.2). The structure comes from published descriptions of
 * Takeout, not from a real export: whatever does not fit ends up in `withoutData` or `other`, never nowhere.
 */

/** One photo or video of the export, each once. */
interface Item {
  file: File
  dirs: string[]
  video: boolean
  /**
   * Google's date taken as this computer's wall clock, written as if it were UTC (ms); null without one. A video without
   * data may have its photo's (`dateVideos`).
   */
  taken: number | null
  place: { latitude: number; longitude: number } | null
  /** Names of the albums it is in. */
  albums: string[]
  favorite: boolean
  /** Google's data file was found for it. */
  data: boolean
}

export interface Library {
  items: Item[]
  /** Paths of the items without Google's data. */
  withoutData: string[]
  /** Paths of the files that are neither photo, video nor Google data. */
  other: string[]
  /** Photos and videos in Google's Trash: left out. */
  trashed: number
  descriptions: number
  /** Google's data was found for at least one of the files. */
  hasData: boolean
  /** Takeout zip files lying in the drop. */
  zips: number
  /** Data files whose photo or video is not there. */
  orphans: number
  pictures: number
  picturesWithoutData: number
}

const IMAGE = /\.(jpe?g|jpe|jfif|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i
/** What the box stores as video, and Google's `.MP` / `.MV` motion files. */
const VIDEO = /\.(mp4|m4v|mov|avi|mkv|webm|3gp|3g2|mpe?g|wmv|flv|mts|m2ts|ogv|mp|mv)$/i
const ZIP = /^takeout-.*\.(zip|tgz)$/i
/** Google's data files are a few kB; anything this large is not one and is not read into memory. */
const MAX_DATA_BYTES = 1_000_000
const READS_AT_ONCE = 16
/** Takeout cuts long file names; shorter ones are never taken for a cut one. */
const CUT_FROM = 40
const SUPPLEMENT = '.supplemental-metadata'
const EDITED = /^(.*)-edited(\(\d+\))?(\.[^.]*)?$/

type Kind = 'image' | 'video' | 'json' | 'other'

function kindOf(file: File): Kind {
  if (/\.json$/i.test(file.name)) return 'json'
  if (file.type.startsWith('image/') || IMAGE.test(file.name)) return 'image'
  if (file.type.startsWith('video/') || VIDEO.test(file.name)) return 'video'
  return 'other'
}

/** Folders of the same name are one folder: the export's parts are laid over each other, whatever was dropped. */
const folderOf = (dirs: readonly string[]) => sameName(dirs[dirs.length - 1] ?? '')
const pathOf = ({ dirs, file }: Picked) => (dirs.length > 0 ? `${dirs[dirs.length - 1]}/${file.name}` : file.name)

/** Google's time (UTC seconds) as the clock of this computer showed it, written as if that were UTC. */
export function wallClock(seconds: number): number {
  const local = new Date(seconds * 1000)
  return Date.UTC(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes(), local.getSeconds())
}

interface PhotoData {
  title: string
  /** UTC seconds. */
  taken: number | null
  place: Item['place']
  favorite: boolean
  trashed: boolean
  description: boolean
}

type Parsed = { kind: 'photo'; data: PhotoData } | { kind: 'album'; title: string } | null

const record = (value: unknown): Record<string, unknown> | null => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null)

/** A place of 0, 0 is Google's way to say there is none. */
function placeOf(value: unknown): Item['place'] {
  const { latitude, longitude } = record(value) ?? {}
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || (latitude === 0 && longitude === 0)) return null
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null
}

async function parse(file: File): Promise<Parsed> {
  if (file.size > MAX_DATA_BYTES) return null
  let json: Record<string, unknown> | null
  try {
    json = record(JSON.parse(await file.text()))
  } catch {
    return null // unreadable or broken: listed under "Other files"
  }
  if (!json || typeof json.title !== 'string') return null
  const time = record(json.photoTakenTime)
  if (!time) return { kind: 'album', title: json.title }
  const taken = Number(time.timestamp)
  return {
    kind: 'photo',
    data: {
      title: json.title,
      taken: Number.isFinite(taken) && taken !== 0 ? taken : null,
      place: placeOf(json.geoData) ?? placeOf(json.geoDataExif),
      favorite: json.favorited === true,
      trashed: json.trashed === true,
      description: typeof json.description === 'string' && json.description.trim() !== '',
    },
  }
}

/**
 * Whether a drop on Photos is an export: `import`, `zips` (still zipped) or null, an ordinary upload. Recognised by
 * content, not by the folder names, which Google translates.
 */
export async function recognise({ files }: Collected, signal: AbortSignal): Promise<'import' | 'zips' | null> {
  const media = files.filter((f) => ['image', 'video'].includes(kindOf(f.file)))
  if (media.length === 0 && files.some((f) => ZIP.test(f.file.name))) return 'zips'
  if (files.some(({ dirs }) => /^takeout( \d+)?$/i.test(dirs[0] ?? '') || dirs.some((dir, i) => dir === 'Google Photos' && dirs[i - 1] === 'Takeout'))) return 'import'
  const withMedia = new Set(media.map((f) => folderOf(f.dirs)))
  for (const { file, dirs } of files) {
    if (kindOf(file) !== 'json' || !withMedia.has(folderOf(dirs))) continue
    signal.throwIfAborted()
    if ((await parse(file))?.kind === 'photo') return 'import'
  }
  return null
}

interface DataFile extends Picked {
  data: PhotoData
  used: boolean
}

/** The number Takeout puts behind a name it has used already: `IMG(1).jpg` → `IMG.jpg`, 1. */
function numberedMedia(name: string): { name: string; n: number } | null {
  const match = /^(.*)\((\d+)\)(\.[^.]*)?$/s.exec(name)
  return match ? { name: match[1] + (match[3] ?? ''), n: Number(match[2]) } : null
}

const stemOf = (name: string) => {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? { stem: name.slice(0, dot), ext: name.slice(dot) } : { stem: name, ext: '' }
}

/**
 * The data files of one folder, by the ways they can name their photo: `IMG.jpg.json`,
 * `IMG.jpg.supplemental-metadata.json`, a cut-off of these, `IMG.jpg(1).json` for `IMG(1).jpg`, and the `title` inside,
 * which settles doubts.
 */
class DataIndex {
  private byName = new Map<string, DataFile[]>()
  private byTitle = new Map<string, DataFile[]>()
  /** By the first characters of a name long enough to have been cut: the data file's own, and its title. */
  private cut = new Map<string, { entry: DataFile; name: string }[]>()
  private cutTitles = new Map<string, { entry: DataFile; name: string }[]>()

  constructor(entries: readonly DataFile[]) {
    const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
      const list = map.get(key)
      if (list) list.push(value)
      else map.set(key, [value])
    }
    for (const entry of entries) {
      const whole = sameName(entry.file.name).replace(/\.json$/i, '')
      const suffix = /^(.*)\((\d+)\)$/s.exec(whole)
      const n = suffix ? Number(suffix[2]) : 0
      const stem = suffix ? suffix[1] : whole
      for (let length = 0; length <= SUPPLEMENT.length; length++) {
        const tail = SUPPLEMENT.slice(0, length)
        if (stem.endsWith(tail)) push(this.byName, `${n}:${stem.slice(0, stem.length - length)}`, entry)
      }
      if (stem.length >= CUT_FROM) push(this.cut, `${n}:${stem.slice(0, CUT_FROM)}`, { entry, name: stem })
      const title = sameName(entry.data.title)
      push(this.byTitle, `${n}:${title}`, entry)
      if (title.length >= CUT_FROM) push(this.cutTitles, `${n}:${title.slice(0, CUT_FROM)}`, { entry, name: title })
    }
  }

  /** The data file of the photo called `name` in the folder `dirs`, or null. */
  find(name: string, dirs: readonly string[]): DataFile | null {
    const forms = [{ name, n: 0 }]
    const numbered = numberedMedia(name)
    if (numbered) forms.push(numbered)
    const scores = new Map<DataFile, { name: number; title: number }>()
    const score = (entry: DataFile, kind: 'name' | 'title', value: number) => {
      const found = scores.get(entry) ?? { name: 0, title: 0 }
      found[kind] = Math.max(found[kind], value)
      scores.set(entry, found)
    }
    const { stem, ext } = stemOf(name)
    for (const form of forms) {
      for (const entry of this.byName.get(`${form.n}:${form.name}`) ?? []) score(entry, 'name', 4)
      // The data file's name was cut.
      const full = form.name + SUPPLEMENT
      if (form.name.length >= CUT_FROM) {
        for (const { entry, name: cut } of this.cut.get(`${form.n}:${form.name.slice(0, CUT_FROM)}`) ?? []) if (full.startsWith(cut)) score(entry, 'name', 2)
      }
      for (const entry of this.byTitle.get(`${form.n}:${form.name}`) ?? []) score(entry, 'title', 3)
    }
    // The photo's own name was cut: the title has all of it.
    if (stem.length >= CUT_FROM) {
      const form = forms[forms.length - 1]
      const short = stemOf(form.name).stem
      for (const { entry, name: title } of this.cutTitles.get(`${form.n}:${short.slice(0, CUT_FROM)}`) ?? []) if (title.startsWith(short) && title.endsWith(ext)) score(entry, 'title', 2)
    }
    const here = dirs.join('/')
    let best: DataFile | null = null
    let top = 0
    for (const [entry, found] of scores) {
      // Of two equal ones, the one lying next to the photo.
      const total = 2 * (found.name + found.title) + (entry.dirs.join('/') === here ? 1 : 0)
      if (total > top) [best, top] = [entry, total]
    }
    // Copies of the same data file (the parts of the export overlap) are used up with it.
    if (best) for (const entry of scores.keys()) if (entry.data.title === best.data.title && entry.file.name === best.file.name) entry.used = true
    return best
  }
}

/**
 * The year folders: names equal except for a four-digit year, whose pictures were taken in that year. If several
 * patterns fit, the one with the most pictures.
 */
function yearFolders(folders: Map<string, { item: Item; utc: number | null }[]>): Set<string> {
  const patterns = new Map<string, { names: string[]; pictures: number }>()
  for (const [folder, entries] of folders) {
    const match = /(?<!\d)(19|20)\d\d(?!\d)/.exec(folder)
    if (!match) continue
    const dated = entries.filter((e) => e.utc !== null)
    const inYear = dated.filter((e) => new Date(e.utc! * 1000).getUTCFullYear() === Number(match[0]))
    // Time zones move a few pictures of the turn of the year.
    if (inYear.length < dated.length * 0.9) continue
    const pattern = folder.slice(0, match.index) + '\0' + folder.slice(match.index + 4)
    const found = patterns.get(pattern) ?? patterns.set(pattern, { names: [], pictures: 0 }).get(pattern)!
    found.names.push(folder)
    found.pictures += entries.length
  }
  const [most] = [...patterns.values()].sort((a, b) => b.pictures - a.pictures)
  return new Set(most?.names)
}

interface Found {
  item: Item
  /** Google's time as given (UTC seconds): equal for the copies of one photo. */
  utc: number | null
  folder: string
  trashed: boolean
}

/**
 * A video without Google's data (the motion file of a live photo) takes the date of the photo of its folder that has the
 * same name apart from the extension and has data; a Pixel names the photo of `X.MP` `X.MP.jpg`. It stays an item without data. Of several such photos, the one lying
 * next to the video, then the first by name.
 */
function dateVideos(entries: readonly Found[]) {
  const stem = ({ item }: Found) => stemOf(sameName(item.file.name)).stem
  const photos = new Map<string, Found[]>()
  for (const entry of entries) {
    if (entry.item.video || entry.item.taken === null) continue
    const list = photos.get(stem(entry))
    if (list) list.push(entry)
    else photos.set(stem(entry), [entry])
  }
  for (const entry of entries) {
    if (!entry.item.video || entry.item.data) continue
    const apart = (photo: Found) => Number(photo.item.dirs.join('/') !== entry.item.dirs.join('/'))
    const [best] = [...(photos.get(stem(entry)) ?? []), ...(photos.get(sameName(entry.item.file.name)) ?? [])].sort((a, b) => apart(a) - apart(b) || a.item.file.name.localeCompare(b.item.file.name, 'en'))
    if (best) entry.item.taken = best.item.taken
  }
}

/** `onRead` hears how many of the data files have been read. */
export async function analyse({ files }: Collected, signal: AbortSignal, onRead: (done: number, total: number) => void = () => undefined): Promise<Library> {
  const media: (Picked & { video: boolean })[] = []
  const jsons: Picked[] = []
  const other: string[] = []
  let zips = 0
  for (const picked of files) {
    const kind = kindOf(picked.file)
    if (kind === 'image' || kind === 'video') media.push({ ...picked, video: kind === 'video' })
    else if (kind === 'json') jsons.push(picked)
    else {
      if (ZIP.test(picked.file.name)) zips += 1
      other.push(pathOf(picked))
    }
  }

  const data = new Map<string, DataFile[]>()
  const albumNames = new Map<string, string>()
  let read = 0
  await each(jsons, READS_AT_ONCE, async (picked) => {
    signal.throwIfAborted()
    const parsed = await parse(picked.file)
    onRead(++read, jsons.length)
    const folder = folderOf(picked.dirs)
    if (parsed?.kind === 'photo') {
      const entry = { ...picked, data: parsed.data, used: false }
      const list = data.get(folder)
      if (list) list.push(entry)
      else data.set(folder, [entry])
    } else if (parsed?.kind === 'album') albumNames.set(folder, parsed.title.trim() || (picked.dirs[picked.dirs.length - 1] ?? ''))
    else other.push(pathOf(picked))
  })
  signal.throwIfAborted()

  const indexes = new Map([...data].map(([folder, entries]) => [folder, new DataIndex(entries)]))
  const folders = new Map<string, Found[]>()
  const descriptions = new Set<string>()
  for (const { file, dirs, video } of media) {
    const folder = folderOf(dirs)
    const name = sameName(file.name)
    const index = indexes.get(folder)
    let match = index?.find(name, dirs) ?? null
    const edited = match ? null : EDITED.exec(name)
    if (edited) match = index?.find(edited[1] + (edited[2] ?? '') + (edited[3] ?? ''), dirs) ?? null
    const found = match?.data
    const item: Item = {
      file,
      dirs,
      video,
      taken: found?.taken != null ? wallClock(found.taken) : null,
      place: found?.place ?? null,
      albums: [],
      favorite: found?.favorite ?? false,
      data: found !== undefined,
    }
    // An edited copy shares the data of its original: one description.
    if (found?.description && !found.trashed) descriptions.add(`${found.title}\0${found.taken}`)
    const entry = { item, utc: found?.taken ?? null, folder, trashed: found?.trashed ?? false }
    const list = folders.get(folder)
    if (list) list.push(entry)
    else folders.set(folder, [entry])
  }

  for (const entries of folders.values()) dateVideos(entries)

  const years = yearFolders(folders)
  const albumOf = (folder: string) => (years.has(folder) ? undefined : albumNames.get(folder))

  // One photo, however many copies: same name, size and time. A copy without data in an album is a copy of any.
  const unique = new Map<string, Found[]>()
  const all = [...folders.values()].flat()
  all.sort((a, b) => Number(albumOf(a.folder) !== undefined) - Number(albumOf(b.folder) !== undefined) || Number(b.item.data) - Number(a.item.data))
  for (const entry of all) {
    const album = albumOf(entry.folder)
    if (album !== undefined) entry.item.albums = [album]
    const key = `${sameName(entry.item.file.name)}\0${entry.item.file.size}`
    const copies = unique.get(key) ?? unique.set(key, []).get(key)!
    const same = copies.find((copy) => (entry.item.data ? copy.utc === entry.utc : album !== undefined || copy.folder === entry.folder))
    if (!same) copies.push(entry)
    else {
      same.item.albums = [...new Set([...same.item.albums, ...entry.item.albums])]
      same.item.favorite ||= entry.item.favorite
      same.item.taken ??= entry.item.taken
      same.trashed &&= entry.item.data ? entry.trashed : true
    }
  }

  const kept = [...unique.values()].flat()
  const items = kept.filter((entry) => !entry.trashed).map((entry) => entry.item)
  const unused = [...data.values()].flat().filter((entry) => !entry.used)
  other.push(...unused.map(pathOf))
  const hasData = kept.some((entry) => entry.item.data)
  // Without any data there is nothing to tell albums apart from other folders by.
  if (!hasData) for (const item of items) item.albums = []
  const pictures = items.filter((item) => !item.video)
  return {
    items,
    withoutData: items.filter((item) => !item.data).map(pathOf),
    other,
    trashed: kept.length - items.length,
    descriptions: descriptions.size,
    hasData,
    zips,
    orphans: unused.length,
    pictures: pictures.length,
    picturesWithoutData: pictures.filter((item) => !item.data).length,
  }
}
