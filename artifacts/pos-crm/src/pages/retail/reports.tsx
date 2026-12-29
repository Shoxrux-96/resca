import { useAuth } from "@/hooks/use-auth";
import { BarChart3 } from "lucide-react";
import ProfitCharts from "./profit-charts";
import { tr } from "@/lib/i18n";

export default function RetailReports() {
  const { user } = useAuth();
  const venueId = user?.venueId;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <BarChart3 className="h-6 w-6" />{" "}{tr("Hisobotlar")}
      </h1>
      {venueId && <ProfitCharts venueId={venueId} />}
    </div>
  );
}
