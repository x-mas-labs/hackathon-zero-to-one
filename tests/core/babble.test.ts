import { afterEach, expect, it, vi } from 'vitest'
import { babble } from '../../public/sauna/babble.js'
import { conversation, voice } from '../../public/sauna/talk.js'

afterEach(() => {
  voice.babble = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

function audio() {
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() })
  const node = () => ({ connect: (to: unknown) => to, frequency: param(), gain: param(), Q: param(), start: vi.fn(), stop: vi.fn() })
  return { state: 'running', currentTime: 1, destination: {}, createOscillator: vi.fn(node), createGain: node, createBiquadFilter: node }
}

it('voices letters only, without overlapping, and stays silent when it should', () => {
  const ctx = audio()
  const sounds = () => ctx.createOscillator.mock.calls.length
  for (const letter of [' ', '!', '…']) babble(ctx, letter, 1)
  babble(ctx, '가', 0)
  babble({ ...ctx, state: 'suspended' }, '가', 1)
  expect(sounds()).toBe(0)
  babble(ctx, '가', 1)
  babble(ctx, '나', 1)
  expect(sounds()).toBe(1)
  for (const letter of ['힣', 'A', '7']) {
    ctx.currentTime += 0.1
    babble(ctx, letter, 1)
  }
  expect(sounds()).toBe(4)
})

it('babbles each typed letter and stops when the line is finished early', () => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const heard: string[] = []
  voice.babble = (letter: string) => void heard.push(letter)
  const root = document.body.appendChild(document.createElement('div'))
  void conversation(root).say('어서 와요')
  vi.advanceTimersByTime(34 * 2)
  expect(heard).toEqual(['어', '서'])
  root.querySelector<HTMLElement>('.talk')!.click()
  vi.advanceTimersByTime(1000)
  expect(heard).toEqual(['어', '서'])
})
