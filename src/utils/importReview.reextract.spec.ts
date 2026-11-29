import { describe, expect, it } from 'vitest'
import { ApiError } from '@/utils/apiClient'
import { activityRow, importJob, teamRow } from '@/test/importJobs'
import { calendarActivityRow, calendarCancelledRow } from '@/test/importActivities'
import type { ImportJobReextract } from '@/composables/useImportJobs'
import {
  canReextractJob,
  reextractLimitReached,
  reextractOffered,
  reextractRemaining,
  isReextractableRow,
  reextractableIds,
  reextractErrorText,
  reextractedRowsCount,
  reextractFailed,
  warningKey,
  activityIssueKey,
} from './importReview'

// F5b-2 §4.5: qué se puede volver a leer, recuento de filas releídas y errores de `reextract`.

const reextract = (o: Partial<ImportJobReextract> = {}): ImportJobReextract => ({
  count: 0,
  max: 3,
  running: false,
  last_at: null,
  failed: false,
  ...o,
})

const wrapped = (status: number, details: Record<string, unknown>) =>
  new ApiError(status, { success: false, error: { message: 'x', status_code: status, details } })

describe('canReextractJob', () => {
  it('file, text y sheet_sync en ready, admin y bajo el máximo', () => {
    for (const kind of ['file', 'text', 'sheet_sync'] as const) {
      expect(canReextractJob(importJob({ source_kind: kind, reextract: reextract() }), true)).toBe(true)
    }
  })

  it('no en calendarios, sin reextract en el detalle, en curso, en el tope, sin admin ni fuera de ready', () => {
    expect(canReextractJob(importJob({ source_kind: 'ical_sync', reextract: reextract() }), true)).toBe(false)
    expect(canReextractJob(importJob({ source_kind: 'ics_file', reextract: reextract() }), true)).toBe(false)
    expect(canReextractJob(importJob(), true)).toBe(false)
    expect(canReextractJob(importJob({ reextract: reextract({ running: true }) }), true)).toBe(false)
    expect(canReextractJob(importJob({ reextract: reextract({ count: 3 }) }), true)).toBe(false)
    expect(canReextractJob(importJob({ reextract: reextract() }), false)).toBe(false)
    expect(canReextractJob(importJob({ status: 'extracting', reextract: reextract() }), true)).toBe(false)
    expect(canReextractJob(null, true)).toBe(false)
  })
})

describe('isReextractableRow (C7)', () => {
  it('filas propias del documento sí; derivadas, de calendario y cancelaciones no', () => {
    expect(isReextractableRow(activityRow())).toBe(true)
    expect(isReextractableRow(teamRow({ client_id: 't3' }))).toBe(true)
    // Check-out emparejado y propuestas.
    expect(isReextractableRow(activityRow({ client_id: 'a7o', activity_type_code: 'hotel_checkout', pair_id: 'p1' }))).toBe(false)
    expect(isReextractableRow(activityRow({ client_id: 'p:transfer:a3' }))).toBe(false)
    expect(isReextractableRow(calendarActivityRow())).toBe(false)
    expect(isReextractableRow(calendarCancelledRow())).toBe(false)
    // Sin fila en el documento.
    expect(isReextractableRow(activityRow({ source_ref: { ...activityRow().source_ref, row: '' } }))).toBe(false)
    expect(reextractableIds([activityRow(), activityRow({ client_id: 'a1o' }), activityRow({ client_id: 'a2' })])).toEqual([
      'a1',
      'a2',
    ])
  })
})

describe('reextractedRowsCount y reextractFailed', () => {
  const det = (r: Record<string, unknown>) =>
    importJob({
      detected: {
        sources: [],
        reextract: { id: 'x', scope: 'rows', second_pass: false, at: '', done_at: '2026-11-29T10:00:00Z', ...r },
      },
    })

  it('rows (lista de client_id); si falta, las pedidas; todo sin recuento → null', () => {
    expect(reextractedRowsCount(det({ rows: ['a1', 'a2'] }))).toBe(2)
    expect(reextractedRowsCount(det({ scope: 'all', rows: [] }))).toBe(0)
    expect(reextractedRowsCount(det({ client_ids: ['a1'] }))).toBe(1)
    expect(reextractedRowsCount(det({ scope: 'all' }))).toBeNull()
    expect(reextractedRowsCount(importJob())).toBeNull()
  })

  it('fallo por reextract.failed o por el aviso reextract_failed', () => {
    expect(reextractFailed(importJob({ reextract: reextract({ failed: true }) }))).toBe(true)
    const warned = importJob()
    warned.draft.warnings = [{ code: 'reextract_failed' }]
    expect(reextractFailed(warned)).toBe(true)
    expect(reextractFailed(importJob({ reextract: reextract() }))).toBe(false)
  })

  it('avisos e issue nuevos con texto propio', () => {
    expect(warningKey('reextract_failed')).toBe('importer.warnings.reextract_failed')
    expect(warningKey('second_pass_truncated')).toBe('importer.warnings.second_pass_truncated')
    expect(activityIssueKey('reextract_kept')).toBe('importer.activityIssues.reextract_kept')
  })
})

