import * as T from '/sauna/three.js'
import {
  box,
  group,
  mesh,
  cyl,
  solid,
  shadow,
  glow,
  plane,
  batch,
  linenStack,
} from './art.js'
import { finishes, jar } from './finishes.js'

const pi = Math.PI

// A recessed wall of oak and limestone with a brass-lit niche.
export function fittingRoom(scene) {
  const f = finishes(),
    fixed = group(scene)
  const light = solid(0xffe5b9)
  box(fixed, 0, 1, -1.98, 20, 10, 0.14, f.walnut)
  for (let j = -54; j <= 54; j++) box(fixed, j * 0.116, 1, -1.878, 0.075, 8, 0.095, f.oak)
  const stone = f.chalk.clone()
  stone.color.set(0xb5a78f)
  const panel = new T.Shape()
  panel.moveTo(-1.16, -0.4)
  panel.lineTo(-1.16, 1.11)
  panel.absarc(0, 1.11, 1.16, pi, 0, true)
  panel.lineTo(1.16, -0.4)
  panel.closePath()
  mesh(fixed, new T.ShapeGeometry(panel), stone, 0, 0, -1.68)
  for (const [r, w, m] of [
    [1.193, 0.039, f.walnut],
    [1.157, 0.012, light],
  ]) {
    mesh(fixed, new T.TorusGeometry(r, w, 8, 96, pi), m, 0, 1.11, -1.65)
    for (const s of [-1, 1]) cyl(fixed, s * r, 0.446, -1.65, w, 1.33, m)
  }
  plane(fixed, 0, 1.19, -1.61, 3.4, 3.3, glow(0xffdda0, 0.39))
  box(fixed, 0, -0.28, 0, 22, 0.115, 12, f.ash)
  for (let i = -6; i <= 6; i++)
    for (let j = -1; j <= 4; j++)
      box(fixed, i * 1.25, -0.209, j * 1.25, 1.247, 0.034, 1.247, f.chalk)
  for (const s of [-1, 1]) {
    box(fixed, s * 2.44, 0.024, -1.3, 2.48, 0.428, 0.76, f.walnut)
    box(fixed, s * 2.44, 0.255, -1.3, 2.5, 0.052, 0.789, f.chalk)
    box(fixed, s * 2.44, -0.087, -0.913, 2.48, 0.017, 0.019, light)
    plane(fixed, s * 2.44, -0.181, -0.89, 4, 0.94, glow(0xffbd7b, 0.61)).rotateX(-pi / 2)
  }
  jar(fixed, -1.64, 0.28, -1.31, 1.16)
  linenStack(fixed, 1.68, 0.28, -1.24, 3)
  shadow(fixed, 0, 0, 3.17, 2.94, -0.186)
  cyl(fixed, 0, -0.14, 0, 0.842, 0.1, f.walnut)
  cyl(fixed, 0, -0.092, 0, 0.847, 0.022, light)
  cyl(fixed, 0, -0.07, 0, 0.936, 0.024, f.brass)
  cyl(fixed, 0, -0.037, 0, 0.944, 0.061, f.chalk)
  batch(fixed)
}
