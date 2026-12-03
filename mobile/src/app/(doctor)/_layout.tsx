import { RoleTabs } from "@/components/RoleTabs";

export default function DoctorLayout() {
  return (
    <RoleTabs
      tabs={[
        { name: "index", title: "Today", icon: "calendar-outline" },
        { name: "patients", title: "Patients", icon: "people-outline" },
        { name: "visits", title: "Visits", icon: "home-outline" },
        { name: "account", title: "Account", icon: "person-outline" },
      ]}
    />
  );
}
