import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type Tone = 'neutral' | 'accent' | 'gold' | 'success' | 'warning' | 'error';

const tones: Record<Tone, { badge: string; dot: string }> = {
  neutral: { badge: 'bg-fill text-ink-secondary', dot: 'bg-ink-tertiary' },
  accent: { badge: 'bg-accent-subtle text-accent-ink ring-1 ring-inset ring-brand-sky/60', dot: 'bg-brand-blue' },
  gold: { badge: 'bg-gold-subtle text-gold-ink ring-1 ring-inset ring-brand-gold/70', dot: 'bg-brand-amber' },
  success: { badge: 'bg-success-subtle text-success-ink', dot: 'bg-success' },
  warning: { badge: 'bg-warning-subtle text-warning-ink', dot: 'bg-warning' },
  error: { badge: 'bg-error-subtle text-error-ink', dot: 'bg-error' },
};

/**
 * Status badge: soft fill + dot + text. Colour is never the only signal —
 * the label always states the status in words.
 */
export function Badge({ tone = 'neutral', children, className, dot = true }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-pill px-2 text-meta font-medium whitespace-nowrap',
        tones[tone].badge,
        className,
      )}
    >
      {dot && <span className={cn('size-1.5 rounded-full', tones[tone].dot)} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function StatusDot({ tone, className }: { tone: Tone; className?: string }) {
  return <span className={cn('inline-block size-2 shrink-0 rounded-full', tones[tone].dot, className)} aria-hidden="true" />;
}
