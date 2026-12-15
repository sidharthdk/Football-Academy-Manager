import type { AgeGroup, ISODate } from '@/types/domain';

const LOCALE = 'en-IN';
const TIME_ZONE = 'Asia/Kolkata';

/** Today's date in academy local time (IST) as 'YYYY-MM-DD'. */
export function todayISO(): ISODate {
  return toISODate(new Date());
}

export function toISODate(date: Date): ISODate {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Parse a 'YYYY-MM-DD' string as a local calendar date (no TZ drift). */
export function parseISODate(value: ISODate): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
}

export function addDays(value: ISODate, days: number): ISODate {
  const date = parseISODate(value);
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetween(from: ISODate, to: ISODate): number {
  const ms = parseISODate(to).getTime() - parseISODate(from).getTime();
  return Math.round(ms / 86_400_000);
}

export function isValidISODate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseISODate(value).getTime());
}

const longDate = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });
const shortDateYear = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
const weekdayShort = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit', hour12: true });
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: TIME_ZONE,
});

export const formatLongDate = (d: ISODate) => longDate.format(parseISODate(d));
export const formatShortDate = (d: ISODate) => shortDate.format(parseISODate(d));
export const formatShortDateYear = (d: ISODate) => shortDateYear.format(parseISODate(d));
export const formatWeekdayDate = (d: ISODate) => weekdayShort.format(parseISODate(d));
export const formatDateTime = (iso: string) => dateTimeFmt.format(new Date(iso));

/** '17:30' → '5:30 pm' */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(2000, 0, 1, h ?? 0, m ?? 0);
  return timeFmt.format(d).toLowerCase();
}

export function formatTimeRange(start: string, end: string): string {
  return `${formatTime(start)} – ${formatTime(end)}`;
}

/** Human relative day label: 'Today', 'Yesterday', 'In 3 days', '2 days ago'. */
export function relativeDay(date: ISODate, today: ISODate = todayISO()): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1) return `In ${diff} days`;
  return `${Math.abs(diff)} days ago`;
}

export function relativeTime(iso: string, now: Date = new Date()): string {
  const minutes = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return formatDateTime(iso);
}

const inr = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const inrExact = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
export const formatINR = (amount: number) => inr.format(amount);
export const formatPaiseINR = (paise: number) => inrExact.format(paise / 100);
export const rupeesToPaise = (rupees: number) => Math.round(rupees * 100);

const num = new Intl.NumberFormat(LOCALE);
export const formatNumber = (n: number) => num.format(n);

/** Normalise and format an Indian mobile number as '+91 98401 23456'. */
export function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  if (digits.length !== 10) return raw;
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

export function phoneHref(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  return `tel:+91${digits}`;
}

/** Indian mobile: 10 digits starting 6–9, optional +91 / 0 prefix. */
export function isValidIndianMobile(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits);
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
}

export function ageOn(dateOfBirth: ISODate, on: ISODate = todayISO()): number {
  const dob = parseISODate(dateOfBirth);
  const ref = parseISODate(on);
  let age = ref.getFullYear() - dob.getFullYear();
  const m = ref.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && ref.getDate() < dob.getDate())) age--;
  return age;
}

/** Age group by age at the start of the current season (simple U-band rule). */
export function ageGroupFor(dateOfBirth: ISODate, on: ISODate = todayISO()): AgeGroup | null {
  const age = ageOn(dateOfBirth, on);
  const bands: AgeGroup[] = ['U8', 'U10', 'U12', 'U14', 'U16', 'U18'];
  for (const band of bands) {
    if (age < Number(band.slice(1))) return band;
  }
  return null;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export function pluralise(count: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}
