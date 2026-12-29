import { useState } from "react";
import {
  useListRooms, useListTables, getListRoomsQueryKey, getListTablesQueryKey, getListOpenOrdersQueryKey, type ActiveOrder,
} from "@workspace/api-client-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/i18n";

/** Hisobni boshqa stolga ko'chirish. Band stol tanlansa, hisoblar birlashishi alohida so'raladi. */
export function MoveTableDialog({ venueId, order, onMoved, onClose }: {
  venueId: number; order: ActiveOrder; onMoved: (tableId: number) => void; onClose: () => void;
}) {
  const { data: rooms } = useListRooms(venueId, { query: { queryKey: getListRoomsQueryKey(venueId) } });
  const { data: tables } = useListTables(venueId, { query: { queryKey: getListTablesQueryKey(venueId) } });
  const { data: taken = [] } = useQuery<number[]>({
    queryKey: ["occupied-tables", venueId], queryFn: () => apiFetch(`/api/venues/${venueId}/occupied-tables?waiting=true`), staleTime: 0,
  });
  const [target, setTarget] = useState<{ id: number; number: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();
  const { toast } = useToast();
  const merge = !!target && taken.includes(target.id);

  const move = async () => {
    if (!target) return;
    setSaving(true);
    try {
      await apiFetch(`/api/venues/${venueId}/open-orders/${order.id}/move`, { method: "POST", body: JSON.stringify({ tableId: target.id, merge }) });
      toast({ title: tr("Hisob {0}-stolga ko'chirildi", target.number) });
      onMoved(target.id);
    } catch (e) {
      toast({ title: (e as Error).message, variant: "destructive" });
      qc.invalidateQueries({ queryKey: ["occupied-tables", venueId] });
    } finally {
      setSaving(false);
      qc.invalidateQueries({ queryKey: getListOpenOrdersQueryKey(venueId) });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tr("Qaysi stolga ko'chiriladi?")}</DialogTitle>
          <DialogDescription>{tr("Hozir: {0}-stol{1}", order.tableNumber, order.roomName ? `, ${order.roomName}` : "")}</DialogDescription>
        </DialogHeader>
        {(rooms ?? []).filter((r) => r.isActive).map((room) => {
          const list = (tables ?? []).filter((t) => t.roomId === room.id && t.isActive && t.id !== order.tableId).sort((a, b) => a.number - b.number);
          return list.length ? (
            <div key={room.id} className="space-y-2">
              <p className="text-sm font-semibold text-muted-foreground">{room.name}</p>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {list.map((t) => (
                  <button key={t.id} type="button" aria-pressed={target?.id === t.id} onClick={() => setTarget({ id: t.id, number: t.number })}
                    className={`rounded-xl border p-3 text-left ${target?.id === t.id ? "border-primary bg-primary/10" : "border-border bg-muted hover:bg-accent"}`}>
                    <span className="block font-bold text-foreground">{tr("Stol {0}", t.number)}</span>
                    <span className={`text-xs ${taken.includes(t.id) ? "text-red-500" : "text-emerald-600"}`}>{taken.includes(t.id) ? tr("Band") : tr("Bo'sh")}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null;
        })}
        {merge && <p className="text-sm font-medium text-amber-600">{tr("{0}-stolda ochiq hisob bor. Ko'chirilsa, ikkala hisob birlashadi va ularni qayta ajratib bo'lmaydi.", target.number)}</p>}
        <Button onClick={move} disabled={!target || saving}>
          {saving ? tr("Ko'chirilmoqda...") : merge ? tr("Birlashtirish") : target ? tr("{0}-stolga ko'chirish", target.number) : tr("Stolni tanlang")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
