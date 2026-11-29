import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { activityRow, teamRow } from '@/test/importJobs'
import { activityJob } from '@/test/importActivities'
import { stubMatchMedia } from '@/test/reminders'
import type { ImportJob, ImportJobReextract, ImportSecondPass } from '@/composables/useImportJobs'
import { useAuthStore } from '@/stores/auth'
import ImportReviewView from './ImportReviewView.vue'

// F5b-2 §4.5, §6.4: "Volver a leer" (cabecera, fila, día), progreso "Volviendo a leer…" con sondeo
// hasta `ready`, avisos al terminar, errores mapeados y segunda pasada solo con `available`.

type Call = { method: string; path: string; body: Record<string, unknown> | null }

const JOB_PATH = '/integrations/import-jobs/J1/'
const REEXTRACT_PATH = `${JOB_PATH}reextract/`
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })

const reextract = (o: Partial<ImportJobReextract> = {}): ImportJobReextract => ({
  count: 0,
  max: 3,
  running: false,
  last_at: null,
  failed: false,
  ...o,
})

function readyJob(o: Partial<ImportJob> = {}): ImportJob {
  return activityJob(
    [activityRow(), activityRow({ client_id: 'a2', title: 'Show Madrid', activity_type_code: 'show' })],
    { source_kind: 'file', reextract: reextract(), ...o }
  )
}

function runningJob(base: ImportJob): ImportJob {
  return {
    ...base,
    status: 'extracting',
    progress: { calls_done: 0, calls_total: 1 },
    reextract: { ...base.reextract!, running: true },
  }
}

/**
 * `fetch` por URL. `jobs` son las respuestas sucesivas del GET del job (la última se repite);
 * `post` responde al POST de `reextract/`.
 */
function setupFetch(
  jobs: ImportJob[],
  post?: (body: Record<string, unknown> | null) => Response,
  extra: (call: Call) => Response | undefined = () => undefined
) {
  const log: Call[] = []
  let n = 0
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input))
    const path = url.pathname.replace(/^\/api/, '')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : null
    log.push({ method, path, body })
    const res = extra({ method, path, body })
    if (res) return res
    if (path === '/contacts/roles/') return jsonResponse(page([]))
    if (path === '/events/activity-types/') return jsonResponse(page([]))
    if (path === JOB_PATH && method === 'GET') return jsonResponse(jobs[Math.min(n++, jobs.length - 1)])
    if (path === REEXTRACT_PATH && method === 'POST' && post) return post(body)
    // PATCH del borrador: falla (la edición no se guarda).
    if (path === `${JOB_PATH}draft/` && method === 'PATCH') {
      return jsonResponse({ success: false, error: { message: 'x', status_code: 500, details: {} } }, 500)
    }
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return log
}

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/tour/import/:jobUuid', name: 'tour-import', component: { template: '<div />' } },
      { path: '/tour', name: 'tour', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
    ],
  })
  await router.push('/tour/import/J1')
  await router.isReady()
  const w = mount(ImportReviewView, { global: { plugins: [i18n, router] } })
  await flushPromises()
  return w
}

