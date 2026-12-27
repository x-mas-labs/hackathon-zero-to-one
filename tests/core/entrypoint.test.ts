import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { build } from 'vite'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

describe('application entrypoint', () => {
  it('ships the sauna and account entry without the old game', async () => {
    const outputDirectory = mkdtempSync(resolve(tmpdir(), 'hackathon-entrypoint-'))

    try {
      await build({
        root: repositoryRoot,
        logLevel: 'silent',
        build: {
          emptyOutDir: true,
          outDir: outputDirectory,
        },
      })

      const assetsDirectory = resolve(outputDirectory, 'assets')
      const javascriptAssets = existsSync(assetsDirectory)
        ? readdirSync(assetsDirectory).filter((asset) => asset.endsWith('.js'))
        : []

      expect(javascriptAssets).not.toHaveLength(0)
      for (const name of ['main.js', 'camera.js', 'three.js', 'x-auna.png']) {
        expect(existsSync(resolve(outputDirectory, 'sauna', name))).toBe(true)
      }
      for (const name of ['village', 'carol', 'x-mas.png']) {
        expect(existsSync(resolve(outputDirectory, name))).toBe(false)
      }

      const sourceDocument = new DOMParser().parseFromString(
        readFileSync(resolve(repositoryRoot, 'index.html'), 'utf8'),
        'text/html',
      )
      expect(
        sourceDocument.querySelector('script[type="module"][src="/src/main.tsx"]'),
      ).not.toBeNull()
    } finally {
      rmSync(outputDirectory, { force: true, recursive: true })
    }
  })

  it('ships pre-rendered shop images without runtime pixel readback', () => {
    for (const [row, count] of [5, 6, 8, 8].entries()) {
      for (let column = 0; column < count; column++) {
        const file = resolve(repositoryRoot, 'public/sauna/previews', row + '-' + column + '.webp')
        expect(readFileSync(file).toString('ascii', 8, 12)).toBe('WEBP')
      }
    }
    expect(readFileSync(resolve(repositoryRoot, 'public/sauna/fitting.js'), 'utf8'))
      .not.toContain('readRenderTargetPixels')
  })

  it('declares a Pages-portable favicon that ships with the build', () => {
    const sourceDocument = new DOMParser().parseFromString(
      readFileSync(resolve(repositoryRoot, 'index.html'), 'utf8'),
      'text/html',
    )

    expect(
      sourceDocument.querySelector('link[rel="icon"][href="/sauna/x-auna-small.png"]'),
    ).not.toBeNull()
    expect(existsSync(resolve(repositoryRoot, 'public/sauna/x-auna-small.png'))).toBe(true)
  })
})
