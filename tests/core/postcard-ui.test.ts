import { fireEvent } from '@testing-library/dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createLetters } from '../../public/sauna/letters.js'
import { postcardRequests } from '../../public/sauna/postcard-requests.js'

const storage = new Map<string, string>()
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => { storage.set(k, v) },
    removeItem: (k: string) => storage.delete(k),
  })
})
afterEach(() => {
  document.body.replaceChildren()
  storage.clear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function inbox() {
  const panel = document.body.appendChild(document.createElement('dialog'))
  const send = vi.fn((_packet: Record<string, unknown>) => true)
  const show = (_title: string, content: string) => {
    panel.open = true
    panel.innerHTML = content
  }
  const celebrate = vi.fn()
  const letters = createLetters({ panel, send, show, solo: () => false, celebrate })
  const $ = (selector: string) => panel.querySelector<HTMLElement>(selector)!
  const reply = async (data: object, request = send.mock.calls.at(-1)![0].request) => {
    letters.receive({ type: 'postcard', request, ...data })
    await Promise.resolve()
  }
  return { letters, $, reply, send, celebrate }
}

const cards = Array.from({ length: 20 }, (_, index) => ({
  id: 50 - index, message: '엽서 ' + (50 - index), sticker: 2, topic: 0, mood: 1, created: Date.now(),
}))

it('ignores late topic results and merges bursts of refresh events', async () => {
  const { letters, $, reply, send } = inbox()
  letters.read()
  fireEvent.change($('select'), { target: { value: '1' } })
  await reply({ rows: [cards[1]] })
  await reply({ rows: [cards[0]] }, 1)
  expect($('#inbox').textContent).toContain('엽서 49')
  expect($('#inbox').textContent).not.toContain('엽서 50')
  for (let i = 0; i < 30; i++) letters.receive({ type: 'refreshCards' })
  await vi.advanceTimersByTimeAsync(300)
  expect(send).toHaveBeenCalledTimes(3)
  expect(send.mock.calls.at(-1)![0]).toMatchObject({ filter: '1' })
  await reply({ rows: [] })
  expect(vi.getTimerCount()).toBe(0)
})

it('preserves earlier pages on a failed read or a refresh and retries the same cursor', async () => {
  const { letters, $, reply, send } = inbox()
  letters.read()
  await reply({ rows: cards })
  $('#inbox button:last-child').click()
  expect(send.mock.calls[1][0].before).toBe(31)
  letters.receive({ type: 'refreshCards' })
  await vi.advanceTimersByTimeAsync(300)
  expect(send).toHaveBeenCalledTimes(2)
  expect($('#refreshInbox').hidden).toBe(false)
  await reply({ error: '일시 오류' })
  expect($('#inbox').textContent).toContain('엽서 50')
  $('#inbox button:last-child').click()
  expect(send.mock.calls[2][0].before).toBe(31)
  await reply({ rows: [{ ...cards[0], id: 30, message: '오래된 글' }] })
  expect($('#inbox').children).toHaveLength(21)
  $('#refreshInbox').click()
  expect(send.mock.calls[3][0].before).toBeUndefined()
  await reply({ rows: [cards[1]] })
  expect($('#refreshInbox').hidden).toBe(true)
  expect($('#inbox').children).toHaveLength(1)
})

it('keeps stamp handlers stable while typing, including after a late publish response', async () => {
  const { letters, $, reply, celebrate } = inbox()
  letters.write()
  const stamp = $('.stamps button:nth-child(3)')
  const handler = stamp.onclick
  stamp.click()
  for (let i = 1; i <= 280; i++) fireEvent.input($('textarea'), { target: { value: '가'.repeat(i) } })
  expect(stamp.onclick).toBe(handler)
  expect(stamp.getAttribute('aria-pressed')).toBe('true')
  expect(JSON.parse(storage.get('xauna.draft')!)).toMatchObject({ message: '가'.repeat(280), sticker: 2 })
  $('#preview').click()
  $('#publish').click()
  $('#edit').click()
  fireEvent.input($('textarea'), { target: { value: '두 번째 초안' } })
  await reply({ changed: true })
  expect(JSON.parse(storage.get('xauna.draft')!).message).toBe('두 번째 초안')
  expect(celebrate).not.toHaveBeenCalled()
})

it('settles pending requests on disconnect and never automatically repeats an uncertain write', async () => {
  const send = vi.fn(() => true)
  const transport = postcardRequests(send, 'test')
  const list = transport.request('list')
  const write = transport.request('publish')
  transport.disconnect()
  await expect(list).resolves.toMatchObject({ error: expect.stringContaining('연결') })
  await expect(write).resolves.toMatchObject({ error: expect.stringContaining('엽서함') })
  expect(vi.getTimerCount()).toBe(0)
  const next = transport.request('delete')
  transport.receive({ type: 'postcard', request: 2, changed: true })
  await vi.advanceTimersByTimeAsync(30000)
  await expect(next).resolves.toMatchObject({ error: expect.stringContaining('엽서함') })
  expect(send).toHaveBeenCalledTimes(3)
})
