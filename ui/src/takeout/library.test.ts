import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { analyse, recognise, wallClock } from './library'
import { album, collected, data, type Tree } from './testTree'

const signal = new AbortController().signal
const Y = 'Takeout/Google Photos/Photos from 2019'
const at = '2019-07-14T10:00:00Z'
/** 57 characters: Takeout cuts the data file's name. */
const LONG = 'a very long name of a made up picture of a garden 2019.jpg'
/** A photo whose own name was cut, its title was not. */
const CUT = 'another extremely long made up file name that goes on'
const short = `${CUT.slice(0, 47)}.jpg`

const tree: Tree = {
  [`${Y}/plain.jpg`]: 10,
  [`${Y}/plain.jpg.json`]: data('plain.jpg', at, { favorited: true, description: 'a note', geoData: { latitude: 48.5, longitude: 9.25 } }),
  [`${Y}/newer.jpg`]: 11,
  [`${Y}/newer.jpg.supplemental-metadata.json`]: data('newer.jpg', at),
  [`${Y}/cutsuffix.jpg`]: 12,
  [`${Y}/cutsuffix.jpg.supplemental-me.json`]: data('cutsuffix.jpg', at),
  [`${Y}/twice.jpg`]: 13,
  [`${Y}/twice(1).jpg`]: 14,
  [`${Y}/twice.jpg.json`]: data('twice.jpg', '2019-01-02T00:00:00Z'),
  [`${Y}/twice.jpg(1).json`]: data('twice.jpg', '2019-03-04T00:00:00Z'),
  [`${Y}/snap.jpg`]: 15,
  [`${Y}/snap-edited.jpg`]: 16,
  [`${Y}/snap.jpg.json`]: data('snap.jpg', at, { description: 'once' }),
  [`${Y}/${LONG}`]: 17,
  [`${Y}/${LONG.slice(0, 46)}.json`]: data(LONG, at),
  [`${Y}/${short}`]: 18,
  [`${Y}/${CUT.slice(0, 46)}.json`]: data(`${CUT}.jpg`, at),
  [`${Y}/live.heic`]: 19,
  [`${Y}/live.heic.json`]: data('live.heic', at),
  [`${Y}/live.MP4`]: 20,
  [`${Y}/PXL_1.MP`]: 21,
  [`${Y}/scan.jpg`]: 22,
  [`${Y}/binned.jpg`]: 23,
  [`${Y}/binned.jpg.json`]: data('binned.jpg', at, { trashed: true }),
  [`${Y}/lost.jpg.json`]: data('lost.jpg', at),
  [`${Y}/broken.json`]: '{not json',
  [`${Y}/notes.txt`]: 24,
  // The second zip holds a photo whose data file is in the first.
  'Takeout 2/Google Photos/Photos from 2019/split.jpg': 25,
  [`${Y}/split.jpg.json`]: data('split.jpg', at),
  'Takeout/Google Photos/Photos from 2020/later.jpg': 26,
  'Takeout/Google Photos/Photos from 2020/later.jpg.json': data('later.jpg', '2020-02-02T02:02:02Z'),
  'Takeout/Google Photos/Trip/metadata.json': album('Summer trip'),
  'Takeout/Google Photos/Trip/plain.jpg': 10,
  'Takeout/Google Photos/Trip/plain.jpg.json': data('plain.jpg', at),
  'Takeout/Google Photos/Trip/shared.jpg': 27,
  'Takeout/Google Photos/Trip/shared.jpg.json': data('shared.jpg', at),
  'Takeout/Google Photos/Trip/newer.jpg': 11,
  'Takeout/Google Photos/Unnamed/metadata.json': album(''),
  'Takeout/Google Photos/Unnamed/shared.jpg': 27,
  'Takeout/archive_browser.html': 28,
  'Takeout/takeout-001.zip': 29,
}

const names = (items: { file: File }[]) => items.map((item) => item.file.name).sort()
const media = ['plain.jpg', 'newer.jpg', 'cutsuffix.jpg', 'twice.jpg', 'twice(1).jpg', 'snap.jpg', 'snap-edited.jpg', LONG, short, 'live.heic', 'live.MP4', 'PXL_1.MP', 'scan.jpg', 'split.jpg', 'later.jpg', 'shared.jpg']

beforeEach(() => void vi.stubEnv('TZ', 'UTC'))
afterEach(() => void vi.unstubAllEnvs())

