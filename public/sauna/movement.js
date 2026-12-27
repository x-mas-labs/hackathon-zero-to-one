import { iceSlide } from './ice-slide.js'
import { coolRooms } from './catalog.js'

function hitsObstacle(obstacles, x, z) {
  for (const [left, right, north, south] of obstacles) {
    if (x > left - 0.21 && x < right + 0.21 && z > north - 0.21 && z < south + 0.21) return true
  }
  return false
}

export function walkable(area, id, themed, x, z) {
  return (
    Math.abs(x) < area.w - 0.33 &&
    z < area.d - 0.79 &&
    z > -(area.north ?? area.d) + 0.33 &&
    (id !== 0 || z < 4.24) &&
    (id !== 9 || (z > -3.67 && z < 25.98 && (z > 4.36 || Math.abs(x) < 5.65))) &&
    !hitsObstacle(area.obstacles, x, z) &&
    (id === 10
      ? Math.hypot(x, z) > 2.84
      : id === 9
        ? Math.hypot(x, z + 0.43) > 1.39
        : id === -1 ||
          !!coolRooms[id] ||
          Math.hypot(x, z + 1) > (id === 8 ? 1.48 : id === 1 || themed ? 1.35 : 1.14))
  )
}

// Input events and the animation loop share this state. Standing up can
// immediately change yaw or position, so read them again after onWalk().
export function createMovement({ me, panel, allowed, onWalk, chase, nudge }) {
  const pos = me.position
  const nav = {
    keys: {}, jx: 0, jz: 0, glideX: 0, glideZ: 0,
    yaw: 0, pitch: 0.16, lookedAt: -Infinity, sit: false,
    path: [], arrivalYaw: null, faceRoute, step,
  }
  function faceRoute(id, blend) {
    const next = id === 1 ? nav.path[0] : nav.path[Math.min(12, nav.path.length - 1)]
    if (!next || Math.hypot(pos.x - next.x, pos.z - next.z) < 0.42) return
    const delta = Math.atan2(pos.x - next.x, pos.z - next.z) - nav.yaw
    nav.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * blend
  }

  function step(id, now, dt, pouring, bystanders) {
    let x = nav.jx + !!(nav.keys.KeyD || nav.keys.ArrowRight) - !!(nav.keys.KeyA || nav.keys.ArrowLeft),
      z = nav.jz + !!(nav.keys.KeyS || nav.keys.ArrowDown) - !!(nav.keys.KeyW || nav.keys.ArrowUp)
    let stepLimit = Infinity
    if (x || z || panel.open) {
      nav.path.length = 0
      nav.arrivalYaw = null
    }
    if (nav.path.length) {
      if (id === 9 || id === 8 || id === 1) faceRoute(id, 1 - Math.exp(-dt * 4))
      let p = nav.path[0],
        dx = p.x - pos.x,
        dz = p.z - pos.z,
        d = Math.hypot(dx, dz)
      if (d < 0.065) {
        nav.path.shift()
        if ((id === 9 || id === 8) && !nav.path.length && nav.arrivalYaw != null) {
          nav.yaw = nav.arrivalYaw
          nav.pitch = 0.12
          me.rotation.y = nav.yaw + Math.PI
          nav.arrivalYaw = null
        }
        if (id === 1 && !nav.path.length) {
          nav.yaw = 0
          me.rotation.y = Math.PI
          nav.pitch = pos.z < -7 ? 0.16 : 0.159
        }
      }
      if (d > 0.015) {
        stepLimit = d
        let a = Math.atan2(dx, dz) - nav.yaw
        x = Math.sin(a)
        z = Math.cos(a)
      }
    }
    if (id === 12 && !nav.path.length && !panel.open && !nav.sit) {
      ;[nav.glideX, nav.glideZ] = iceSlide(nav.glideX, nav.glideZ, x, z, nav.yaw, dt)
      x = nav.glideX * Math.cos(nav.yaw) - nav.glideZ * Math.sin(nav.yaw)
      z = nav.glideX * Math.sin(nav.yaw) + nav.glideZ * Math.cos(nav.yaw)
    } else nav.glideX = nav.glideZ = 0
    const speed = Math.hypot(x, z)
    if (speed > 0.05 && !panel.open) {
      onWalk()
      let a = nav.yaw + Math.atan2(x, z),
        step = Math.min(stepLimit, dt * (id === 12 ? 3.9 : 3.2) * Math.min(1, speed))
      let nx = pos.x + Math.sin(a) * step,
        nz = pos.z + Math.cos(a) * step
      if (nav.path.length && !allowed(nx, pos.z) && !allowed(pos.x, nz)) nav.path.length = 0
      if (allowed(nx, pos.z)) pos.x = nx
      if (allowed(pos.x, nz)) pos.z = nz
      me.rotation.y +=
        Math.atan2(Math.sin(a - me.rotation.y), Math.cos(a - me.rotation.y)) * (1 - Math.exp(-dt * 11))
    }
    // Routes steer the view themselves, and a manual look wins for a second after the drag.
    nav.yaw += chase.update(pos, nav.yaw, dt, !nav.path.length && now - nav.lookedAt > 1000, nav.sit)
    if (!nav.sit && !pouring && !nav.path.length) {
      const push = nudge(pos, bystanders(), dt)
      const { x: fromX, z: fromZ } = pos
      if (push.x && allowed(pos.x + push.x, pos.z)) pos.x += push.x
      if (push.z && allowed(pos.x, pos.z + push.z)) pos.z += push.z
      chase.shift(pos.x - fromX, pos.z - fromZ)
    }
    return speed
  }
  return nav
}
