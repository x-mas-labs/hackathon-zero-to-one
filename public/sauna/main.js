import { checkIn, visitPanel, wrist } from './visit.js'
import { roomReactions } from './reactions.js'
import { heatCycle } from './heat.js'
import { shimmer } from './shimmer.js'
import { crowd } from './crowd.js'
import { cameraBounds, chaseCamera, insideActor } from './camera.js'
const chase = chaseCamera()
const nudge = crowd()
let lookedAt = -Infinity
import { soundtrack, masterLevel } from './music.js'
import { babble } from './babble.js'
import { voice } from './talk.js'
import { crush } from './crush.js'
import { createChat } from './chat.js'
let hasWish = false,
  released = 0
import { reunion } from './reunion.js'
import { tide } from './tide.js'
let shore,
  watching = false
import * as T from '/sauna/three.js'
import { rooms, roomHz } from './catalog.js'
import { sets, towels } from './costumes.js'
import { avatar, group, dispose, cyl, ball, box, mesh, draw } from './art.js'
const $ = (id) => document.getElementById(id),
  world = $('world'),
  panel = $('panel'),
  action = $('action'),
  stick = $('stick')
const icon = (s) => '<i style="--icon:url(/sauna/icons/' + s + '.svg)"></i>'
const renderer = new T.WebGLRenderer({ canvas: world, antialias: true })
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(51, 1, 0.045, 80)
const refract = shimmer(scene)
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const veil = document.createElement('div')
veil.id = 'saunaHeat'
veil.setAttribute('aria-hidden', 'true')
for (let i = 0; i < 4; i++) veil.append(document.createElement('i'))
world.after(veil)
scene.background = new T.Color(0x45231a)
function resize() {
  renderer.setPixelRatio(Math.min(1.6, devicePixelRatio))
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.fov = innerWidth < innerHeight ? 68 : 51
  camera.updateProjectionMatrix()
}
resize()
window.onresize = resize
const hemi = new T.HemisphereLight(0xfff0da, 0xf6ad8e, 1.78)
scene.add(hemi)
let sun = new T.DirectionalLight(0xffead2, 1.86)
scene.add(sun)
sun.position.set(4, 7, 4)
await Promise.all([
  document.fonts.load('50px Jua', '재회 짝사랑 찜질방 639 Hz 528 Hz'),
  document.fonts.load('500 24px Desk', '입장'),
])
// Register before check-in so the first tap can unlock audio on mobile.
let quiet = localStorage.getItem('xauna.muted') === '1'
let ctx
const gestures = ['pointerdown', 'touchend', 'keydown', 'click']
function unlockSound() {
  if (quiet || !window.AudioContext) return
  ctx ??= new AudioContext()
  if (ctx.state === 'running') {
    for (const event of gestures) window.removeEventListener(event, unlockSound, true)
    return
  }
  ctx
    .resume()
    .then(() => {
      if (ctx.state === 'running') unlockSound()
    })
    .catch(() => {}) // Keep the gesture listeners until playback is allowed.
}
if (!quiet) for (const event of gestures) window.addEventListener(event, unlockSound, true)
voice.babble = (letter) => {
  if (!quiet && ctx) babble(ctx, letter, (localStorage.songVolume ?? $('songVolume').value) / 100)
}
const { number: keyNumber, room: id, result } = await checkIn(renderer)
const keyButton = document.createElement('button')
keyButton.id = 'visitKey'
keyButton.setAttribute('aria-label', keyNumber + '번 손목키 · 사주와 인연')
keyButton.innerHTML = wrist(keyNumber)
keyButton.onclick = () => visitPanel(panel, keyNumber, show, id)
$('hud').append(keyButton)
let shirt = Number(localStorage.shirt) || 0,
  towel = Number(localStorage.towel) || 0
if (!sets[shirt]) shirt = 0
if (!towels[towel]) towel = 0
const look = localStorage.avatarLook === '1' ? 1 : 0
const me = avatar(scene, shirt, towel, look),
  pos = me.position
