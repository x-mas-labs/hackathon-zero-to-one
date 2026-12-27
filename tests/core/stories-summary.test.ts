// @vitest-environment node
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { get } from '@vercel/blob'
import stories from '../../api/stories'

vi.mock('@vercel/blob', () => ({ get: vi.fn(), put: vi.fn() }))
afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})
const key = randomUUID()
const other = randomUUID()
const text = '가'.repeat(79) + '🧖' + '스포일러'
const write = { action: 'write', title: '안녕', category: '후기', body: text }
const list = '?view=summary'
const detail = (id: string) => list + '&detail=' + id
async function request(player: string, query = list, body?: object, room = '3', status = 200) {
  const req = {
    url: '/api/stories' + query,
    method: body ? 'POST' : 'GET', body,
    headers: { 'content-type': 'application/json', 'x-sauna-room': room, 'x-story-key': player },
  } as unknown as IncomingMessage
  const end = vi.fn()
  const res = { setHeader: vi.fn(), writeHead: vi.fn().mockReturnThis(), end } as unknown as ServerResponse
  await stories(req, res)
  expect(vi.mocked(res.writeHead).mock.calls[0]?.[0] ?? 200).toBe(status)
  const raw = end.mock.calls[0][0]
  expect(raw).not.toContain(player)
  return JSON.parse(raw)
}

it('keeps detail and summary consistent across voting, comments, hiding and removal', async () => {
  const { detail: created, stories: rows } = await request(key, list, write)
  const id = created.id
  expect(created).toMatchObject({ body: text, mine: true, comments: [] })
  expect(rows[0]).toMatchObject({ id, body: '가'.repeat(79) + '🧖', commentCount: 0 })
  expect(rows[0]).not.toHaveProperty('comments')
  const voted = await request(other, detail(id), { action: 'up', id })
  expect(voted.detail).toMatchObject({ vote: 'up', mine: false })
  expect(voted.stories[0]).toMatchObject({ up: 1, vote: 'up' })
  const comment = await request(other, detail(id), { action: 'comment', id, body: '할 말' })
  const commentId = comment.detail.comments[0].id
  expect(comment.stories[0].commentCount).toBe(1)
  const hidden = await request(key, detail(id), { action: 'report', id, commentId })
  expect(hidden.detail.comments).toEqual([])
  expect(hidden.stories[0].commentCount).toBe(0)
  expect(hidden.detail.vote).toBeNull()
  const legacy = await request(other, '')
  expect(legacy.stories[0]).toEqual(comment.detail)
  expect((await request(other, detail(id), undefined, '2')).detail).toBeNull()
  expect(await request(other, detail(id), { action: 'report', id })).toEqual({ stories: [], detail: null })
  expect(await request(other, detail(id))).toEqual({ stories: [], detail: null })
  expect(await request(key, detail(id), { action: 'remove', id })).toEqual({ stories: [], detail: null })
})

it('validates a detail id before writing and expires the thread at 24 hours', async () => {
  await request(key, detail('invalid'), write, '4', 400)
  expect(await request(key, list, undefined, '4')).toEqual({ stories: [] })
  const { detail: created } = await request(key, list, write, '4')
  const now = vi.spyOn(Date, 'now').mockReturnValue(created.created + 86400000)
  try {
    expect(await request(key, detail(created.id), undefined, '4')).toEqual({ stories: [], detail: null })
  } finally {
    now.mockRestore()
  }
})

it('keeps daily and private exchanges separate even when given a summary query', async () => {
  const daily = await request(key, list, { action: 'write', category: '하루 한 줄', keyNumber: '021', body: '하루' }, 'daily')
  expect(daily.stories[0]).toEqual({ id: expect.any(String), author: '021', body: '하루', mine: true })
  const q = await request(key, list, { action: 'write', category: '한 줄 고민', body: '고민' }, 'exchange')
  const id = q.stories[0].id
  await request(other, list, { action: 'comment', id, body: '대답' }, 'exchange')
  expect(await request(randomUUID(), detail(id), undefined, 'exchange')).toEqual({ stories: [] })
})

it('projects a full board into short previews with only the requested discussion', async () => {
  vi.stubEnv('BLOB_STORE_ID', 'mock')
  const entry = (length: number) => ({
    id: randomUUID(), author: '익명 ABCD', body: '가'.repeat(length),
    owner: 'someone-else', created: Date.now(), hidden: [],
  })
  const fixture = Array.from({ length: 160 }, () => ({
    ...entry(500), title: '첫 번째 이야기', category: '자유게시판',
    up: [['voter', Date.now()]], down: [],
    comments: Array.from({ length: 10 }, () => entry(80)),
  }))
  const raw = JSON.stringify(fixture)
  vi.mocked(get).mockResolvedValueOnce({
    statusCode: 200, blob: { etag: 'test' }, stream: new Response(raw).body,
  } as Awaited<ReturnType<typeof get>>)
  const [full, short, opened] = await Promise.all([
    request(key, ''), request(key), request(other, detail(fixture[119].id)),
  ])
  expect(get).toHaveBeenCalledTimes(1)
  const size = (x: unknown) => Buffer.byteLength(JSON.stringify(x))
  expect(short.stories).toHaveLength(160)
  expect(short.stories.every((s: { commentCount: number }) => s.commentCount === 10)).toBe(true)
  expect(short.detail).toBeUndefined()
  expect(opened.detail).toEqual(full.stories[119])
  expect(opened.stories).toEqual(short.stories)
  expect(size(short)).toBeLessThan(size(full) * 0.1)
  if (process.env.XAUNA_BENCH) console.log({ full: size(full), summary: size(short), withDetail: size(opened) })
})
