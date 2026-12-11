import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPinned, Search, X } from "lucide-react";

export type AddressParts = { building: string; street: string; city: string; state: string; country: string; postalCode: string; latitude: string; longitude: string };
type Point = { lat: number; lon: number };
type SearchResult = Point & { display_name: string };
type Props = { address: string; point: Point | null; onAddressChange: (parts: AddressParts) => void; onPointChange?: (point: Point) => void };

const parseAddress = (address: Record<string, string | undefined>, point: Point): AddressParts => ({
  building: [address.house_number, address.building].filter(Boolean).join(" "),
  street: address.road ?? address.pedestrian ?? address.residential ?? address.footway ?? "",
  city: address.city ?? address.town ?? address.village ?? address.municipality ?? address.suburb ?? "",
  state: address.state ?? address.state_district ?? "",
  country: address.country ?? "",
  postalCode: address.postcode ?? "",
  latitude: String(point.lat),
  longitude: String(point.lon),
});

function MapCanvas({ point, onPick, className }: { point: Point | null; onPick: (point: Point) => void; className: string }) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const pickRef = useRef(onPick);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  pickRef.current = onPick;
  useEffect(() => {
    if (!node) return;
    const initial: L.LatLngExpression = point ? [point.lat, point.lon] : [20.5937, 78.9629];
    const map = L.map(node, { scrollWheelZoom: true }).setView(initial, point ? 15 : 5);
    mapRef.current = map;
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors", maxZoom: 19 }).addTo(map);
    const syncPick = (latlng: L.LatLng) => {
      if (!markerRef.current) markerRef.current = L.marker(latlng, { draggable: true }).addTo(map);
      else markerRef.current.setLatLng(latlng);
      pickRef.current({ lat: latlng.lat, lon: latlng.lng });
    };
    map.on("click", (event: L.LeafletMouseEvent) => syncPick(event.latlng));
    if (point) syncPick(L.latLng(point.lat, point.lon));
    return () => { map.remove(); mapRef.current = null; markerRef.current = null; };
  }, [node]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !point) return;
    const position = L.latLng(point.lat, point.lon);
    map.setView(position, Math.max(map.getZoom(), 14));
    if (!markerRef.current) markerRef.current = L.marker(position, { draggable: true }).addTo(map);
    else markerRef.current.setLatLng(position);
    markerRef.current.off("dragend").on("dragend", () => { if (markerRef.current) pickRef.current({ lat: markerRef.current.getLatLng().lat, lon: markerRef.current.getLatLng().lng }); });
  }, [node, point?.lat, point?.lon]);
  return <div ref={setNode} className={className} />;
}

export default function AddressMapPicker({ address, point, onAddressChange, onPointChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [previewPoint, setPreviewPoint] = useState<Point | null>(point);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const skipGeocodeFor = useRef("");
  const pointChangeRef = useRef(onPointChange);
  pointChangeRef.current = onPointChange;
  const reverseGeocode = useCallback(async (next: Point) => {
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${next.lat}&lon=${next.lon}`);
      if (!response.ok) throw new Error("Unable to look up this location.");
      const result = await response.json() as { address?: Record<string, string | undefined> };
      const parts = parseAddress(result.address ?? {}, next);
      const composed = [parts.building, parts.street, parts.city, parts.state, parts.country, parts.postalCode].filter(Boolean).join(", ");
      skipGeocodeFor.current = composed;
      onAddressChange(parts);
      setQuery(composed);
      setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to look up this location."); }
  }, [onAddressChange]);

  useEffect(() => {
    const clean = address.trim();
    if (clean.length < 5 || clean === skipGeocodeFor.current) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q=${encodeURIComponent(clean)}`);
        if (!response.ok || !active) return;
        const found: Array<{ lat: string; lon: string }> = await response.json();
        if (active && found[0]) pointChangeRef.current?.({ lat: Number(found[0].lat), lon: Number(found[0].lon) });
      } catch { /* Keep typed address available when lookup is offline. */ }
    }, 1200);
    return () => { active = false; window.clearTimeout(timer); };
  }, [address]);

  const searchLocation = async () => {
    const searchText = query.trim();
    if (!searchText) return;
    setSearching(true); setError("");
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(searchText)}`);
      if (!response.ok) throw new Error("Location search failed. Try again.");
      const found: SearchResult[] = await response.json();
      setResults(found);
      if (!found.length) setError("No matching locations found.");
      else if (found.length === 1) { setResults([]); choosePoint(found[0]); }
      else setPreviewPoint({ lat: Number(found[0].lat), lon: Number(found[0].lon) });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Location search failed."); }
    finally { setSearching(false); }
  };

  const choosePoint = (next: Point) => { setPreviewPoint(next); void reverseGeocode(next); };
  return <>
    <div className="mt-4 rounded-xl border border-gray-200 p-3 dark:border-gray-800">
      <div className="mb-2 flex items-center justify-between gap-3"><p className="text-sm font-medium text-gray-700 dark:text-gray-300">Map preview</p><button type="button" onClick={() => { setOpen(true); setQuery(address); setPreviewPoint(point); }} className="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-200 px-3 text-sm font-medium text-[#00a6f4] hover:bg-[#eaf8ff] dark:border-gray-700 dark:hover:bg-white/5"><MapPinned size={15}/>Locate on map</button></div>
      <MapCanvas point={point} onPick={choosePoint} className="h-52 overflow-hidden rounded-lg" />
      <p className="mt-2 text-xs text-gray-500">Type the mailing address above to preview it, or locate and select a point on the map. © OpenStreetMap contributors</p>
    </div>
    {open && <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="address-map-title">
      <section className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-gray-dark">
        <header className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800"><h2 id="address-map-title" className="text-lg font-semibold text-gray-800 dark:text-white">Select a mailing location</h2><button type="button" onClick={() => setOpen(false)} aria-label="Close map" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"><X size={19}/></button></header>
        <div className="flex gap-2 border-b border-gray-200 p-4 dark:border-gray-800"><div className="relative min-w-0 flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void searchLocation(); } }} placeholder="Search for a place or address" className="h-11 w-full rounded-lg border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-[#00a6f4] dark:border-gray-700 dark:bg-gray-900 dark:text-white"/></div><button type="button" onClick={() => void searchLocation()} disabled={searching} className="h-11 rounded-lg bg-[#00a6f4] px-4 text-sm font-medium text-white disabled:opacity-60">{searching ? "Searching…" : "Search"}</button></div>
        {results.length > 0 && <div className="max-h-36 divide-y divide-gray-100 overflow-y-auto border-b border-gray-200 dark:divide-gray-800 dark:border-gray-800">{results.map((result, index) => <button key={`${result.lat}-${result.lon}-${index}`} type="button" onClick={() => { choosePoint(result); setResults([]); }} className="block w-full px-5 py-2.5 text-left text-sm text-gray-700 hover:bg-blue-50 dark:text-gray-200 dark:hover:bg-white/5">{result.display_name}</button>)}</div>}
        {error && <p role="alert" className="px-5 pt-3 text-sm text-red-600">{error}</p>}
        <div className="min-h-72 flex-1 p-4"><MapCanvas point={previewPoint ?? point} onPick={choosePoint} className="h-full min-h-72 overflow-hidden rounded-lg"/></div>
        <footer className="flex items-center justify-between border-t border-gray-200 px-5 py-3 dark:border-gray-800"><p className="text-xs text-gray-500">Click the map or drag the marker to choose a location.</p><button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg bg-[#00a6f4] px-5 text-sm font-medium text-white">Confirm location</button></footer>
      </section>
    </div>}
  </>;
}
