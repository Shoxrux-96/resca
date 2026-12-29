import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { tr } from "@/lib/i18n";

const PAGE_SIZE_OPTIONS = [15, 30, 50];

export function useTablePagination<T>(items: T[], defaultSize = 15) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultSize);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safeePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => items.slice((safeePage - 1) * pageSize, safeePage * pageSize),
    [items, safeePage, pageSize],
  );

  const resetPage = () => setPage(1);

  return { page: safeePage, setPage, pageSize, setPageSize, totalPages, paginated, totalItems: items.length, resetPage };
}

type Props = {
  page: number;
  setPage: (p: number) => void;
  pageSize: number;
  setPageSize: (s: number) => void;
  totalPages: number;
  totalItems: number;
};

export function TablePagination({ page, setPage, pageSize, setPageSize, totalPages, totalItems }: Props) {
  if (totalItems === 0) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const maxVisible = 5;
    let s = Math.max(1, Math.min(page - Math.floor(maxVisible / 2), totalPages - maxVisible + 1));
    for (let i = 0; i < Math.min(maxVisible, totalPages); i++) pages.push(s + i);
    return pages;
  }, [page, totalPages]);

  const pageButton = "h-8 min-w-8 w-auto px-2 text-xs tabular-nums";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground tabular-nums">{start}–{end} / {totalItems}</span>
        <span className="ml-2">{tr("Qator:")}</span>
        <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
          <SelectTrigger className="h-8 w-[4.5rem] text-xs" aria-label={tr("Sahifadagi qatorlar soni")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZE_OPTIONS.map((n) => (
              <SelectItem key={n} value={String(n)}>{n}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <nav className="flex items-center gap-1" aria-label={tr("Sahifalar")}>
        <Button variant="outline" size="icon" className="h-8 w-8" aria-label={tr("Oldingi sahifa")} disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        {pageNumbers.map((p) => (
          <Button
            key={p}
            variant={p === page ? "default" : "outline"}
            size="icon"
            className={pageButton}
            aria-current={p === page ? "page" : undefined}
            onClick={() => setPage(p)}
          >
            {p}
          </Button>
        ))}
        <Button variant="outline" size="icon" className="h-8 w-8" aria-label={tr("Keyingi sahifa")} disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </nav>
    </div>
  );
}
