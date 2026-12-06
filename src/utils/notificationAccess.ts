/**
 * Quién gestiona una notificación (regla de Oscar, 2026-12-06): solo el TM de la gira (owner o
 * miembro con rol admin/tour_manager, más el staff de Giras) crea, edita, envía, cancela,
 * programa, borra, cambia de canal, gestiona destinatarios o marca como leída. El resto del crew
 * solo consulta.
 *
 * El backend lo resuelve por notificación en `can_manage` (listado, detalle, pending, failed y
 * respuestas de crear y de las acciones). Mientras haya un backend sin ese campo, se cae a
 * `current_user_is_admin` de la gira (`isTourManager`): sin el campo, `false` solo si el usuario
 * no es TM; si lo es, `true`.
 */
import type { TourListItem } from '@/composables/useTours'

export function canManageNotification(
  notification: { can_manage?: boolean | null },
  isTourManager: boolean
): boolean {
  if (typeof notification.can_manage === 'boolean') return notification.can_manage
  return isTourManager
}

/** ¿El usuario es TM (`current_user_is_admin`) de la gira `tourUuid`? Sin gira, no. */
export function isTourManagerOf(
  tours: Pick<TourListItem, 'uuid' | 'current_user_is_admin'>[],
  tourUuid: string | null | undefined
): boolean {
  if (!tourUuid) return false
  return tours.some((tour) => tour.uuid === tourUuid && tour.current_user_is_admin === true)
}

/**
 * ¿Puede crear notificaciones en la actividad de `tourUuid`? El TM de la gira o el staff de Giras
 * (`is_staff`), igual que el backend (staff ve y gestiona). Sin gira, solo el staff.
 */
export function canCreateNotificationIn(
  tours: Pick<TourListItem, 'uuid' | 'current_user_is_admin'>[],
  tourUuid: string | null | undefined,
  isStaff: boolean | null | undefined
): boolean {
  return isStaff === true || isTourManagerOf(tours, tourUuid)
}
