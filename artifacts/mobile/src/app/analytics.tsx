import { useState } from "react";
import { View } from "react-native";

import { Chips } from "../kit";
import { ForecastView, OverviewView, ProfitView, RestaurantView, StockView } from "../ReportViews";
import { useUser } from "../session";
import { colors } from "../ui";
import { tr } from "../i18n";

const VIEWS = { overview: OverviewView, profit: ProfitView, stock: StockView, forecast: ForecastView };

export default function Analytics() {
  const { role } = useUser();
  const [tab, setTab] = useState<keyof typeof VIEWS>("overview");
  if (role === "admin") return <RestaurantView />;
  const View_ = VIEWS[tab];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 14, paddingBottom: 0 }}>
        <Chips value={tab} options={[["overview", tr("Umumiy")], ["profit", tr("Foyda")], ["stock", tr("Qoldiq")], ["forecast", tr("Prognoz")]]} onChange={setTab} />
      </View>
      <View_ />
    </View>
  );
}
