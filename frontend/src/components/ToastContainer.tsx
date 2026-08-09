import { useSyncExternalStore } from "react";
import { subscribeToasts, getToastsSnapshot, dismissToast } from "../lib/toast";

export function ToastContainer() {
  const toasts = useSyncExternalStore(subscribeToasts, getToastsSnapshot);
  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`} onClick={() => dismissToast(t.id)}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
