export function createId(prefix: string): string {
  const stamp = Date.now().toString(36);
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  return `${prefix}_${stamp}${rand}`;
}
