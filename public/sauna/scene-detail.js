// Preserve Three's uniform wrappers while moving the ripple to the occupied seat.
export function updateFootbath(uniforms, visitor, time) {
  uniforms.time.value = visitor.still ? 0 : time
  uniforms.seat.value = visitor.z < -9.8 ? visitor.x : 20
}

// Estimate a two-unit avatar's height in drawing-buffer pixels, allowing for its
// nearest surface. Keep full detail around the camera and during close-ups.
export function distantHead(position, view, pixelScale, distant) {
  const depth = -(view[2] * position.x + view[6] * (position.y + 1) + view[10] * position.z + view[14])
  return depth > 1 && pixelScale < (distant ? 72 : 60) * (depth - 1)
}
