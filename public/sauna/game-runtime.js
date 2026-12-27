// Avoid serializing unchanged poses, but send a full snapshot on a new socket,
// every two seconds, and immediately after resuming a suspended tab.
export function posePublisher() {
  let last = null, wire, sentAt = -Infinity, checkedAt = -Infinity, connection
  return (socket, now, sample) => {
    if (socket.readyState !== 1) return
    const due = socket !== connection || now - sentAt >= 2000
    if (!due && now - checkedAt <= 85) return
    checkedAt = now
    const pose = sample()
    const changed = !last || pose.length !== last.length || pose.some((v, i) => v !== last[i])
    if (!changed && !due) return
    if (changed) {
      wire = JSON.stringify(pose)
      last = pose
    }
    socket.send(wire)
    sentAt = now
    connection = socket
  }
}

export async function optionalFonts(fonts, names) {
  if (!fonts?.load) return
  let timer
  try {
    await Promise.race([
      Promise.allSettled([
        fonts.load('50px Jua', '주파수 싸우나 로비로 공용 휴게실 오늘의 ' + names),
        fonts.load('50px Jua', '639 Hz'),
        fonts.load('500 24px Desk', '로비'),
      ]),
      new Promise(resolve => { timer = setTimeout(resolve, 1500) }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export function openMailLink(location, history, open) {
  const url = new URL(location.href)
  if (url.searchParams.get('mailbox') !== 'inbox') return
  url.searchParams.delete('mailbox')
  history.replaceState(history.state, '', url)
  open()
}

// Snapshot before applying reactions so each seated actor's world matrix is
// read at most once. A seat can be near only in its own or a neighboring cell.
export function seatProximity(makePoint) {
  const points = new WeakMap()
  const near = new Set()
  const range = 2.4
  return actors => {
    const seated = actors.filter(a => a.seated)
    near.clear()
    for (const actor of seated) {
      if (!points.has(actor)) points.set(actor, makePoint())
      actor.getWorldPosition(points.get(actor))
    }
    // In small rooms a compact pair scan costs less than building spatial buckets.
    if (seated.length <= 32) {
      for (let i = 0; i < seated.length; i++) {
        const point = points.get(seated[i])
        for (let j = 0; j < i; j++) {
          if (point.distanceToSquared(points.get(seated[j])) < range ** 2) {
            near.add(seated[i])
            near.add(seated[j])
          }
        }
      }
      return near
    }
    const cells = new Map()
    for (const actor of seated) {
      const point = points.get(actor)
      const x = Math.floor(point.x / range)
      const z = Math.floor(point.z / range)
      for (let i = x - 1; i <= x + 1; i++) {
        for (let j = z - 1; j <= z + 1; j++) {
          const neighbors = cells.get(i + ',' + j)
          if (!neighbors) continue
          for (const neighbor of neighbors) {
            if (point.distanceToSquared(points.get(neighbor)) < range ** 2) {
              near.add(actor)
              near.add(neighbor)
            }
          }
        }
      }
      const cell = x + ',' + z
      if (!cells.has(cell)) cells.set(cell, [])
      cells.get(cell).push(actor)
    }
    return near
  }
}

// Spread reconnects after a shared outage. Short-lived handshakes must not
// reset the delay, or a failing server will see every client retry in lockstep.
export function reconnectSchedule(connect, random = Math.random) {
  let timer, openedAt, failures = 0
  function retry() {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    connect()
  }
  return {
    opened(now) {
      openedAt = now
    },
    closed(now) {
      if (timer !== undefined) return
      if (openedAt !== undefined && now - openedAt >= 15000) failures = 0
      openedAt = undefined
      const delay = Math.min(25000, 2000 * 2 ** failures)
      failures = Math.min(failures + 1, 4)
      timer = setTimeout(retry, delay * (0.8 + random() * 0.4))
    },
    online: retry,
  }
}
