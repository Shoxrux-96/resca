import { useState, useMemo, useEffect } from "react";
import { useLocation } from "wouter";
import {
  useListVenues,
  useCreateVenue,
  useDeleteVenue,
  type VenueInputType,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { getListVenuesQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput, phoneValid, PHONE_ERROR } from "@/components/phone-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Store, Trash2, Search, ChevronLeft, ChevronRight, MapPin, LocateFixed, X, Filter } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useRef, useCallback } from "react";
import { tr, place } from "@/lib/i18n";

type GeoDistrict = { id: number; name: string; mahallas: string[] };
type GeoRegion = { id: number; name: string; districts: GeoDistrict[] };

function VenueMap({ lat, lng, onChange }: { lat: number | null; lng: number | null; onChange: (lat: number, lng: number) => void }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const markerRef = useRef<any>(null);

  const updateMarker = useCallback((L: any, map: any, latlng: { lat: number; lng: number }) => {
    if (markerRef.current) {
      markerRef.current.setLatLng(latlng);
    } else {
      markerRef.current = L.marker(latlng, { draggable: true }).addTo(map);
      markerRef.current.on("dragend", () => {
        const pos = markerRef.current.getLatLng();
        onChange(pos.lat, pos.lng);
      });
    }
    map.setView(latlng, map.getZoom());
    onChange(latlng.lat, latlng.lng);
  }, [onChange]);

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return;

    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(link);

    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.onload = () => {
      const L = (window as any).L;
      const defaultLat = lat ?? 41.2995;
      const defaultLng = lng ?? 69.2401;
      const map = L.map(mapRef.current, { attributionControl: false }).setView([defaultLat, defaultLng], 13);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(map);

      map.on("click", (e: any) => {
        updateMarker(L, map, e.latlng);
      });

      if (lat !== null && lng !== null) {
        updateMarker(L, map, { lat, lng });
      }

      mapInstance.current = map;
      setTimeout(() => map.invalidateSize(), 200);
    };
    document.head.appendChild(script);

    return () => {
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
        markerRef.current = null;
      }
    };
  }, []);

  const handleLocate = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const L = (window as any).L;
        if (L && mapInstance.current) {
          updateMarker(L, mapInstance.current, { lat: pos.coords.latitude, lng: pos.coords.longitude });
          mapInstance.current.setZoom(16);
        }
      },
      () => {},
      { enableHighAccuracy: true }
    );
  };

  return (
    <div className="mt-1 relative">
      <div ref={mapRef} className="w-full h-80 rounded-lg border border-border z-0" />
      <button
        type="button"
        onClick={handleLocate}
        className="absolute top-2 right-2 z-[1000] bg-card border border-border rounded-lg p-1.5 hover:bg-accent transition-colors"
        title={tr("Joriy lokatsiyam")}
      >
        <LocateFixed className="h-4 w-4 text-foreground" />
      </button>
    </div>
  );
}

const VENUE_TYPE_LABELS: Record<string, string> = {
  cafe: tr("Kafe"),
  restaurant: tr("Restoran"),
  fastfood: tr("Fastfood"),
  supermarket: tr("Supermarket"),
  grocery: tr("Do'kon"),
  minimarket: tr("Minimarket"),
};

