// Walking uses the room's actors. Reactions in hot rooms use every sweating
// character instead. Retain the supplied order and release departed guests.
export function collectParticipants(buffer, locals, remote, self) {
  if (!self && !remote.size) {
    if (buffer.length) buffer.length = 0
    return locals
  }
  let i = 0
  if (self) buffer[i++] = self
  for (const actor of locals) buffer[i++] = actor
  for (const actor of remote.values()) buffer[i++] = actor
  if (buffer.length > i) buffer.length = i
  return buffer
}
