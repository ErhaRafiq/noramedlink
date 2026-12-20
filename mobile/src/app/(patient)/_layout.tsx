import { RoleTabs } from "@/components/RoleTabs";
import { BottomClearance } from "@/components/ui/Screen";
import { HelpChat } from "@/features/help/HelpChat";

export default function PatientLayout() {
  return (
    <BottomClearance.Provider value={64}>
      <RoleTabs
        tabs={[
          { name: "index", title: "Overview", icon: "home-outline" },
          { name: "health", title: "Health", icon: "heart-outline" },
          { name: "doctors", title: "Doctors", icon: "search-outline" },
          { name: "reports", title: "Reports", icon: "document-text-outline" },
          { name: "account", title: "Account", icon: "person-outline" },
        ]}
      />
      <HelpChat />
    </BottomClearance.Provider>
  );
}
