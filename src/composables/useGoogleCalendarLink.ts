import { ref } from 'vue'
import {
  useCalendarImport,
  type CalendarSubscription,
  type GoogleCalendarItem,
} from '@/composables/useCalendarImport'
import {
  createIcalSubscription,
  listIcalSubscriptions,
  type IcalSubscription,
} from '@/composables/useIcalSubscriptions'
import { isGoogleScopeMissing } from '@/composables/useGoogleIntegration'

// Vincular un Google Calendar a la gira (spec 2026-11-23-importacion-f5b-reextraer-unificar.md,
// §4.1 y §5). Una vinculación es una `IcalSubscription` con `provider="google"` que apunta a una
// `CalendarSubscription` del usuario (`GET/POST /api/integrations/calendars/`, una por calendario
// de Google y usuario: `unique_together(user, calendar_id)`). El alta de la vinculación es
// `POST /api/integrations/ical-subscriptions/ {tour, google_calendar: <uuid>, name?}`; la primera
// lectura la encola el backend y fija `Tour.default_calendar` si la gira no tenía (D-F5b-5).

export interface GoogleCalendarLinkState {
  /** Calendarios de la cuenta de Google (`google_calendars/`). */
  googleCalendars: GoogleCalendarItem[]
  /** `CalendarSubscription` del usuario. */
  subscriptions: CalendarSubscription[]
  /** Vinculaciones de Google de la gira (vacío sin gira). */
  links: IcalSubscription[]
  /** uuid de las `CalendarSubscription` ya vinculadas a la gira. */
  linkedUuids: Set<string>
  /** `calendar_id` de Google de los calendarios ya vinculados a la gira. */
  linkedCalendarIds: Set<string>
}

/** uuid de `CalendarSubscription` y `calendar_id` de Google ya vinculados (vinculaciones vivas). */
export function linkedSets(
  links: IcalSubscription[],
  subscriptions: CalendarSubscription[]
): { linkedUuids: Set<string>; linkedCalendarIds: Set<string> } {
  const linkedUuids = new Set<string>()
  for (const l of links) {
    if (l.provider === 'google' && l.google_calendar?.uuid) linkedUuids.add(l.google_calendar.uuid)
  }
  const linkedCalendarIds = new Set<string>()
  for (const s of subscriptions) if (linkedUuids.has(s.uuid)) linkedCalendarIds.add(s.calendar_id)
  return { linkedUuids, linkedCalendarIds }
}

/**
 * `load(tourUuid)` lee en paralelo los calendarios de Google, las `CalendarSubscription` y las
 * vinculaciones de la gira; `link()` reutiliza la `CalendarSubscription` de ese calendario o la
 * crea, y luego da de alta la vinculación; si la creó y el alta falla, la borra (sin gira no se
 * queda ninguna). Un 403 `google_scope_missing` (sin permiso `calendar`)
 * pone `disconnected` a `true`: `load` devuelve `null` y `link` relanza el error. El resto de
 * errores se relanzan (`ApiError`) y el llamador los traduce (`googleLinkErrorKey`).
 */
export function useGoogleCalendarLink() {
  const calImport = useCalendarImport()
  const loading = ref(false)
  const linking = ref(false)
  const error = ref<unknown>(null)
  const disconnected = ref(false)
  /** Última lista de `CalendarSubscription` leída: `link()` la usa para reutilizar. */
  let knownSubscriptions: CalendarSubscription[] | null = null

  async function load(tourUuid: string | null): Promise<GoogleCalendarLinkState | null> {
    loading.value = true
    error.value = null
    try {
      const [googleCalendars, subscriptions, links] = await Promise.all([
        calImport.listGoogleCalendars(),
        calImport.listCalendars(),
        tourUuid ? listIcalSubscriptions(tourUuid, 'google') : Promise.resolve([]),
      ])
      knownSubscriptions = subscriptions
      disconnected.value = false
      return { googleCalendars, subscriptions, links, ...linkedSets(links, subscriptions) }
    } catch (e) {
      if (isGoogleScopeMissing(e)) {
        disconnected.value = true
        return null
      }
      error.value = e
      throw e
    } finally {
      loading.value = false
    }
  }

  /** Borra una `CalendarSubscription` recién creada; si el borrado falla, se queda en la lista. */
  async function discard(sub: CalendarSubscription) {
    try {
      await calImport.deleteCalendar(sub.id)
      knownSubscriptions = (knownSubscriptions ?? []).filter((s) => s.uuid !== sub.uuid)
    } catch {
      // Sin enmascarar el error del alta: queda como calendario sin gira en Ajustes, que ofrece
      // "Vincular a una gira" y "Desvincular".
    }
  }

  async function link(
    tourUuid: string,
    googleCalendarId: string,
    name: string
  ): Promise<IcalSubscription> {
    linking.value = true
    error.value = null
    try {
      const subs = knownSubscriptions ?? (await calImport.listCalendars())
      let sub = subs.find((s) => s.calendar_id === googleCalendarId) ?? null
      const created = !sub
      if (!sub) {
        sub = await calImport.createCalendar(googleCalendarId, name || googleCalendarId)
        knownSubscriptions = [...subs, sub]
      }
      try {
        return await createIcalSubscription({
          tour: tourUuid,
          google_calendar: sub.uuid,
          name: name || undefined,
        })
      } catch (e) {
        // P-F5b-2 = B: no se deja una `CalendarSubscription` sin gira. Si la creó esta llamada y el
        // alta de la vinculación falla, se borra; el error que se relanza es el del alta.
        if (created) await discard(sub)
        throw e
      }
    } catch (e) {
      if (isGoogleScopeMissing(e)) disconnected.value = true
      error.value = e
      throw e
    } finally {
      linking.value = false
    }
  }

  return { loading, linking, error, disconnected, load, link }
}
