// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { get, put, BlobPreconditionFailedError } from '@vercel/blob'
import { postcards } from '../../server/sauna-cards'

vi.mock('@vercel/blob', async (load) => ({
  ...(await load<typeof import('@vercel/blob')>()),
  get: vi.fn(),
  put: vi.fn(),
}))

it('shares a pending list read, invalidates on refresh, and recomputes after a write conflict', async () => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('XAUNA_POSTCARD_PAGES', '')
  try {
    const handle = postcards()
    const request = { op: 'list', key: 'a'.repeat(32), message: 'test', topic: 0, mood: 0, sticker: 0 }
    vi.mocked(get).mockResolvedValue(null)
    const a = handle(request, false)
    const b = handle({ ...request, key: 'b'.repeat(32) }, false)
    expect(get).toHaveBeenCalledTimes(1)
    handle.invalidate()
    const c = handle(request, false)
    expect(get).toHaveBeenCalledTimes(2)
    expect(await Promise.all([a, b, c])).toEqual([{ rows: [] }, { rows: [] }, { rows: [] }])
    vi.mocked(put).mockRejectedValueOnce(new BlobPreconditionFailedError())
    await expect(handle({ ...request, op: 'publish' }, true)).resolves.toEqual({ changed: true })
    expect(put).toHaveBeenCalledTimes(2)
    expect(get).toHaveBeenCalledTimes(4)
  } finally {
    vi.unstubAllEnvs()
  }
})
