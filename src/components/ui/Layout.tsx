import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Page title block. One <h1> per page. */
export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-title text-ink">{title}</h1>
        {description && <p className="mt-1 text-body text-ink-secondary">{description}</p>}
        {meta && <div className="mt-2">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** White surface with a thin border; optional heading row with an action. */
export function Panel({
  title,
  titleId,
  description,
  action,
  children,
  className,
  bodyClassName,
  as: Tag = 'section',
}: {
  title?: string;
  titleId?: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  as?: 'section' | 'div';
}) {
  return (
    <Tag
      className={cn('min-w-0 rounded-surface border border-line-subtle bg-surface', className)}
      aria-labelledby={title && titleId ? titleId : undefined}
    >
      {title && (
        <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 sm:px-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-heading text-ink">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-label font-normal text-ink-secondary">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </Tag>
  );
}
