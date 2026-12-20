"use client";

import dynamic from "next/dynamic";
import { LocateFixed, MapPin, Search } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useClinicLocation } from "@/hooks/profile/use-clinic-location";
import { usePlaceSearch } from "@/hooks/profile/use-place-search";
import { api } from "@/lib/api";
import { getBrowserLocation } from "@/lib/location";
import type { ClinicLocation, Place } from "@/lib/types";

// Leaflet touches `window`, so the map is loaded in the browser only.
const ClinicMap = dynamic(() => import("./ClinicMap").then((m) => m.ClinicMap), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full" />,
});

type Pin = { latitude: number; longitude: number };

/** "Where is your clinic?": type a name or address and pick a suggestion; the map pin and coordinates follow. */
export function ClinicLocationCard({ onSaved }: { onSaved: () => void }) {
  const { location, error, saving, save } = useClinicLocation();
  if (error && !location) return <Alert tone="error">{error}</Alert>;
  if (!location) {
    return (
      <Card>
        <div role="status" aria-label="Loading your clinic location" className="space-y-3">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-24 w-full" />
        </div>
      </Card>
    );
  }
  return <Form location={location} saving={saving} save={save} onSaved={onSaved} />;
}

function Form({
  location,
  saving,
  save,
  onSaved,
}: {
  location: ClinicLocation;
  saving: boolean;
  save: ReturnType<typeof useClinicLocation>["save"];
  onSaved: () => void;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [name, setName] = useState(location.clinic_name ?? "");
  const [address, setAddress] = useState(location.address ?? "");
  const [city, setCity] = useState(location.city ?? "");
  const [pin, setPin] = useState<Pin | null>(location.latitude !== null && location.longitude !== null ? { latitude: location.latitude, longitude: location.longitude } : null);
  const [advanced, setAdvanced] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);
  const search = usePlaceSearch(query, open);

  function choose(place: Place) {
    setName(place.name || name);
    setAddress(place.address);
    setCity(place.city);
    setPin({ latitude: place.latitude, longitude: place.longitude });
    setQuery("");
    setOpen(false);
    setActive(-1);
    setMessage(null);
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, search.results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter" && active >= 0 && search.results[active]) {
      event.preventDefault();
      choose(search.results[active]);
    } else if (event.key === "Escape") setOpen(false);
  }

  async function findMe() {
    setLocating(true);
    setMessage(null);
    const result = await getBrowserLocation();
    if (!result.ok) {
      setLocating(false);
      setMessage({ tone: "error", text: result.message });
      return;
    }
    const { latitude, longitude } = result.place;
    setPin({ latitude, longitude });
    try {
      choose(await api.reversePlace(latitude, longitude));
    } catch (err) {
      setMessage({ tone: "info", text: `${err instanceof Error ? err.message : "No address was found."} The pin is set; type the address below.` });
    } finally {
      setLocating(false);
    }
  }

  async function submit() {
    if (name.trim().length < 2) return setMessage({ tone: "error", text: "Enter the clinic or hospital name." });
    if (address.trim().length < 3) return setMessage({ tone: "error", text: "Enter the address, or search for it above." });
    if (!pin) return setMessage({ tone: "error", text: "Search for your clinic, or use your current location, so the pin can be placed." });
    const failed = await save({ clinic_name: name.trim(), address: address.trim(), city: city.trim() || null, latitude: pin.latitude, longitude: pin.longitude });
    setMessage(failed ? { tone: "error", text: failed } : { tone: "success", text: "Your clinic location was saved." });
    if (!failed) onSaved();
  }

  const listOpen = open && query.trim().length >= 3;
  return (
    <Card id="clinic-location" role="region" className="scroll-mt-24" aria-labelledby="clinic-title">
      <CardHeader
        title={<span id="clinic-title">Clinic location</span>}
        description="Type your clinic or hospital name or address and pick it from the list. The map pin is placed for you. Patients see your clinic's name and address, never the coordinates."
      />
      <div className="space-y-4">
        <div className="relative">
          <label htmlFor={`${listId}-q`} className="text-sm font-medium text-slate-700">
            Search for your clinic
          </label>
          <div className="relative mt-1.5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden />
            <input
              id={`${listId}-q`}
              role="combobox"
              aria-expanded={listOpen}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
              autoComplete="off"
              value={query}
              maxLength={120}
              placeholder="Type your clinic or hospital name or address"
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
                setActive(-1);
              }}
              onKeyDown={onKey}
              className="form-field pl-10"
            />
          </div>
          {open && query.trim().length > 0 ? (
            <ul id={listId} role="listbox" aria-label="Address suggestions" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-control border border-line bg-white shadow-card-hover">
              {search.tooShort ? <li className="px-3 py-2 text-sm text-ink-muted">Keep typing: at least 3 letters.</li> : null}
              {search.searching ? <li className="px-3 py-2 text-sm text-ink-muted">Searching...</li> : null}
              {search.error ? <li className="px-3 py-2 text-sm text-rose-700">{search.error}</li> : null}
              {!search.searching && !search.error && listOpen && search.results.length === 0 ? (
                <li className="px-3 py-2 text-sm text-ink-muted">No place found in Pakistan. Try the name with the city.</li>
              ) : null}
              {search.results.map((place, i) => (
                <li
                  key={`${place.latitude},${place.longitude},${i}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(place);
                  }}
                  className={`flex min-h-[44px] cursor-pointer items-start gap-2 px-3 py-2 text-sm hover:bg-surface-soft ${i === active ? "bg-surface-soft" : ""}`}
                >
                  <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-blue" aria-hidden />
                  <span className="min-w-0 break-words">{place.name ? <strong>{place.name}: </strong> : null}{place.address}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <Button variant="secondary" size="sm" icon={<LocateFixed className="h-4 w-4" />} loading={locating} onClick={() => void findMe()}>
          {locating ? "Finding you..." : "Use my current location"}
        </Button>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Clinic or hospital name" value={name} onChange={(e) => setName(e.target.value)} wrapperClassName="sm:col-span-2" />
          <TextField label="Address" value={address} onChange={(e) => setAddress(e.target.value)} wrapperClassName="sm:col-span-2" />
          <TextField label="City" value={city} onChange={(e) => setCity(e.target.value)} />
        </div>

        {pin ? (
          <div className="space-y-2">
            <ClinicMap latitude={pin.latitude} longitude={pin.longitude} onMove={(latitude, longitude) => setPin({ latitude, longitude })} />
            <p className="text-xs text-ink-muted">Drag the pin to fine-tune the spot. Moving the pin does not change the address text.</p>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">No pin yet. Search for your clinic above and the map appears here.</p>
        )}

        <div>
          <button type="button" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced} className="min-h-[44px] text-sm font-semibold text-brand-blue hover:underline">
            {advanced ? "Hide advanced" : "Advanced"}
          </button>
          {advanced ? (
            <p className="text-sm text-ink">
              Coordinates (saved automatically):{" "}
              <span className="font-medium">{pin ? `${pin.latitude.toFixed(6)}, ${pin.longitude.toFixed(6)}` : "not set"}</span>
            </p>
          ) : null}
        </div>

        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        <div className="flex justify-end">
          <Button onClick={() => void submit()} loading={saving}>
            {saving ? "Saving..." : "Save clinic location"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
