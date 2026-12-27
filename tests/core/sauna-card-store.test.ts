// @vitest-environment node
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BlobPreconditionFailedError, del, get, put } from '@vercel/blob'
import { postcards } from '../../server/sauna-cards'
import { lifetime, MissingPage, type Card } from '../../server/sauna-card-store'

vi.mock('@vercel/blob', async (load) => ({
  ...(await load<typeof import('@vercel/blob')>()),
  get: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}))

const key = 'a'.repeat(32),
  other = 'b'.repeat(32)
const owner = (v: string) => createHash('sha256').update(v).digest('hex')
const request = { key, op: 'list', topic: 0, mood: 0, sticker: 0, message: '새 엽서' }
const now = 1800000000000
const root = 'sauna/' + (process.env.VERCEL_ENV || 'local') + '/postcards.json'
const files = new Map<string, { body: string; etag: string }>()
const index = () => JSON.parse(files.get(root)!.body)
const pageKey = (i: number) =>
  root.replace('postcards.json', 'postcards-v2/' + index().pages[i].file + '.json')
let seq = 0
let beforeRead: ((name: string) => Promise<void>) | undefined
let failStage = false,
  ambiguousCommit = false
const metrics = () => ({ gets: 0, readBytes: 0, puts: 0, writtenBytes: 0, deletes: 0 })
let io = metrics()

function save(name: string, body: string) {
  files.set(name, { body, etag: String(++seq) })
}

function seed(count: number, age = 50000) {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: now - i - 1,
    created: now - age - i,
    owner: i === count - 1 ? owner(key) : owner(String(i)),
    message: '오늘도 포근한 하루 보내세요.'.repeat(4),
    topic: i === count - 1 ? 4 : 1,
    mood: 0,
    sticker: 0,
    flags: [],
  }))
  save(root, JSON.stringify(rows))
  return rows
}

function all(): Card[] {
  return index().pages.flatMap((_: unknown, i: number) => JSON.parse(files.get(pageKey(i))!.body))
}

