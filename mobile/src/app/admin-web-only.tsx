import { Button, EmptyState, Screen } from "@/components/ui";
import { useSession } from "@/session/session";

/** Administrators work on the website (docs/mobile-plan.md), so the app explains that and offers to sign out. */
export default function AdminWebOnly() {
  const { signOut } = useSession();
  return (
    <Screen center>
      <EmptyState
        icon="desktop-outline"
        title="Administration is on the website"
        description="Open Nora MedLink in a web browser to manage doctors, alerts and the audit log."
      />
      <Button title="Sign out" variant="secondary" onPress={signOut} />
    </Screen>
  );
}
