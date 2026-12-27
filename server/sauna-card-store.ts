import { randomUUID } from 'node:crypto'
import { del, get, put, BlobPreconditionFailedError } from '@vercel/blob'

export type Card = {
  id: number
  created: number
  owner: string
  message: string
  topic: number
  mood: number
  sticker: number
  flags: string[]
}

export const pageSize = 100
export const lifetime = 30 * 86400000
const prefix = 'sauna/' + (process.env.VERCEL_ENV || 'local') + '/'
const root = prefix + 'postcards.json'
const chunk = (id: string) => prefix + 'postcards-v2/' + id + '.json'
const options = {
  access: 'private',
  contentType: 'application/json',
  ttlDays: 30,
  addRandomSuffix: false,
} as const

type Page = {
  file: string
  count: number
  high: number
  low: number
  newest: number
  oldest: number
  topics: number
  owners: string
  // Local, legacy or staged rows only. Never persisted in the index.
  rows?: Card[]
}
type Index = { version: 2; pages: Page[] }
type Snapshot = { pages: Page[]; etag?: string; paged: boolean }

export function page(rows: Card[]): Page {
  const times = rows.map((row) => row.created)
  return {
    file: '',
    high: rows[0].id,
    low: rows.at(-1)!.id,
    count: rows.length,
    newest: Math.max(...times),
    oldest: Math.min(...times),
    topics: rows.reduce((mask, row) => mask | (1 << row.topic), 0),
    // A false positive only costs an extra read. Always check full owner hashes on returned rows.
    owners: rows.map((row) => row.owner.slice(0, 4)).join(''),
    rows,
  }
}

function validRows(value: unknown): value is Card[] {
  return (
    Array.isArray(value) &&
    value.every(
      (c, i) =>
        Number.isSafeInteger(c?.id) &&
        Number.isSafeInteger(c.created) &&
        (!i || value[i - 1].id > c.id) &&
        typeof c.owner === 'string' &&
        c.owner.length >= 4 &&
        typeof c.message === 'string' &&
        Array.isArray(c.flags),
    )
  )
}

async function read(path: string) {
  const data = await get(path, { access: 'private', useCache: false })
  if (!data) return null
  if (data.statusCode !== 200 || !data.blob.etag) throw Error('Postcards unavailable')
  return { value: (await new Response(data.stream).json()) as unknown, etag: data.blob.etag }
}

function legacy(cards: Card[], etag?: string): Snapshot {
  const pages = []
  for (let i = 0; i < cards.length; i += pageSize) pages.push(page(cards.slice(i, i + pageSize)))
  return { pages, etag, paged: false }
}

async function readRoot(): Promise<Snapshot> {
  const data = await read(root)
  if (!data) return legacy([])
  if (validRows(data.value)) return legacy(data.value, data.etag)
  const index = data.value as Index
  if (
    index?.version !== 2 ||
    !Array.isArray(index.pages) ||
    !index.pages.every(
      (p, i) =>
        p &&
        p.rows === undefined &&
        /^[a-f0-9-]{36}$/.test(p.file) &&
        Number.isInteger(p.count) &&
        p.count > 0 &&
        p.count <= pageSize &&
        Number.isSafeInteger(p.high) &&
        Number.isSafeInteger(p.low) &&
        p.high >= p.low &&
        (!i || index.pages[i - 1].low > p.high) &&
        Number.isSafeInteger(p.oldest) &&
        Number.isSafeInteger(p.newest) &&
        p.oldest <= p.newest &&
        Number.isInteger(p.topics) &&
        typeof p.owners === 'string' &&
        p.owners.length === p.count * 4,
    )
  )
    throw Error('Invalid postcard index')
  return { pages: index.pages, paged: true, etag: data.etag }
}

export class MissingPage extends Error {}

async function readPage(p: Page) {
  const data = await read(chunk(p.file))
  // A concurrent writer may have replaced this page. Re-read the root before failing.
  if (!data) throw new MissingPage()
  if (!validRows(data.value) || data.value.length !== p.count) throw Error('Invalid postcard page')
  const meta = page(data.value)
  for (const key of ['high', 'low', 'oldest', 'newest', 'topics', 'owners'] as const)
    if (meta[key] !== p[key]) throw Error('Postcard metadata mismatch')
  return data.value
}

async function discard(files: string[]) {
  // All chunks also expire automatically if cleanup fails or the process stops.
  if (files.length) await del(files.map(chunk)).catch(() => {})
}

async function commit(previous: Snapshot, pages: Page[]) {
  const cas = { ...options, allowOverwrite: !!previous.etag, ifMatch: previous.etag }
  if (!previous.paged && process.env.XAUNA_POSTCARD_PAGES !== '1') {
    await put(root, JSON.stringify(pages.flatMap((p) => p.rows!)), cas)
    return
  }

  const staged: string[] = []
  const next: Index = { version: 2, pages: [] }
  // Publish immutable pages first. Only the root CAS makes them visible to readers.
  try {
    for (let i = 0; i < pages.length; i += 6) {
      const batch = await Promise.allSettled(
        pages.slice(i, i + 6).map(async (p) => {
          if (!p.rows) return p
          const { rows, ...entry } = p
          entry.file = randomUUID()
          await put(chunk(entry.file), JSON.stringify(rows), { ...options, allowOverwrite: false })
          staged.push(entry.file)
          return entry
        }),
      )
      for (const result of batch) {
        if (result.status === 'rejected') throw result.reason
        next.pages.push(result.value)
      }
    }
  } catch (error) {
    await discard(staged)
    throw error
  }
  try {
    await put(root, JSON.stringify(next), cas)
  } catch (error) {
    // A lost response is ambiguous. Never remove chunks the server may have committed.
    if (!(error instanceof BlobPreconditionFailedError) || !staged.length) throw error
    // The SDK may retry a successful PUT after a lost response and then see a stale ETag.
    const latest = await readRoot()
    const live = new Set(latest.pages.map((p) => p.file))
    if (!staged.some((file) => live.has(file))) {
      await discard(staged)
      throw error
    }
    if (!staged.every((file) => live.has(file))) throw Error('Unknown postcard commit outcome')
  }
  const keep = new Set(next.pages.map((p) => p.file))
  await discard(previous.pages.map((p) => p.file).filter((id) => id && !keep.has(id)))
}

export function postcardStore() {
  const remote = Boolean(
    process.env.VERCEL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID,
  )
  let local = legacy([])
  let reading: Promise<Snapshot> | undefined
  const inFlight = new Map<string, Promise<Card[]>>()
  function invalidate() {
    reading = undefined
  }
  return {
    invalidate,
    open(list: boolean) {
      if (!remote) return Promise.resolve(local)
      if (!list) return readRoot()
      if (!reading) {
        const pending = readRoot().finally(() => {
          if (reading === pending) invalidate()
        })
        reading = pending
      }
      return reading
    },
    rows(p: Page) {
      if (p.rows) return Promise.resolve(p.rows)
      let pending = inFlight.get(p.file)
      if (!pending) {
        pending = readPage(p).finally(() => inFlight.delete(p.file))
        inFlight.set(p.file, pending)
      }
      return pending
    },
    async save(previous: Snapshot, pages: Page[]) {
      if (remote) await commit(previous, pages)
      else {
        if (previous !== local) throw new BlobPreconditionFailedError()
        local = { pages, paged: false }
      }
      invalidate()
    },
  }
}