let yaw = 0,
  pitch = 0.16,
  sit = false,
  target,
  keys = {},
  jx = 0,
  jz = 0,
  pourEnd = 0,
  toastTimer,
  master,
  player,
  track,
  ws,
  others = new Map(),
  lastSend = 0
let ladle = group(scene)
box(ladle, 0, 0, 0.32, 0.048, 0.045, 0.73, 0xc27c45)
const cup = group(ladle, 0, 0, 0.746)
cup.rotation.x = 1.02
const rim = new T.LatheGeometry(
  [
    [0, -0.092],
    [0.105, -0.088],
    [0.15, -0.046],
    [0.16, 0.082],
    [0.147, 0.09],
    [0.127, 0.071],
    [0.118, -0.032],
    [0.1, -0.054],
    [0, -0.054],
  ].map((p) => new T.Vector2(...p)),
  40,
)
cup.add(new T.Mesh(rim, new T.MeshStandardMaterial({ color: 0xbf7338, side: T.DoubleSide })))
cyl(cup, 0, 0.051, 0, 0.132, 0.011, 0xf7cfa0)
let stream = group(scene)
const water = new T.MeshStandardMaterial({
  color: 0xffecde,
  emissive: 0xffcdae,
  emissiveIntensity: 0.75,
  roughness: 0.13,
  transparent: true,
  opacity: 0.76,
  depthWrite: false,
})
for (let j = 0; j < 42; j++) ball(stream, 0, 0, 0, 0.017, 0.021, 0.017, water)
function notify(msg) {
  $('toast').textContent = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').textContent = ''), 2400)
}
const equipped = [0, 1].map((k) => {
  const code = Number(localStorage.getItem('xauna.equipped.' + k))
  return rooms[code - 1] && localStorage.getItem('xauna.item.' + (code - 1) + '.' + k) !== null ? code : 0
})
me.accessorize(...equipped)
cyl(me.hand, 0, -0.308, 0, 0.088, 0.071, 0xf05d28)
cyl(me.hand, 0.085, -0.31, 0, 0.058, 0.021, 0xff7638).rotateZ(Math.PI / 2)
cyl(me.hand, 0.098, -0.31, 0, 0.048, 0.009, 0xffe3b7).rotateZ(Math.PI / 2)
const mixer = $('mixer')
const volume = $('songVolume')
volume.value = localStorage.songVolume ?? volume.value
function adjustMix() {
  volume.nextElementSibling.textContent = volume.value + '%'
  const level = quiet ? 0 : (masterLevel * volume.valueAsNumber) / 100
  if (ctx) master.gain.setTargetAtTime(level, ctx.currentTime, 0.064)
}
volume.oninput = () => {
  localStorage.songVolume = volume.value
  adjustMix()
}
document.addEventListener('pointerdown', (e) => {
  if (!mixer.contains(e.target)) mixer.hidden = true
})
function music() {
  mixer.hidden = true
  if (!quiet && !player) {
    unlockSound()
    if (!ctx) return
    master = ctx.createGain()
    master.gain.value = 0
    master.connect(ctx.destination)
    shore = tide(ctx, master)
    player = soundtrack(ctx, master)
  }
  if (!player) return
  adjustMix()
  track?.stop()
  track = null
  if (quiet) return
  const hz = roomHz(id)
  track = player.play(id, hz)
  $('nowPlaying').textContent = track.title + (hz ? '  ·  ' + hz + ' Hz' : '')
}
function hiss() {
  if (!ctx || quiet) return
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let j = 0; j < data.length; j++) data[j] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    level = ctx.createGain(),
    t = ctx.currentTime
  noise.buffer = buffer
  filter.frequency.setValueAtTime(2800, t)
  filter.frequency.exponentialRampToValueAtTime(480, t + 2.9)
  level.gain.setValueAtTime(0, t)
  level.gain.linearRampToValueAtTime(0.48, t + 0.23)
  level.gain.exponentialRampToValueAtTime(0.0001, t + 3)
  noise.connect(filter).connect(level).connect(master)
  noise.start()
}
function tools() {
  $('tools').innerHTML = [
    [quiet ? 'volume-x' : 'volume-2', '소리'],
    ['door-open', '퇴장'],
  ]
    .map(([i, l]) => '<button title="' + l + '" aria-label="' + l + '">' + icon(i) + '</button>')
    .join('')
  const [soundButton, exitButton] = $('tools').children
  soundButton.setAttribute('aria-pressed', String(!quiet))
  soundButton.onclick = () => {
    quiet = !quiet
    localStorage.setItem('xauna.muted', quiet ? '1' : '0')
    if (!quiet && player) unlockSound()
    music()
    tools()
    if (quiet) notify('소리 꺼짐')
    else mixer.hidden = false
  }
  exitButton.onclick = end
}
function wear(i, j) {
  shirt = i
  towel = j
  localStorage.shirt = shirt
  localStorage.towel = towel
  me.dress(shirt, towel)
}
const chat = createChat({
  room: id,
  outfit: () => ({ shirt, towel, accessories: [...equipped] }),
  wear(i, j, extras) {
    wear(i, j)
    let missing = false
    extras.forEach((code, k) => {
      if (code && localStorage.getItem('xauna.item.' + (code - 1) + '.' + k) === null) missing = true
      else equipped[k] = code
    })
    me.accessorize(...equipped)
    return !missing
  },
  icon,
  notify,
  stop: reset,
  send(packet) {
    if (ws.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify(packet))
    return true
  },
})
// Decorative, room-specific Celsius reading (frequency / 10), not a heat simulation.
function addRoomThermometer(area, roomId) {
  const hz = rooms[roomId]?.[1]
  if (!Number.isFinite(hz)) return
  const temp = hz / 10
  const back = area.d
  const gauge = group(area.root, -1.65, 2.02, back - 0.052, Math.PI)
  const mineral = draw(256, 256, (c, w, h) => {
    c.fillStyle = '#b2aaa0'
    c.fillRect(0, 0, w, h)
    let seed = 1781
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 8500; i++) {
      c.fillStyle = i % 2 ? '#5b514c34' : '#fff6e65e'
      c.fillRect(rand() * w, rand() * h, 0.5 + rand() * 1.8, 0.5 + rand() * 1.8)
    }
  })
  // Asymmetric rounded mineral-stone droplet, like a real sauna thermometer.
  const shape = new T.Shape()
  shape.moveTo(0.18, 0.62)
  shape.bezierCurveTo(0.225, 0.34, 0.4, 0.21, 0.4, -0.035)
  shape.bezierCurveTo(0.4, -0.27, 0.24, -0.405, 0, -0.405)
  shape.bezierCurveTo(-0.26, -0.405, -0.41, -0.25, -0.41, -0.025)
  shape.bezierCurveTo(-0.41, 0.245, -0.1, 0.51, 0.18, 0.62)
  shape.closePath()
  const casing = new T.ExtrudeGeometry(shape, {
    depth: 0.063,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.019,
    bevelSegments: 4,
    curveSegments: 32,
  })
  const pos = casing.attributes.position,
    uv = casing.attributes.uv
  for (let j = 0; j < uv.count; j++) uv.setXY(j, (pos.getX(j) + 0.45) / 0.9, (pos.getY(j) + 0.46) / 1.13)
  const stone = new T.MeshStandardMaterial({
    map: mineral,
    bumpMap: mineral,
    bumpScale: 0.004,
    roughness: 0.88,
  })
  mesh(gauge, casing, stone, 0, 0, 0)
  const dial = draw(512, 512, (c, w, h) => {
    const center = 256
    const face = c.createRadialGradient(188, 135, 24, center, center, 300)
    face.addColorStop(0, '#fff1d9')
    face.addColorStop(0.82, '#eadbc2')
    face.addColorStop(1, '#d2bda0')
    c.fillStyle = face
    c.fillRect(0, 0, w, h)
    const angle = (value) => Math.PI * (0.75 + (1.5 * value) / 100)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineCap = 'round'
    c.strokeStyle = '#51463c'
    c.fillStyle = '#382e28'
    c.font = '600 39px sans-serif'
    for (let value = 0; value <= 100; value += 5) {
      const a = angle(value),
        major = value % 20 === 0
      const inner = major ? 191 : value % 10 === 0 ? 202 : 211
      c.lineWidth = major ? 6 : 3
      c.beginPath()
      c.moveTo(center + Math.cos(a) * inner, center + Math.sin(a) * inner)
      c.lineTo(center + Math.cos(a) * 227, center + Math.sin(a) * 227)
      c.stroke()
      if (major) c.fillText(String(value), center + Math.cos(a) * 165, center + Math.sin(a) * 165)
    }
    c.font = '600 55px sans-serif'
    c.fillText(temp.toFixed(1) + '°C', center, 416)
    // The needle shares the exact same scale as the printed tick marks.
    const a = angle(temp)
    const dx = Math.cos(a),
      dy = Math.sin(a)
    c.fillStyle = '#8b2935'
    c.beginPath()
    c.moveTo(center + 188 * dx, center + 188 * dy)
    c.lineTo(center - 19 * dx + 11 * dy, center - 19 * dy - 11 * dx)
    c.lineTo(center - 19 * dx - 11 * dy, center - 19 * dy + 11 * dx)
    c.closePath()
    c.fill()
  })
  const porcelain = new T.MeshStandardMaterial({
    map: dial,
    roughness: 0.8,
    emissive: 0xffffff,
    emissiveMap: dial,
    emissiveIntensity: 0.12,
  })
  cyl(gauge, 0, 0, 0.081, 0.327, 0.027, 0x67584a).rotateX(Math.PI / 2)
  mesh(gauge, new T.CircleGeometry(0.312, 64), porcelain, 0, 0, 0.098)
  mesh(gauge, new T.TorusGeometry(0.316, 0.012, 8, 64), stone, 0, 0, 0.098)
  const brass = new T.MeshStandardMaterial({ color: 0xbf9565, metalness: 0.35, roughness: 0.42 })
  ball(gauge, 0, 0, 0.112, 0.028, 0.028, 0.017, brass)
}

