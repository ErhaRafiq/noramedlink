"use client";

import "leaflet/dist/leaflet.css";

import type { Map as LeafletMap, Marker } from "leaflet";
import { useEffect, useRef } from "react";

const PIN = `<svg width="32" height="42" viewBox="0 0 32 42" xmlns="http://www.w3.org/2000/svg"><path d="M16 1C8 1 2 7 2 15c0 10 14 26 14 26s14-16 14-26C30 7 24 1 16 1z" fill="#c42f7a" stroke="#fff" stroke-width="2"/><circle cx="16" cy="15" r="5" fill="#fff"/></svg>`;

/**
 * A small OpenStreetMap preview with a draggable pin, to fine-tune the spot. Leaflet is loaded only when this
 * is shown. The tiles come from OpenStreetMap's servers (the browser asks for the map area on screen).
 */
export function ClinicMap({ latitude, longitude, onMove }: { latitude: number; longitude: number; onMove: (latitude: number, longitude: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const callback = useRef(onMove);
  useEffect(() => {
    callback.current = onMove;
  });

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !box.current || map.current) return;
      const m = L.map(box.current, { center: [latitude, longitude], zoom: 16, scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(m);
      const pin = L.marker([latitude, longitude], {
        draggable: true,
        keyboard: true,
        title: "Drag to fine-tune the spot",
        icon: L.divIcon({ html: PIN, className: "", iconSize: [32, 42], iconAnchor: [16, 40] }),
      }).addTo(m);
      pin.on("dragend", () => {
        const at = pin.getLatLng();
        callback.current(Number(at.lat.toFixed(6)), Number(at.lng.toFixed(6)));
      });
      map.current = m;
      marker.current = pin;
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
    // The map is created once; later position changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map.current || !marker.current) return;
    const at = marker.current.getLatLng();
    if (Math.abs(at.lat - latitude) > 1e-6 || Math.abs(at.lng - longitude) > 1e-6) {
      marker.current.setLatLng([latitude, longitude]);
      map.current.setView([latitude, longitude], map.current.getZoom());
    }
  }, [latitude, longitude]);

  return <div ref={box} role="application" aria-label="Map with your clinic pin. Drag the pin to fine-tune the spot." className="z-0 h-56 w-full overflow-hidden rounded-control border border-line" />;
}
