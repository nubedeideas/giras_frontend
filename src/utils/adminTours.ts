/**
 * Funciones puras de Giras activas del Panel Admin (spec 2026-12-04 panel admin v2, §4.4).
 */
import { DateTime } from 'luxon'
import type { AdminTourListItem, AdminTourOwner } from '@/composables/useAdminTours'

export interface AdminTourGroup {
  owner: AdminTourOwner
  items: AdminTourListItem[]
}

/**
 * Agrupa las filas por dueño en el orden en que llegan (la API ordena por `owner_email`): una
 * cabecera por cada tramo seguido del mismo dueño.
 */
export function groupToursByOwner(items: AdminTourListItem[]): AdminTourGroup[] {
  const groups: AdminTourGroup[] = []
  for (const item of items) {
    const last = groups[groups.length - 1]
    if (last && last.owner.uuid === item.owner.uuid) last.items.push(item)
    else groups.push({ owner: item.owner, items: [item] })
  }
  return groups
}

function luxonLocale(locale: string): string {
  return locale === 'en' ? 'en-GB' : 'es-ES'
}

/**
 * Fecha de calendario de la gira (`yyyy-MM-dd`, sin hora ni zona) corta: «7 dic»; con el año si
 * no es el de `now`. Cadena vacía si no hay fecha válida.
 */
export function formatTourDay(
  date: string | null | undefined,
  locale: string,
  now: DateTime = DateTime.now()
): string {
  if (!date) return ''
  const d = DateTime.fromISO(date).setLocale(luxonLocale(locale))
  if (!d.isValid) return ''
  return d.year === now.year
    ? d.toLocaleString({ day: 'numeric', month: 'short' })
    : d.toLocaleString({ day: 'numeric', month: 'short', year: 'numeric' })
}

/** Instante ISO (pausa, alta) en la zona de la gira: «4 dic 2026, 18:30». Vacía si no es válido. */
export function formatAdminInstant(
  iso: string | null | undefined,
  locale: string,
  zone = 'UTC'
): string {
  if (!iso) return ''
  const d = DateTime.fromISO(iso, { zone: 'utc' })
  if (!d.isValid) return ''
  const local = d.setZone(zone)
  return (local.isValid ? local : d).setLocale(luxonLocale(locale)).toLocaleString({
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
