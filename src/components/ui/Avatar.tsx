import { useState } from 'react';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

const sizes = { sm: 'size-8 text-meta', md: 'size-9 text-label', lg: 'size-16 text-heading' };
const px = { sm: 32, md: 36, lg: 64 };

/**
 * Player/staff photo with an initials fallback (used when no photo exists or
 * it fails to load). Neutral fill — no rainbow avatar colours.
 */
export function Avatar({ name, src, size = 'md', className }: { name: string; src?: string; size?: keyof typeof sizes; className?: string }) {
  const [failed, setFailed] = useState(false);
  const showImage = src && !failed;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-fill font-medium text-ink-secondary ring-1 ring-line-subtle',
        sizes[size],
        className,
      )}
    >
      {showImage ? (
        <img
          src={src}
          alt=""
          width={px[size]}
          height={px[size]}
          loading="lazy"
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}
