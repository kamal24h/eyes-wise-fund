import { useState } from 'react';
import { compareSortValues, nextSort, type SortState, type SortValue } from './table-sort';

type Column<Row> = { label: string; value: (row: Row) => SortValue; className?: string; sortLabel?: string };

export function useTableSort<Row>(rows: Row[], columns: readonly Column<Row>[]) {
  const [sort, setSort] = useState<SortState<string>>(null);
  const active = sort ? columns[Number(sort.key)] : undefined;
  const sorted = active && sort ? rows.slice().sort((a, b) =>
    compareSortValues(active.value(a), active.value(b), sort.direction)) : rows;
  return {
    rows: sorted,
    headers: columns.map(({ label, className, sortLabel }, index) => ({
      label, className, sortLabel,
      direction: sort?.key === String(index) ? sort.direction : undefined,
      onClick: () => setSort(current => nextSort(current, String(index))),
    })),
  };
}
