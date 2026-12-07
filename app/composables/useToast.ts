export type ToastKind = 'success' | 'error' | 'info'

export interface ToastItem {
  id: number
  message: string
  kind: ToastKind
}

const toasts = ref<ToastItem[]>([])
let seq = 0

export function useToast() {
  function push(message: string, kind: ToastKind = 'info', ms = 3500) {
    const id = ++seq
    toasts.value = [...toasts.value, { id, message, kind }]
    if (import.meta.client) {
      window.setTimeout(() => dismiss(id), ms)
    }
    return id
  }

  function success(message: string) {
    return push(message, 'success')
  }

  function error(message: string) {
    return push(message, 'error', 5000)
  }

  function info(message: string) {
    return push(message, 'info')
  }

  function dismiss(id: number) {
    toasts.value = toasts.value.filter(t => t.id !== id)
  }

  return { toasts, push, success, error, info, dismiss }
}