const area = id === 0 ? reunion(scene, false) : crush(scene, false)
if (id === 1) addRoomThermometer(area, id)
const reactions = roomReactions(id, me)
if (area.breathe && !reducedMotion.matches) area.breathe(me, area.actors)
const heat = heatCycle()
const guests = []
area.root.traverse((o) => {
  if (o.sweat) guests.push(o)
})
me.sweat(0, 0, true)
const constrainCamera = cameraBounds(id, area)
document.body.classList.add('dusk', id === 0 ? 'reunion' : 'blossom')
hemi.color.set(0xfffcf4)
hemi.groundColor.set(0xc3b9aa)
hemi.intensity = id === 1 ? 1.3 : 1.26
sun.intensity = id === 0 ? 1.68 : 1.86
sun.color.set(id === 1 ? 0xffeee1 : 0xffdfbf)
sun.position.set(4, 7, id === 0 ? -5 : 4)
scene.background.set(id === 0 ? 0x39253f : 0x45231a)
const portrait = innerWidth < innerHeight
pos.set(id === 1 ? (portrait ? -0.77 : -1.96) : portrait ? -1.05 : -1.32, 0, id === 1 ? 1.19 : 1.15)
me.rotation.y = Math.PI
if (id === 1) pitch = portrait ? 0.24 : 0.159
tools()
music()
notify(result)
$('where').innerHTML =
  '<span class="brand-pill"><img src="/sauna/x-auna-wordmark.png" alt="X-AUNA"></span>' +
  icon(rooms[id][3]) +
  rooms[id][0] +
  ' 찜질방 <small>' +
  roomHz(id) +
  ' Hz</small>'

