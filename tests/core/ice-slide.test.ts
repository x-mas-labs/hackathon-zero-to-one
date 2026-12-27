import { expect, it } from 'vitest'
import { iceSlide } from '../../public/sauna/ice-slide.js'

it('accelerates, coasts and stops relative to the camera', () => {
  let [x, z] = iceSlide(0, 0, 0, 1, 0, 0.1)
  expect(z).toBeGreaterThan(0)
  expect(z).toBeLessThan(1)
  ;[x, z] = iceSlide(x, z, 0, 0, 0, 0.1)
  expect(z).toBeGreaterThan(0)
  for (let i = 0; i < 30; i++) [x, z] = iceSlide(x, z, 0, 0, 0, 0.1)
  expect([x, z]).toEqual([0, 0])
  const turned = iceSlide(0, 0, 0, 1, Math.PI / 2, 0.1)
  expect(turned[0]).toBeGreaterThan(0)
  expect(turned[1]).toBeCloseTo(0)
})
