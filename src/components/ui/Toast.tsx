import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { cn } from '@/lib/cn';

type ToastTone = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

interface ToastApi {
  notify: (toast: Omit<Toast, 'id'>) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const icons: Record<ToastTone, ReactNode> = {
  success: <CircleCheck className="size-5 text-success" aria-hidden="true" />,
  error: <CircleAlert className="size-5 text-error" aria-hidden="true" />,
  info: <Info className="size-5 text-accent" aria-hidden="true" />,
};

/**
 * Notifications. Success/info toasts live in a polite live region and dismiss
 * after 5 s (paused while hovered/focused); errors are assertive and stay
 * until dismissed.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const schedule = useCallback(
    (id: number) => {
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), 5000),
      );
    },
    [dismiss],
  );

  const notify = useCallback(
    (toast: Omit<Toast, 'id'>) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), { ...toast, id }]);
      if (toast.tone !== 'error') schedule(id);
    },
    [schedule],
  );

  const api = useMemo<ToastApi>(
    () => ({
      notify,
      success: (title, description) => notify({ tone: 'success', title, description }),
      error: (title, description) => notify({ tone: 'error', title, description }),
    }),
    [notify],
  );

  const pause = (id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
  };
  const resume = (toast: Toast) => {
    if (toast.tone !== 'error') schedule(toast.id);
  };

  const renderToast = (toast: Toast) => (
    <div
      key={toast.id}
      onMouseEnter={() => pause(toast.id)}
      onMouseLeave={() => resume(toast)}
      onFocus={() => pause(toast.id)}
      onBlur={() => resume(toast)}
      className="pointer-events-auto flex w-full items-start gap-3 rounded-surface border border-line-subtle bg-surface p-3.5 shadow-float animate-scale-in sm:w-96"
    >
      <span className="mt-px">{icons[toast.tone]}</span>
      <div className="min-w-0 flex-1">
        <p className="text-table font-medium text-ink">{toast.title}</p>
        {toast.description && <p className="mt-0.5 text-label font-normal text-ink-secondary">{toast.description}</p>}
      </div>
      <button
        type="button"
        onClick={() => dismiss(toast.id)}
        aria-label={`Dismiss notification: ${toast.title}`}
        className="-mt-1 -mr-1 flex size-7 shrink-0 items-center justify-center rounded-md text-ink-tertiary hover:bg-fill hover:text-ink"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );

  const regionClass = cn(
    'pointer-events-none fixed inset-x-3 bottom-3 z-[var(--z-toast)] flex flex-col items-end gap-2',
    'pb-[env(safe-area-inset-bottom)] sm:inset-x-auto sm:right-5 sm:bottom-5',
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className={regionClass} role="status" aria-live="polite" aria-label="Notifications">
        {toasts.filter((t) => t.tone !== 'error').map(renderToast)}
      </div>
      <div className={cn(regionClass, 'sm:bottom-24')} role="alert" aria-live="assertive">
        {toasts.filter((t) => t.tone === 'error').map(renderToast)}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
