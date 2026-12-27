// @vitest-environment node
import { randomUUID, createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { get, put } from '@vercel/blob'
import stories from '../../api/stories'
import scores from '../../api/scores'

vi.mock('@vercel/blob', () => ({ get: vi.fn(), put: vi.fn() }))
beforeEach(() => vi.stubEnv('BLOB_STORE_ID', 'test'))
afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})
function stored(rows: unknown[]) {
  vi.mocked(get).mockResolvedValueOnce({
    statusCode: 200, blob: { etag: 'v1' }, stream: new Response(JSON.stringify(rows)).body,
  } as Awaited<ReturnType<typeof get>>)
}
async function read(player: string, board = true) {
  const req = {
    method: board ? 'GET' : 'POST', url: '/api/scores?game=egg',
    headers: board ? { 'x-sauna-room': 'exchange', 'x-story-key': player }
      : { 'x-player': player, 'x-score': '240', 'x-elapsed': '4000' },
  } as unknown as IncomingMessage
  const end = vi.fn()
  const res = { setHeader: vi.fn(), end, writeHead: vi.fn().mockReturnThis() } as unknown as ServerResponse
  await (board ? stories : scores)(req, res)
  expect(res.writeHead).not.toHaveBeenCalled()
  return JSON.parse(end.mock.calls[0][0])
}

it('shares one Blob read without leaking a paired story to a third reader, then reads fresh', async () => {
  const key = randomUUID()
  const entry = { id: 'a', body: 'private', created: Date.now(), hidden: [] }
  stored([{ ...entry, owner: createHash('sha256').update('exchange:' + key).digest('hex'),
    up: [], down: [], comments: [{ ...entry, owner: 'second' }] }])
  const [self, other] = await Promise.all([read(key), read(randomUUID())])
  expect(get).toHaveBeenCalledTimes(1)
  expect(self.stories[0]).toMatchObject({ mine: true, body: 'private' })
  expect(other.stories).toEqual([])
  stored([])
  expect((await read(key)).stories).toEqual([])
  expect(get).toHaveBeenCalledTimes(2)
})

it('joins identical concurrent completions, and avoids writes below the board limit', async () => {
  const key = randomUUID()
  stored([])
  const [one, two] = await Promise.all([read(key, false), read(key, false)])
  expect(one).toEqual(two)
  expect(one.mine.rank).toBe(1)
  expect(get).toHaveBeenCalledTimes(1)
  expect(put).toHaveBeenCalledTimes(1)
  stored(Array.from({ length: 1000 }, (_, i) => ({ owner: String(i), score: 300, elapsed: 3000 })))
  expect((await read(key, false)).mine).toBeNull()
  expect(put).toHaveBeenCalledTimes(1)
})
