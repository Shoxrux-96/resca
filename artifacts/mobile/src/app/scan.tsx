import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScanScreen } from "../ScanScreen";
import { useSession } from "../session";
import { colors } from "../ui";

export default function Scan() {
  const { session, signOut } = useSession();
  if (!session) return null;
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}><ScanScreen session={session} onBack={() => router.back()} onExpired={signOut} /></SafeAreaView>;
}
