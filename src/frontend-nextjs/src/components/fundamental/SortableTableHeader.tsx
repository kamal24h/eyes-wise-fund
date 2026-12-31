import Link from 'next/link';
import { ArrowDown, ArrowDownUp, ArrowUp } from 'lucide-react';
import type { SortDirection } from '@/lib/table-sort';

type Props = {
  label: string;
  sortLabel?: string;
  direction?: SortDirection;
  className?: string;
} & ({ href: string; onClick?: never } | { href?: never; onClick: () => void });

export function SortableTableHeader({ label, sortLabel = label, direction, className, href, onClick }: Props) {
  const status = direction === 'asc' ? 'صعودی' : direction === 'desc' ? 'نزولی' : 'غیرفعال';
  const hint = `${sortLabel}؛ مرتب‌سازی: ${status}`;
  const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ArrowDownUp;
  const controlClass = `inline-flex items-center gap-1.5 rounded text-start hover:text-emerald-300 focus-visible:outline-2 focus-visible:outline-emerald-400${direction ? ' text-emerald-300' : ''}`;
  const content = <>{label}<Icon className="size-3.5 shrink-0" aria-hidden="true" /></>;

  return (
    <th scope="col" className={className} aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : undefined}>
      {href !== undefined ? (
        <Link href={href} prefetch={false} scroll={false} className={controlClass} title={hint} aria-label={hint}>{content}</Link>
      ) : (
        <button type="button" onClick={onClick} className={controlClass} title={hint} aria-label={hint}>{content}</button>
      )}
    </th>
  );
}
