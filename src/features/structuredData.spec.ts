import { describe, expect, it } from 'vitest'
import { SOFTWARE_ID, WEBSITE_ID } from '@/utils/structuredData'
import { breadcrumbNode, featurePageSchema, featuresHubSchema } from './structuredData'

// JSON-LD de las funcionalidades (spec 2026-12-22-contenidos-web §4.4.1).

const URL = 'https://giras.pro/funcionalidades/importar-itinerario-con-ia'
const crumbs = [
  { name: 'Inicio', path: '/' },
  { name: 'Funcionalidades', path: '/funcionalidades' },
  { name: 'Importación con IA', path: '/funcionalidades/importar-itinerario-con-ia' },
]

type Node = Record<string, unknown>
const graph = (schema: { '@graph': Node[] }) => schema['@graph']
const byType = (nodes: Node[], type: string) => nodes.filter((n) => n['@type'] === type)

describe('breadcrumbNode', () => {
  it('posiciones desde 1 y URLs absolutas', () => {
    expect(breadcrumbNode('/funcionalidades', crumbs.slice(0, 2))).toEqual({
      '@type': 'BreadcrumbList',
      '@id': 'https://giras.pro/funcionalidades#breadcrumb',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://giras.pro/' },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Funcionalidades',
          item: 'https://giras.pro/funcionalidades',
        },
      ],
    })
  })
})

describe('featurePageSchema', () => {
  const schema = featurePageSchema({
    path: '/funcionalidades/importar-itinerario-con-ia',
    name: 'Título | Giras',
    description: 'Descripción',
    crumbs,
    faq: [{ q: '¿P?', a: 'R.' }],
    video: {
      name: 'Demo',
      description: 'Demo de 45 s',
      contentPath: '/video/giras-demo-45s.mp4',
      thumbnailPath: '/video/giras-demo-45s-poster.jpg',
      duration: 'PT45S',
      uploadDate: '2026-12-13T12:00:00+01:00',
    },
  })
  const nodes = graph(schema)

  it('WebPage + BreadcrumbList + FAQPage, sin SoftwareApplication', () => {
    expect(schema['@context']).toBe('https://schema.org')
    expect(nodes.map((n) => n['@type'])).toEqual(['WebPage', 'BreadcrumbList', 'FAQPage'])
    expect(JSON.stringify(schema)).not.toContain('SoftwareApplication')
    expect(JSON.stringify(schema)).not.toContain('aggregateRating')
    expect(JSON.stringify(schema)).not.toContain('offers')
  })

  it('la WebPage apunta al sitio, a la aplicación y a su breadcrumb por @id', () => {
    const [page] = byType(nodes, 'WebPage')
    expect(page).toMatchObject({
      '@id': `${URL}#webpage`,
      url: URL,
      name: 'Título | Giras',
      description: 'Descripción',
      inLanguage: 'es',
      isPartOf: { '@id': WEBSITE_ID },
      about: { '@id': SOFTWARE_ID },
      breadcrumb: { '@id': `${URL}#breadcrumb` },
    })
    expect(page.video).toEqual([
      expect.objectContaining({
        '@type': 'VideoObject',
        contentUrl: 'https://giras.pro/video/giras-demo-45s.mp4',
        thumbnailUrl: 'https://giras.pro/video/giras-demo-45s-poster.jpg',
        duration: 'PT45S',
      }),
    ])
  })

  it('el FAQPage es parte de la WebPage', () => {
    const [faq] = byType(nodes, 'FAQPage')
    expect(faq).toMatchObject({ '@id': `${URL}#faq`, isPartOf: { '@id': `${URL}#webpage` } })
  })

  it('sin vídeo no hay propiedad video', () => {
    const [page] = graph(
      featurePageSchema({
        path: '/funcionalidades/x',
        name: 'n',
        description: 'd',
        crumbs,
        faq: [],
      })
    )
    expect(page).not.toHaveProperty('video')
  })
})

describe('featuresHubSchema', () => {
  const nodes = graph(
    featuresHubSchema({
      path: '/funcionalidades',
      name: 'Funcionalidades',
      description: 'd',
      crumbs: crumbs.slice(0, 2),
      items: [
        { name: 'Importación con IA', path: '/funcionalidades/importar-itinerario-con-ia' },
        { name: 'Avisos', path: '/funcionalidades/avisos-whatsapp-equipo' },
      ],
    })
  )

  it('CollectionPage con su ItemList y su BreadcrumbList', () => {
    expect(nodes.map((n) => n['@type'])).toEqual(['CollectionPage', 'ItemList', 'BreadcrumbList'])
    expect(nodes[0]).toMatchObject({
      '@id': 'https://giras.pro/funcionalidades#webpage',
      about: { '@id': SOFTWARE_ID },
      mainEntity: { '@id': 'https://giras.pro/funcionalidades#itemlist' },
      breadcrumb: { '@id': 'https://giras.pro/funcionalidades#breadcrumb' },
    })
    expect(nodes[1].itemListElement).toEqual([
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Importación con IA',
        url: 'https://giras.pro/funcionalidades/importar-itinerario-con-ia',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Avisos',
        url: 'https://giras.pro/funcionalidades/avisos-whatsapp-equipo',
      },
    ])
  })
})
