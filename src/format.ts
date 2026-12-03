export const esc = (s: string | null | undefined) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function duration(minutes: number | null): string {
  if (minutes == null) return '';
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? `${h}hr${m ? ` ${m}min` : ''}` : `${m}min`;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Southern hemisphere: October to March counts as summer. */
export const currentSeason = (date = new Date()) => ([9, 10, 11, 0, 1, 2].includes(date.getMonth()) ? 'Summer' : 'Winter');