function show(title, content) {
  panel.setAttribute('aria-label', title)
  chat.close()
  reset()
  panel.innerHTML =
    '<div class="row"><h2><img class="host-icon" src="/sauna/mascot.svg" alt="">' +
    title +
    '</h2><button class="close" aria-label="닫기">' +
    icon('x') +
    '</button></div>' +
    content
  panel.querySelector('.close').onclick = () => panel.close()
  panel.showModal()
}
function end() {
  visitPanel(panel, keyNumber, show, id, true)
}
function pour() {
  show(
    id === 1 ? '몰래 담은 마음' : '소원 담기',
    id === 1
      ? '<form><p>말하지 못한 마음을 벚꽃에 담아보세요.<br>나에게만 보여요.</p><input maxlength="42" placeholder="내일은 먼저 인사하고 싶어" aria-label="마음"><button class="primary">물 붓기</button></form>'
      : '<form><p>뜨거운 돌 위에 소원을 부어보세요.<br>소원은 나에게만 보여요.</p><input maxlength="42" placeholder="다시 만나고 싶어" aria-label="소원"><button class="primary">소원 붓기</button></form>',
  )
  panel.querySelector('form').onsubmit = (e) => {
    e.preventDefault()
    $('wish').textContent = panel.querySelector('input').value
    panel.close()
    const near = id === 1 || pos.z > -0.5
    const a = near ? -1.24 : Math.atan2(pos.x, pos.z + 1)
    const radius = near ? 1.91 : 1.44
    pos.set(radius * Math.sin(a), 0, radius * Math.cos(a) - 1)
    me.rotation.y = a + Math.PI - 0.92
    yaw = a
    pitch = 0.21
    if (id === 0) {
      hasWish = true
      released = false
    }
    pourEnd = performance.now() + 5500
    hiss()
  }
}
// Both clients derive the seat surface from the same synced world coordinates.
function seatHeight(x, z) {
  if (id === 0) return z < -4 ? 0.565 : 0.566
  return id === 1 && z < -9.8 ? 0.548 : 0.555
}
let standingYaw, standingPitch
function act() {
  if (panel.open) return
  if (sit) {
    sit = false
    yaw = standingYaw
    pitch = standingPitch
    if (watching) {
      watching = false
      pos.set(0, 0, -5.74)
      return
    }
    if (id === 1 && pos.z < -9.8) {
      // The bath is in front of the sitter. Stand on the dry walkway behind it.
      pos.z = -9.26
      return
    }
    pos.addScaledVector(new T.Vector3(Math.sin(me.rotation.y), 0, Math.cos(me.rotation.y)), 0.79)
    return
  }
  if (!target) return
  let { target: v, x, z, angle } = target
  if (v === 'end') return end()
  if (v === 'bell') {
    area.ring(hasWish)
    if (hasWish) {
      released = performance.now() + 18000
      hasWish = false
      yaw = -0.29
      pitch = 0.105
    }
    if (quiet) notify('소리를 켜면 풍경 소리도 들려요')
    shore?.ring()
    return
  }
  if (v === 'sit' || v === 'soak' || v === 'sunset') {
    standingYaw = yaw
    standingPitch = pitch
    sit = true
    watching = v === 'sunset'
    if (v === 'soak') {
      me.rotation.y = Math.PI
      pos.set(x, 0, -10.12)
      yaw = 0
      pitch = 0.18
      return
    }
    if (watching) {
      me.rotation.y = Math.PI
      pos.set(0, 0, -6.55)
      yaw = pitch = 0
      return
    }
    const inward = z > 0 ? Math.sign(angle) * 0.54 : 0
    me.rotation.y = angle + inward
    const depth = id === 0 ? 0.51 : 0.41
    pos.set(x - Math.sin(angle) * depth, 0, z - Math.cos(angle) * depth)
    yaw = me.rotation.y + Math.PI
    pitch = 0
  } else if (v === 'pour') pour()
}
action.onclick = act
function reset() {
  keys = {}
  jx = jz = 0
  stick.firstElementChild.style.transform = 'none'
}
window.onblur = reset
window.onkeydown = (e) => {
  if (!mixer.hidden && e.code === 'Escape') {
    mixer.hidden = true
    return
  }
  if (mixer.contains(e.target) && !mixer.hidden && e.code.startsWith('Arrow')) return
  if (e.target === keyButton && (e.code === 'Space' || e.code === 'Enter')) return
  if (panel.open || e.repeat || e.isComposing || chat.key(e)) return
  if (e.code === 'KeyH') {
    document.body.classList.toggle('clean')
    return
  }
  keys[e.code] = true
  if (e.code === 'KeyE' || e.code === 'Space') {
    e.preventDefault()
    act()
  }
  if (e.code === 'Escape') end()
}
window.onkeyup = (e) => (keys[e.code] = false)
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId)
  joystick(e)
}
function joystick(e) {
  let r = stick.getBoundingClientRect(),
    x = e.clientX - r.left - r.width / 2,
    z = e.clientY - r.top - r.height / 2,
    l = Math.max(r.width * 0.31, Math.hypot(x, z))
  jx = x / l
  jz = z / l
  stick.firstElementChild.style.transform =
    'translate(' + jx * r.width * 0.24 + 'px,' + jz * r.width * 0.24 + 'px)'
}
stick.onpointermove = (e) => {
  if (stick.hasPointerCapture(e.pointerId)) joystick(e)
}
stick.onlostpointercapture = reset
let px, py
world.onpointerdown = (e) => {
  chat.close()
  world.setPointerCapture(e.pointerId)
  px = e.clientX
  py = e.clientY
}
world.onpointermove = (e) => {
  if (!world.hasPointerCapture(e.pointerId)) return
  lookedAt = performance.now()
  yaw -= (e.clientX - px) * 0.006
  pitch = T.MathUtils.clamp(pitch + (e.clientY - py) * 0.003, sit ? -0.95 : 0.045, sit ? 1.15 : 0.72)
  px = e.clientX
  py = e.clientY
}
function connect() {
  ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/sauna')
  ws.onclose = () => {
    chat.disconnect()
    setTimeout(connect, 2200)
  }
  ws.onmessage = (e) => {
    const packet = JSON.parse(e.data)
    if (packet.type) return chat.receive(packet)
    let { id: k, a, gone } = packet,
      o = others.get(k)
    if (gone || !a || a[0] !== id) {
      if (o) {
        dispose(o)
        others.delete(k)
      }
      return
    }
    if (!o) {
      o = avatar(scene)
      others.set(k, o)
      o.position.set(a[1], 0, a[2])
    }
    o.data = a
    o.last = performance.now()
    o.dress(a[4], a[5])
    o.setLook(a[10] ?? a[4] % 2)
    o.accessorize(a[8], a[9])
  }
}
connect()
function allowed(x, z) {
  return (
    Math.abs(x) < area.w - 0.33 &&
    z < area.d - 0.79 &&
    z > -(area.north ?? area.d) + 0.33 &&
    (id !== 0 || z < 4.24) &&
    !area.obstacles.some(([a, b, c, d]) => x > a - 0.21 && x < b + 0.21 && z > c - 0.21 && z < d + 0.21) &&
    Math.hypot(x, z + 1) > (id === 1 ? 1.35 : 1.14)
  )
}
let cinematic = 0,
  previous = 0,
  lastText = ''
