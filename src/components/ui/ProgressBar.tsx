import { cn } from '@/lib/cn';

/** Thin progress meter. `value` and `max` are counts; label is required. */
export function ProgressBar({
  value,
  max,
  label,
  tone = 'accent',
  className,
}: {
  value: number;
  max: number;
  label: string;
  tone?: 'accent' | 'success';
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value} of ${max}`}
      className={cn('h-1.5 w-full overflow-hidden rounded-pill bg-brand-sky/25', className)}
    >
      <div
        className={cn(
          'h-full origin-left rounded-pill transition-[width] duration-300 ease-[var(--ease-standard)]',
          tone === 'success' ? 'bg-success' : 'bg-brand-blue',
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
