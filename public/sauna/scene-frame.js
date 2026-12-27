import { rooms } from './catalog.js'
import { heatCycle } from './heat.js'
import { insideActor } from './camera.js'
import { roomReactions } from './reactions.js'
import { stageSnack } from './snackPair.js'
import { collectParticipants } from './participants.js'

export function createSceneFrame({
  camera, scene, renderer, me, others, chat, panel, hemi, sun, veil, refract, reducedMotion,
}) {
  const pos = me.position
  const walkers = [], reacting = []
  let id, area, heat, reactions
  const guests = []

  function leave() {
    reactions?.clear()
    walkers.length = reacting.length = guests.length = 0
  }

  function enter(roomId, room) {
    id = roomId
    area = room
    reactions = roomReactions(id, me)
    if (area.breathe && !reducedMotion.matches) area.breathe(me, area.actors)
    heat = rooms[id] ? heatCycle() : null
    if (heat)
      area.root.traverse((o) => {
        if (o.sweat) guests.push(o)
      })
    me.sweat(0, 0, true)
    veil.hidden = !heat
    veil.classList.remove('seated')
    hemi.color.set(0xfff0da)
    sun.color.set(0xffead2)
    if (!heat) refract(camera, null, true)
  }

  function bystanders() {
    return collectParticipants(walkers, area.actors, others)
  }

  function animate(t, elapsed, view, pouring, snack) {
    const { seated: sit, watching, still } = camera.userData
    if (heat) {
      const resting = sit && !watching
      const state = heat(id, pos.x, pos.z, pouring, elapsed, resting, still)
      const glow = state.radiant * (id === 6 ? 0.6 : 1)
      hemi.color.setRGB(1 + 0.16 * glow, 0.87 - 0.12 * glow, 0.7 - 0.22 * glow)
      sun.color.setRGB(1 + 0.13 * glow, 0.823 - 0.09 * glow, 0.644 - 0.16 * glow)
      const glowLevel = glow.toFixed(2)
      if (veil.style.getPropertyValue('--radiant') !== glowLevel)
        veil.style.setProperty('--radiant', glowLevel)
      refract(camera, state, still)
      me.sweat(t, state.skin, still)
      for (const guest of guests) {
        guest.heatLevel = 0.63 + 0.25 * state.steam
        guest.sweat(t + (guest.id % 17), guest.heatLevel, still)
      }
      for (const guest of others.values()) {
        guest.heat ??= heatCycle()
        const other = guest.heat(id, guest.position.x, guest.position.z, pouring, elapsed)
        guest.heatLevel = other.skin
        guest.sweat(t + (guest.id % 17), other.skin, still)
      }
      veil.style.opacity = state.warmth.toFixed(2)
      veil.classList.toggle('seated', resting && state.indoor > 0)
      camera.userData.heat = state
    }
    for (let f of area.updates) f(t, pouring, view, camera)
    const { drink, eggTime, pair } = snack
    const restorePair = pair && stageSnack(pair, camera, area.actors.find(o => o.snackHost), still, id)
    if (pair) me.visible = true
    reactions.update(
      t, view, still,
      collectParticipants(reacting, heat ? guests : area.actors, others, me),
      drink, heat ? camera.userData.heat.skin : 0, pair ? 0 : eggTime, pair,
    )
    return restorePair
  }

  function draw(t, viewer, updateShop) {
    for (const actor of area.actors)
      actor.visible = !insideActor(camera.position, actor.position)
    for (const actor of others.values())
      actor.visible = !insideActor(camera.position, actor.position)
    if (panel.open && panel.classList.contains('closet')) {
      updateShop?.()
      viewer.render(renderer, t)
    } else {
      if (others.size) {
        camera.updateMatrixWorld()
        const pixelScale = renderer.domElement.height * camera.projectionMatrix.elements[5]
        for (const actor of others.values()) actor.updateDetail(camera.matrixWorldInverse.elements, pixelScale)
      }
      renderer.render(scene, camera)
      chat.project(camera, me, others)
    }
  }

  return { enter, leave, bystanders, animate, draw }
}
