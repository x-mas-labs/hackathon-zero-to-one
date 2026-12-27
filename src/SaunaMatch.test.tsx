import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RoomState } from './christmas/Room'

const google = vi.hoisted(() => ({
  onAccountChange: vi.fn(), currentGoogleUser: vi.fn(), requireGoogle: vi.fn(), signOutGoogle: vi.fn(), cancelGoogle: vi.fn(), client: null,
}))
const pairing = vi.hoisted(() => ({
  readSeason: vi.fn(), readPaired: vi.fn(), sealPaired: vi.fn(), requestPaired: vi.fn(), deletePaired: vi.fn(),
}))
vi.mock('./christmas/google', () => google)
vi.mock('./christmas/pairing', () => pairing)

const letter = { id: '1', self: '김**', partner: '이**', place: 'cafe', sealedAt: '2026-12-24T00:00:00Z' }
const box = (room: RoomState | null) => ({ letters: { A: letter }, room })
async function open() {
  const { mountMatch } = await import('./SaunaMatch')
  const panel = document.createElement('dialog')
  const root = panel.appendChild(document.createElement('div'))
  render(<div ref={(node) => { node?.append(panel) }} />)
  panel.setAttribute('open', '')
  await act(async () => mountMatch(root, panel))
}
const click = (name: string) =>
  act(async () => { fireEvent.click(screen.getByRole('button', { name })) })

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('VITE_MEMORY_MODE', 'paired')
  google.currentGoogleUser.mockResolvedValue('me')
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

it('stays closed outside the two-account mode without asking the server', async () => {
  vi.stubEnv('VITE_MEMORY_MODE', 'demo')
  const { matchStatus } = await import('./SaunaMatch')
  expect(await matchStatus()).toEqual({ open: false })
  expect(pairing.readSeason).not.toHaveBeenCalled()
})

it('reports whether a memory is already kept', async () => {
  pairing.readSeason.mockResolvedValue({ state: 'collecting', expires_at: '2027-01-10' })
  pairing.readPaired.mockResolvedValue(box({ state: 'unavailable' }))
  const { matchStatus } = await import('./SaunaMatch')
  expect(await matchStatus()).toEqual({ open: true, until: '2027-01-10', signedIn: true, kept: true })
})

it('asks before anything else when nobody is signed in', async () => {
  google.currentGoogleUser.mockResolvedValue(null)
  await open()
  screen.getByRole('button', { name: 'Google로 로그인' })
  expect(pairing.readPaired).not.toHaveBeenCalled()
})

it('opens the chat only after accepting, and sends a line', async () => {
  pairing.readPaired.mockResolvedValue(box({ state: 'candidate', room: 'r' }))
  pairing.requestPaired.mockResolvedValue({ state: 'connected', room: 'r', messages: [{ mine: false, code: 'text:오랜만이야' }] })
  await open()
  expect(screen.queryByLabelText('메시지')).toBeNull()
  await click('대화하고 싶어요')
  expect(pairing.requestPaired).toHaveBeenLastCalledWith('me', 'accept', undefined, 'r')
  screen.getByText('오랜만이야')
  fireEvent.change(screen.getByLabelText('메시지'), { target: { value: ' 안녕 ' } })
  await click('보내기')
  expect(pairing.requestPaired).toHaveBeenLastCalledWith('me', 'send', 'text:안녕', 'r')
  expect((screen.getByLabelText('메시지') as HTMLInputElement).value).toBe('')
})

it('confirms before deleting a kept memory', async () => {
  pairing.readPaired.mockResolvedValue(box({ state: 'unavailable' }))
  pairing.deletePaired.mockResolvedValue({ letters: {}, room: { state: 'unavailable' } })
  await open()
  await click('맡긴 추억 지우기')
  expect(pairing.deletePaired).not.toHaveBeenCalled()
  await click('추억 지우기')
  expect(pairing.deletePaired).toHaveBeenCalledWith('me', letter.sealedAt)
  screen.getByText('아직 맡긴 추억이 없어요')
})

it('keeps reunions and crushes on separate tabs', async () => {
  pairing.readPaired.mockResolvedValue(box({ state: 'unavailable' }))
  await open()
  screen.getByText('추억을 잘 맡아 두고 있어요')
  expect(screen.getByRole('button', { name: '재회' }).getAttribute('aria-pressed')).toBe('true')
  await click('썸')
  expect(screen.queryByText('추억을 잘 맡아 두고 있어요')).toBeNull()
  screen.getByText('보관함을 열지 못했어요')
})

it('clears drafts immediately and ignores a delayed send across an account switch', async () => {
  const connected = { state: 'connected' as const, room: 'r', messages: [{ mine: false, code: 'text:이전 대화' }] }
  pairing.readPaired.mockResolvedValueOnce(box(connected)).mockResolvedValue({ letters: {} })
  let finish!: (value: typeof connected) => void
  pairing.requestPaired.mockReturnValue(new Promise(resolve => { finish = resolve }))
  await open()
  fireEvent.change(screen.getByLabelText('메시지'), { target: { value: '임시 초안' } })
  await click('보내기')
  google.currentGoogleUser.mockResolvedValue('next')
  await act(async () => google.onAccountChange.mock.calls[0][0]('next'))
  expect(screen.queryByText('이전 대화')).toBeNull()
  expect(screen.queryByDisplayValue('임시 초안')).toBeNull()
  await screen.findByText('아직 맡긴 추억이 없어요')
  await act(async () => finish(connected))
  expect(screen.queryByText('이전 대화')).toBeNull()
  expect(screen.queryByLabelText('메시지')).toBeNull()
})

it('does not resurrect a mailbox after a sign-out during the first read', async () => {
  let finish!: (value: ReturnType<typeof box>) => void
  pairing.readPaired.mockReturnValue(new Promise(resolve => { finish = resolve }))
  await open()
  await act(async () => google.onAccountChange.mock.calls[0][0](null))
  await act(async () => finish(box({ state: 'candidate', room: 'r' })))
  screen.getByRole('button', { name: 'Google로 로그인' })
  expect(screen.queryByText('두 사람의 추억이 만났어요')).toBeNull()
})

it('shows an unresolved payment only while the matching owner is signed in', async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'xauna.pendingMail.me' ? 'order' : null })
  try {
    pairing.readPaired.mockResolvedValue({ letters: {} })
    await open()
    await click('같은 주문 다시 확인')
    screen.getByText(/확인이 지연/)
    await act(async () => google.onAccountChange.mock.calls[0][0](null))
    expect(screen.queryByText('같은 주문 다시 확인')).toBeNull()
    expect(screen.queryByText(/확인이 지연/)).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})
