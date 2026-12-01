import { temporalTypes } from './temporalCodec';
import type { TemporalType } from './temporalCodec';

export type CalendarType = Exclude<TemporalType, 'Duration'>;
export interface TemporalFields { date: string; clock: string; fraction: string; offset: string; zone: string }
export const isCalendarType = (type: string): type is CalendarType => type !== 'Duration' && temporalTypes.some((value) => value === type);
export const hasDate = (type: CalendarType) => type === 'Date' || type.endsWith('DateTime');
export const hasZone = (type: CalendarType) => type === 'Time' || type === 'DateTime';

/** Draft strings stay exact. JS Date is only a bridge to the visual calendar. */
export function temporalFields(type: CalendarType, text: string): TemporalFields {
  text = text.trim();
  const withDate = hasDate(type), split = text.indexOf('T');
  const date = withDate ? split < 0 ? text : text.slice(0, split) : '';
  const time = withDate ? split < 0 ? '' : text.slice(split + 1) : text;
  const match = /^(\d{2}:\d{2}(?::\d{2})?)?(?:\.(\d+))?([^[]*)(?:\[([^\]]+)\])?$/.exec(time);
  return { date, clock: match?.[1] ?? '', fraction: match?.[2] ?? '', offset: match?.[3] || 'Z', zone: match?.[4] ?? '' };
}
export function temporalText(type: CalendarType, fields: TemporalFields): string {
  if (type === 'Date') return fields.date;
  const clock = /^\d{2}:\d{2}$/.test(fields.clock) ? `${fields.clock}:00` : fields.clock;
  return `${hasDate(type) ? `${fields.date}T` : ''}${clock}${fields.fraction ? `.${fields.fraction}` : ''}${hasZone(type) ? fields.offset : ''}${type === 'DateTime' && fields.zone ? `[${fields.zone}]` : ''}`;
}
export function calendarDate(text: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, day] = text.split('-').map(Number);
  if (!year || !month || !day) return null;
  const value = new Date(0);
  value.setFullYear(year, month - 1, day); value.setHours(12, 0, 0, 0);
  return value.getFullYear() === year && value.getMonth() === month - 1 && value.getDate() === day ? value : null;
}
export function calendarText(value: Date): string {
  return `${String(value.getFullYear()).padStart(4, '0')}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}
export const offsetOptions = [{ value: 'Z', label: 'UTC' }, ...Array.from({ length: 145 }, (_, index) => {
  const minutes = (index - 72) * 15, absolute = Math.abs(minutes);
  const value = `${minutes < 0 ? '-' : '+'}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
  return { value, label: `UTC${value}` };
})];
