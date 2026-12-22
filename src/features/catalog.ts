// Catálogo de las páginas de funcionalidad (spec 2026-12-22-contenidos-web §4.4.1): ruta, textos,
// origen del lead, visual del hero, secciones y relacionadas. Lo leen FeaturePageView y
// FeaturesHubView. Puro y sin imports de Vue; el router NO lo importa (entraría en el chunk de
// entrada): repite las rutas a mano y `catalog.spec.ts` comprueba que coinciden.
//
// F3: importación y avisos; F4: day sheet y portal. TODO(F5): enlaces al glosario por página
// (importación: itinerario, hoja-de-ruta, advance; avisos: lobby-call, bus-call, call-time,
// traslado; day sheet: day-sheet, hoja-de-ruta, dia-libre, apertura-de-puertas; portal: crew,
// tour-manager, rooming-list).

import type { CtaSource } from '@/composables/useCtaSource'
import type { MessageScope } from '@/i18n/scopes'

export type FeatureId = 'import' | 'whatsapp' | 'daySheet' | 'portal'

/**
 * Visual del hero: la demo de 45 s (miniatura que abre el modal), el aviso de WhatsApp, el day
 * sheet por WhatsApp junto a su vista en el teléfono o solo la vista del day sheet (portal).
 */
export type FeatureVisual = 'demoVideo' | 'whatsappCard' | 'daySheet' | 'daySheetPhone'

/**
 * CTA secundario del hero: abre la demo, baja al visual (`#ejemplo`) o lleva a otra página
 * (`to`, ruta interna).
 */
export type FeatureSecondaryCta =
  | { kind: 'demo' }
  | { kind: 'anchor'; href: string }
  | { kind: 'link'; to: string }

/**
 * Una sección H2 de la página. `points`: lista de H3 + texto; `steps`: lista ordenada; `text`:
 * un párrafo. Textos en `<i18nKey>.sections.<id>.heading` / `.items.<item>.title|body` / `.body`.
 */
export interface FeatureSection {
  id: string
  kind: 'points' | 'steps' | 'text'
  items?: readonly string[]
  /** Enlace tras el párrafo a otra funcionalidad (texto en `.sections.<id>.link`). */
  link?: FeatureId
}

export interface FeatureEntry {
  id: FeatureId
  path: string
  /** Prefijo de sus textos en el bloque `content`. */
  i18nKey: string
  ctaSource: CtaSource
  visual: FeatureVisual
  secondaryCta: FeatureSecondaryCta
  /** `og:image` (absoluta). */
  ogImage: string
  /** Bloques de textos de su ruta (`meta.messages`). El aviso de WhatsApp lee `tmExtra`. */
  messages: MessageScope[]
  sections: readonly FeatureSection[]
  /** Otras funcionalidades en «Sigue explorando», en este orden. */
  related: readonly FeatureId[]
  /** Trazos del icono de su tarjeta (tipo Lucide, 24×24). */
  icon: readonly string[]
}

export const FEATURES_HUB_PATH = '/funcionalidades'

/** Orden de las tarjetas del hub (prioridades de Oscar). */
export const FEATURE_ORDER: readonly FeatureId[] = ['import', 'whatsapp', 'daySheet', 'portal']

export const FEATURES: Record<FeatureId, FeatureEntry> = {
  import: {
    id: 'import',
    path: '/funcionalidades/importar-itinerario-con-ia',
    i18nKey: 'featurePages.import',
    ctaSource: 'feature_import',
    visual: 'demoVideo',
    secondaryCta: { kind: 'demo' },
    ogImage: 'https://giras.pro/video/giras-demo-45s-poster.jpg',
    messages: ['content'],
    sections: [
      { id: 'formats', kind: 'points', items: ['pdf', 'excel', 'photos', 'calendars'] },
      { id: 'how', kind: 'steps', items: ['upload', 'propose', 'review'] },
      {
        id: 'extras',
        kind: 'points',
        items: ['transfers', 'overlaps', 'flights', 'distances', 'timezones'],
      },
      { id: 'changes', kind: 'text', link: 'whatsapp' },
    ],
    related: ['whatsapp', 'daySheet', 'portal'],
    icon: [
      'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
      'M14 2v6h6',
      'M12 18v-6',
      'M9 15l3-3 3 3',
    ],
  },
  whatsapp: {
    id: 'whatsapp',
    path: '/funcionalidades/avisos-whatsapp-equipo',
    i18nKey: 'featurePages.whatsapp',
    ctaSource: 'feature_whatsapp',
    visual: 'whatsappCard',
    secondaryCta: { kind: 'anchor', href: '#ejemplo' },
    ogImage: 'https://giras.pro/video/og-tour-managers.jpg',
    // whatsapp-reminder-card.vue pinta los textos de `tmExtra.team.whatsapp` (bloque marketing),
    // los mismos que en /tour-managers: una sola copia de la plantilla `giras_v2_traslado`.
    messages: ['content', 'marketing'],
    sections: [
      { id: 'audience', kind: 'points', items: ['byType', 'roleGroups', 'perActivity', 'showDay'] },
      { id: 'confirmations', kind: 'text' },
      { id: 'changes', kind: 'points', items: ['affected', 'youDecide', 'urgent'] },
      { id: 'official', kind: 'text' },
    ],
    related: ['import', 'daySheet', 'portal'],
    icon: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M8 9h8', 'M8 13h5'],
  },
  daySheet: {
    id: 'daySheet',
    path: '/funcionalidades/day-sheet',
    i18nKey: 'featurePages.daySheet',
    ctaSource: 'feature_day_sheet',
    visual: 'daySheet',
    secondaryCta: { kind: 'link', to: '/blog/que-es-un-day-sheet' },
    ogImage: 'https://giras.pro/og-image.jpg',
    // day-sheet-mockup.vue lee `landing.showcase.daySheetCard` (bloque public, siempre cargado).
    messages: ['content'],
    sections: [
      {
        id: 'contents',
        kind: 'points',
        items: ['dayType', 'keyTimes', 'agenda', 'directions', 'contacts', 'changes'],
      },
      { id: 'delivery', kind: 'points', items: ['eve', 'recipients', 'summary'] },
      { id: 'noTemplates', kind: 'text' },
    ],
    related: ['import', 'whatsapp', 'portal'],
    icon: [
      'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
      'M14 2v6h6',
      'M8 13h8',
      'M8 17h5',
    ],
  },
  portal: {
    id: 'portal',
    path: '/funcionalidades/portal-del-equipo',
    i18nKey: 'featurePages.portal',
    ctaSource: 'feature_portal',
    visual: 'daySheetPhone',
    secondaryCta: { kind: 'link', to: '/funcionalidades/day-sheet' },
    ogImage: 'https://giras.pro/og-image.jpg',
    messages: ['content'],
    sections: [
      { id: 'sees', kind: 'points', items: ['agenda', 'details', 'map', 'documents'] },
      { id: 'access', kind: 'points', items: ['signed', 'revoke', 'expires'] },
      { id: 'appForOrganisers', kind: 'text' },
    ],
    related: ['daySheet', 'whatsapp', 'import'],
    icon: [
      'M17 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z',
      'M12 18h.01',
      'M9 7h6',
      'M9 11h6',
    ],
  },
}

/** Vídeo de la demo de 45 s (los mismos datos que en /tour-managers). */
export const DEMO_VIDEO = {
  contentPath: '/video/giras-demo-45s.mp4',
  thumbnailPath: '/video/giras-demo-45s-poster.jpg',
  duration: 'PT45S',
  uploadDate: '2026-12-13T12:00:00+01:00',
} as const
