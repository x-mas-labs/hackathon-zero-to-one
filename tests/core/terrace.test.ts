import { expect, it } from 'vitest'
import { distantHead, updateFootbath } from '../../public/sauna/scene-detail.js'

it('moves the footbath ripple to all seven seats and preserves shader uniform objects', () => {
  const time = { value: 0 }
  const seat = { value: 20 }
  const uniforms = { time, seat }
  for (let i = -3; i <= 3; i++) {
    const x = i * 1.56
    updateFootbath(uniforms, { x, z: -10.12 }, 3)
    expect(uniforms.seat).toBe(seat)
    expect(seat.value).toBe(x)
    expect(time.value).toBe(3)
  }
  updateFootbath(uniforms, { x: 0, z: -9.45, still: true }, 5)
  expect(uniforms.seat).toBe(seat)
  expect(seat.value).toBe(20)
  expect(time.value).toBe(0)
})

it('switches only tiny remote heads and avoids oscillation as the camera moves', () => {
  const view = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const far = (z: number, distant = false, scale = 1200) =>
    distantHead({ x: 0, y: 0, z }, view, scale, distant)
  expect(far(-22)).toBe(true)
  expect(far(-22, false, 2400)).toBe(false)
  expect(far(-20)).toBe(false)
  expect(far(-20, true)).toBe(true)
  expect(far(-17, true)).toBe(false)
  expect(far(50)).toBe(false)
})
