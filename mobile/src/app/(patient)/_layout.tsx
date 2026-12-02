import { RoleTabs } from "@/components/RoleTabs";

export default function PatientLayout() {
  return (
    <RoleTabs
      tabs={[
        { name: "index", title: "Home", icon: "home-outline" },
        { name: "health", title: "Health", icon: "heart-outline" },
        { name: "doctors", title: "Doctors", icon: "search-outline" },
        { name: "reports", title: "Reports", icon: "document-text-outline" },
        { name: "account", title: "Account", icon: "person-outline" },
      ]}
    />
  );
}
