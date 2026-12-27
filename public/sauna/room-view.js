import * as T from '/sauna/three.js'
import { coolRooms, rooms } from './catalog.js'
import { themes } from './themes.js'
import { cameraBounds } from './camera.js'

// Keep each room's camera interpolation and collision bounds together.
export function createRoomView({ camera, me, chase, nav, seatHeight, hubZ, stick, reducedMotion }) {
  const pos = me.position
  let id, overview = 0, cinematic = 0, constrainCamera
  function enter(roomId, area) {
    id = roomId
    overview = cinematic = 0
    constrainCamera = cameraBounds(id, area)
  }
  function update(dt, speed, inLobby, watching, pouring, snackFocus) {
    const { sit, path, yaw, pitch } = nav
    const centre = inLobby && Math.hypot(pos.x, pos.z - hubZ) < 1.55
    const survey =
      centre &&
      !sit &&
      !path.length &&
      speed < 0.05 &&
      Math.cos(yaw) > 0.998 &&
      pitch < 0.21 &&
      innerWidth / innerHeight > 1.24
    overview += ((survey ? 1 : 0) - overview) * (1 - Math.exp(-dt * 5))
    if (stick.hidden !== sit) stick.hidden = sit
    let view = yaw
    if (sit) {
      // Keep the eye point stable while the seated head idles and the player looks around.
      camera.position.set(
        pos.x + 0.22 * Math.sin(me.rotation.y),
        seatHeight(pos.x, pos.z) + 0.85,
        pos.z + 0.22 * Math.cos(me.rotation.y),
      )
    } else {
      let portrait = innerWidth < innerHeight
      let distance = portrait ? 3.15 : 3.74
      cinematic += ((pouring ? 1 : 0) - cinematic) * (1 - Math.exp(-dt * 7))
      if (coolRooms[id] && portrait) distance += 1.06
      if (id === 10) distance += 1.4
      if (id === 8) distance += portrait ? 1.46 : 0.72
      if (id === 9)
        distance += T.MathUtils.lerp(
          portrait ? 1.26 : 2.13,
          portrait ? 1.74 : 0.7,
          T.MathUtils.smoothstep(pos.z, 3, 8),
        )
      if (inLobby)
        distance +=
          (portrait ? 2.4 : 2.65) *
          T.MathUtils.smoothstep(pos.z, 17, 22.5) *
          Math.max(0, Math.cos(yaw)) ** 4
      if (inLobby)
        distance += 1.6 * T.MathUtils.smoothstep(Math.abs(pos.x), 3.5, 6) * Math.abs(Math.sin(yaw))
      if (id === 1 || themes[id]) {
        distance += portrait ? 1.64 + cinematic * 1.1 : 0.52
        if (id === 1) distance -= (portrait ? 1.93 : 1.59) * T.MathUtils.smoothstep(-pos.z, 7, 9.1)
      }
      if (id === 0) {
        // Keep the ladle, stones and towel in frame as the camera arcs on phones.
        distance += (portrait ? 0.46 : 0.44) + cinematic * (portrait ? 1.68 : 0.45)
      }
      view = yaw + cinematic * (id === 1 || themes[id] ? 1.24 : id === 0 ? 1.55 : 1.14)
      let offset =
        id === -1
          ? 0
          : (portrait
              ? id === 0
                ? 0.4
                : 0.5
              : id === 1 || themes[id] || id === 0 || id === 9
                ? 1.26
                : 1.01) *
            (1 - cinematic)
      if (coolRooms[id] && portrait) offset = 0.46
      if (id === 11) offset *= -1
      if (id === 10) offset = portrait ? 0.74 : 1.8
      if (id === 8) offset = portrait ? 0.67 : 1.49
      if (id === 9) offset *= 1 - 0.72 * T.MathUtils.smoothstep(pos.z, 3, 8)
      if (inLobby) offset = (portrait ? 0.35 : 0.84) * (1 - T.MathUtils.smoothstep(pos.z, 18, 22.5))
      if (id === 1 || themes[id])
        offset =
          (portrait ? (themes[id] ? 0.67 : 0.56) : 1.76) *
          (1 - cinematic) *
          (1 - 0.57 * T.MathUtils.smoothstep(-pos.z, 7, 9.1))
      if (id === 0 && pos.z < -4) offset *= 0.86
      if (snackFocus > .001) {
        distance = T.MathUtils.lerp(distance, portrait ? 2.25 : 2.96, snackFocus)
        offset *= 1 - snackFocus
      }
      let focus = cinematic * (rooms[id] && portrait ? 0.96 : 1.16)
      let fx = chase.focus.x + offset * Math.cos(yaw) - focus * Math.sin(yaw),
        fz = chase.focus.z - offset * Math.sin(yaw) - focus * Math.cos(yaw)
      camera.position.set(
        fx + distance * Math.sin(view),
        1.08 + distance * Math.tan(pitch + 0.076) + (id === 0 ? 0.21 : 0),
        fz + distance * Math.cos(view),
      )
    }
    let angle = pitch
    if (inLobby && overview > 0.001 && !sit) {
      camera.position.x *= 1 - overview
      camera.position.y = T.MathUtils.lerp(camera.position.y, 4.19, overview)
      camera.position.z = T.MathUtils.lerp(camera.position.z, 25.95, overview)
      angle = T.MathUtils.lerp(pitch, 0.158, overview)
    }
    const sharedView = !sit && (!!coolRooms[id] || id === 10 || id === 8 || (id === 9 && !inLobby))
    const portraitFov = sharedView
      ? 79
      : rooms[id] && !sit
        ? (themes[id] ? 81 : 72) + 5 * cinematic
        : 68
    const fov =
      (innerWidth < innerHeight
        ? portraitFov
        : sharedView || (themes[id] && !sit)
          ? 57
          : id === 0 && !sit
            ? 55
            : 51) + (sit ? 0 : 14 * overview)
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    me.visible = constrainCamera(camera.position, pos, dt, sit)
    camera.rotation.set(-angle, view, 0, 'YXZ')

    camera.userData.seated = sit
    camera.userData.watching = watching
    camera.userData.x = pos.x
    camera.userData.z = pos.z
    camera.userData.still = reducedMotion.matches
    return view
  }
  return { enter, update, showOverview() { overview = 1 } }
}
