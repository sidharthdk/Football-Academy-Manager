import type { ReactNode } from 'react';
import { AlertCircle, Inbox, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './Button';

/** Designed empty state: says why it is empty and what to do next. */
export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-12 text-center', className)}>
      <div className="mb-3 flex size-10 items-center justify-center rounded-full bg-fill text-ink-secondary" aria-hidden="true">
        {icon ?? <Inbox className="size-5" />}
      </div>
      <p className="text-body font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-table text-ink-secondary">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Blocking error with a way out. Announced via role="alert". */
export function ErrorState({
  title = 'This could not be loaded',
  error,
  onRetry,
  className,
}: {
  title?: string;
  error?: Error;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div role="alert" className={cn('flex flex-col items-center px-6 py-12 text-center', className)}>
      <div className="mb-3 flex size-10 items-center justify-center rounded-full bg-error-subtle text-error-ink" aria-hidden="true">
        <AlertCircle className="size-5" />
      </div>
      <p className="text-body font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-table text-ink-secondary">
        {error?.message ?? 'Something went wrong while talking to the server.'}
      </p>
      {onRetry && (
        <Button className="mt-4" onClick={onRetry} icon={<RotateCcw className="size-4" aria-hidden="true" />}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Shimmer-free skeleton block (no motion; respects reduced motion by design). */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('rounded-md bg-fill', className)} aria-hidden="true" />;
}

/** Wraps skeleton content and announces loading to assistive tech. */
export function LoadingRegion({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function SkeletonRows({ rows = 6, label }: { rows?: number; label: string }) {
  return (
    <LoadingRegion label={label}>
      <div className="divide-y divide-line-subtle">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="size-8 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-2/5" />
              <Skeleton className="h-3 w-1/4" />
            </div>
            <Skeleton className="hidden h-3 w-24 sm:block" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
