"use client";

import { HomeVisitsCard } from "../home-visits/HomeVisitsCard";
import { EmergencyCard } from "../sections";
import { useDoctor } from "../DoctorContext";
import { PageTitle } from "./PageTitle";

export function HomeVisitsPage() {
  const { dashboard } = useDoctor();
  const earlier = dashboard.overview?.emergencyBookings ?? [];
  return (
    <>
      <PageTitle eyebrow="Visits" title="Home visits" text="Requests offered to you, and the visits you have accepted." />
      <HomeVisitsCard />
      {earlier.length > 0 ? <EmergencyCard bookings={earlier} /> : null}
    </>
  );
}
