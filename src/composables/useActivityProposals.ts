import { apiClient, buildQuery } from '@/utils/apiClient'
import type { Activity } from '@/composables/useActivities'
import type { ImportProposalReason, ImportRuleProposalKey } from '@/composables/useImportJobs'

// ─── Propuestas de actividades fuera del importador (fase 2b, spec §4.2.2 y §5) ───

export type ActivityProposalStatus = 'suggested' | 'accepted' | 'rejected' | 'stale'

/** `ActivityProposalSerializer` de GET /api/events/activity-proposals/ (y de accept/reject). */
export interface ActivityProposal {
  uuid: string
  status: ActivityProposalStatus
  rule_key: ImportRuleProposalKey
  rule_version: number
  stale_reason: '' | 'anchor_unavailable' | 'no_longer_applies'
  /** Del `payload`: solo traslados y check-ins. */
  activity_type_code: 'transport' | 'hotel_checkin'
  title: string
  /** ISO UTC. */
  scheduled_at: string
  end_at: string | null
  /** Zona IANA de la propuesta: la hora se enseña y se edita en ella. */
  timezone: string
  location_name: string
  destination_name: string
  hotel_name: string
  /** Check-in sin hotel: no se puede aceptar tal cual. */
  needs_hotel_name: boolean
  reason_code: ImportProposalReason
  /** `time` HH:MM local del ancla; `airport` IATA; `title` del ancla. */
  reason_params: { time: string; airport?: string; title?: string }
  anchor: {
    uuid: string
    title: string
    activity_type_code: string
    scheduled_at: string
    timezone: string
  }
  /** uuid de la actividad creada al aceptar. */
  created_activity: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

/** Cuerpo opcional de POST …/{uuid}/accept/: solo lo que el TM cambió. */
export interface ActivityProposalAcceptBody {
  title?: string
  scheduled_at?: string
  end_at?: string | null
  location_name?: string
  destination_name?: string
  hotel_name?: string
}

/** 201 de POST …/{uuid}/accept/. `activity` es un `ActivitySerializer` (URLs absolutas). */
export interface ActivityProposalAcceptResult {
  proposal: ActivityProposal
  activity: Activity
}

const BASE = '/events/activity-proposals/'

export function useActivityProposals() {
  /** Propuestas `suggested` futuras de la gira (paginado; las sigue todas). Admin de la gira. */
  function list(tourUuid: string): Promise<ActivityProposal[]> {
    return apiClient.getAll<ActivityProposal>(`${BASE}?${buildQuery({ tour: tourUuid })}`, {
      fallback: 'No hemos podido cargar las propuestas.',
    })
  }

  /** Crea la actividad. Sin `body`, tal cual; con `body`, mezclado con la propuesta. */
  function accept(
    uuid: string,
    body?: ActivityProposalAcceptBody
  ): Promise<ActivityProposalAcceptResult> {
    return apiClient.post<ActivityProposalAcceptResult>(`${BASE}${uuid}/accept/`, body)
  }

  function reject(uuid: string): Promise<ActivityProposal> {
    return apiClient.post<ActivityProposal>(`${BASE}${uuid}/reject/`)
  }

  return { list, accept, reject }
}
