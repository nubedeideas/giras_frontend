import { describe, expect, it } from 'vitest'
import { ApiError } from '@/utils/apiClient'
import { activitySaveErrorMessage } from '@/utils/aiReview'

const t = (key: string) => `t:${key}`

function wrapped(status: number, details: Record<string, unknown>, message = 'raw') {
  return new ApiError(status, {
    success: false,
    error: { message, status_code: status, details },
  })
}

describe('activitySaveErrorMessage', () => {
  it('tour_required y event_not_in_tour van por i18n, sin código crudo', () => {
    expect(
      activitySaveErrorMessage(
        wrapped(400, { tour: ['Elige la gira.'], code: ['tour_required'] }),
        t,
        'fallback'
      )
    ).toBe('t:activityForm.errors.tour_required')
    expect(
      activitySaveErrorMessage(
        wrapped(400, { event: ['x'], code: ['event_not_in_tour'] }),
        t,
        'fallback'
      )
    ).toBe('t:activityForm.errors.event_not_in_tour')
  })

  it('activity_type_invalid conserva su texto', () => {
    expect(
      activitySaveErrorMessage(wrapped(400, { code: ['activity_type_invalid'] }), t, 'fallback')
    ).toBe('t:reminders.errors.activity_type_invalid')
  })

  it('403 tm_only da el texto de acceso', () => {
    expect(
      activitySaveErrorMessage(
        wrapped(403, { permission: ['Only TM'], code: ['tm_only'] }),
        t,
        'fallback'
      )
    ).toBe('t:errors.tm_only')
  })

  it('400 sin código conocido: el fallback, nunca el mensaje de DRF', () => {
    const msg = activitySaveErrorMessage(
      wrapped(400, { title: ['This field may not be blank.'] }, 'This field may not be blank.'),
      t,
      'fallback'
    )
    expect(msg).toBe('fallback')
  })
})
