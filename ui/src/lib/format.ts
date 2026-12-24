import { locale, type Lang } from "./i18n";

export function parseDate(value: string): Date {
  return new Date(value);
}

export function relativeTime(value: string, lang: Lang = "fr"): string {
  const date = parseDate(value);
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (abs < 45_000) return lang === "fr" ? "à l’instant" : "just now";
  const rtf = new Intl.RelativeTimeFormat(locale(lang), { numeric: "auto" });
  if (abs < hour) return rtf.format(Math.round(diff / minute), "minute");
  if (abs < day) return rtf.format(Math.round(diff / hour), "hour");
  if (abs < 7 * day) return rtf.format(Math.round(diff / day), "day");
  return date.toLocaleDateString(locale(lang), { day: "numeric", month: "short", year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

export function shortDate(value: string, lang: Lang = "fr"): string {
  return parseDate(value).toLocaleDateString(locale(lang), { day: "numeric", month: "short", year: "numeric" });
}

export function dateTime(value: string, lang: Lang = "fr"): string {
  return parseDate(value).toLocaleString(locale(lang), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function timeOnly(value: string, lang: Lang = "fr"): string {
  return parseDate(value).toLocaleTimeString(locale(lang), { hour: "2-digit", minute: "2-digit" });
}

export function dayLabel(value: string, lang: Lang = "fr"): string {
  const date = parseDate(value);
  const now = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const delta = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (delta === 0) return lang === "fr" ? "Aujourd’hui" : "Today";
  if (delta === 1) return lang === "fr" ? "Hier" : "Yesterday";
  if (delta > 1 && delta < 7) return date.toLocaleDateString(locale(lang), { weekday: "long" });
  return date.toLocaleDateString(locale(lang), { day: "numeric", month: "long", year: date.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

export function dayKey(value: string): string {
  const d = parseDate(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function initials(name: string): string {
  const parts = name.replace(/[._-]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function basename(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  const index = trimmed.lastIndexOf("/");
  return index >= 0 ? trimmed.slice(index + 1) : trimmed;
}

export function wordCount(markdown: string): number {
  const text = markdown.replace(/[#>*_`~\-\[\]()]/g, " ").trim();
  return text ? text.split(/\s+/).length : 0;
}

export function plural(count: number, singular: string, pluralForm?: string): string {
  return count > 1 ? (pluralForm ?? `${singular}s`) : singular;
}

export const modKey = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