const posts = (log: Call[]) => log.filter((c) => c.method === 'POST' && c.path === REEXTRACT_PATH)

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  stubMatchMedia(false)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ImportReviewView · volver a leer', () => {
  it('"Volver a leer" en la cabecera solo con reextract, fuente admitida y bajo el máximo', async () => {
    setupFetch([readyJob()])
    let w = await mountView()
    expect(w.get('[data-test="import-reextract-open"]').text()).toBe('Volver a leer')

    setupFetch([readyJob({ source_kind: 'ical_sync' })])
    w = await mountView()
    expect(w.find('[data-test="import-reextract-open"]').exists()).toBe(false)
    expect(w.find('[data-test="import-activity-reextract"]').exists()).toBe(false)

    // En el tope: el botón sigue, deshabilitado y con el aviso; sin acciones por fila.
    setupFetch([readyJob({ reextract: reextract({ count: 3 }) })])
    w = await mountView()
    expect(w.get('[data-test="import-reextract-open"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-test="import-reextract-left"]').text()).toBe(
      'Has llegado al límite de relecturas de este documento'
    )
    expect(w.find('[data-test="import-activity-reextract"]').exists()).toBe(false)

    // Backend sin F5b-2: el detalle no trae `reextract`.
    setupFetch([readyJob({ reextract: undefined })])
    w = await mountView()
    expect(w.find('[data-test="import-reextract-open"]').exists()).toBe(false)
    expect(w.find('[data-test="import-activity-reextract"]').exists()).toBe(false)
  })

  it('todo el documento: POST con pistas, "Volviendo a leer…", sondeo hasta ready y aviso', async () => {
    const base = readyJob()
    const done = readyJob({
      reextract: reextract({ count: 1, last_at: '2026-11-29T10:00:00Z' }),
      detected: {
        sources: [],
        expected: 'itinerary',
        reextract: {
          id: 'r1',
          scope: 'all',
          second_pass: false,
          at: '2026-11-29T09:59:00Z',
          done_at: '2026-11-29T10:00:00Z',
          rows: ['a1', 'a2'],
        },
      },
    })
    const log = setupFetch([base, done], () => jsonResponse(runningJob(base), 202))
    const w = await mountView()
    await w.get('[data-test="import-reextract-open"]').trigger('click')
    expect(w.get('[data-test="reextract-scope"]').text()).toBe('Todo el documento')
    // Años de la pista: los del job ±1 (la gira no está en el store).
    expect(w.findAll('[data-test="reextract-year"] option').map((o) => o.text())).toEqual([
      'Sin indicar',
      '2025',
      '2026',
      '2027',
    ])
    await w.get('[data-test="reextract-order"]').setValue('mdy')
    await w.get('form[data-test="reextract-modal"]').trigger('submit')
    await flushPromises()

    expect(posts(log)[0].body).toEqual({ scope: 'all', hints: { date_order: 'mdy' } })
    // La respuesta 202 está en `extracting`; ImportProgress sondea y el siguiente GET ya está listo.
    expect(log.filter((c) => c.method === 'GET' && c.path === JOB_PATH).length).toBeGreaterThanOrEqual(2)
    expect(w.find('[data-test="reextract-modal"]').exists()).toBe(false)
    expect(w.get('[data-test="import-reextract-outcome"]').text()).toBe('Hemos vuelto a leer 2 filas')
  })

  it('todo el documento sin filas releídas: no dice "0 filas"', async () => {
    const base = readyJob()
    const done = readyJob({
      reextract: reextract({ count: 1 }),
      detected: {
        sources: [],
        expected: 'itinerary',
        reextract: { id: 'r1', scope: 'all', second_pass: false, at: '', done_at: '2026-11-29T10:00:00Z', rows: [] },
      },
    })
    setupFetch([runningJob(base), done])
    const w = await mountView()
    await flushPromises()
    expect(w.get('[data-test="import-reextract-outcome"]').text()).toBe('Hemos vuelto a leer el documento')
  })

  it('con un cambio sin guardar no relee ni borra el error de la fila', async () => {
    const base = readyJob()
    const log = setupFetch([base], () => jsonResponse(runningJob(base), 202))
    const w = await mountView()
    await w.get('[data-row="a1"] [data-test="import-activity-skip"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-row="a1"] [data-test="import-activity-error"]').exists()).toBe(true)

    await w.get('[data-test="import-reextract-open"]').trigger('click')
    await w.get('[data-test="reextract-place"]').setValue('Madrid')
    await w.get('form[data-test="reextract-modal"]').trigger('submit')
    await flushPromises()
    expect(posts(log)).toHaveLength(0)
    expect(w.get('[data-test="reextract-error"]').text()).toBe(
      'Hay cambios que no se han guardado. Revísalos antes de volver a leer'
    )
    expect(w.find('[data-row="a1"] [data-test="import-activity-error"]').exists()).toBe(true)
  })

  it('tras confirmar con unresolved_rows se puede volver a leer (la marca sigue en la fila)', async () => {
    const base = readyJob()
    base.draft.activities = []
    base.draft.team = [teamRow({ in_group: false })]
    base.summary = { ...base.summary!, in_group: 0, activities: undefined }
    const unresolved = jsonResponse(
      {
        success: false,
        error: { message: 'x', status_code: 400, details: { code: ['unresolved_rows'], rows: ['t1'] } },
      },
      400
    )
    const log = setupFetch(
      [base],
      () => jsonResponse(runningJob(base), 202),
      (c) => (c.path === `${JOB_PATH}confirm/` ? unresolved : undefined)
    )
    const w = await mountView()
    await w.get('[data-test="import-confirm"]').trigger('click')
    await flushPromises()
    expect(w.get('tr[data-row="t1"] [data-test="import-row-error"]').text()).toBe(
      'Resuelve u omite esta fila para poder confirmar.'
    )

    await w.get('[data-test="import-reextract-open"]').trigger('click')
    await w.get('[data-test="reextract-kind"]').setValue('team')
    await w.get('form[data-test="reextract-modal"]').trigger('submit')
    await flushPromises()
    expect(w.find('[data-test="reextract-error"]').exists()).toBe(false)
    expect(posts(log)[0].body).toEqual({ scope: 'all', hints: { doc_kind: 'team' } })
  })

  it('mientras relee se ve "Volviendo a leer…" en lugar de las fases', async () => {
    const base = readyJob()
    // El sondeo sigue en `extracting`.
    setupFetch([runningJob(base)])
    const w = await mountView()
    expect(w.get('[data-test="import-reextract-running"]').text()).toContain('Volviendo a leer…')
    expect(w.find('[data-phase]').exists()).toBe(false)
    expect(w.find('[data-test="import-reextract-open"]').exists()).toBe(false)
  })

  it('relectura fallida: aviso de que la revisión sigue como estaba (sin repetirlo en avisos)', async () => {
    const base = readyJob()
    const failed = readyJob({ reextract: reextract({ count: 1, failed: true }) })
    failed.draft.warnings = [{ code: 'reextract_failed' }]
    setupFetch([runningJob(base), failed])
    const w = await mountView()
    await flushPromises()
    expect(w.get('[data-test="import-reextract-outcome"]').text()).toBe(
      'No hemos podido volver a leerlo. Tu revisión está como la dejaste'
    )
    expect(w.find('[data-test="import-warnings"]').exists()).toBe(false)
  })

  it('por fila y por día: scope rows con sus client_ids', async () => {
    const base = readyJob()
    const log = setupFetch([base, base], () => jsonResponse(runningJob(base), 202))
    const w = await mountView()

    await w.get('[data-row="a2"] [data-test="import-activity-reextract"]').trigger('click')
    expect(w.get('[data-test="reextract-scope"]').text()).toBe('Solo esta fila')
    await w.get('[data-test="reextract-place"]').setValue('Madrid')
    await w.get('form[data-test="reextract-modal"]').trigger('submit')
    await flushPromises()
    expect(posts(log)[0].body).toEqual({ scope: 'rows', client_ids: ['a2'], hints: { place: 'Madrid' } })
  })

  it('por día: "Las 2 filas de este día"', async () => {
    const base = readyJob()
    const log = setupFetch([base], () => jsonResponse(runningJob(base), 202))
    const w = await mountView()
    await w.get('[data-test="import-day-reextract"]').trigger('click')
    expect(w.get('[data-test="reextract-scope"]').text()).toBe('Las 2 filas de este día')
    await w.get('[data-test="reextract-kind"]').setValue('day_sheet')
    await w.get('form[data-test="reextract-modal"]').trigger('submit')
    await flushPromises()
    const body = posts(log)[0].body!
    expect(body.scope).toBe('rows')
    expect([...(body.client_ids as string[])].sort()).toEqual(['a1', 'a2'])
    expect(body.hints).toEqual({ doc_kind: 'day_sheet' })
  })

  it('filas de equipo con "Volver a leer esta fila"', async () => {
    const base = readyJob()
    base.draft.team = [teamRow({ client_id: 't2' })]
    setupFetch([base])
    const w = await mountView()
    expect(w.get('[data-row="t2"] [data-test="import-row-reextract"]').text()).toBe('Volver a leer esta fila')
  })

  it('errores en el modal sin código crudo: 429 y tope de relecturas (recarga el job)', async () => {
    const base = readyJob()
    let status = 429
    const log = setupFetch([base], () =>
      status === 429
        ? jsonResponse({ detail: 'Request was throttled.' }, 429)
        : jsonResponse(
            { success: false, error: { message: 'x', status_code: 400, details: { code: ['reextract_limit'], max: 3 } } },
            400
          )
    )
    const w = await mountView()
    await w.get('[data-test="import-reextract-open"]').trigger('click')
    await w.get('[data-test="reextract-text"]').setValue('Las horas son de salida')
    await w.get('form[data-test="reextract-modal"]').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="reextract-error"]').text()).toBe('Espera un momento antes de volver a intentarlo')
    // El modal sigue abierto con lo escrito.
    expect((w.get('[data-test="reextract-text"]').element as HTMLTextAreaElement).value).toBe('Las horas son de salida')

    status = 400
    const gets = log.filter((c) => c.method === 'GET' && c.path === JOB_PATH).length
    await w.get('form[data-test="reextract-modal"]').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="reextract-error"]').text()).toBe('Ya has vuelto a leer esta importación 3 veces')
    expect(w.text()).not.toContain('reextract_limit')
    expect(log.filter((c) => c.method === 'GET' && c.path === JOB_PATH).length).toBe(gets + 1)
  })
})

