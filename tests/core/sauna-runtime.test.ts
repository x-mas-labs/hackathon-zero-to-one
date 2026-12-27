import { afterEach, expect, it, vi } from 'vitest'
import { openMailLink, optionalFonts, posePublisher, seatProximity, reconnectSchedule } from '../../public/sauna/game-runtime.js'
import { resilientStorage } from '../../public/sauna/safe-storage.js'
import { restClock } from '../../public/sauna/rest.js'

vi.mock('../../public/sauna/accessories.js', () => ({ products: [['핀', 1], ['백팩', 2]] }))
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps the current visit usable after denied storage access, with one notice', () => {
  const notice = vi.fn()
  const store = resilientStorage(() => { throw new DOMException('blocked', 'SecurityError') }, notice)
  expect(store.getItem('shirt')).toBeNull()
  store.setItem('shirt', 5)
  expect(store.getItem('shirt')).toBe('5')
  store.removeItem('shirt')
  expect(store.getItem('shirt')).toBeNull()
  expect(notice).toHaveBeenCalledOnce()
})

it('keeps quota failures in memory until a later successful write', () => {
  const notice = vi.fn()
  const native = {
    getItem: () => 'old',
    setItem: vi.fn().mockImplementationOnce(() => { throw new DOMException('full', 'QuotaExceededError') }),
  }
  const store = resilientStorage(() => native, notice)
  store.setItem('time', 2000)
  expect(store.getItem('time')).toBe('2000')
  store.setItem('time', 3000)
  expect(native.setItem).toHaveBeenLastCalledWith('time', '3000')
  expect(notice).toHaveBeenCalledOnce()
})

it('allows missing, rejected or hanging fonts without blocking the welcome screen', async () => {
  vi.useFakeTimers()
  await optionalFonts(undefined, '')
  await optionalFonts({ load: () => Promise.reject(Error('404')) }, '')
  const done = vi.fn()
  const fonts = optionalFonts({ load: () => new Promise(() => {}) }, '').then(done)
  await vi.advanceTimersByTimeAsync(1500)
  await fonts
  expect(done).toHaveBeenCalledOnce()
})

it('preserves the final 7 seconds after changing rooms and ignores damaged legacy saves', () => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
  window.sessionStorage.setItem('xauna.rest.v1', '{')
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  const rest = restClock(vi.fn(), vi.fn(), vi.fn())
  rest.enter(1)
  clock.mockReturnValue(7000)
  rest.enter(9)
  expect(window.localStorage.getItem('xauna.minutes.ms.1')).toBe('7000')
})

it('sends changes, full heartbeats and fresh socket snapshots without idle pose floods', () => {
  const send = vi.fn()
  const socket = { readyState: 1, send }
  const pose = posePublisher()
  const still = () => [1, 2, 3, 0, 0, 0, 0, 0, 1, 0, 0]
  for (let t = 0; t < 60000; t += 100) pose(socket, t, still)
  expect(send).toHaveBeenCalledTimes(30)
  pose(socket, 60000, () => [...still(), 1])
  pose(socket, 60100, still)
  pose(socket, 60200, () => [2, ...still().slice(1)])
  pose({ ...socket }, 60201, () => [2, ...still().slice(1)])
  expect(send).toHaveBeenCalledTimes(34)
  expect(send).toHaveBeenLastCalledWith(JSON.stringify([2, ...still().slice(1)]))
})

it('projects each seated avatar once and matches the original strict 2.4 distance test', () => {
  const point = () => ({
    x: 0, y: 0, z: 0,
    distanceToSquared(p: {x:number; y:number; z:number}) {
      return (p.x - this.x) ** 2 + (p.y - this.y) ** 2 + (p.z - this.z) ** 2
    },
  })
  const close = seatProximity(point)
  const actor = (x: number, z: number, seated = true) => ({
    seated, getWorldPosition: vi.fn((p) => Object.assign(p, { x, z })),
  })
  const seats = [actor(-1, -1), actor(0, 0), actor(2.4, 0), actor(0, 0, false)]
  expect([...close(seats)]).toEqual(expect.arrayContaining(seats.slice(0, 2)))
  expect(seats.map(s => s.getWorldPosition.mock.calls.length)).toEqual([1, 1, 1, 0])
  expect(close(seats).size).toBe(2)
  const overflow = Array.from({ length: 92 }, (_, i) => actor(10 + i * 3, 7))
  expect(close([...seats, ...overflow]).size).toBe(2)
  seats[1].seated = false
  expect(close(seats).size).toBe(0)
})

it('opens an inbox link once and preserves unrelated query and fragment state', () => {
  const open = vi.fn()
  const loc = { href: 'https://xauna.app/?x=1&mailbox=inbox#hall' }
  const history = { state: { id: 7 }, replaceState: (_: object, __: string, url: URL) => { loc.href = url.href } }
  openMailLink(loc, history, open)
  openMailLink(loc, history, open)
  expect(loc.href).toBe('https://xauna.app/?x=1#hall')
  expect(open).toHaveBeenCalledOnce()
})

it('backs off across short handshakes and keeps just one pending reconnect', () => {
  vi.useFakeTimers()
  const connect = vi.fn()
  const retry = reconnectSchedule(connect, () => 0.5)
  const times: number[] = []
  vi.setSystemTime(0)
  connect.mockImplementation(() => {
    times.push(Date.now())
    retry.opened(Date.now())
    retry.closed(Date.now())
    retry.closed(Date.now())
  })
  retry.closed(0)
  vi.advanceTimersByTime(60000)
  expect(times).toEqual([2000, 6000, 14000, 30000, 55000])
  expect(vi.getTimerCount()).toBe(1)
})

it('reconnects immediately after the network returns and resets only after a stable connection', () => {
  vi.useFakeTimers()
  const connect = vi.fn()
  const retry = reconnectSchedule(connect, () => 0)
  retry.closed(0)
  retry.online()
  retry.online()
  expect(connect).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
  retry.opened(1)
  retry.closed(15001)
  vi.advanceTimersByTime(1599)
  expect(connect).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1)
  expect(connect).toHaveBeenCalledTimes(2)
})
