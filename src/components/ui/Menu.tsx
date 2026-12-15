import type { ReactNode } from 'react';
import * as RadixMenu from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Dropdown menu (Radix): arrow keys, typeahead, Escape, focus return. */
export const Menu = RadixMenu.Root;
export const MenuTrigger = RadixMenu.Trigger;

export function MenuContent({ children, align = 'end', className }: { children: ReactNode; align?: 'start' | 'end'; className?: string }) {
  return (
    <RadixMenu.Portal>
      <RadixMenu.Content
        align={align}
        sideOffset={6}
        className={cn(
          'z-[var(--z-dialog)] min-w-56 rounded-control border border-line bg-surface p-1 shadow-float animate-scale-in',
          className,
        )}
      >
        {children}
      </RadixMenu.Content>
    </RadixMenu.Portal>
  );
}

const itemClass =
  'flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-table text-ink outline-none select-none data-[highlighted]:bg-fill data-[disabled]:opacity-50';

export function MenuItem({ children, onSelect, icon }: { children: ReactNode; onSelect?: () => void; icon?: ReactNode }) {
  return (
    <RadixMenu.Item className={itemClass} onSelect={onSelect}>
      {icon && <span className="text-ink-secondary">{icon}</span>}
      {children}
    </RadixMenu.Item>
  );
}

export function MenuRadioGroup({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) {
  return (
    <RadixMenu.RadioGroup value={value} onValueChange={onValueChange}>
      {children}
    </RadixMenu.RadioGroup>
  );
}

export function MenuRadioItem({ value, children, description }: { value: string; children: ReactNode; description?: string }) {
  return (
    <RadixMenu.RadioItem value={value} className={cn(itemClass, 'items-start pl-8 relative')}>
      <RadixMenu.ItemIndicator className="absolute top-2.5 left-2.5">
        <Check className="size-4 text-accent" aria-hidden="true" />
      </RadixMenu.ItemIndicator>
      <span>
        <span className="block">{children}</span>
        {description && <span className="block text-meta text-ink-secondary">{description}</span>}
      </span>
    </RadixMenu.RadioItem>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <RadixMenu.Label className="px-2.5 pt-2 pb-1 text-meta text-ink-secondary">{children}</RadixMenu.Label>;
}

export function MenuSeparator() {
  return <RadixMenu.Separator className="my-1 h-px bg-line-subtle" />;
}