describe('a made-up export with every naming quirk', () => {
  it('pairs each photo with its data and keeps one of each', async () => {
    const found = await analyse(collected(tree), signal)
    expect(names(found.items)).toEqual([...media].sort())
    const of = (name: string) => found.items.find((item) => item.file.name === name)!
    expect(found.items.filter((item) => !item.data).map((item) => item.file.name).sort()).toEqual(['PXL_1.MP', 'live.MP4', 'scan.jpg'])
    expect(of('twice.jpg').taken).toBe(Date.parse('2019-01-02T00:00:00Z'))
    expect(of('twice(1).jpg').taken).toBe(Date.parse('2019-03-04T00:00:00Z'))
    expect(of('snap-edited.jpg').taken).toBe(Date.parse(at))
    expect(of('plain.jpg')).toMatchObject({ favorite: true, place: { latitude: 48.5, longitude: 9.25 }, albums: ['Summer trip'] })
    // 0, 0 is no place.
    expect(of('newer.jpg')).toMatchObject({ place: null, albums: ['Summer trip'], data: true })
    expect(of('shared.jpg').albums.sort()).toEqual(['Summer trip', 'Unnamed'])
    expect(of('later.jpg').albums).toEqual([])
    expect(found.items.filter((item) => item.video).map((item) => item.file.name).sort()).toEqual(['PXL_1.MP', 'live.MP4'])
    expect(found).toMatchObject({ trashed: 1, descriptions: 2, hasData: true, zips: 1, orphans: 1, pictures: 14, picturesWithoutData: 1 })
  })

  it('lets nothing vanish: every file is a photo, a copy of one, Google data, trashed or listed', async () => {
    const found = await analyse(collected(tree), signal)
    expect(found.other.sort()).toEqual(['Photos from 2019/broken.json', 'Photos from 2019/lost.jpg.json', 'Photos from 2019/notes.txt', 'Takeout/archive_browser.html', 'Takeout/takeout-001.zip'])
    const kept = new Set([...found.items.map((item) => `${item.file.name}:${item.file.size}`), 'binned.jpg:23'])
    for (const { file, dirs } of collected(tree).files) {
      const path = `${dirs[dirs.length - 1]}/${file.name}`
      const listed = found.other.includes(path) || (file.name.endsWith('.json') && file.name !== 'broken.json')
      expect(listed || kept.has(`${file.name}:${file.size}`), path).toBe(true)
    }
    expect(found.withoutData.sort()).toEqual(['Photos from 2019/PXL_1.MP', 'Photos from 2019/live.MP4', 'Photos from 2019/scan.jpg'])
  })

  it('keeps both of two photos with one name and size from different years', async () => {
    const found = await analyse(
      collected({
        'T/2018/IMG.jpg': 5,
        'T/2018/IMG.jpg.json': data('IMG.jpg', '2018-05-05T05:00:00Z'),
        'T/2019/IMG.jpg': 5,
        'T/2019/IMG.jpg.json': data('IMG.jpg', '2019-05-05T05:00:00Z'),
        'T/2020/undated.jpg': 6,
        'T/2021/undated.jpg': 6,
      }),
      signal,
    )
    expect(found.items).toHaveLength(4)
  })

  it('tells year folders from albums by their pictures, in any language', async () => {
    const found = await analyse(
      collected({
        'T/Fotos von 2018/metadata.json': album('Fotos von 2018'),
        'T/Fotos von 2018/a.jpg': 1,
        'T/Fotos von 2018/a.jpg.json': data('a.jpg', '2018-05-05T05:00:00Z'),
        'T/Fotos von 2019/b.jpg': 2,
        'T/Fotos von 2019/b.jpg.json': data('b.jpg', '2019-05-05T05:00:00Z'),
        'T/Wedding 2017/metadata.json': album('Wedding 2017'),
        'T/Wedding 2017/c.jpg': 3,
        'T/Wedding 2017/c.jpg.json': data('c.jpg', '2021-05-05T05:00:00Z'),
      }),
      signal,
    )
    expect(found.items.map((item) => [item.file.name, item.albums])).toEqual([
      ['a.jpg', []],
      ['b.jpg', []],
      ['c.jpg', ['Wedding 2017']],
    ])
  })

  it('has no albums without any Google data', async () => {
    const found = await analyse(collected({ 'Takeout/Google Photos/Trip/a.jpg': 1, 'Takeout/Google Photos/Trip/metadata.json': album('Trip') }), signal)
    expect(found).toMatchObject({ hasData: false })
    expect(found.items[0].albums).toEqual([])
  })
})

describe('recognising a drop', () => {
  const kind = (tree: Tree) => recognise(collected(tree), signal)

  it('knows an export by its data, its folders or its zip files', async () => {
    expect(await kind({ 'Ferien/a.jpg': 1, 'Ferien/a.jpg.json': data('a.jpg', at) })).toBe('import')
    expect(await kind({ 'Takeout 2/Google Photos/x/a.jpg': 1 })).toBe('import')
    expect(await kind({ 'takeout-20261201-001.zip': 1, 'takeout-20261201-002.tgz': 1 })).toBe('zips')
  })

  it('leaves everything else an ordinary upload', async () => {
    expect(await kind({ 'Ferien/a.jpg': 1 })).toBeNull()
    expect(await kind({ 'Ferien/a.jpg': 1, 'Ferien/settings.json': '{"title":"x"}' })).toBeNull()
    expect(await kind({ 'Ferien/a.jpg': 1, 'Other/a.jpg.json': data('a.jpg', at) })).toBeNull()
    expect(await kind({ 'takeout-1.zip': 1, 'a.jpg': 1 })).toBeNull()
  })
})

