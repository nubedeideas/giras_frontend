/**
 * Filas de teléfonos y emails del formulario de contacto (spec 2026-12-06, §4.1).
 *
 * El principal vive en `primary_phone`/`primary_email` y las filas (`phones`/`emails`) pueden
 * traer solo los extra (forma A: Google, importador y la ficha desde F1) o también el principal
 * (forma B, ficha antigua). El formulario monta siempre `[principal] + extra sin repetir`, y al
 * guardar manda todos con el principal marcado: con cualquiera de las dos formas no se pierde
 * ningún valor.
 */
import type { Contact, ContactEmail, ContactPhone, EmailLabel, PhoneLabel } from '@/types'
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes } from '@/utils/notificationErrors'

let nextId = 0
/** Clave local para el `v-for` (no se envía). */
function localId(): number {
  nextId -= 1
  return nextId
}

/** Dígitos del teléfono sin prefijo internacional `00`: «+34 600…», «0034600…» y «+34600…» casan. */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  return digits.startsWith('00') ? digits.slice(2) : digits
}

export function samePhone(a: string, b: string): boolean {
  const ka = phoneKey(a)
  return ka !== '' && ka === phoneKey(b)
}

export function buildPhoneRows(c: Contact): ContactPhone[] {
  const rows = c.phones ?? []
  const out: ContactPhone[] = []
  const primary = (c.primary_phone ?? '').trim()
  if (primary) {
    const own = rows.find((r) => samePhone(r.phone, primary))
    out.push({ id: localId(), phone: primary, label: own?.label ?? 'mobile', is_primary: true })
  }
  for (const r of rows) {
    if (!r.phone?.trim() || out.some((o) => samePhone(o.phone, r.phone))) continue
    out.push({ id: localId(), phone: r.phone, label: r.label, is_primary: false })
  }
  if (out.length === 0) {
    out.push({ id: localId(), phone: '', label: 'mobile', is_primary: true })
  } else if (!out.some((o) => o.is_primary)) {
    out[0].is_primary = true
  }
  return out
}

export function buildEmailRows(c: Contact): ContactEmail[] {
  const rows = c.emails ?? []
  const out: ContactEmail[] = []
  const primary = (c.primary_email ?? '').trim()
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  if (primary) {
    const own = rows.find((r) => same(r.email, primary))
    out.push({ id: localId(), email: primary, label: own?.label ?? 'work', is_primary: true })
  }
  for (const r of rows) {
    if (!r.email?.trim() || out.some((o) => same(o.email, r.email))) continue
    out.push({ id: localId(), email: r.email, label: r.label, is_primary: false })
  }
  if (out.length === 0) {
    out.push({ id: localId(), email: '', label: 'work', is_primary: true })
  } else if (!out.some((o) => o.is_primary)) {
    out[0].is_primary = true
  }
  return out
}

/** Payload de `PATCH /contacts/{uuid}/`: todos los teléfonos con valor, uno marcado principal. */
export function phonesPayload(
  rows: ContactPhone[]
): { phone: string; label: PhoneLabel; is_primary: boolean }[] {
  const valid = rows.filter((r) => r.phone.trim())
  const primaryIdx = Math.max(
    0,
    valid.findIndex((r) => r.is_primary)
  )
  return valid.map((r, i) => ({ phone: r.phone.trim(), label: r.label, is_primary: i === primaryIdx }))
}

export function emailsPayload(
  rows: ContactEmail[]
): { email: string; label: EmailLabel; is_primary: boolean }[] {
  const valid = rows.filter((r) => r.email.trim())
  const primaryIdx = Math.max(
    0,
    valid.findIndex((r) => r.is_primary)
  )
  return valid.map((r, i) => ({ email: r.email.trim(), label: r.label, is_primary: i === primaryIdx }))
}

export function newPhoneRow(): ContactPhone {
  return { id: localId(), phone: '', label: 'mobile', is_primary: false }
}

export function newEmailRow(): ContactEmail {
  return { id: localId(), email: '', label: 'work', is_primary: false }
}

/**
 * Clave i18n del error de `set-primary-phone` (spec 2026-12-06 §5). El backend (F1, 59d39e4) da
 * un 400 envuelto con `details.phone = ["<mensaje>"]`: el código de DRF (`phone_not_found`,
 * `invalid_phone`) no viaja en el JSON. Se acepta si algún día llega en `details.code` y, si no,
 * se deduce: un 400 sobre `phone` con un teléfono que la ficha marcaba `invalid` es
 * `invalid_phone`; cualquier otro, `phone_not_found` (la ficha estaba desactualizada). Nunca se
 * enseña el código ni el texto crudo.
 */
export function setPrimaryPhoneErrorKey(e: unknown, chosenStatus?: string): string {
  const codes = apiErrorCodes(e)
  if (codes.includes('phone_not_found')) return 'contacts.phones.errors.phone_not_found'
  if (codes.includes('invalid_phone')) return 'contacts.phones.errors.invalid_phone'
  if (e instanceof ApiError && e.status === 400 && e.fieldErrors && 'phone' in e.fieldErrors) {
    return chosenStatus === 'invalid'
      ? 'contacts.phones.errors.invalid_phone'
      : 'contacts.phones.errors.phone_not_found'
  }
  return 'contacts.phones.errors.generic'
}
