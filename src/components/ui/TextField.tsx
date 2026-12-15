import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export const controlClasses =
  'w-full rounded-control border bg-surface text-ink placeholder:text-ink-tertiary ' +
  'transition-[border-color,box-shadow] duration-150 ' +
  'focus:outline-none focus-visible:outline-none focus:border-accent focus:ring-3 focus:ring-accent/20 ' +
  'focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20 ' +
  'disabled:bg-fill disabled:text-ink-secondary';

export function FieldLabel({ htmlFor, children, optional }: { htmlFor: string; children: ReactNode; optional?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-label text-ink">
      {children}
      {optional && <span className="ml-1 font-normal text-ink-secondary">(optional)</span>}
    </label>
  );
}

export function FieldMessage({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  if (error) {
    return (
      <p id={id} className="mt-1.5 text-meta text-error-ink">
        {error}
      </p>
    );
  }
  if (hint) {
    return (
      <p id={id} className="mt-1.5 text-meta text-ink-secondary">
        {hint}
      </p>
    );
  }
  return null;
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  /** Visually hide the label (still read by screen readers). */
  hideLabel?: boolean;
  leading?: ReactNode;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, error, optional, hideLabel, leading, id, className, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  return (
    <div className={className}>
      {hideLabel ? (
        <label htmlFor={inputId} className="sr-only">
          {label}
        </label>
      ) : (
        <FieldLabel htmlFor={inputId} optional={optional}>
          {label}
        </FieldLabel>
      )}
      <div className="relative">
        {leading && (
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-tertiary">{leading}</span>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={cn(
            controlClasses,
            'h-10 px-3 text-body sm:h-9 sm:text-table',
            leading ? 'pl-9' : undefined,
            error ? 'border-error-ink focus:border-error-ink focus:ring-error/20' : 'border-line',
          )}
          {...rest}
        />
      </div>
      <FieldMessage id={messageId} error={error} hint={hint} />
    </div>
  );
});

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'type'> {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
}

/** Search box with a visually hidden label and a clear button. */
export function SearchInput({ label, value, onValueChange, className, id, ...rest }: SearchInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={cn('relative', className)}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-tertiary"
        aria-hidden="true"
      />
      <input
        id={inputId}
        type="search"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        className={cn(
          controlClasses,
          'h-10 border-line pr-9 pl-9 text-body sm:h-9 sm:text-table [&::-webkit-search-cancel-button]:hidden',
        )}
        {...rest}
      />
      {value && (
        <button
          type="button"
          onClick={() => onValueChange('')}
          aria-label="Clear search"
          className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-ink-tertiary hover:bg-fill hover:text-ink"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
