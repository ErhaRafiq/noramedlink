import { Redirect } from "expo-router";

import { useSession } from "@/session/session";

/** The entry point: sends each person to where they belong. The guards in _layout.tsx do the enforcing. */
export default function Index() {
  const { state } = useSession();
  if (state.status !== "signedIn") return <Redirect href="/sign-in" />;
  if (state.user.role === "patient") return <Redirect href="/(patient)" />;
  if (state.user.role === "doctor") return <Redirect href="/(doctor)" />;
  return <Redirect href="/admin-web-only" />;
}
