import { describe, expect, it } from 'vitest'
import vhost from '../../deploy/cloudpanel-vhost.conf?raw'
import { routes } from '@/router'
import { PRERENDERED_PREFIXES, isPrerendered } from '@/prerenderRoutes'
import { SW_SPA_SEGMENTS } from '@/pwa/spaRoutes'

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
    const missing = routePaths()
      .filter((p) => !isPrerendered(p))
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

  it('/crew/ y /w/ sirven la página base ligera del crew (crew.html)', () => {
    for (const prefix of ['crew', 'w']) {
      const block = vhost.match(new RegExp(`location \\^~ /${prefix}/ \\{([\\s\\S]*?)\\n  \\}`))
      expect(block, prefix).not.toBeNull()
      expect(block![1]).toContain('try_files /crew.html =404;')
      expect(block![1]).toContain('X-Robots-Tag "noindex, nofollow, noarchive"')
    }
  })

  it('/crew/ y /w/ mandan los bots de vista previa a la tarjeta del backend', () => {
    for (const prefix of ['crew', 'w']) {
      const block = vhost.match(new RegExp(`location \\^~ /${prefix}/ \\{([\\s\\S]*?)\\n  \\}`))
      expect(block, prefix).not.toBeNull()
      expect(block![1]).toMatch(/if \(\$http_user_agent ~\* "\([^"]*WhatsApp[^"]*facebookexternalhit/)
      expect(block![1]).toContain(`rewrite ^/${prefix}/([^/]+) /api/crew/$1/preview/ break;`)
      expect(block![1]).toContain('proxy_pass http://127.0.0.1:8030;')
      expect(block![1]).toContain('proxy_set_header X-Forwarded-Proto https;')
    }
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

describe('vhost y prefijos prerenderizados (blog)', () => {
  const spa = () => new RegExp(`^/(${spaSegments().join('|')})(/|$)`)

  it('ningún prefijo prerenderizado está en la lista de la SPA', () => {
    const segments = PRERENDERED_PREFIXES.map(firstSegment)
    expect(segments).toEqual(['blog'])
    expect(segments.filter((s) => spaSegments().includes(s))).toEqual([])
  })

  it('la regex de la SPA no casa con /blog ni con /blog/x (un slug inexistente debe dar 404)', () => {
    expect(spa().test('/blog')).toBe(false)
    expect(spa().test('/blog/')).toBe(false)
    expect(spa().test('/blog/no-existe')).toBe(false)
  })

  it('toda ruta del router bajo /blog/ es concreta (sin parámetros ni comodines)', () => {
    const blogRoutes = routePaths().filter((p) =>
      PRERENDERED_PREFIXES.some((prefix) => p.startsWith(prefix))
    )
    expect(blogRoutes.length).toBeGreaterThan(0)
    expect(blogRoutes.filter((p) => /[:*]/.test(p))).toEqual([])
  })
})

// Funcionalidades (spec 2026-12-22-contenidos-web §4.8): rutas prerenderizadas exactas. Una URL que
// no existe bajo /funcionalidades/ tiene que dar 404 real en nginx, no la SPA.
describe('vhost y funcionalidades', () => {
  const spa = () => new RegExp(`^/(${spaSegments().join('|')})(/|$)`)

  it('funcionalidades no está en la lista de la SPA', () => {
    expect(spaSegments()).not.toContain('funcionalidades')
    for (const path of [
      '/funcionalidades',
      '/funcionalidades/importar-itinerario-con-ia',
      '/funcionalidades/avisos-whatsapp-equipo',
      '/funcionalidades/no-existe',
    ]) {
      expect(spa().test(path)).toBe(false)
    }
  })

  it('toda ruta del router bajo /funcionalidades está prerenderizada', () => {
    const paths = routePaths().filter((p) => firstSegment(p) === 'funcionalidades')
    expect(paths.length).toBeGreaterThan(0)
    expect(paths.filter((p) => !isPrerendered(p))).toEqual([])
  })
})

// PWA (spec 2026-12-21-pwa-spec §4.1 y §4.2).
describe('vhost y PWA', () => {
  function block(location: string): string {
    const start = vhost.indexOf(`location ${location} {`)
    if (start < 0) throw new Error(`vhost sin el bloque ${location}`)
    // Cierra en la llave al nivel del `location` (`types { }` lleva otra dentro).
    return vhost.slice(start, vhost.indexOf('\n  }', start) + 4)
  }

  it('/sw.js se sirve con no-cache (una versión vieja no se queda pegada)', () => {
    const sw = block('= /sw.js')
    expect(sw).toContain('add_header Cache-Control "no-cache" always;')
    expect(sw).toContain('try_files $uri =404;')
  })

  it('el manifest sale con content-type application/manifest+json', () => {
    const manifest = block('= /site.webmanifest')
    expect(manifest).toContain('default_type application/manifest+json;')
    expect(manifest).toContain('types { }')
    expect(manifest).toContain('add_header Cache-Control "no-cache" always;')
  })

  it('los dos bloques van antes de `location /`', () => {
    const catchAll = vhost.indexOf('location / {')
    expect(vhost.indexOf('location = /sw.js {')).toBeLessThan(catchAll)
    expect(vhost.indexOf('location = /site.webmanifest {')).toBeLessThan(catchAll)
  })

  it('las rutas de navegación del SW son las de la SPA del vhost menos crew y w', () => {
    const expected = spaSegments().filter((s) => s !== 'crew' && s !== 'w')
    expect([...SW_SPA_SEGMENTS].sort()).toEqual(expected.sort())
  })
})
