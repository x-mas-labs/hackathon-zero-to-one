// Optional authoring tool. The deployed game needs only the committed WebP files.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const assets = new URL('../public/sauna/', import.meta.url)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://preview.test') return route.abort()
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' })
    const name = url.pathname.match(/^\/sauna\/([\w-]+\.js)$/)?.[1]
    if (!name) return route.abort()
    const file = new URL(name, name === 'fitting-preview.js' ? import.meta.url : assets)
    return route.fulfill({ path: fileURLToPath(file), contentType: 'text/javascript' })
  })
  await page.goto('https://preview.test')
  const images = await page.evaluate(async () => {
    const { WebGLRenderer, Scene } = await import('/sauna/three.js')
    const { avatar } = await import('/sauna/art.js')
    const { thumbnails } = await import('/sauna/fitting-preview.js')
    return thumbnails(new WebGLRenderer({ canvas: document.querySelector('canvas') }), avatar(new Scene()))
  })
  await mkdir(new URL('previews/', assets), { recursive: true })
  for (const [row, items] of images.entries()) {
    for (const [col, image] of items.entries()) {
      if (!image.startsWith('data:image/webp;base64,')) throw Error('Expected WebP')
      await writeFile(new URL('previews/' + row + '-' + col + '.webp', assets), Buffer.from(image.split(',')[1], 'base64'))
    }
  }
} finally {
  await browser.close()
}
