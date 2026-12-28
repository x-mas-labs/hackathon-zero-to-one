import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { mount as tarot } from '../../src/readings/Tarot'
import { mount as jyotish } from '../../src/readings/Jyotish'
import { birthClock } from '../../public/sauna/birth-clock.js'
import { readDate } from '../../public/sauna/saju.js'

let dispose: () => void
function open(mount: typeof tarot) {
  const node = document.body.appendChild(document.createElement('div'))
  const back = vi.fn()
  const saved = { date: '1998-03-14', time: '11:30' }
  const visitBirthday = vi.fn(() => saved)
  act(() => { dispose = mount(node, { back, visitBirthday, readDate, birthClock }) })
  return { back, visitBirthday, saved }
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
afterEach(() => {
  act(() => dispose())
  document.body.replaceChildren()
})

it('edits only a copy of the visit birthday and omits the pada without a time', () => {
  const { back, saved } = open(jyotish)
  expect(screen.getByLabelText('양력 생년월일')).toHaveValue(saved.date)
  click('내 연애 별자리 보기')
  expect(screen.getByText(/웃타라 팔구니.*4파다/)).toBeVisible()
  click('생일과 시간 다시 입력')
  const input = screen.getByLabelText('양력 생년월일')
  fireEvent.change(input, { target: { value: '20240230' } })
  click('내 연애 별자리 보기')
  expect(screen.getByRole('alert')).toBeVisible()
  fireEvent.change(input, { target: { value: '20240409' } })
  fireEvent.change(screen.getByLabelText(/태어난 시간/), { target: { value: '' } })
  click('내 연애 별자리 보기')
  expect(screen.getByText('물고기자리 또는 양자리')).toBeVisible()
  expect(screen.queryByText(/파다/)).toBeNull()
  expect(saved).toEqual({ date: '1998-03-14', time: '11:30' })
  click('손목키로 돌아가기')
  expect(back).toHaveBeenCalledOnce()
})

it.each(['재회', '짝사랑', '새 인연'])('keeps three distinct choices in order and clears them when reshuffling for %s', topic => {
  const { visitBirthday } = open(tarot)
  click(new RegExp('^' + topic))
  click(/^1번 카드$/)
  click('22번 카드')
  click(/^1번 카드 · 1번째 선택$/)
  expect(screen.getByRole('button', { name: '22번 카드 · 1번째 선택' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: /카드 펼치기/ })).toBeDisabled()
  click(/^3번 카드$/)
  click(/^6번 카드$/)
  expect(screen.getByRole('button', { name: '2번 카드' })).toBeDisabled()
  click(/카드 펼치기/)
  const names = screen.getAllByText(/방향$/).map(node => node.textContent?.split(' · ')[0])
  expect(new Set(names).size).toBe(3)
  click('새로 섞고 질문 고르기')
  click(new RegExp('^' + topic))
  expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(22)
  expect(visitBirthday).not.toHaveBeenCalled()
})

it('keeps the spread and its orientation across the full size viewer and image failures', () => {
  open(tarot)
  click(/^짝사랑/)
  for (const number of [7, 13, 22]) click(number + '번 카드')
  expect(document.querySelector('.tarotPrint')).toBeNull()
  click(/카드 펼치기/)
  const visible = () => [...document.querySelectorAll<HTMLImageElement>('.tarotCard:not([hidden]) .tarotPrint')]
    .map(img => [img.src, img.alt, img.dataset.reversed])
  const spread = visible()
  expect(new Set(spread.map(([url]) => url)).size).toBe(3)
  fireEvent.click(screen.getAllByRole('button', { name: /그림 크게 보기/ })[0])
  expect(visible()).toEqual([spread[0]])
  click('이전 카드')
  expect(visible()).toEqual([spread[2]])
  fireEvent.error(screen.getByAltText(spread[2][1]!))
  expect(screen.getByText('그림을 불러오지 못했어요.')).toBeVisible()
  click('다음 카드')
  expect(visible()).toEqual([spread[0]])
  click('다음 카드')
  expect(visible()).toEqual([spread[1]])
  click('세 장 함께 보기')
  expect(visible()).toEqual(spread)
})