function frame(now) {
  const elapsed = Math.min(0.25, (now - previous) / 1000)
  let dt = Math.min(0.05, elapsed),
    t = now / 1000
  previous = now
  let x = jx + !!(keys.KeyD || keys.ArrowRight) - !!(keys.KeyA || keys.ArrowLeft),
    z = jz + !!(keys.KeyS || keys.ArrowDown) - !!(keys.KeyW || keys.ArrowUp)
  let speed = Math.hypot(x, z),
    pouring = now < pourEnd
  if (speed > 0.05 && !panel.open) {
    if (sit) act()
    pourEnd = 0
    let a = yaw + Math.atan2(x, z),
      step = dt * 3.2 * Math.min(1, speed)
    let nx = pos.x + Math.sin(a) * step,
      nz = pos.z + Math.cos(a) * step
    if (allowed(nx, pos.z)) pos.x = nx
    if (allowed(pos.x, nz)) pos.z = nz
    me.rotation.y +=
      Math.atan2(Math.sin(a - me.rotation.y), Math.cos(a - me.rotation.y)) * (1 - Math.exp(-dt * 11))
  }
  yaw += chase.update(pos, yaw, dt, now - lookedAt > 1000, sit)
  if (!sit && !pouring) {
    const push = nudge(pos, [...area.actors, ...others.values()], dt)
    const { x: fromX, z: fromZ } = pos
    if (push.x && allowed(pos.x + push.x, pos.z)) pos.x += push.x
    if (push.z && allowed(pos.x, pos.z + push.z)) pos.z += push.z
    chase.shift(pos.x - fromX, pos.z - fromZ)
  }
  me.pose(t, Math.min(1, speed), sit, now < pourEnd - 2250, seatHeight(pos.x, pos.z))
  ladle.visible = stream.visible = now < pourEnd - 2250
  if (stream.visible) {
    me.hand.rotation.x = -2.01 + 0.08 * Math.sin((pourEnd - now) * 0.003)
    ladle.position.copy(me.hand.localToWorld(new T.Vector3(0, -0.345, 0)))
    ladle.rotation.set(-0.59, Math.atan2(-ladle.position.x, -1 - ladle.position.z), 0, 'YXZ')
    cup.rotation.x = 1.61 + 0.12 * Math.sin(t * 4)
    let v = cup.localToWorld(new T.Vector3(0, 0.078, 0.14))
    stream.children.forEach((q, j) => {
      let f = (j / stream.children.length + t * 2) % 1
      q.position.copy(v)
      q.position.x *= 1 - 0.74 * f
      q.position.x += Math.sin(j * 13 + t * 21) * f * f * 0.023
      q.position.z += (-1 - v.z) * 0.74 * f
      q.position.y += (1.13 - v.y) * f * f + 0.05 * Math.sin(Math.PI * f)
    })
  }
  if (!pouring) $('wish').textContent = ''
  let nearest = null,
    dist = Infinity
  for (let q of area.zones) {
    let l = Math.hypot(q.x - pos.x, q.z - pos.z)
    if (l < q.r && l < dist) {
      nearest = q
      dist = l
    }
  }
  target = nearest
  action.hidden = !sit && !target
  let txt = sit ? '일어나기' : target?.label || ''
  if (id === 0 && target?.target === 'bell' && hasWish) txt = '등불 띄우기'
  if (txt && txt !== action.textContent) action.innerHTML = icon(sit ? 'footprints' : target.icon) + txt
  let info = ''
  if (id === 1 && pos.z < -6.8) info = '족욕탕'
  if (id === 0 && !sit) {
    if (hasWish) info = '테라스 왼쪽 풍경을 울려 보세요'
    else if (released > now) info = '바다 위 두 등불'
    else if (pos.z < -4) info = '테라스'
  }
  if (lastText !== info) {
    $('bottom').textContent = info
    lastText = info
  }
  if (now - lastSend > 85 && ws.readyState === 1) {
    ws.send(
      JSON.stringify([id, pos.x, pos.z, me.rotation.y, shirt, towel, +sit, +pouring, ...equipped, look]),
    )
    lastSend = now
  }
  for (let [k, o] of others) {
    let [n, xx, zz, r, , , s, p] = o.data
    if (id !== n || now - o.last > 4000) {
      dispose(o)
      others.delete(k)
      continue
    }
    let dest = new T.Vector3(xx, 0, zz)
    o.pose(t, Math.min(1, o.position.distanceTo(dest) * 3), s, p, seatHeight(xx, zz))
    o.position.lerp(dest, s ? 1 : Math.min(dt * 11, 1))
    o.rotation.y = r
    pouring ||= !!p
  }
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
    cinematic += ((now < pourEnd ? 1 : 0) - cinematic) * (1 - Math.exp(-dt * 7))
    if (id === 1) {
      distance += portrait ? 1.64 + cinematic * 1.1 : 0.52
      if (id === 1) distance -= (portrait ? 1.93 : 1.59) * T.MathUtils.smoothstep(-pos.z, 7, 9.1)
    }
    if (id === 0) {
      // Keep the ladle, stones and towel in frame as the camera arcs on phones.
      distance += (portrait ? 0.46 : 0.44) + cinematic * (portrait ? 1.68 : 0.45)
    }
    view = yaw + cinematic * (id === 1 ? 1.24 : 1.55)
    let offset = (portrait ? 0.4 : 1.26) * (1 - cinematic)
    if (id === 1)
      offset =
        (portrait ? 0.56 : 1.76) * (1 - cinematic) * (1 - 0.57 * T.MathUtils.smoothstep(-pos.z, 7, 9.1))
    if (id === 0 && pos.z < -4) offset *= 0.86
    let focus = cinematic * (portrait ? 0.96 : 1.16)
    let fx = chase.focus.x + offset * Math.cos(yaw) - focus * Math.sin(yaw),
      fz = chase.focus.z - offset * Math.sin(yaw) - focus * Math.cos(yaw)
    camera.position.set(
      fx + distance * Math.sin(view),
      1.08 + distance * Math.tan(pitch + 0.076) + (id === 0 ? 0.21 : 0),
      fz + distance * Math.cos(view),
    )
  }
  const fov = innerWidth < innerHeight ? (sit ? 68 : 72 + 5 * cinematic) : id === 0 && !sit ? 55 : 51
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
  me.visible = constrainCamera(camera.position, pos, dt, sit)
  camera.rotation.set(-pitch, view, 0, 'YXZ')

  camera.userData.seated = sit
  camera.userData.watching = watching
  camera.userData.x = pos.x
  camera.userData.z = pos.z
  camera.userData.still = reducedMotion.matches
  const still = camera.userData.still
  const resting = sit && !watching
  const state = heat(id, pos.x, pos.z, pouring, elapsed, resting, still)
  const glow = state.radiant
  hemi.color.setRGB(1 + 0.16 * glow, 0.87 - 0.12 * glow, 0.7 - 0.22 * glow)
  sun.color.setRGB(1 + 0.13 * glow, 0.823 - 0.09 * glow, 0.644 - 0.16 * glow)
  const glowLevel = glow.toFixed(2)
  if (veil.style.getPropertyValue('--radiant') !== glowLevel) veil.style.setProperty('--radiant', glowLevel)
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
  for (let f of area.updates) f(t, pouring, view, camera)
  reactions.update(t, view, reducedMotion.matches, [me, ...guests, ...others.values()], 0, state.skin)
  if (shore && !quiet) {
    const mix = id === 1 ? T.MathUtils.smoothstep(-pos.z, 4.2, 8.8) : T.MathUtils.smoothstep(-pos.z, 1, 6)
    shore.move(t, 0.12 + 0.88 * mix)
    track?.shore(mix)
  }
  for (let actor of [...area.actors, ...others.values()])
    actor.visible = !insideActor(camera.position, actor.position)
  renderer.render(scene, camera)
  chat.project(camera, me, others)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
$('load').remove()
