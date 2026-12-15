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

/**
 * Clean tactical pitch geometry SVG for the login showcase backdrop.
 */
export function PitchBlueprintSvg({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 600 800"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Outer pitch boundary & touchlines */}
      <rect x="44" y="40" width="512" height="720" rx="4" stroke="#95CEED" strokeOpacity="0.2" strokeWidth="2" />

      {/* Halfway line & center circle */}
      <line x1="44" y1="400" x2="556" y2="400" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="2" />
      <circle cx="300" cy="400" r="82" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="2" />
      <circle cx="300" cy="400" r="5" fill="#DFC177" fillOpacity="0.55" />

      {/* Top penalty area & arc */}
      <rect x="165" y="40" width="270" height="122" stroke="#95CEED" strokeOpacity="0.18" strokeWidth="2" />
      <rect x="230" y="40" width="140" height="50" stroke="#95CEED" strokeOpacity="0.15" strokeWidth="1.75" />
      <path d="M236 162 A76 76 0 0 0 364 162" stroke="#95CEED" strokeOpacity="0.18" strokeWidth="2" />
      <circle cx="300" cy="126" r="3.5" fill="#FFFFFF" fillOpacity="0.22" />

      {/* Bottom penalty area & arc */}
      <rect x="165" y="638" width="270" height="122" stroke="#95CEED" strokeOpacity="0.18" strokeWidth="2" />
      <rect x="230" y="710" width="140" height="50" stroke="#95CEED" strokeOpacity="0.15" strokeWidth="1.75" />
      <path d="M236 638 A76 76 0 0 1 364 638" stroke="#95CEED" strokeOpacity="0.18" strokeWidth="2" />
      <circle cx="300" cy="674" r="3.5" fill="#FFFFFF" fillOpacity="0.22" />

      {/* Corner arcs */}
      <path d="M44 64 A24 24 0 0 0 68 40" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="2" />
      <path d="M532 40 A24 24 0 0 0 556 64" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="2" />
      <path d="M44 736 A24 24 0 0 1 68 760" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="2" />
      <path d="M532 760 A24 24 0 0 1 556 736" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="2" />

      {/* Subtle tactical passing arc & formation dots */}
      <path
        d="M158 518 Q255 415 396 312"
        stroke="#DFC177"
        strokeOpacity="0.32"
        strokeWidth="2"
        strokeDasharray="6 8"
      />
      <circle cx="158" cy="518" r="5" fill="#DFC177" fillOpacity="0.45" />
      <circle cx="272" cy="415" r="5" fill="#95CEED" fillOpacity="0.55" />
      <circle cx="396" cy="312" r="5.5" fill="#F1A019" fillOpacity="0.6" />
    </svg>
  );
}