export default function OwnerVenues() {
  const [, setLocation] = useLocation();
  const { data: venues, isLoading } = useListVenues();
  const createVenue = useCreateVenue();
  const deleteVenue = useDeleteVenue();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filterVertical, setFilterVertical] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);

  const [filterRegion, setFilterRegion] = useState<string>("all");
  const [filterDistrict, setFilterDistrict] = useState<string>("all");

  const [geoData, setGeoData] = useState<GeoRegion[]>([]);
  useEffect(() => {
    fetch("/data/geo/uzbekistan.json")
      .then((r) => r.json())
      .then((d) => setGeoData(d))
      .catch(() => {});
  }, []);

  const filterDistrictOptions = useMemo(() => {
    if (filterRegion === "all") return [];
    return geoData.find((r) => r.name === filterRegion)?.districts ?? [];
  }, [filterRegion, geoData]);

  const [form, setForm] = useState({
    name: "",
    type: "cafe" as VenueInputType,
    vertical: "horeca" as "horeca" | "retail",
    logoUrl: "",
    address: "",
    phone: "",
    inn: "",
    region: "",
    district: "",
    mahalla: "",
    latitude: null as number | null,
    longitude: null as number | null,
  });

  const selectedRegion = geoData.find((r) => r.name === form.region);
  const districts = selectedRegion?.districts ?? [];
  const selectedDistrict = districts.find((d) => d.name === form.district);
  const mahallas = selectedDistrict?.mahallas ?? [];

  const handleCreate = () => {
    if (!phoneValid(form.phone)) { toast({ title: PHONE_ERROR, variant: "destructive" }); return; }
    createVenue.mutate(
      {
        data: {
          name: form.name,
          type: form.type,
          vertical: form.vertical,
          logoUrl: form.logoUrl || undefined,
          address: form.address || undefined,
          phone: form.phone || undefined,
          inn: form.inn || undefined,
          region: form.region || undefined,
          district: form.district || undefined,
          mahalla: form.mahalla || undefined,
          latitude: form.latitude ?? undefined,
          longitude: form.longitude ?? undefined,
        } as any,
      },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getListVenuesQueryKey() });
          setOpen(false);
          setForm({ name: "", type: "cafe", vertical: "horeca", logoUrl: "", address: "", phone: "", inn: "", region: "", district: "", mahalla: "", latitude: null, longitude: null });
          toast({ title: tr("Korxona qo'shildi"), description: tr("Bepul demo tarif ochildi") });
        },
        onError: () => toast({ title: tr("Xatolik"), variant: "destructive" }),
      }
    );
  };

  const handleDelete = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(tr("Korxonani o'chirishni tasdiqlaysizmi?"))) return;
    deleteVenue.mutate(
      { id },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getListVenuesQueryKey() });
          toast({ title: tr("Korxona o'chirildi") });
        },
      }
    );
  };

  const filtered = useMemo(() => {
    if (!venues) return [];
    const q = search.toLowerCase();
    return venues.filter((v) => {
      if (filterVertical !== "all" && (v as any).vertical !== filterVertical) return false;
      if (filterType !== "all" && v.type !== filterType) return false;
      if (filterRegion !== "all" && (v as any).region !== filterRegion) return false;
      if (filterDistrict !== "all" && (v as any).district !== filterDistrict) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        (v.address?.toLowerCase() || "").includes(q) ||
        (v.phone?.toLowerCase() || "").includes(q) ||
        ((v as any).inn?.toLowerCase() || "").includes(q) ||
        (v.adminName?.toLowerCase() || "").includes(q)
      );
    });
  }, [venues, search, filterVertical, filterType, filterRegion, filterDistrict]);

  const hasActiveFilters = filterVertical !== "all" || filterType !== "all" || filterRegion !== "all" || filterDistrict !== "all";

  const clearAllFilters = () => {
    setFilterVertical("all");
    setFilterType("all");
    setFilterRegion("all");
    setFilterDistrict("all");
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const paginated = filtered.slice((page - 1) * perPage, page * perPage);

  const handlePageChange = (p: number) => {
    if (p >= 1 && p <= totalPages) setPage(p);
  };

  const typeOptions = useMemo(() => {
    if (filterVertical === "horeca") return [{ value: "cafe", label: tr("Kafe") }, { value: "restaurant", label: tr("Restoran") }, { value: "fastfood", label: tr("Fastfood") }];
    if (filterVertical === "retail") return [{ value: "supermarket", label: tr("Supermarket") }, { value: "grocery", label: tr("Do'kon") }, { value: "minimarket", label: tr("Minimarket") }];
    return [
      { value: "cafe", label: tr("Kafe") }, { value: "restaurant", label: tr("Restoran") }, { value: "fastfood", label: tr("Fastfood") },
      { value: "supermarket", label: tr("Supermarket") }, { value: "grocery", label: tr("Do'kon") }, { value: "minimarket", label: tr("Minimarket") },
    ];
  }, [filterVertical]);

  const PER_PAGE_OPTIONS = [15, 30, 50];

  return (
    <div className="space-y-5 p-1">
      {/* Page header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground">{tr("Korxonalar")}</h1>
          <p className="text-muted-foreground mt-0.5 text-sm">{tr("{0} ta korxona", filtered.length)}</p>
        </div>
        <Button onClick={() => setOpen(true)} className="bg-primary hover:bg-primary/90 shrink-0" size="sm">
          <Plus className="h-4 w-4 sm:mr-2" />
          <span className="hidden sm:inline">{tr("Yangi Korxona")}</span>
        </Button>
      </div>

      {/* Search + Filters bar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder={tr("Qidirish...")}
              className="bg-input border-input pl-9 h-9 text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filterVertical} onValueChange={(v) => { setFilterVertical(v); setFilterType("all"); setPage(1); }}>
              <SelectTrigger className="bg-input border-input h-9 w-auto min-w-[130px] text-xs">
                <SelectValue placeholder={tr("Yo'nalish")} />
              </SelectTrigger>
              <SelectContent className="bg-popover border-border">
                <SelectItem value="all">{tr("Barcha yo'nalish")}</SelectItem>
                <SelectItem value="horeca">{tr("Restoran / Kafe")}</SelectItem>
                <SelectItem value="retail">{tr("Supermarket / Do'kon")}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterType} onValueChange={(v) => { setFilterType(v); setPage(1); }}>
              <SelectTrigger className="bg-input border-input h-9 w-auto min-w-[110px] text-xs">
                <SelectValue placeholder={tr("Turi")} />
              </SelectTrigger>
              <SelectContent className="bg-popover border-border">
                <SelectItem value="all">{tr("Barcha tur")}</SelectItem>
                {typeOptions.map((t) => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterRegion} onValueChange={(v) => { setFilterRegion(v); setFilterDistrict("all"); setPage(1); }}>
              <SelectTrigger className="bg-input border-input h-9 w-auto min-w-[120px] text-xs">
                <SelectValue placeholder={tr("Viloyat")} />
              </SelectTrigger>
              <SelectContent className="bg-popover border-border max-h-60">
                <SelectItem value="all">{tr("Barcha viloyat")}</SelectItem>
                {geoData.map((r) => (
                  <SelectItem key={r.id} value={r.name}>{place(r.name)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {filterRegion !== "all" && (
              <Select value={filterDistrict} onValueChange={(v) => { setFilterDistrict(v); setPage(1); }}>
                <SelectTrigger className="bg-input border-input h-9 w-auto min-w-[120px] text-xs">
                  <SelectValue placeholder={tr("Tuman")} />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border max-h-60">
                  <SelectItem value="all">{tr("Barcha tuman")}</SelectItem>
                  {filterDistrictOptions.map((d) => (
                    <SelectItem key={d.id} value={d.name}>{place(d.name)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {hasActiveFilters && (
              <Button variant="ghost" size="sm" className="h-9 text-xs text-muted-foreground hover:text-foreground" onClick={clearAllFilters}>
                <X className="h-3.5 w-3.5 mr-1" />{" "}{tr("Tozalash")}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Table */}
      <Card className="bg-card border-border overflow-hidden">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
            </div>
          ) : !paginated.length ? (
            <div className="text-center py-20">
              <div className="w-16 h-16 rounded-2xl bg-muted/50 flex items-center justify-center mx-auto mb-4">
                <Store className="h-8 w-8 text-muted-foreground" />
              </div>
              <p className="text-muted-foreground font-medium">{search || hasActiveFilters ? tr("Hech narsa topilmadi") : tr("Hali korxona yo'q")}</p>
              <p className="text-muted-foreground text-sm mt-1">{search || hasActiveFilters ? tr("Filtrlarni o'zgartirib ko'ring") : tr("Birinchi korxonangizni qo'shing")}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{tr("Korxona")}</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{tr("Yo'nalish")}</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden sm:table-cell">{tr("Turi")}</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden md:table-cell">{tr("Hudud")}</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden lg:table-cell">{tr("Telefon")}</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden lg:table-cell">{tr("Admin")}</th>
                    <th className="w-12"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginated.map((venue) => (
                    <tr
                      key={venue.id}
                      onClick={() => setLocation(`/owner/venues/${venue.id}`)}
                      className="hover:bg-muted/30 transition-colors cursor-pointer group"
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary/10 to-primary/5 flex items-center justify-center overflow-hidden shrink-0 ring-1 ring-border">
                            {venue.logoUrl ? (
                              <img src={venue.logoUrl} alt={venue.name} className="w-full h-full object-cover" />
                            ) : (
                              <Store className="h-4 w-4 text-primary" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="font-medium text-foreground truncate block max-w-[180px]">{venue.name}</span>
                            {venue.address && <span className="text-xs text-muted-foreground truncate block max-w-[180px] md:hidden">{venue.address}</span>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant="outline" className={`text-[11px] px-2 py-0.5 ${(venue as any).vertical === "retail" ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/5" : "text-blue-500 border-blue-500/30 bg-blue-500/5"}`}>
                          {(venue as any).vertical === "retail" ? tr("Retail") : "HoReCa"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 hidden sm:table-cell">
                        <span className="text-xs text-muted-foreground">{VENUE_TYPE_LABELS[venue.type] || venue.type}</span>
                      </td>
                      <td className="px-4 py-3.5 text-muted-foreground hidden md:table-cell">
                        <div className="text-xs">
                          {(venue as any).region ? (
                            <span>{place((venue as any).region)}{(venue as any).district ? `, ${place((venue as any).district)}` : ""}</span>
                          ) : venue.address ? (
                            <span className="truncate block max-w-[160px]">{venue.address}</span>
                          ) : "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-muted-foreground text-xs hidden lg:table-cell">{venue.phone || "—"}</td>
                      <td className="px-4 py-3.5 hidden lg:table-cell">
                        {venue.adminName ? (
                          <span className="text-xs text-primary font-medium">{venue.adminName}</span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-2 py-3.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-red-500 hover:bg-red-500/10 h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={(e) => handleDelete(venue.id, e)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination — jadval pastida */}
          {paginated.length > 0 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/20">
              <div className="flex items-center gap-3">
                <p className="text-xs text-muted-foreground">
                  {(page - 1) * perPage + 1}–{Math.min(page * perPage, filtered.length)} / {filtered.length}
                </p>
                <Select value={String(perPage)} onValueChange={(v) => { setPerPage(Number(v)); setPage(1); }}>
                  <SelectTrigger className="bg-input border-input h-7 w-16 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border">
                    {PER_PAGE_OPTIONS.map((n) => (
                      <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon" className="h-8 w-8" disabled={page <= 1} onClick={() => handlePageChange(page - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
                  const p = start + i;
                  if (p > totalPages) return null;
                  return (
                    <Button key={p} variant={p === page ? "default" : "ghost"} size="icon" className="h-8 w-8 text-xs" onClick={() => handlePageChange(p)}>
                      {p}
                    </Button>
                  );
                })}
                <Button variant="ghost" size="icon" className="h-8 w-8" disabled={page >= totalPages} onClick={() => handlePageChange(page + 1)}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Side panel */}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-3xl bg-card border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-300">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
              <h2 className="text-lg font-semibold text-foreground">{tr("Yangi Korxona Qo'shish")}</h2>
              <button onClick={() => setOpen(false)} className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Content — 2 column */}
            <div className="flex-1 overflow-y-auto p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Left — Form inputs */}
                <div className="space-y-4">
                  <div>
                    <Label>{tr("Logo (ixtiyoriy)")}</Label>
                    <div className="mt-1 flex items-center gap-3">
                      <div className="w-14 h-14 rounded-lg border border-input bg-input overflow-hidden flex items-center justify-center shrink-0">
                        {form.logoUrl ? (
                          <img src={form.logoUrl} alt="logo" className="w-full h-full object-cover" />
                        ) : (
                          <Store className="h-5 w-5 text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="inline-flex items-center justify-center gap-2 h-8 px-3 border border-dashed border-border rounded-lg cursor-pointer hover:border-primary hover:bg-primary/5 transition-colors text-sm text-muted-foreground hover:text-primary">
                          {form.logoUrl ? tr("Boshqa rasm") : tr("Logo yuklash")}
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const canvas = document.createElement("canvas");
                              const img = new Image();
                              img.onload = () => {
                                const MAX = 240;
                                let w = img.width, h = img.height;
                                if (w > h) { if (w > MAX) { h = Math.round(h * MAX / w); w = MAX; } }
                                else { if (h > MAX) { w = Math.round(w * MAX / h); h = MAX; } }
                                canvas.width = w; canvas.height = h;
                                canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
                                const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
                                setForm((f) => ({ ...f, logoUrl: dataUrl }));
                                URL.revokeObjectURL(img.src);
                              };
                              img.src = URL.createObjectURL(file);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {form.logoUrl && (
                          <button type="button" onClick={() => setForm((f) => ({ ...f, logoUrl: "" }))} className="text-xs text-red-500 hover:text-red-400 text-left">{tr("O'chirish")}</button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div>
                    <Label>{tr("Nomi *")}</Label>
                    <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={tr("Korxona nomi")} className="bg-input border-input mt-1" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>{tr("Yo'nalish")}</Label>
                      <Select value={form.vertical} onValueChange={(v) => setForm({ ...form, vertical: v as "horeca" | "retail", type: v === "retail" ? "supermarket" as VenueInputType : "cafe" as VenueInputType })}>
                        <SelectTrigger className="bg-input border-input mt-1"><SelectValue /></SelectTrigger>
                        <SelectContent className="bg-input border-input">
                          <SelectItem value="horeca">{tr("Restoran / Kafe")}</SelectItem>
                          <SelectItem value="retail">{tr("Supermarket / Do'kon")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>{tr("Turi")}</Label>
                      <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as VenueInputType })}>
                        <SelectTrigger className="bg-input border-input mt-1"><SelectValue /></SelectTrigger>
                        <SelectContent className="bg-input border-input">
                          {form.vertical === "horeca" ? (
                            <>
                              <SelectItem value="cafe">{tr("Kafe")}</SelectItem>
                              <SelectItem value="restaurant">{tr("Restoran")}</SelectItem>
                              <SelectItem value="fastfood">{tr("Fastfood")}</SelectItem>
                            </>
                          ) : (
                            <>
                              <SelectItem value="supermarket">{tr("Supermarket")}</SelectItem>
                              <SelectItem value="grocery">{tr("Oziq-ovqat do'koni")}</SelectItem>
                              <SelectItem value="minimarket">{tr("Minimarket")}</SelectItem>
                            </>
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Viloyat / Tuman */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>{tr("Viloyat")}</Label>
                      <Select value={form.region || "_none"} onValueChange={(v) => setForm({ ...form, region: v === "_none" ? "" : v, district: "", mahalla: "" })}>
                        <SelectTrigger className="bg-input border-input mt-1"><SelectValue placeholder={tr("Tanlang")} /></SelectTrigger>
                        <SelectContent className="bg-input border-input max-h-60">
                          <SelectItem value="_none">{tr("Tanlang...")}</SelectItem>
                          {geoData.map((r) => (
                            <SelectItem key={r.id} value={r.name}>{place(r.name)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>{tr("Tuman")}</Label>
                      <Select value={form.district || "_none"} onValueChange={(v) => setForm({ ...form, district: v === "_none" ? "" : v, mahalla: "" })} disabled={!form.region}>
                        <SelectTrigger className="bg-input border-input mt-1"><SelectValue placeholder={tr("Tanlang")} /></SelectTrigger>
                        <SelectContent className="bg-input border-input max-h-60">
                          <SelectItem value="_none">{tr("Tanlang...")}</SelectItem>
                          {districts.map((d) => (
                            <SelectItem key={d.id} value={d.name}>{place(d.name)}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <Label>{tr("Mahalla")}</Label>
                    <Select value={form.mahalla || "_none"} onValueChange={(v) => setForm({ ...form, mahalla: v === "_none" ? "" : v })} disabled={!form.district}>
                      <SelectTrigger className="bg-input border-input mt-1"><SelectValue placeholder={tr("Tanlang")} /></SelectTrigger>
                      <SelectContent className="bg-input border-input max-h-60">
                        <SelectItem value="_none">{tr("Tanlang...")}</SelectItem>
                        {mahallas.map((m, i) => (
                          <SelectItem key={i} value={m}>{place(m)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label>{tr("Manzil")}</Label>
                    <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder={tr("Manzil (ixtiyoriy)")} className="bg-input border-input mt-1" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>{tr("Telefon")}</Label>
                      <div className="mt-1"><PhoneInput value={form.phone} onChange={(phone) => setForm({ ...form, phone })} /></div>
                    </div>
                    <div>
                      <Label>{tr("INN (STIR)")}</Label>
                      <Input value={form.inn} onChange={(e) => setForm({ ...form, inn: e.target.value })} placeholder="123456789" className="bg-input border-input mt-1" />
                    </div>
                  </div>
                </div>

                {/* Right — Map */}
                <div className="space-y-3">
                  <Label className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{" "}{tr("Lokatsiya")}</Label>
                  <VenueMap
                    lat={form.latitude}
                    lng={form.longitude}
                    onChange={(lat, lng) => setForm((f) => ({ ...f, latitude: lat, longitude: lng }))}
                  />
                  {form.latitude !== null && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <MapPin className="h-3 w-3 text-primary" />
                      <span>{form.latitude.toFixed(6)}, {form.longitude?.toFixed(6)}</span>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">{tr("Xaritaga bosib korxona joylashuvini belgilang yoki GPS tugmasini bosing")}</p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border shrink-0">
              <Button variant="ghost" onClick={() => setOpen(false)}>{tr("Bekor qilish")}</Button>
              <Button onClick={handleCreate} disabled={!form.name || createVenue.isPending} className="bg-primary hover:bg-primary/90">
                {createVenue.isPending ? tr("Saqlanmoqda...") : tr("Saqlash")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