describe('ImportReviewView · segunda pasada', () => {
  const sp = (o: Partial<ImportSecondPass> = {}): ImportSecondPass => ({
    available: true,
    reason: 'many_unresolved',
    used: false,
    ...o,
  })

  it('no aparece sin second_pass ni con available=false', async () => {
    setupFetch([readyJob()])
    expect((await mountView()).find('[data-test="import-second-pass"]').exists()).toBe(false)
    setupFetch([readyJob({ second_pass: sp({ available: false }) })])
    expect((await mountView()).find('[data-test="import-second-pass"]').exists()).toBe(false)
  })

  it('con available: título por motivo, nota y POST second_pass', async () => {
    const rows = [activityRow({ needs_action: true }), activityRow({ client_id: 'a2', needs_action: true })]
    const base = activityJob(rows, { source_kind: 'file', reextract: reextract(), second_pass: sp() })
    const log = setupFetch([base, base], () => jsonResponse(runningJob(base), 202))
    const w = await mountView()
    expect(w.get('[data-test="import-second-pass-title"]').text()).toBe('Hay 2 filas que no hemos leído bien')
    expect(w.get('[data-test="import-second-pass"]').text()).toContain(
      'Tarda un poco más. Solo se puede hacer una vez por importación'
    )
    await w.get('[data-test="import-second-pass-action"]').trigger('click')
    await flushPromises()
    expect(posts(log)[0].body).toEqual({ scope: 'all', second_pass: true })

    setupFetch([readyJob({ second_pass: sp({ reason: 'truncated' }) })])
    expect((await mountView()).get('[data-test="import-second-pass-title"]').text()).toBe(
      'Una parte del documento no se ha leído entera'
    )
    setupFetch([readyJob({ second_pass: sp({ reason: 'scanned' }) })])
    expect((await mountView()).get('[data-test="import-second-pass-title"]').text()).toBe(
      'La foto o el escaneado se lee con dificultad'
    )
  })

  it('no se ofrece con las relecturas agotadas aunque llegue available', async () => {
    for (const r of [
      reextract({ budget_exhausted: true }),
      reextract({ attempts: 5, max_attempts: 5 }),
      reextract({ count: 3 }),
    ]) {
      setupFetch([readyJob({ reextract: r, second_pass: sp() })])
      expect((await mountView()).find('[data-test="import-second-pass"]').exists()).toBe(false)
    }
  })

  it('error de la segunda pasada en línea, traducido', async () => {
    const base = readyJob({ second_pass: sp() })
    setupFetch([base], () =>
      jsonResponse(
        { success: false, error: { message: 'x', status_code: 400, details: { code: ['second_pass_unavailable'] } } },
        400
      )
    )
    const w = await mountView()
    await w.get('[data-test="import-second-pass-action"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-test="import-second-pass-error"]').text()).toBe('Ya no se puede leer con más precisión')
  })
})

