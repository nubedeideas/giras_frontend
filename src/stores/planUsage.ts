import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * Señal de "el plan o su cupo ha cambiado" (cambio de plan, renovación o pago del plan Custom,
 * vuelta del checkout). No guarda el consumo: cada vista lo pide con `useSubscription().usage()`;
 * el banner de cupo y el dashboard vuelven a pedirlo cuando cambia `version`.
 */
export const usePlanUsageStore = defineStore('planUsage', () => {
  const version = ref(0)

  function invalidate() {
    version.value++
  }

  return { version, invalidate }
})
