import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export type MapRecord = { id: string; name: string; address: string; color: string; latitude?: number; longitude?: number };
type Pin = MapRecord & { lat: number; lon: number };

export default function RecordMapView({ records, onRecordClick }: {
  records: MapRecord[];
  onRecordClick?: (record: MapRecord) => void;
}) {
  const [pins, setPins] = useState<Pin[]>([]);
  const [mapNode, setMapNode] = useState<HTMLDivElement | null>(null);
  const onRecordClickRef = useRef(onRecordClick);
  useEffect(() => { onRecordClickRef.current = onRecordClick; }, [onRecordClick]);
  useEffect(() => {
    let active = true;
    const withAddress = records.filter((record) => record.address.trim());
    setPins([]);
    if (!withAddress.length) return;
    void (async () => {
      const results: Array<Pin | null> = [];
      for (const record of withAddress) {
      if (Number.isFinite(record.latitude) && Number.isFinite(record.longitude)) {
        results.push({ ...record, lat: record.latitude!, lon: record.longitude! });
        continue;
      }
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(record.address)}`);
        if (!response.ok) { results.push(null); continue; }
        const matches: Array<{ lat: string; lon: string }> = await response.json();
        const first = matches[0];
        // Nominatim requests are serialized and spaced to respect its public service policy.
        results.push(first ? { ...record, lat: Number(first.lat), lon: Number(first.lon) } : null);
      } catch { results.push(null); }
      if (record !== withAddress[withAddress.length - 1]) await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }
      if (active) setPins(results.filter((pin): pin is Pin => pin !== null));
    })().catch(() => undefined);
    return () => { active = false; };
  }, [JSON.stringify(records)]);
  useEffect(() => {
    if (!mapNode) return;
    const map = L.map(mapNode, { scrollWheelZoom: true }).setView(pins.length ? [pins[0].lat, pins[0].lon] : [20.5937, 78.9629], pins.length ? 12 : 5);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors", maxZoom: 19 }).addTo(map);
    const bounds = L.latLngBounds([]);
    pins.forEach((pin) => {
      const color = /^#[\da-f]{3,8}$/i.test(pin.color) ? pin.color : "#64748b";
      const icon = L.divIcon({ className: "", html: `<span style="display:block;width:18px;height:18px;border:3px solid white;border-radius:50%;background:${color};box-shadow:0 1px 5px #333;cursor:pointer"></span>`, iconSize: [18, 18], iconAnchor: [9, 9] });
      const marker = L.marker([pin.lat, pin.lon], { icon, title: pin.name, alt: `Open ${pin.name}` });
      marker.on("click", () => onRecordClickRef.current?.(pin));
      marker.bindTooltip(pin.name, {
        permanent: true,
        direction: "top",
        offset: [0, -8],
        opacity: 0.96,
        className: "record-map-label",
      }).addTo(map);
      bounds.extend([pin.lat, pin.lon]);
    });
    if (pins.length > 1) map.fitBounds(bounds.pad(0.2));
    return () => { map.remove(); };
  }, [mapNode, pins]);
  return <section className="relative h-[min(70vh,680px)] min-h-96 overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-dark">
    <div ref={setMapNode} className="h-full w-full" aria-label="Records map" role="application" />
  </section>;
}
