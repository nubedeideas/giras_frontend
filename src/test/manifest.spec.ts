import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import rawManifest from '../../public/site.webmanifest?raw'
import { routes } from '@/router'

// Manifest de la PWA (spec 2026-12-21-pwa-spec §4.1): el `id`, el `start_url` y los atajos tienen
// que abrir rutas reales de la app (el atajo `/notifs` daba 404 en producción).

interface ManifestIcon {
  src: string
  sizes: string
  type?: string
  purpose?: string
}

interface Manifest {
  id: string
  start_url: string
  scope: string
  display: string
  orientation?: string
  icons: ManifestIcon[]
  shortcuts: { name: string; url: string; icons: ManifestIcon[] }[]
}

const manifest = JSON.parse(rawManifest) as Manifest
const router = createRouter({ history: createMemoryHistory(), routes })
// Sin @types/node: los PNG de public/ se listan con un glob de Vite (sin cargarlos).
const publicPngs = new Set(
  Object.keys(import.meta.glob('/public/**/*.png')).map((k) => k.replace(/^\/public/, ''))
)

function resolvesToRealRoute(url: string): boolean {
  const resolved = router.resolve(url)
  return resolved.matched.length > 0 && resolved.name !== 'not-found'
}

describe('public/site.webmanifest', () => {
  it('id, start_url y scope de la app del TM', () => {
    expect(manifest.id).toBe('/home')
    expect(manifest.start_url).toBe('/home?utm_source=pwa')
    expect(manifest.scope).toBe('/')
    expect(manifest.display).toBe('standalone')
    expect(resolvesToRealRoute(manifest.id)).toBe(true)
    expect(resolvesToRealRoute(manifest.start_url)).toBe(true)
  })

  it('sin orientation fija', () => {
    expect(manifest).not.toHaveProperty('orientation')
  })

  it('cada atajo abre una ruta del router (no la 404) y /notifs ya no está', () => {
    expect(manifest.shortcuts.map((s) => s.name)).toEqual(['Hoy', 'Avisos', 'Calendario'])
    for (const s of manifest.shortcuts) expect(resolvesToRealRoute(s.url), s.url).toBe(true)
    expect(rawManifest).not.toContain('/notifs')
    expect(resolvesToRealRoute('/notifs')).toBe(false)
  })

  it('iconos maskable de 192 y 512', () => {
    const maskable = manifest.icons.filter((i) => i.purpose === 'maskable').map((i) => i.sizes)
    expect(maskable.sort()).toEqual(['192x192', '512x512'])
  })

  it('todos los iconos del manifest existen en public/', () => {
    const srcs = [
      ...manifest.icons.map((i) => i.src),
      ...manifest.shortcuts.flatMap((s) => s.icons.map((i) => i.src)),
    ]
    for (const src of srcs) expect(publicPngs.has(src), src).toBe(true)
  })

  it('existe el icono de la barra de Android (badge de showNotification)', () => {
    expect(publicPngs.has('/pwa/badge-96.png')).toBe(true)
  })
})
