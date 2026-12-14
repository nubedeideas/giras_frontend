import { describe, expect, it } from 'vitest'
import vhost from '../../deploy/cloudpanel-vhost.conf?raw'
import { routes } from '@/router'
import { PRERENDERED_ROUTES } from '@/prerenderRoutes'

// nginx solo sirve index.html (la SPA) en las rutas de la lista del bloque `location ~` del
// vhost; cualquier otra URL que no sea un archivo o una página prerenderizada responde 404.
// Si se añade una ruta al router y no a esa lista, en producción daría 404.

function spaSegments(): string[] {
  const match = vhost.match(/location ~ \^\/\(([^)]+)\)\(\/\|\$\)/)
  if (!match) throw new Error('vhost sin el bloque de rutas de la SPA')
  return match[1].split('|')
}

function routePaths(): string[] {
  const out: string[] = []
  for (const r of routes) {
    const aliases = Array.isArray(r.alias) ? r.alias : r.alias ? [r.alias] : []
    for (const p of [r.path, ...aliases]) out.push(p)
    for (const c of r.children ?? []) out.push(`${r.path.replace(/\/$/, '')}/${c.path}`)
  }
  return out
}

const firstSegment = (path: string) => path.split('/')[1] ?? ''

describe('vhost de CloudPanel', () => {
  it('toda ruta no prerenderizada del router está en la lista de la SPA del vhost', () => {
    const allowed = new Set(spaSegments())
    const prerendered = new Set<string>(PRERENDERED_ROUTES)
    const missing = routePaths()
      .filter((p) => !prerendered.has(p))
      // Comodín 404, /landing (301 en nginx) y la raíz prerenderizada.
      .filter((p) => !p.startsWith('/:pathMatch') && p !== '/landing' && p !== '/')
      .map(firstSegment)
      .filter((seg) => !allowed.has(seg))
    expect(missing).toEqual([])
  })

  it('las URLs desconocidas responden 404 con la página prerenderizada', () => {
    expect(vhost).toContain('try_files $uri $uri/index.html =404;')
    expect(vhost).toContain('error_page 404 /404/index.html;')
  })

  it('/landing redirige con 301 a /tour-managers', () => {
    expect(vhost).toMatch(/location = \/landing \{\s*return 301 \/tour-managers;/)
  })

  it('la lista de la SPA no captura /tour-managers', () => {
    const re = new RegExp(`^/(${spaSegments().join('|')})(/|$)`)
    expect(re.test('/tour-managers')).toBe(false)
    expect(re.test('/tour')).toBe(true)
    expect(re.test('/tour/import/abc')).toBe(true)
    expect(re.test('/auth/verify')).toBe(true)
  })
})
