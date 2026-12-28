import { afterEach, expect, it, vi } from 'vitest'
import { birthClock } from '../../public/sauna/birth-clock.js'
import { registerWristReading, visitPanel } from '../../public/sauna/visit.js'
import { chart, lunarSector, longitudes, moment } from '../../src/readings/sky'
import { arcana, questions, shuffle } from '../../src/readings/deck'

// Independent Swiss Ephemeris 2.10.03, SIDM_LAHIRI, FLG_SIDEREAL | FLG_MOSEPH.
// Each row starts with local Korean civil time (including summer / half-hour offsets).
it.each([
  [2000, 1, 1, '21:00', 199.470553, 217.712576, 256.515697],
  [1998, 3, 14, '11:30', 159.392398, 283.811961, 329.477079],
  [1988, 6, 10, '14:00', 3.423176, 60.265814, 55.797569],
  [1955, 12, 21, '13:00', 320.980847, 272.908983, 245.281527],
  [2024, 4, 9, '03:00', 354.988035, 340.232576, 355.191569],
] as const)('matches the independent sidereal reference in %i', (year, month, date, clock, moon, venus, sun) => {
  const sky = longitudes(moment({ year, month, date }, clock, birthClock))
  for (const [key, expected] of Object.entries({ moon, venus, sun })) {
    const difference = Math.abs(sky[key as keyof typeof sky] - expected)
    if (process.env.XAUNA_BENCH) console.log(year, key, difference)
    expect(difference).toBeLessThan(0.02)
  }
})

it('preserves dates across midnight and withholds a lunar quarter when time is unknown', () => {
  const birth = { year: 2024, month: 4, date: 9 }
  expect(moment(birth, '03:00', birthClock).toISOString()).toBe('2024-04-08T18:00:00.000Z')
  expect(chart(birth, '03:00', birthClock)).toMatchObject({ moon: [11], lunar: { star: 26, pada: 3 } })
  expect(chart(birth, '', birthClock)).toMatchObject({ moon: [11, 0], lunar: undefined })
})

it('splits the 27 lunar mansions into 108 quarters without gaps', () => {
  for (let i = 0; i < 108; i++)
    expect(lunarSector((i + 0.5) * 360 / 108)).toEqual({ star: Math.floor(i / 4), pada: i % 4 + 1 })
})

it('deals 22 unique cards and fixes each orientation and interpretation before selection', () => {
  for (const n of [0, 0.25, 0.5, 0.9999]) {
    const deck = shuffle(() => n)
    expect(new Set(deck.map(card => card.name)).size).toBe(22)
    for (const card of deck) {
      expect(card.reversed).toBe(n < 0.5)
      expect(card.reading).toBe(arcana[card.index][n < 0.5 ? 2 : 1])
    }
  }
  expect(questions.map(q => q.places.length)).toEqual([3, 3, 3])
})

afterEach(() => { document.body.replaceChildren() })

it('exposes nothing by default and ignores a late lazy import after the visitor leaves', async () => {
  const dialog = document.body.appendChild(document.createElement('dialog'))
  function show(_title: string, content: string) {
    dialog.innerHTML = content
    dialog.open = true
  }
  visitPanel(dialog, '123', show)
  expect(dialog.textContent).not.toMatch(/연애 타로|인도 점성술/)
  const mount = vi.fn()
  let resolve!: (value: { mount: typeof mount }) => void
  const ready = new Promise<{ mount: typeof mount }>(done => { resolve = done })
  registerWristReading('연애 타로', () => ready)
  visitPanel(dialog, '123', show)
  const button = [...dialog.querySelectorAll('button')].find(b => b.textContent === '연애 타로')!
  button.click()
  expect(dialog.querySelector('#wristReading')).toBeTruthy()
  dialog.open = false
  dialog.dispatchEvent(new Event('close'))
  resolve({ mount })
  await ready
  expect(mount).not.toHaveBeenCalled()
  visitPanel(dialog, '123', show, true)
  expect(dialog.textContent).not.toContain('연애 타로')
})

it('maps each major arcana number to its own original print and Korean caption', async () => {
  const { illustrations } = await import('../../src/readings/tarot-art')
  expect(illustrations).toHaveLength(arcana.length)
  expect(new Set(illustrations.map(art => art.caption)).size).toBe(22)
  for (const [index, art] of illustrations.entries()) {
    expect(art.url).toContain('/rws1909/' + String(index).padStart(2, '0') + '.jpg')
    expect(art.caption).toMatch(/[가-힣]/)
  }
})
