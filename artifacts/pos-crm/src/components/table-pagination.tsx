import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronLeft, ChevronRight } from "lucide-react";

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

  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-border">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>{start}–{end} / {totalItems}</span>
        <span className="text-border">|</span>
        <span>Qator:</span>
        <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
          <SelectTrigger className="bg-input border-border h-7 w-14 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="bg-input border-border">
            {PAGE_SIZE_OPTIONS.map((n) => (
              <SelectItem key={n} value={String(n)}>{n}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>
        {pageNumbers.map((p) => (
          <Button key={p} variant={p === page ? "default" : "ghost"} size="icon" className="h-7 w-7 text-xs" onClick={() => setPage(p)}>
            {p}
          </Button>
        ))}
        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
