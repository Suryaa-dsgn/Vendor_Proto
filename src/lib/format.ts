const TZ = 'Asia/Kolkata';

export const formatINR = (n: number) => `₹${n.toLocaleString('en-IN')}`;

const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

export function formatTime(iso: string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).toUpperCase();
}

/** "Today", "Tomorrow", "Yesterday" or "Fri, 4 Dec", relative to the mock server clock. */
export function formatDay(iso: string, nowISO: string) {
  const diff = Math.round((new Date(dayKey(iso)).getTime() - new Date(dayKey(nowISO)).getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));
}

export const formatDayTime = (iso: string, nowISO: string) => `${formatDay(iso, nowISO)}, ${formatTime(iso)}`;

export function minutesUntil(iso: string, nowISO: string) {
  return Math.round((new Date(iso).getTime() - new Date(nowISO).getTime()) / 60_000);
}

export function formatDuration(mins: number) {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const formatBytes = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
