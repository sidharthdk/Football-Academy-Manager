import { cn } from '@/lib/cn';

/**
 * Thin four-colour segmented club stripe built from pure brand tokens:
 * Cerulean Blue, Sky Blue, Warm Gold, Marigold Amber.
 */
export function ClubRibbon({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-[3px] w-full shrink-0', className)} aria-hidden="true">
      <span className="flex-[72] bg-brand-blue" />
      <span className="flex-[14] bg-brand-sky" />
      <span className="flex-[7] bg-brand-gold" />
      <span className="flex-[7] bg-brand-amber" />
    </div>
  );
}

const crestSizes = {
  sm: { box: 'size-8 rounded-control', svg: 'size-4.5' },
  md: { box: 'size-10 rounded-surface', svg: 'size-5' },
  lg: { box: 'size-11 rounded-surface', svg: 'size-5.5' },
} as const;

/**
 * Academy club emblem in cerulean blue, sky ring and marigold amber.
 */
export function AcademyCrest({
  size = 'sm',
  className,
}: {
  size?: keyof typeof crestSizes;
  className?: string;
}) {
  const s = crestSizes[size];
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center bg-brand-blue text-white ring-2 ring-brand-sky/75',
        s.box,
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className={s.svg} fill="none" stroke="currentColor" strokeWidth="1.9">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5l3.5 2.5-1.3 4.2H9.8L8.5 10z" fill="var(--color-brand-amber)" stroke="none" />
      </svg>
    </div>
  );
}

const shieldSizes = {
  md: 'h-12 w-11',
  lg: 'h-14 w-12',
} as const;

/**
 * Geometric football club shield crest combining all four academy palette colours:
 * Cerulean Blue (#3A97CF), Sky Blue (#95CEED), Warm Gold (#DFC177), Marigold Amber (#F1A019).
 */
export function ClubShieldCrest({
  size = 'md',
  className,
}: {
  size?: keyof typeof shieldSizes;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 72"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0 drop-shadow-sm', shieldSizes[size], className)}
    >
      {/* Left half: deep cerulean */}
      <path d="M32 4 L58 12 V34 C58 50.5 46.5 62.2 32 68 C17.5 62.2 6 50.5 6 34 V12 Z" fill="#1B628F" />
      {/* Right half: club cerulean */}
      <path d="M32 4 L58 12 V34 C58 50.5 46.5 62.2 32 68 Z" fill="var(--color-brand-blue)" />
      {/* Subtle sky inner trim */}
      <path
        d="M32 8.5 L53.5 15.1 V34 C53.5 48.2 43.8 58.4 32 63.4 C20.2 58.4 10.5 48.2 10.5 34 V15.1 Z"
        stroke="var(--color-brand-sky)"
        strokeOpacity="0.65"
        strokeWidth="1.25"
      />
      {/* Warm gold outer border */}
      <path
        d="M32 4 L58 12 V34 C58 50.5 46.5 62.2 32 68 C17.5 62.2 6 50.5 6 34 V12 Z"
        stroke="var(--color-brand-gold)"
        strokeWidth="2.5"
      />
      {/* Crown gold chevron */}
      <path d="M25.5 18.5 L32 14.5 L38.5 18.5 L32 21 Z" fill="var(--color-brand-gold)" />
      {/* Centered football with marigold pentagon */}
      <circle cx="32" cy="39" r="11" stroke="#FFFFFF" strokeWidth="2.2" />
      <path d="M32 33.4 L37.3 37.3 L35.3 43.5 H28.7 L26.7 37.3 Z" fill="var(--color-brand-amber)" />
    </svg>
  );
}
