import { expect, it, vi } from 'vitest'
import { chaseCamera } from '../../public/sauna/camera.js'
import { createMovement, walkable } from '../../public/sauna/movement.js'
import { collectParticipants } from '../../public/sauna/participants.js'

function visitor(allowed = (_x: number, _z: number) => true) {
  const me = { position: { x: 0, z: 0 }, rotation: { y: 0 } }
  const panel = { open: false }
  const chase = chaseCamera()
  const nudge = vi.fn(() => ({ x: 0, z: 0 }))
  const onWalk = vi.fn()
  const bystanders = vi.fn(() => [])
  const nav = createMovement({ me, panel, allowed, onWalk, chase, nudge })
  const step = (room = 9, now = 2000, pouring = false) =>
    nav.step(room, now, 0.05, pouring, bystanders)
  return { me, panel, chase, nudge, onWalk, bystanders, nav, step }
}

it('cancels a route on manual input and caps diagonal travel at walking speed', () => {
  const { nav, step, me } = visitor()
  nav.path = [{ x: -1, z: 1 }]
  nav.arrivalYaw = 1.2
  nav.keys.KeyW = nav.keys.ArrowRight = true
  step()
  expect(nav.path).toEqual([])
  expect(nav.arrivalYaw).toBeNull()
  expect(me.position.x).toBeCloseTo(-me.position.z)
  expect(Math.hypot(me.position.x, me.position.z)).toBeCloseTo(0.16)
})

it('arrives without overshoot and faces the selected hall door', () => {
  const { nav, step, me, bystanders } = visitor()
  nav.path = [{ x: 0, z: -0.1 }]
  nav.arrivalYaw = -Math.PI / 2
  step()
  expect(me.position.z).toBeCloseTo(-0.1)
  expect(bystanders).not.toHaveBeenCalled()
  step()
  expect(nav.path).toHaveLength(0)
  expect(nav.yaw).toBe(-Math.PI / 2)
  expect(me.rotation.y).toBeCloseTo(Math.PI / 2)
  expect(nav.pitch).toBe(0.12)
})

it('slides along an unblocked axis and keeps the look direction after a drag', () => {
  const { nav, step, me } = visitor(x => x <= 0)
  nav.keys.KeyD = nav.keys.KeyW = true
  nav.lookedAt = 1900
  step()
  step(9, 2050)
  expect(me.position.x).toBe(0)
  expect(me.position.z).toBeLessThan(0)
  expect(nav.yaw).toBe(0)
})

it('uses the restored heading in the same frame when walking out of a seat', () => {
  const { nav, step, me, onWalk } = visitor()
  nav.sit = true
  nav.keys.ArrowUp = true
  onWalk.mockImplementation(() => {
    nav.sit = false
    nav.yaw = -Math.PI / 2
  })
  step()
  expect(me.position.x).toBeCloseTo(0.16)
  expect(me.position.z).toBeCloseTo(0)
})

it('preserves ice momentum until opening a panel and stops it on room changes', () => {
  const { nav, step, panel, me } = visitor()
  nav.jz = -1
  step(12)
  nav.jz = 0
  const z = me.position.z
  step(12)
  expect(me.position.z).toBeLessThan(z)
  panel.open = true
  expect(step(12)).toBe(0)
  expect(nav.glideZ).toBe(0)
  panel.open = false
  nav.jz = 1
  step(12)
  nav.jz = 0
  expect(step(11)).toBe(0)
  expect(nav.glideZ).toBe(0)
})

it('skips crowd work when seated or pouring, then nudges without rotating', () => {
  const { nav, step, me, nudge, bystanders } = visitor()
  nav.sit = true
  step()
  nav.sit = false
  step(9, 2050, true)
  expect(bystanders).not.toHaveBeenCalled()
  nudge.mockReturnValue({ x: 0.05, z: 0 })
  step()
  step()
  expect(me.position.x).toBeCloseTo(0.1)
  expect(nav.yaw).toBe(0)
})

it('keeps the same room and obstacle bounds for routing and manual movement', () => {
  const area = { w: 8, d: 27, obstacles: [[1, 2, 2, 3]] }
  expect(walkable(area, 9, false, 0, 4.09)).toBe(true)
  expect(walkable(area, 9, false, 6, 4.09)).toBe(false)
  expect(walkable(area, 9, false, 0, 25.99)).toBe(false)
  expect(walkable(area, 11, false, 0, -1)).toBe(true)
  expect(walkable(area, 1, false, 0, -1)).toBe(false)
  expect(walkable(area, 11, false, 0.8, 2.5)).toBe(false)
  expect(walkable(area, 11, false, 0.78, 2.5)).toBe(true)
})

it('keeps actor ordering, replaces departed peers, and releases stale references', () => {
  const peers = new Map([[1, 'first'], [2, 'second']])
  const actors = ['npc']
  const walkers: string[] = []
  const reactions: string[] = []
  expect(collectParticipants(walkers, actors, peers)).toBe(walkers)
  expect(walkers).toEqual(['npc', 'first', 'second'])
  peers.delete(1)
  peers.set(3, 'third')
  expect(collectParticipants(reactions, ['hot'], peers, 'me')).toBe(reactions)
  expect(reactions).toEqual(['me', 'hot', 'second', 'third'])
  peers.clear()
  expect(collectParticipants(walkers, actors, peers)).toBe(actors)
  expect(walkers).toEqual([])
  expect(collectParticipants(reactions, [], peers, 'me')).toEqual(['me'])
})
