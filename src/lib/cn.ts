/** Join class names, skipping falsy values. Tiny replacement for clsx. */
export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}