describe('ImportReviewView · topes de gasto de las relecturas', () => {
  const costly = (o: Partial<ImportJobReextract> = {}) =>
    reextract({
      count: 1,
      attempts: 1,
      max_attempts: 5,
      budget_exhausted: false,
      last_cost_usd: 0.0542,
      total_cost_usd: 0.0542,
      budget_usd: 0.5,
      budget_left_usd: 0.4458,
      history: [
        {
          id: 'r1',
          at: '2026-11-29T09:00:00Z',
          scope: 'rows',
          rows_requested: 3,
          calls: 2,
          cost_usd: 0.0542,
          model: 'gemini-3.5-flash-lite',
          outcome: 'truncated',
          reason: 'cost_cap',
        },
      ],
      ...o,
    })

  it('intentos fallidos también cuentan en «Te quedan N»', async () => {
    setupFetch([readyJob({ reextract: reextract({ count: 0, attempts: 3, max_attempts: 5 }) })])
    expect((await mountView()).get('[data-test="import-reextract-left"]').text()).toBe(
      'Te quedan 2 relecturas en este documento'
    )
  })

  it('el TM ve cuántas relecturas le quedan y ningún importe, aunque lleguen las claves', async () => {
    setupFetch([readyJob({ reextract: costly() })])
    const w = await mountView()
    expect(w.get('[data-test="import-reextract-left"]').text()).toBe(
      'Te quedan 2 relecturas en este documento'
    )
    expect(w.find('[data-test="import-reextract-cost"]').exists()).toBe(false)
    expect(w.text()).not.toContain('USD')
    expect(w.text()).not.toContain('0.054')
  })

  it('el Super Admin ve el coste (3 decimales) y el historial plegable', async () => {
    useAuthStore().user = { is_superuser: true } as never
    setupFetch([readyJob({ reextract: costly() })])
    const w = await mountView()
    const block = w.get('[data-test="import-reextract-cost"]')
    expect(block.get('[data-test="reextract-cost-last"]').text()).toBe('0.054 USD')
    expect(block.get('[data-test="reextract-cost-last"]').classes()).toEqual(
      expect.arrayContaining(['font-time', 'tnum'])
    )
    expect(block.get('[data-test="reextract-cost-total"]').text()).toBe('0.054 USD')
    expect(block.get('[data-test="reextract-cost-left"]').text()).toBe('0.446 USD / 0.500 USD')
    expect(block.find('[data-test="reextract-cost-history"]').exists()).toBe(false)
    await block.get('[data-test="reextract-cost-toggle"]').trigger('click')
    const entry = block.get('[data-history="r1"]').text()
    expect(entry).toContain('3 filas')
    expect(entry).toContain('2 llamadas')
    expect(entry).toContain('gemini-3.5-flash-lite')
    expect(entry).toContain('Cortada por el tope')
    expect(entry).not.toContain('cost_cap')
  })

  it('Super Admin sin las claves de coste: no se pinta nada', async () => {
    useAuthStore().user = { is_superuser: true } as never
    setupFetch([readyJob()])
    expect((await mountView()).find('[data-test="import-reextract-cost"]').exists()).toBe(false)
  })

  it('budget_exhausted o intentos agotados: botón deshabilitado con el aviso', async () => {
    for (const r of [reextract({ budget_exhausted: true }), reextract({ attempts: 5, max_attempts: 5 })]) {
      setupFetch([readyJob({ reextract: r })])
      const w = await mountView()
      expect(w.get('[data-test="import-reextract-open"]').attributes('disabled')).toBeDefined()
      expect(w.get('[data-test="import-reextract-left"]').text()).toBe(
        'Has llegado al límite de relecturas de este documento'
      )
      expect(w.find('[data-test="import-day-reextract"]').exists()).toBe(false)
    }
  })

  it('errores nuevos traducidos y aviso reextract_truncated', async () => {
    const err = (code: string, extra: Record<string, unknown> = {}) =>
      jsonResponse(
        { success: false, error: { message: 'x', status_code: 400, details: { code: [code], ...extra } } },
        400
      )
    let res = err('reextract_budget_exhausted')
    setupFetch([readyJob({ reextract: costly({ max_attempts: 5 }) })], () => res)
    const w = await mountView()
    await w.get('[data-test="import-reextract-open"]').trigger('click')
    await w.get('[data-test="reextract-place"]').setValue('Madrid')
    await w.get('form[data-test="reextract-modal"]').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="reextract-error"]').text()).toBe(
      'Has llegado al límite de relecturas de este documento'
    )
    res = err('reextract_attempts_limit', { max: 5 })
    await w.get('form[data-test="reextract-modal"]').trigger('submit')
    await flushPromises()
    expect(w.get('[data-test="reextract-error"]').text()).toBe(
      'Ya has intentado volver a leer este documento 5 veces'
    )
    expect(w.text()).not.toContain('reextract_')

    const truncated = readyJob()
    truncated.draft.warnings = [{ code: 'reextract_truncated' }]
    setupFetch([truncated])
    expect((await mountView()).get('[data-test="import-warnings"]').text()).toContain(
      'Hemos vuelto a leer una parte; el resto se ha quedado como estaba'
    )
  })
})
