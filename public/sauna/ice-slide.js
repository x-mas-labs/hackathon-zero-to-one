export function iceSlide(vx, vz, x, z, yaw, dt) {
  const length = Math.max(1, Math.hypot(x, z))
  const targetX = (x * Math.cos(yaw) + z * Math.sin(yaw)) / length
  const targetZ = (z * Math.cos(yaw) - x * Math.sin(yaw)) / length
  const blend = 1 - Math.exp(-dt * (x || z ? 4 : 2.5))
  vx += (targetX - vx) * blend
  vz += (targetZ - vz) * blend
  return Math.hypot(vx, vz) < 0.02 ? [0, 0] : [vx, vz]
}
