<script lang="ts">
// Overlays abiertos con el scroll del fondo bloqueado, compartido entre instancias: al pasar de un
// overlay a otro (detalle de usuario → gira), el desmontaje del viejo llega después de que el
// nuevo bloquee; solo se restaura el `overflow` cuando no queda ninguno.
let lockCount = 0
</script>

<script setup lang="ts">
import { watch, onUnmounted } from 'vue'

const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{ close: [] }>()

// Lock background scroll while the overlay is open (prevents scroll-through
// behind the fixed panel on iOS Safari).
let locked = false

function lock() {
  if (locked) return
  locked = true
  lockCount++
  document.body.style.overflow = 'hidden'
}

function unlock() {
  if (!locked) return
  locked = false
  lockCount = Math.max(0, lockCount - 1)
  if (lockCount === 0) document.body.style.overflow = ''
}

watch(
  () => props.show,
  (show) => (show ? lock() : unlock()),
  { immediate: true },
)

onUnmounted(unlock)
</script>

<template>
  <Teleport to="body">
    <Transition name="detail-slide-up">
      <div
        v-if="show"
        class="fixed inset-0 z-[110] bg-bg-3 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
        data-testid="mobile-detail-overlay"
      >
        <div class="flex items-center px-3.5 py-3 border-b border-line flex-shrink-0">
          <button
            class="flex items-center justify-center w-7 h-7 rounded-lg border border-line bg-glass text-ink-2 cursor-pointer hover:bg-glass-hover hover:text-ink"
            @click="emit('close')"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <line
                x1="18"
                y1="6"
                x2="6"
                y2="18"
              /><line
                x1="6"
                y1="6"
                x2="18"
                y2="18"
              />
            </svg>
          </button>
        </div>

        <div
          data-testid="mobile-detail-body"
          class="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.detail-slide-up-enter-active,
.detail-slide-up-leave-active {
  transition: transform 0.25s ease, opacity 0.25s ease;
}
.detail-slide-up-enter-from,
.detail-slide-up-leave-to {
  transform: translateY(24px);
  opacity: 0;
}
</style>
