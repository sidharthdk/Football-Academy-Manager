import { useId } from 'react';
import * as RadixSelect from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { FieldLabel, FieldMessage, controlClasses } from './TextField';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
}

export interface SelectProps {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  hideLabel?: boolean;
  error?: string;
  hint?: string;
  disabled?: boolean;
  id?: string;
  name?: string;
  className?: string;
  /** Width of the trigger: 'full' (default) or 'auto' for filter bars. */
  width?: 'full' | 'auto';
  /** Compact text shown in the trigger before the value, e.g. "Squad". */
  inlineLabel?: string;
}

/** Accessible select built on Radix (keyboard, typeahead, screen reader). */
export function Select({
  label,
  value,
  onValueChange,
  options,
  placeholder = 'Select…',
  hideLabel,
  error,
  hint,
  disabled,
  id,
  name,
  className,
  width = 'full',
  inlineLabel,
}: SelectProps) {
  const autoId = useId();
  const triggerId = id ?? autoId;
  const messageId = `${triggerId}-message`;
  const selected = options.find((o) => o.value === value);

  return (
    <div className={className}>
      {hideLabel ? (
        <label htmlFor={triggerId} className="sr-only">
          {label}
        </label>
      ) : (
        <FieldLabel htmlFor={triggerId}>{label}</FieldLabel>
      )}
      <RadixSelect.Root value={value || undefined} onValueChange={onValueChange} disabled={disabled} name={name}>
        <RadixSelect.Trigger
          id={triggerId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className={cn(
            controlClasses,
            'flex h-10 items-center justify-between gap-2 px-3 text-left text-body sm:h-9 sm:text-table',
            'data-[placeholder]:text-ink-tertiary',
            width === 'auto' && 'sm:w-auto sm:min-w-36',
            error ? 'border-error-ink' : 'border-line',
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {inlineLabel && <span className="hidden shrink-0 text-ink-secondary sm:inline">{inlineLabel}:</span>}
            <span className="truncate">
              <RadixSelect.Value placeholder={placeholder}>{selected?.label}</RadixSelect.Value>
            </span>
          </span>
          <RadixSelect.Icon>
            <ChevronDown className="size-4 shrink-0 text-ink-tertiary" aria-hidden="true" />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>
        <RadixSelect.Portal>
          <RadixSelect.Content
            position="popper"
            sideOffset={4}
            className={cn(
              'z-[var(--z-dialog)] max-h-[min(22rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)]',
              'overflow-hidden rounded-control border border-line bg-surface shadow-float animate-scale-in',
            )}
          >
            <RadixSelect.Viewport className="p-1">
              {options.map((option) => (
                <RadixSelect.Item
                  key={option.value}
                  value={option.value}
                  className={cn(
                    'relative flex cursor-pointer items-center rounded-md py-2 pr-3 pl-8 text-table text-ink outline-none select-none',
                    'data-[highlighted]:bg-fill data-[state=checked]:font-medium',
                  )}
                >
                  <RadixSelect.ItemIndicator className="absolute left-2 inline-flex">
                    <Check className="size-4 text-accent" aria-hidden="true" />
                  </RadixSelect.ItemIndicator>
                  <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
      <FieldMessage id={messageId} error={error} hint={hint} />
    </div>
  );
}
