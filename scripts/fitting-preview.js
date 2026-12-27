// Loaded as /sauna/fitting-preview.js only by the offline thumbnail generator.
import * as T from '/sauna/three.js'
import { group, mesh, cloth, towelWrap, dispose } from './art.js'
import { charm, backpack, designs } from './accessories.js'
import { sets, towels } from './costumes.js'

export function thumbnails(renderer, model) {
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xfff6eb, 2.18)
  sun.position.set(-3, 5, 5)
  scene.add(sun, new T.HemisphereLight(0xfffefa, 0xf6dfc9, 1.58))
  const cols = 8,
    rows = 4,
    size = 128
  const camera = new T.OrthographicCamera(0, cols, rows, 0, 0.01, 25)
  camera.position.z = 10
  const cell = (x, y) => group(scene, x + 0.5, y + 0.5, 0)
  model.updateWorldMatrix(true, true)
  sets.forEach((set, i) => {
    const tee = cell(i, 0),
      cotton = cloth(set[2]),
      trim = cloth(set[2])
    trim.color.multiplyScalar(0.83)
    trim.side = T.DoubleSide
    cotton.bumpScale = 0.004
    model.traverse((o) => {
      if (!['crew-tee', 'short-sleeve', 'collar-trim', 'shirt-emblem', 'neckline'].includes(o.name)) return
      // Borrow the garment geometry, including the recolored crossover trim.
      const material = o.name === 'collar-trim' ? trim : ['shirt-emblem','neckline'].includes(o.name) ? o.material.clone() : cotton
      const part = mesh(tee, o.geometry.clone(), material, 0, 0, 0)
      o.matrixWorld.decompose(part.position, part.quaternion, part.scale)
      part.position.y -= 0.648
    })
    tee.rotation.set(0.08, -0.21, 0)
    tee.scale.setScalar(1.05)
  })
  towels.forEach((color, i) => {
    const roll = cell(i, 1)
    const towel = cloth(color)
    towel.bumpScale = 0.004
    towelWrap(roll, towel)
    roll.scale.setScalar(0.617)
    roll.position.y -= 0.143
    roll.rotation.x = 0.13
  })
  designs.forEach((_, i) => {
    const pin = cell(i, 2)
    charm(pin, i)
    pin.rotation.set(0.1, -0.21, 0)
    pin.scale.setScalar(0.41)
    const bag = backpack(cell(i, 3), i)
    bag.position.set(0, -0.026, 0)
    bag.rotation.set(0.15, -0.28, 0)
    bag.scale.setScalar(1.77)
  })
  const target = new T.WebGLRenderTarget(cols * size, rows * size, { samples: 2 })
  target.texture.colorSpace = T.SRGBColorSpace
  const previous = renderer.getRenderTarget(),
    alpha = renderer.getClearAlpha()
  const data = new Uint8Array(cols * rows * size * size * 4)
  try {
    renderer.setRenderTarget(target)
    renderer.setClearAlpha(0)
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, cols * size, rows * size, data)
  } finally {
    renderer.setRenderTarget(previous)
    renderer.setClearAlpha(alpha)
    target.dispose()
    dispose(scene)
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d'),
    image = ctx.createImageData(size, size)
  return [sets, towels, designs, designs].map((items, y) =>
    items.map((_, x) => {
      for (let j = 0; j < size; j++) {
        const offset = ((y * size + size - 1 - j) * cols + x) * size * 4
        image.data.set(data.subarray(offset, offset + size * 4), j * size * 4)
      }
      ctx.putImageData(image, 0, 0)
      return canvas.toDataURL('image/webp', 0.94)
    }),
  )
}
