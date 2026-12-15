const istDateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function nowUTC(): string {
  return new Date().toISOString();
}

export function todayIST(): string {
  return istDateFmt.format(new Date());
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function weekdayOf(isoDate: string): (typeof WEEKDAYS)[number] {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  return WEEKDAYS[dt.getUTCDay()] ?? 'Mon';
}

export function ageOn(dateOfBirth: string, onDate: string): number {
  const [dy, dm, dd] = dateOfBirth.split('-').map(Number);
  const [ry, rm, rd] = onDate.split('-').map(Number);
  let age = (ry ?? 0) - (dy ?? 0);
  if ((rm ?? 0) < (dm ?? 0) || ((rm ?? 0) === (dm ?? 0) && (rd ?? 0) < (dd ?? 0))) {
    age -= 1;
  }
  return age;
}
