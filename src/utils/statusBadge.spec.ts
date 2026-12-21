import { describe, expect, it } from 'vitest'
import {
  ciriumKindBadge,
  pushBadge,
  tmActionBadge,
  activityChangeBadge,
  crewAccessBadge,
  crewLinkBadge,
  activityBadge,
  adminTourBadge,
  flightBadge,
  importActivityBadge,
  importConfidenceBadge,
  importJobAutoAppliedBadge,
  importJobBadge,
  importProposalBadge,
  importRowBadge,
  notificationBadge,
  tourBadge,
} from './statusBadge'

describe('activityBadge', () => {
  it.each([
    ['draft', 'pending'],
    ['scheduled', 'scheduled'],
    ['confirmed', 'sent'],
    ['in_progress', 'sent'],
    ['delayed', 'pending'],
    ['completed', 'off'],
    ['cancelled', 'failed'],
  ] as const)('%s → %s', (status, badge) => {
    expect(activityBadge(status)).toBe(badge)
  })
})

describe('notificationBadge', () => {
  it.each([
    ['sent', 'sent'],
    ['scheduled', 'scheduled'],
    ['sending', 'scheduled'],
    ['draft', 'pending'],
    ['pending', 'pending'],
    ['failed', 'failed'],
    ['cancelled', 'off'],
    ['desconocido', 'off'],
    ['constructor', 'off'],
  ])('%s → %s', (status, badge) => {
    expect(notificationBadge(status)).toBe(badge)
  })
})

describe('tourBadge', () => {
  it.each([
    ['active', 'sent'],
    ['draft', 'off'],
    ['completed', 'scheduled'],
    ['cancelled', 'failed'],
  ] as const)('%s → %s', (status, badge) => {
    expect(tourBadge(status)).toBe(badge)
  })
})

describe('importConfidenceBadge', () => {
  it.each([
    [0.95, 'sent'],
    [0.9, 'sent'],
    [0.89, 'pending'],
    [0.7, 'pending'],
    [0.69, 'failed'],
  ] as const)('%s → %s', (c, badge) => {
    expect(importConfidenceBadge(c)).toBe(badge)
  })
})

describe('importJobBadge', () => {
  it.each([
    ['uploaded', 'scheduled'],
    ['detecting', 'scheduled'],
    ['extracting', 'scheduled'],
    ['normalizing', 'scheduled'],
    ['confirming', 'scheduled'],
    ['ready', 'pending'],
    ['done', 'sent'],
    ['failed', 'failed'],
    ['discarded', 'off'],
    ['constructor', 'off'],
  ])('%s → %s', (status, badge) => {
    expect(importJobBadge(status)).toBe(badge)
  })
})

describe('importRowBadge', () => {
  it.each([
    ['new', 'scheduled'],
    ['existing', 'sent'],
    ['adds_info', 'sent'],
    ['already_in_tour', 'sent'],
    ['name_suggestion', 'pending'],
    ['skipped', 'off'],
    ['otro', 'off'],
  ])('%s → %s', (status, badge) => {
    expect(importRowBadge(status)).toBe(badge)
  })
})

describe('importActivityBadge', () => {
  it.each([
    ['new', 'scheduled'],
    ['duplicate', 'off'],
    ['possible_duplicate', 'pending'],
    ['duplicate_in_draft', 'off'],
    ['replace', 'pending'],
    ['skipped', 'off'],
    ['duplicate_kept', 'pending'],
    ['duplicate_in_draft_kept', 'pending'],
    ['otro', 'off'],
  ])('%s → %s', (status, badge) => {
    expect(importActivityBadge(status)).toBe(badge)
  })
})

describe('crewLinkBadge', () => {
  it('listo → sent, revocado → failed, el resto → off', () => {
    expect(crewLinkBadge('active')).toBe('sent')
    expect(crewLinkBadge('revoked')).toBe('failed')
    for (const s of ['none', 'expired', 'disabled', 'unavailable', 'not_crew', 'otro']) {
      expect(crewLinkBadge(s)).toBe('off')
    }
  })
})

describe('importProposalBadge', () => {
  it('una propuesta de Giras se pinta como programada', () => {
    expect(importProposalBadge()).toBe('scheduled')
  })
})