describe('reextractErrorText', () => {
  it('reextract_limit con details.max o, si falta, el del job', () => {
    expect(reextractErrorText(wrapped(400, { code: ['reextract_limit'], max: 3 }))).toEqual({
      key: 'importer.errors.reextract_limit',
      params: { max: 3 },
    })
    expect(reextractErrorText(wrapped(400, { code: ['reextract_limit'] }), 4).params).toEqual({ max: 4 })
  })

  it('códigos propios, 429 y not_ready sin código crudo', () => {
    for (const code of [
      'reextract_not_supported',
      'sources_gone',
      'second_pass_unavailable',
      'hints_required',
    ]) {
      expect(reextractErrorText(wrapped(400, { code: [code] })).key).toBe(`importer.errors.${code}`)
    }
    expect(reextractErrorText(wrapped(409, { code: ['job_not_ready'] })).key).toBe('importer.errors.job_not_ready')
    expect(reextractErrorText(wrapped(400, { code: ['unknown_row'], rows: ['a9'] })).key).toBe(
      'importer.reextract.unknownRow'
    )
    expect(reextractErrorText(new ApiError(429, { detail: 'Throttled' })).key).toBe('importer.reextract.throttled')
    expect(reextractErrorText(new Error('x')).key).toBe('importer.errors.generic')
  })
})

describe('topes de gasto', () => {
  it('límite por máximo, presupuesto o intentos; restantes = max - count', () => {
    expect(reextractLimitReached(reextract())).toBe(false)
    expect(reextractLimitReached(reextract({ count: 3 }))).toBe(true)
    expect(reextractLimitReached(reextract({ budget_exhausted: true }))).toBe(true)
    expect(reextractLimitReached(reextract({ attempts: 4, max_attempts: 4 }))).toBe(true)
    expect(reextractLimitReached(reextract({ attempts: 3, max_attempts: 4 }))).toBe(false)
    expect(reextractRemaining(reextract({ count: 1 }))).toBe(2)
    expect(reextractRemaining(reextract({ count: 5 }))).toBe(0)
    // 3 intentos fallidos (count sigue a 0) con 5 intentos como mucho: quedan 2, no 3.
    expect(reextractRemaining(reextract({ count: 0, attempts: 3, max_attempts: 5 }))).toBe(2)
    expect(reextractRemaining(reextract({ count: 1, attempts: 1, max_attempts: 5 }))).toBe(2)
    expect(reextractRemaining(reextract({ attempts: 7, max_attempts: 5 }))).toBe(0)
    // Se ofrece (deshabilitado) aunque esté agotado; no se puede lanzar.
    const job = importJob({ reextract: reextract({ budget_exhausted: true }) })
    expect(reextractOffered(job, true)).toBe(true)
    expect(canReextractJob(job, true)).toBe(false)
  })

  it('errores nuevos: presupuesto agotado e intentos con details.max o el del job', () => {
    expect(reextractErrorText(wrapped(400, { code: ['reextract_budget_exhausted'] })).key).toBe(
      'importer.errors.reextract_budget_exhausted'
    )
    expect(reextractErrorText(wrapped(400, { code: ['reextract_attempts_limit'], max: 6 }))).toEqual({
      key: 'importer.errors.reextract_attempts_limit',
      params: { max: 6 },
    })
    expect(reextractErrorText(wrapped(400, { code: ['reextract_attempts_limit'] }), 3, 8).params).toEqual({
      max: 8,
    })
    expect(warningKey('reextract_truncated')).toBe('importer.warnings.reextract_truncated')
  })
})
