export type ToastItem = { id: number; type: "success" | "error" | "info"; message: string };

let toasts: ToastItem[] = [];
let listeners: Array<() => void> = [];
let nextId = 1;

function emit() {
  listeners.forEach((l) => l());
}

export function subscribeToasts(listener: () => void) {
  listeners.push(listener);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

export function getToastsSnapshot() {
  return toasts;
}

function push(type: ToastItem["type"], message: string, duration: number) {
  const id = nextId++;
  toasts = [...toasts, { id, type, message }];
  emit();
  setTimeout(() => dismissToast(id), duration);
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export const toast = {
  success: (message: string) => push("success", message, 6000),
  error: (message: string) => push("error", message, 10000),
  info: (message: string) => push("info", message, 5000),
};
