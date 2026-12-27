import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearVisitReadings, enableShelf, historyRows, legacyReading, removeRows, writeRows } from '../../public/sauna/reading-storage.js'

const data = new Map<string,string>()
const line = { id: 'basic', code: 'exact', text: '한 사람의 풀이' }
beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: (k:string) => data.get(k) ?? null,
    setItem: (k:string,v:string) => data.set(k,v),
    removeItem: (k:string) => data.delete(k),
  })
})
afterEach(() => {
  clearVisitReadings()
  data.clear()
  vi.unstubAllGlobals()
})
it('clears guest history on checkout and never lists unowned device records', () => {
  data.set('xauna.readings.v1',JSON.stringify([line]))
  expect(historyRows()).toEqual([])
  expect(legacyReading('other')).toBeUndefined()
  expect(legacyReading('exact')).toEqual(line)
  writeRows([line])
  expect(historyRows()).toEqual([line])
  clearVisitReadings()
  expect(historyRows()).toEqual([])
})
it('persists only after confirmation and isolates account changes, deletion and logout', async () => {
  let user = 'a'
  const changed = vi.fn()
  const api = { currentGoogleUser: async () => user, onAccountChange: vi.fn() }
  writeRows([line])
  await enableShelf(api,'a',changed)
  user = 'b'
  api.onAccountChange.mock.calls[0][0](user)
  expect(changed).toHaveBeenCalledOnce()
  expect(historyRows()).toEqual([])
  await expect(enableShelf(api,'a',changed)).rejects.toThrow()
  await enableShelf(api,'b',changed)
  expect(historyRows()).toEqual([])
  clearVisitReadings()
  user = 'a'
  await enableShelf(api,'a',changed)
  expect(historyRows()).toEqual([line])
  removeRows()
  expect(historyRows()).toEqual([])
})

it('does not transfer a visit when the owner changes during verification', async () => {
  const stop = vi.fn()
  const api = { currentGoogleUser: async () => 'a', onAccountChange: vi.fn(() => stop) }
  writeRows([line])
  const pending = enableShelf(api, 'a', vi.fn())
  const callback = vi.mocked(api.onAccountChange).mock.calls[0] as unknown as [(user: string) => void]
  callback[0]('b')
  await expect(pending).rejects.toThrow()
  expect(stop).toHaveBeenCalledOnce()
  expect(data.has('xauna.readings.user.a')).toBe(false)
})
