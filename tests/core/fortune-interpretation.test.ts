import { expect, it, vi } from 'vitest'
import { interpretation } from '../../public/sauna/fortune.js'
import { npc } from '../../public/sauna/npc-lines.js'
import { pairFor, readDate, reading } from '../../public/sauna/saju.js'
import * as detail from '../../public/sauna/saju-detail.js'

it('preserves the full-reading wording for all 15 choices without reanalyzing the chart', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 23, 15))
  const analyze = vi.spyOn(detail, 'analyzeChart')
  try {
    const line = (n: number) => npc('fortune.interpretation.' + n)
    const rhythms = ['새로운 시도를 반기는', '따뜻한 반응에서 힘을 얻는', '일상의 안정감을 아끼는',
      '분명한 기준을 좋아하는', '조용히 관찰하는']
    const day = Math.floor(Date.UTC(2026, 11, 24) / 86400000)
    for (let d = 10; d < 20; d++) {
      const birth = readDate('198010' + d)
      const partner = readDate('199003' + d)
      const full = (feeling: string) => reading(birth, '23:30', partner, feeling, 'seoul')
      const c = full('unsure')
      const contact = full('contact').comfort
      const wonder = full('wonder').comfort
      const prefix = rhythms[Math.floor(c.me.stem / 2)] + line(13)
      const expected = {
        basic: [c.explanation.text, c.comfort + ' ' + c.keepsake, c.heart + ' ' + contact],
        love: [c.heart + ' ' + wonder, contact + ' ' + line(1 + (day + c.me.stem) % 5)],
        reunion: [full('miss').comfort, line(6) + full('settle').comfort, line(7) + contact],
        crush: [wonder, line(8) + contact, line(9) + c.keepsake],
        pair: [c.pair], money: [prefix + line(10)], work: [prefix + line(11)], school: [prefix + line(12)],
      }
      const title = reading(partner).me.title
      analyze.mockClear()
      const { them, pair } = pairFor(c.me.stem, partner)
      expect(them.title).toBe(title)
      for (const [topic, choices] of Object.entries(expected))
        choices.forEach((text, i) => expect(interpretation(c, topic, i, pair)).toBe(text))
      expect(analyze).not.toHaveBeenCalled()
    }
  } finally {
    now.mockRestore()
    analyze.mockRestore()
  }
})