describe('flightBadge', () => {
  it('mapea cada estado de Cirium a su tono y etiqueta', () => {
    expect(flightBadge('scheduled')).toEqual({
      status: 'scheduled',
      key: 'enrichment.flight.status.scheduled',
    })
    expect(flightBadge('active')).toEqual({ status: 'sent', key: 'enrichment.flight.status.active' })
    expect(flightBadge('landed')).toEqual({ status: 'sent', key: 'enrichment.flight.status.landed' })
    expect(flightBadge('cancelled')).toEqual({
      status: 'failed',
      key: 'enrichment.flight.status.cancelled',
    })
    expect(flightBadge('diverted')).toEqual({
      status: 'failed',
      key: 'enrichment.flight.status.diverted',
    })
  })

  it('programado con retraso de salida > 0 → pending «Retraso +N min»', () => {
    expect(flightBadge('scheduled', 25)).toEqual({
      status: 'pending',
      key: 'enrichment.flight.status.delayed',
      params: { min: 25 },
    })
    expect(flightBadge('scheduled', 0)?.status).toBe('scheduled')
    expect(flightBadge('scheduled', null)?.status).toBe('scheduled')
    // El retraso solo cambia el estado programado
    expect(flightBadge('landed', 25)?.status).toBe('sent')
    expect(flightBadge('cancelled', 25)?.status).toBe('failed')
  })

  it('unknown, null o desconocido → sin badge', () => {
    expect(flightBadge('unknown')).toBeNull()
    expect(flightBadge(null)).toBeNull()
    expect(flightBadge(undefined, 10)).toBeNull()
    expect(flightBadge('otro')).toBeNull()
  })
})

describe('adminTourBadge', () => {
  it.each([
    ['active', 'sent'],
    ['paused', 'pending'],
    ['ended', 'scheduled'],
    ['draft', 'off'],
    ['cancelled', 'failed'],
    ['otro', 'off'],
  ])('%s → %s', (state, badge) => {
    expect(adminTourBadge(state)).toBe(badge)
  })
})

describe('crewAccessBadge', () => {
  it('active → sent; no_link y desconocido → off', () => {
    expect(crewAccessBadge('active')).toBe('sent')
    expect(crewAccessBadge('no_link')).toBe('off')
    expect(crewAccessBadge('otro')).toBe('off')
  })
})

describe('tmActionBadge', () => {
  it.each([
    ['pending', 'pending'],
    ['executed', 'sent'],
    ['auto_executed', 'sent'],
    ['superseded', 'off'],
    ['expired', 'off'],
    ['rejected_stale', 'off'],
    ['dismissed', 'off'],
    ['otro', 'off'],
  ])('%s → %s', (status, badge) => {
    expect(tmActionBadge(status)).toBe(badge)
  })
})

describe('importJobAutoAppliedBadge (sincronización F3)', () => {
  it('done con result.auto_applied > 0 → «Aplicado automáticamente» en tono de done', () => {
    expect(importJobAutoAppliedBadge({ status: 'done', result: { auto_applied: { count: 2, activity_uuids: ['A1', 'A2'], applied_at: '2026-12-02T10:00:00Z' } } })).toEqual({
      status: 'sent',
      key: 'importer.autoApplied.status',
    })
  })

  it.each([
    [{ status: 'done', result: {} }],
    [{ status: 'done', result: { auto_applied: { count: 0, activity_uuids: [] } } }],
    // Forma antigua del borrador del contrato (número): no cuenta.
    [{ status: 'done', result: { auto_applied: 2 } }],
    [{ status: 'done' }],
    [{ status: 'done', result: null }],
    [{ status: 'ready', result: { auto_applied: { count: 3 } } }],
  ])('sin badge propio en %j', (job) => {
    expect(importJobAutoAppliedBadge(job)).toBeNull()
  })
})

describe('activityChangeBadge', () => {
  it('«Cambiado» del Day Sheet en ámbar', () => {
    expect(activityChangeBadge()).toBe('pending')
  })
})

describe('ciriumKindBadge (C4)', () => {
  it('retraso/adelanto → pending; cancelado/desviado → failed; otro → off', () => {
    expect(ciriumKindBadge('delay')).toBe('pending')
    expect(ciriumKindBadge('early')).toBe('pending')
    expect(ciriumKindBadge('cancelled')).toBe('failed')
    expect(ciriumKindBadge('diverted')).toBe('failed')
    expect(ciriumKindBadge('gate')).toBe('off')
    expect(ciriumKindBadge(null)).toBe('off')
  })
})

describe('pushBadge (PWA G4)', () => {
  it('activados → sent; bloqueados → failed; el resto → off', () => {
    expect(pushBadge('on')).toBe('sent')
    expect(pushBadge('denied')).toBe('failed')
    expect(pushBadge('off')).toBe('off')
    expect(pushBadge('unsupported')).toBe('off')
  })
})
