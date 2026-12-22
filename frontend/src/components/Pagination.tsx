import type { PageInfo } from '@clinic/contracts';
import { Button } from '@/components/ui/button';

export function Pagination({ pageInfo, noun, onPage, note }: { pageInfo: PageInfo; noun: string; onPage: (page: number) => void; note?: string }) {
  const { page, pageSize, totalItems, totalPages } = pageInfo;
  const from = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalItems);
  return (
    <nav className="flex items-center justify-between gap-4 border-t px-3 py-3" aria-label="Pagination">
      <p className="text-xs text-muted-foreground">
        Showing {from}–{to} of {totalItems} {noun}
        {note ? ` · ${note}` : ''}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          ‹ Previous
        </Button>
        <span className="text-xs text-muted-foreground tabular">
          Page {page} of {totalPages}
        </span>
        <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next ›
        </Button>
      </div>
    </nav>
  );
}