describe('a video without Google’s data (the motion file of a live photo)', () => {
  const analysed = (tree: Tree) => analyse(collected(tree), signal)
  const takenOf = async (tree: Tree, name: string) => (await analysed(tree)).items.find((item) => item.file.name === name)!.taken
  const day = (iso: string) => wallClock(Date.parse(iso) / 1000)

  it('takes the date of the photo a Pixel names after it: `X.MP` beside `X.MP.jpg`', async () => {
    expect(await takenOf({ [`${Y}/PXL_2.MP.jpg`]: 1, [`${Y}/PXL_2.MP.jpg.json`]: data('PXL_2.MP.jpg', at), [`${Y}/PXL_2.MP`]: 2 }, 'PXL_2.MP')).toBe(day(at))
  })

  it('takes the date of the photo of the same name in its folder, and still counts as without data', async () => {
    const tree: Tree = { [`${Y}/IMG_1.HEIC`]: 1, [`${Y}/IMG_1.HEIC.json`]: data('IMG_1.HEIC', at), [`${Y}/IMG_1.MP4`]: 2 }
    const library = await analysed(tree)
    const video = library.items.find((item) => item.video)!
    expect(video).toMatchObject({ taken: day(at), data: false, place: null, favorite: false })
    expect(library.withoutData).toEqual(['Photos from 2019/IMG_1.MP4'])
  })

  it('keeps no date without such a photo: another name, another folder, or a photo without data', async () => {
    expect(await takenOf({ [`${Y}/IMG_1.jpg`]: 1, [`${Y}/IMG_1.jpg.json`]: data('IMG_1.jpg', at), [`${Y}/IMG_2.mp4`]: 2 }, 'IMG_2.mp4')).toBeNull()
    expect(await takenOf({ [`${Y}/IMG_1.jpg`]: 1, [`${Y}/IMG_1.jpg.json`]: data('IMG_1.jpg', at), 'Takeout/Google Photos/Trip/IMG_1.mp4': 2 }, 'IMG_1.mp4')).toBeNull()
    expect(await takenOf({ [`${Y}/IMG_1.jpg`]: 1, [`${Y}/IMG_1.mp4`]: 2 }, 'IMG_1.mp4')).toBeNull()
  })

  it('keeps its own data when it has some', async () => {
    const own = '2018-03-03T10:00:00Z'
    expect(await takenOf({ [`${Y}/a.jpg`]: 1, [`${Y}/a.jpg.json`]: data('a.jpg', at), [`${Y}/a.mp4`]: 2, [`${Y}/a.mp4.json`]: data('a.mp4', own) }, 'a.mp4')).toBe(day(own))
  })

  it('of two photos with data takes the first by name, whatever order they were dropped in', async () => {
    const other = '2019-08-20T10:00:00Z'
    const heic: Tree = { [`${Y}/b.HEIC`]: 1, [`${Y}/b.HEIC.json`]: data('b.HEIC', at) }
    const jpg: Tree = { [`${Y}/b.jpg`]: 2, [`${Y}/b.jpg.json`]: data('b.jpg', other) }
    const video: Tree = { [`${Y}/b.mp4`]: 3 }
    expect(await takenOf({ ...video, ...heic, ...jpg }, 'b.mp4')).toBe(day(at))
    expect(await takenOf({ ...jpg, ...heic, ...video }, 'b.mp4')).toBe(day(at))
  })
})

describe('Google’s UTC time as this computer’s clock', () => {
  it.each([
    ['Europe/Berlin', '2019-01-15T23:30:00Z', '2019-01-16T00:30:00.000Z'],
    ['Europe/Berlin', '2019-07-15T22:30:00Z', '2019-07-16T00:30:00.000Z'],
    ['America/New_York', '2019-01-01T03:00:00Z', '2018-12-31T22:00:00.000Z'],
    ['America/New_York', '2019-07-01T03:00:00Z', '2019-06-30T23:00:00.000Z'],
    ['Asia/Taipei', '2019-03-31T23:00:00Z', '2019-04-01T07:00:00.000Z'],
  ])('%s: %s is %s', (zone, utc, wall) => {
    vi.stubEnv('TZ', zone)
    expect(new Date(wallClock(Date.parse(utc) / 1000)).toISOString()).toBe(wall)
  })
})
