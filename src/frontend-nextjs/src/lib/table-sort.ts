export type SortDirection = 'asc' | 'desc';
export type SortValue = string | number | null | undefined;
const collator = new Intl.Collator('fa', { numeric: true });

export function compareSortValues(a: SortValue, b: SortValue, direction: SortDirection): number {
  const missing = (v: SortValue) => v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v));
  if (missing(a) || missing(b)) return Number(missing(a)) - Number(missing(b));
  const result = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
  return direction === 'asc' ? result : -result;
}
export type SortState<Key extends string> = { key: Key; direction: SortDirection } | null;

export function nextSort<Key extends string>(current: SortState<Key>, key: Key): SortState<Key> {
  if (current?.key !== key) return { key, direction: 'asc' };
  return current.direction === 'asc' ? { key, direction: 'desc' } : null;
}
