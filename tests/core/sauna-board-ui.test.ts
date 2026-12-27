import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openStoryBoard, requestStories } from '../../public/sauna/stories.js'
import { mountBoard } from '../../src/SaunaBoard'

const fetchStories = vi.fn()
const storage = { getItem: vi.fn(), setItem: vi.fn() }
let panel: HTMLDialogElement
beforeEach(() => {
  document.body.innerHTML = '<dialog open><div id="boardRoot"></div></dialog>'
  panel = document.querySelector('dialog')!
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('fetch', fetchStories)
})
afterEach(async () => {
  await act(async () => { panel.dispatchEvent(new Event('close')) })
  document.body.replaceChildren()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function open(detail: object) {
  window.addEventListener('xauna-board', e => {
    mountBoard(panel.querySelector('div')!, panel, (e as CustomEvent).detail)
  }, { once: true })
  await act(async () => openStoryBoard(detail))
}
const respond = (stories: unknown[]) => fetchStories.mockResolvedValueOnce(Response.json({ stories }))

it('writes a browser key once across daily, room and exchange requests', async () => {
  const data = new Map<string, string>()
  storage.getItem.mockImplementation(key => data.get(key) ?? null)
  storage.setItem.mockImplementation((key, value) => data.set(key, value))
  respond([])
  await requestStories('daily')
  respond([])
  await open({ room: 0, name: '마음', hz: 396 })
  respond([])
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '새로고침' })))
  respond([])
  await requestStories('exchange')
  const headers = fetchStories.mock.calls.map(([, req]) => req.headers)
  expect(headers.map(h => h['x-sauna-room'])).toEqual(['daily', '0', '0', 'exchange'])
  expect(new Set(headers.map(h => h['x-story-key'])).size).toBe(1)
  expect(storage.setItem).toHaveBeenCalledTimes(1)
})

it('keeps caller-specific errors and does not retry a timed-out write', async () => {
  vi.useFakeTimers()
  fetchStories.mockResolvedValueOnce(Response.json({ error: '이미 답변이 도착했어요.' }, { status: 409 }))
  await expect(requestStories('exchange', { action: 'comment' })).rejects.toThrow('이미 답변')
  fetchStories.mockImplementationOnce((_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason))
  }))
  const check = expect(requestStories('daily', { action: 'write' })).rejects.toThrow('목록을 확인')
  await vi.advanceTimersByTimeAsync(12000)
  await check
  expect(fetchStories).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('aborts the panel request on close and ignores late data', async () => {
  let finish!: (r: Response) => void
  fetchStories.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await open({ exchange: true })
  await act(async () => { panel.dispatchEvent(new Event('close')) })
  expect(fetchStories.mock.calls[0][1].signal.aborted).toBe(true)
  await act(async () => finish(Response.json({ stories: [] })))
  expect(panel.textContent).toBe('')
})

it('keeps anonymous posts usable across all three screens with storage blocked', async () => {
  storage.getItem.mockImplementation(() => { throw new DOMException('blocked') })
  storage.setItem.mockImplementation(() => { throw new DOMException('blocked') })
  respond([])
  await open({ exchange: true })
  respond([{ id: '1', mine: true, body: '한 줄 고민입니다', comments: [] }])
  fireEvent.change(screen.getByLabelText('나의 한 줄 고민'), { target: { value: '한 줄 고민입니다' } })
  await act(async () => fireEvent.click(screen.getByText('익명으로 고민 보내기')))
  screen.getByText('한 줄 고민입니다')
  respond([])
  await requestStories('daily')
  respond([])
  await requestStories(3)
  expect(fetchStories).toHaveBeenCalledTimes(4)
  expect(new Set(fetchStories.mock.calls.map(([, req]) => req.headers['x-story-key'])).size).toBe(1)
  expect(document.querySelectorAll('#storageNotice')).toHaveLength(1)
})
