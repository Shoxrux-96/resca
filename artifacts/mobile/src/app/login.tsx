import { StatusBar } from "expo-status-bar";

import { LoginScreen } from "../LoginScreen";
import { useSession } from "../session";

export default function Login() {
  const { signIn } = useSession();
  return <><StatusBar style="light" /><LoginScreen onLogin={signIn} /></>;
}
