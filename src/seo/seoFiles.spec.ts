import { describe, expect, it } from 'vitest'
import llmsFull from '../../public/llms-full.txt?raw'
import robots from '../../public/robots.txt?raw'
import llmsBase from './llms.base.txt?raw'
import indexHtml from '../../index.html?raw'
import es from '@/i18n/es'
import { LANDING_PLANS, formatPlanCount } from '@/utils/landingPlans'
import { SITEMAP_PAGES } from './sitemapPages'

// Archivos SEO estáticos (spec 2026-12-22-seo-home-tm-analisis §7.3).

/** Grupos de robots.txt: cada `User-agent` con sus reglas. */
function robotsGroups(txt: string) {
  const groups: { agents: string[]; rules: string[] }[] = []
  let current: { agents: string[]; rules: string[] } | null = null
  for (const raw of txt.split('\n')) {
    const line = raw.replace(/#.*/, '').trim()
    if (!line) continue
    const [field, ...rest] = line.split(':')
    const value = rest.join(':').trim()
    if (field.toLowerCase() === 'user-agent') {
      if (!current || current.rules.length) {
        current = { agents: [], rules: [] }
        groups.push(current)
      }
      current.agents.push(value)
    } else if (current && /^(allow|disallow)$/i.test(field)) {
      current.rules.push(`${field}: ${value}`)
    }
  }
  return groups
}

describe('robots.txt', () => {
  const groups = robotsGroups(robots)

  it('un único grupo `*`: un grupo por bot con Allow: / anulaba los Disallow', () => {
    expect(groups).toHaveLength(1)
    expect(groups[0].agents).toEqual(['*'])
  })

  it('bloquea login y las rutas de la app, y deja la landing de TM', () => {
    const rules = groups[0].rules
    for (const path of ['/login', '/auth/', '/crew/', '/w/', '/tour', '/calendar', '/admin'])
      expect(rules).toContain(`Disallow: ${path}`)
    expect(rules).toContain('Allow: /tour-managers')
    expect(robots).toContain('Sitemap: https://giras.pro/sitemap.xml')
  })
})

describe('llms-full.txt', () => {
  /** «**Starter — 179 € por gira.**» → { Starter: 179 }; Custom «precio a medida» → null. */
  function plansIn(txt: string) {
    const section = txt.split('## Planes y precios')[1].split('\n## ')[0]
    const out: Record<string, number | null> = {}
    for (const m of section.matchAll(/^- \*\*(\w+) — ([^*]+)\*\*/gm)) {
      const price = m[2].match(/^(\d+) € por gira/)
      out[m[1]] = price ? Number(price[1]) : null
    }
    return out
  }

  it('planes y precios coinciden con los de la landing', () => {
    expect(plansIn(llmsFull)).toEqual(
      Object.fromEntries(LANDING_PLANS.map((p) => [p.name, p.price]))
    )
  })

  it('los límites de shows y notificaciones coinciden con los de la landing', () => {
    for (const plan of LANDING_PLANS.filter((p) => p.maxShows !== null)) {
      const line = llmsFull.split('\n').find((l) => l.startsWith(`- **${plan.name} `))
      expect(line).toContain(`Hasta ${plan.maxShows} shows`)
      expect(line).toContain(`${formatPlanCount(plan.whatsappLimit!, 'es')} notificaciones`)
    }
  })

  it('el day sheet va en todos los planes, también en Starter', () => {
    const starter = llmsFull.split('\n').find((l) => l.startsWith('- **Starter'))
    expect(starter).toMatch(/Day Sheet diario/)
    expect(es.landing.pricing.plans.starter.features).toContain(
      'Day sheet diario por WhatsApp y email'
    )
    const premium = es.landing.pricing.plans.premium.features
    expect(premium.some((f) => /day.?sheet/i.test(f))).toBe(false)
  })

  it.each([
    ['llms-full.txt', llmsFull],
    ['llms.base.txt', llmsBase],
  ])('%s: sin claims absolutos, push, Wallet ni Google', (_name, txt) => {
    expect(txt).not.toMatch(/100\s?%/)
    expect(txt).not.toMatch(/\bpush\b/i)
    expect(txt).not.toMatch(/wallet/i)
    expect(txt).not.toMatch(/google/i)
  })

  it('lista las 4 páginas por funcionalidad y enlaza al hub (sin «móvil»)', () => {
    const section = llmsFull.split('## Páginas por funcionalidad')[1].split('\n## ')[0]
    for (const slug of [
      'importar-itinerario-con-ia',
      'avisos-whatsapp-equipo',
      'day-sheet',
      'portal-del-equipo',
    ])
      expect(section).toContain(`https://giras.pro/funcionalidades/${slug}`)
    expect(llmsFull.split('## Enlaces')[1]).toContain('https://giras.pro/funcionalidades\n')
    expect(llmsFull).not.toMatch(/móvil/i)
  })

  it('cuenta que la app se instala en el teléfono desde el navegador', () => {
    expect(llmsFull).toMatch(/instalarla en el teléfono desde el propio navegador/)
  })
})

describe('llms.txt base', () => {
  it('el inglés matizado y legal y redes en ## Optional, al final', () => {
    expect(llmsBase).toContain('La app también se puede usar en inglés.')
    expect(llmsBase).not.toContain('también disponible en inglés')
    expect(llmsBase).not.toContain('## Legal')
    const optional = llmsBase.split('## Optional')[1]
    for (const url of [
      'https://giras.pro/terms',
      'https://giras.pro/privacy',
      'https://x.com/giraspro_',
      'https://www.instagram.com/giraspro/',
    ])
      expect(optional).toContain(url)
  })
})

describe('index.html (SEO)', () => {
  it('preconnect a las fuentes, gstatic con crossorigin', () => {
    expect(indexHtml).toContain('<link rel="preconnect" href="https://fonts.googleapis.com" />')
    expect(indexHtml).toContain(
      '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />'
    )
    expect(indexHtml.indexOf('rel="preconnect"')).toBeLessThan(
      indexHtml.indexOf('fonts.googleapis.com/css2')
    )
  })

  it('twitter:site de Giras', () => {
    expect(indexHtml).toContain('<meta name="twitter:site" content="@giraspro_" />')
  })
})

describe('sitemap', () => {
  it('lastmod de la portada y de /tour-managers al día de los textos SEO', () => {
    const lastmod = (path: string) => SITEMAP_PAGES.find((p) => p.path === path)?.lastmod
    expect(lastmod('/')).toBe('2026-12-22')
    expect(lastmod('/tour-managers')).toBe('2026-12-22')
  })
})