beforeEach(() => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('XAUNA_POSTCARD_PAGES', '1')
  vi.spyOn(Date, 'now').mockReturnValue(now)
  files.clear()
  io = metrics()
  beforeRead = undefined
  failStage = ambiguousCommit = false
  vi.mocked(get).mockImplementation(async (name) => {
    if (typeof name !== 'string') throw Error('Expected pathname')
    await beforeRead?.(name)
    const data = files.get(name)
    io.gets++
    if (!data) return null
    io.readBytes += Buffer.byteLength(data.body)
    return {
      statusCode: 200,
      stream: new Response(data.body).body!,
      blob: { etag: data.etag },
    } as Awaited<ReturnType<typeof get>>
  })
  vi.mocked(put).mockImplementation(async (name, body, options) => {
    if (typeof body !== 'string') throw Error('Expected JSON')
    expect(options).toMatchObject({ access: 'private', addRandomSuffix: false, ttlDays: 30 })
    if (name !== root && failStage && io.puts === 1) throw Error('Chunk upload interrupted')
    const prev = files.get(name)
    if ((prev && !options.allowOverwrite) || prev?.etag !== options.ifMatch)
      throw new BlobPreconditionFailedError()
    io.puts++
    io.writtenBytes += Buffer.byteLength(body)
    save(name, body)
    if (name === root && ambiguousCommit) throw Error('Commit response lost')
    return {} as Awaited<ReturnType<typeof put>>
  })
  vi.mocked(del).mockImplementation(async (names) => {
    io.deletes++
    for (const name of [names].flat()) files.delete(name)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it('converts only on an enabled successful write and retains stable cursors and anonymous ownership', async () => {
  vi.stubEnv('XAUNA_POSTCARD_PAGES', '')
  const rows = seed(201)
  const store = postcards()
  await store({ ...request, op: 'report', key: other, id: rows[0].id }, true)
  expect(Array.isArray(index())).toBe(true)
  vi.stubEnv('XAUNA_POSTCARD_PAGES', '1')
  expect((await store(request, false)).rows).toHaveLength(20)
  expect(Array.isArray(index())).toBe(true)
  await store({ ...request, op: 'report', key: other, id: rows[1].id }, true)
  expect(index().pages.map((p: { count: number }) => p.count)).toEqual([100, 100, 1])
  expect(all().map((c) => c.id)).toEqual(rows.map((c) => c.id))
  expect(all()[0].flags).toEqual([owner(other)])
  const page = await store({ ...request, before: rows[89].id }, false)
  expect(page.rows?.map((c) => c.id)).toEqual(rows.slice(90, 110).map((c) => c.id))
  const mine = await store({ ...request, filter: 'mine' }, false)
  expect(mine.rows).toMatchObject([{ id: rows[200].id, mine: true }])
  expect(mine.rows![0]).not.toHaveProperty('owner')
  expect(mine.rows![0]).not.toHaveProperty('flags')
  const remove = { ...request, op: 'delete', id: rows[200].id }
  expect((await store({ ...remove, key: other }, true)).error).toBeTruthy()
  vi.stubEnv('XAUNA_POSTCARD_PAGES', '')
  expect(await store(remove, true)).toEqual({ changed: true })
  expect(index().version).toBe(2)
  expect(all()).toHaveLength(200)
  expect((await store({ ...request, filter: '4' }, false)).rows).toEqual([])
})

it('keeps legacy data if staging fails and never deletes possibly committed chunks', async () => {
  const legacy = seed(203)
  const store = postcards()
  failStage = true
  await expect(store({ ...request, op: 'publish' }, true)).rejects.toThrow('Chunk upload')
  expect(index()).toEqual(legacy)
  expect(files.size).toBe(1)
  failStage = false
  ambiguousCommit = true
  await expect(store({ ...request, op: 'publish' }, true)).rejects.toThrow('Commit response')
  expect(all()).toHaveLength(204)
  expect((await store(request, false)).rows?.[0].message).toBe('새 엽서')
})

it('preserves committed pages if an SDK retry sees a stale ETag after success', async () => {
  seed(104)
  const upload = vi.mocked(put).getMockImplementation()!
  vi.mocked(put).mockImplementation(async (...args) => {
    const result = await upload(...args)
    if (args[0] === root) throw new BlobPreconditionFailedError()
    return result
  })
  expect(await postcards()({ ...request, op: 'publish' }, true)).toEqual({ changed: true })
  expect(all()).toHaveLength(105)
  expect(io.deletes).toBe(0)
})

it('reopens a stale index after retirement, and fails closed on a missing live chunk', async () => {
  seed(108)
  const reader = postcards(),
    writer = postcards()
  await writer({ ...request, op: 'publish' }, true)
  const retired = pageKey(0)
  beforeRead = async (name) => {
    if (name !== retired) return
    beforeRead = undefined
    await writer({ ...request, op: 'delete', id: now }, true)
  }
  expect((await reader(request, false)).rows?.[0].id).toBe(now - 1)
  files.delete(pageKey(0))
  await expect(reader(request, false)).rejects.toBeInstanceOf(MissingPage)
  expect(index().version).toBe(2)
})

it('skips expired missing pages, filters mixed expiry, and preserves the five second window', async () => {
  const cards = seed(300, lifetime - 150)
  const store = postcards()
  await store({ ...request, op: 'report', id: cards[0].id }, true)
  vi.mocked(Date.now).mockReturnValue(now + 110)
  files.delete(pageKey(1))
  expect((await store({ ...request, before: cards[37].id }, false)).rows?.map((c) => c.id)).toEqual([
    cards[38].id,
    cards[39].id,
  ])
  expect(await store({ ...request, op: 'publish' }, true)).toEqual({ changed: true })
  expect(all()).toHaveLength(41)
  expect((await store({ ...request, op: 'publish' }, true)).error).toContain('5초')
})

it('resolves simultaneous initial migration and report by re-reading the winning root', async () => {
  const cards = seed(104)
  const [posted, flagged] = await Promise.all([
    postcards()({ ...request, op: 'publish' }, true),
    postcards()({ ...request, op: 'report', key: other, id: cards[0].id }, true),
  ])
  expect(posted.changed).toBe(true)
  expect(flagged.reported).toBe(true)
  expect(all()).toHaveLength(105)
  expect(all()[1].flags).toEqual([owner(other)])
  expect(files.size).toBe(index().pages.length + 1)
})

it('measures reads and writes with 5000 live cards before and after the cutover', async () => {
  const cards = seed(5000)
  const store = postcards()
  await store(request, false)
  const old = io
  io = metrics()
  vi.stubEnv('XAUNA_POSTCARD_PAGES', '')
  await store({ ...request, op: 'report', id: cards[2].id }, true)
  const oldUpdate = io
  save(root, JSON.stringify(cards))
  vi.stubEnv('XAUNA_POSTCARD_PAGES', '1')
  io = metrics()
  await store({ ...request, op: 'report', id: cards[5].id }, true)
  const migration = io
  io = metrics()
  await store(request, false)
  const list = io
  io = metrics()
  expect((await store({ ...request, filter: '4' }, false)).rows).toHaveLength(1)
  const topic = io
  io = metrics()
  expect((await store({ ...request, filter: 'mine' }, false)).rows).toHaveLength(1)
  const mine = io
  io = metrics()
  await store({ ...request, op: 'report', id: cards[2].id }, true)
  const update = io
  io = metrics()
  expect((await store({ ...request, op: 'publish', key: other }, true)).error).toContain('가득')
  expect(migration.puts).toBe(51)
  expect(list.gets).toBe(2)
  expect(topic.gets).toBe(2)
  expect(mine.gets).toBeLessThanOrEqual(5)
  expect(list.readBytes).toBeLessThan(old.readBytes / 10)
  expect(update.writtenBytes).toBeLessThan(oldUpdate.writtenBytes / 10)
  expect(update.puts).toBe(2)
  console.info(JSON.stringify({ old, oldUpdate, migration, list, topic, mine, update }))
})
