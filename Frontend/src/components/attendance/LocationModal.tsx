import { useEffect, useRef, useState, type FormEvent } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ExternalLink, MapPin, Search, X } from "lucide-react";
import {
  geocodeAttendanceAddress,
  reverseGeocodeAttendanceCoords,
  type AttendanceLocation,
  type AttendanceLocationPayload,
  type GeocodeResult,
  type LocationType,
  type VerificationMode,
} from "@/api/attendance";

type Props = {
  location: AttendanceLocation | null;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: AttendanceLocationPayload, id?: string) => Promise<void>;
};

const inputClass =
  "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

const IPV4_OR_CIDR_RE =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\/(?:3[0-2]|[12]?\d))?$/;

function GeofenceMap({
  lat,
  lng,
  radius,
  onPick,
}: {
  lat: number | null;
  lng: number | null;
  radius: number;
  onPick: (nextLat: number, nextLng: number) => void;
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const onPickRef = useRef(onPick);

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    if (!container) return;
    const center: L.LatLngExpression =
      lat !== null && lng !== null ? [lat, lng] : [11.0168, 76.9558];
    const map = L.map(container, { scrollWheelZoom: true }).setView(
      center,
      lat !== null && lng !== null ? 16 : 6,
    );
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    map.on("click", (event: L.LeafletMouseEvent) => {
      onPickRef.current(
        Number(event.latlng.lat.toFixed(6)),
        Number(event.latlng.lng.toFixed(6)),
      );
    });

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [container]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (lat === null || lng === null) {
      markerRef.current?.remove();
      markerRef.current = null;
      circleRef.current?.remove();
      circleRef.current = null;
      return;
    }

    const pos = L.latLng(lat, lng);
    if (!markerRef.current) {
      markerRef.current = L.marker(pos, { draggable: true }).addTo(map);
      markerRef.current.on("dragend", () => {
        if (!markerRef.current) return;
        const ll = markerRef.current.getLatLng();
        onPickRef.current(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
      });
    } else {
      markerRef.current.setLatLng(pos);
    }

    const safeRadius = Math.max(10, Math.min(2000, radius || 100));
    if (!circleRef.current) {
      circleRef.current = L.circle(pos, {
        radius: safeRadius,
        color: "#00a6f4",
        fillColor: "#00a6f4",
        fillOpacity: 0.16,
        weight: 1.5,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng(pos);
      circleRef.current.setRadius(safeRadius);
    }

    map.setView(pos, Math.max(map.getZoom(), 16));
  }, [lat, lng, radius]);

  return (
    <div
      ref={setContainer}
      className="h-52 w-full overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700"
    />
  );
}

export default function LocationModal({ location, saving, onClose, onSave }: Props) {
  const [name, setName] = useState(location?.name ?? "");
  const [locationType, setLocationType] = useState<LocationType>(
    location?.location_type ?? "office",
  );
  const [radiusMeters, setRadiusMeters] = useState<string>(
    String(location ? (location.location_type === "client" ? 100 : location.radius_meters) : 100),
  );
  const [address, setAddress] = useState(location?.address ?? "");
  const [latStr, setLatStr] = useState(
    location?.latitude != null ? String(location.latitude) : "",
  );
  const [lngStr, setLngStr] = useState(
    location?.longitude != null ? String(location.longitude) : "",
  );
  const [ipsText, setIpsText] = useState((location?.allowed_ips ?? []).join(", "));
  const [verificationMode, setVerificationMode] = useState<VerificationMode>(
    location?.verification_mode ?? "both",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [error, setError] = useState("");

  const parsedLat = latStr.trim() !== "" ? Number(latStr) : NaN;
  const parsedLng = lngStr.trim() !== "" ? Number(lngStr) : NaN;
  const coordsValid =
    !Number.isNaN(parsedLat) &&
    !Number.isNaN(parsedLng) &&
    Math.abs(parsedLat) <= 90 &&
    Math.abs(parsedLng) <= 180;
  const parsedRadius = Number(radiusMeters) || 0;
  const previewR = Math.min(44, 12 + Math.sqrt(Math.max(0, parsedRadius)) * 2.6);

  const handlePickFromMap = async (nextLat: number, nextLng: number) => {
    setLatStr(String(nextLat));
    setLngStr(String(nextLng));
    try {
      const res = await reverseGeocodeAttendanceCoords(nextLat, nextLng);
      if (res?.display_name) setAddress(res.display_name);
    } catch {
      // Keep coordinates even if reverse geocode service is unavailable.
    }
  };

  const handleGeocodeSearch = async () => {
    const clean = searchQuery.trim();
    if (clean.length < 2) {
      setError("Enter at least 2 characters to search an address.");
      return;
    }
    setSearching(true);
    setError("");
    try {
      const results = await geocodeAttendanceAddress(clean);
      setSearchResults(results);
      if (!results.length) {
        setError("No matching locations found.");
      } else if (results.length === 1) {
        setLatStr(String(results[0].latitude));
        setLngStr(String(results[0].longitude));
        setAddress(results[0].display_name);
        setSearchResults([]);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Location search failed.");
    } finally {
      setSearching(false);
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError("This browser cannot share its location. Enter coordinates manually.");
      return;
    }
    setGpsLoading(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLatStr(String(nextLat));
        setLngStr(String(nextLng));
        void reverseGeocodeAttendanceCoords(nextLat, nextLng)
          .then((res) => {
            if (res?.display_name) setAddress(res.display_name);
          })
          .catch(() => {})
          .finally(() => setGpsLoading(false));
      },
      () => {
        setGpsLoading(false);
        setError("Location permission was blocked. Enter coordinates manually.");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Enter a location name.");
      return;
    }

    if (locationType === "client") {
      await onSave(
        {
          name: trimmedName,
          location_type: "client",
          address: address.trim() || null,
          radius_meters: 0,
          latitude: null,
          longitude: null,
          allowed_ips: [],
          verification_mode: "gps",
        },
        location?.id,
      ).catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : "Unable to save location.");
      });
      return;
    }

    if (!(parsedRadius >= 10 && parsedRadius <= 2000)) {
      setError("Area radius must be between 10 and 2000 meters.");
      return;
    }

    if (!coordsValid) {
      setError("Mark the area: enter valid latitude (-90 to 90) and longitude (-180 to 180).");
      return;
    }

    const ips = ipsText
      .split(/[\s,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    const invalidIp = ips.find((ip) => !IPV4_OR_CIDR_RE.test(ip));
    if (invalidIp) {
      setError(`Invalid IPv4 address or CIDR: ${invalidIp}`);
      return;
    }
    if ((verificationMode === "both" || verificationMode === "ip") && ips.length === 0) {
      setError("Add at least one office IPv4 address, or choose GPS only.");
      return;
    }

    try {
      await onSave(
        {
          name: trimmedName,
          location_type: locationType,
          address: address.trim() || null,
          radius_meters: Math.round(parsedRadius),
          latitude: Number(parsedLat.toFixed(6)),
          longitude: Number(parsedLng.toFixed(6)),
          allowed_ips: ips,
          verification_mode: verificationMode,
        },
        location?.id,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save location.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2
            id="location-modal-title"
            className="text-lg font-semibold text-gray-800 dark:text-white/90"
          >
            {location ? "Edit location" : "Add location"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
            >
              {error}
            </p>
          )}

          <div>
            <label
              htmlFor="loc-name"
              className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300"
            >
              Location name
            </label>
            <input
              id="loc-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Coimbatore office or Pollachi warehouse"
              className={inputClass}
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="loc-type"
                className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                Type
              </label>
              <select
                id="loc-type"
                value={locationType}
                onChange={(event) => setLocationType(event.target.value as LocationType)}
                className={inputClass}
              >
                <option value="office">Office</option>
                <option value="site">Project site</option>
                <option value="client">Client visit</option>
              </select>
            </div>
            {locationType !== "client" && (
              <div>
                <label
                  htmlFor="loc-radius"
                  className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300"
                >
                  Area radius (m)
                </label>
                <input
                  id="loc-radius"
                  type="number"
                  min={10}
                  max={2000}
                  step={10}
                  value={radiusMeters}
                  onChange={(event) => setRadiusMeters(event.target.value)}
                  className={inputClass}
                />
              </div>
            )}
          </div>

          {locationType === "client" ? (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-sm text-gray-600 dark:border-gray-800 dark:bg-white/[0.02] dark:text-gray-400">
              Client visits have no fixed geofence or office IP requirement. Staff check-ins here are handled via On Duty requests.
            </div>
          ) : (
            <>
              <div className="space-y-3 rounded-xl border border-gray-200 p-3.5 dark:border-gray-800">
                <div>
                  <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                    Mark the office area (GPS geofence)
                  </h3>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    Search an address via geopy, click on the map, or enter the centre coordinates. Staff must be inside the radius to pass the GPS check.
                  </p>
                </div>

                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search
                      size={15}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void handleGeocodeSearch();
                        }
                      }}
                      placeholder="Search address or landmark..."
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={searching}
                    onClick={() => void handleGeocodeSearch()}
                    className="h-10 shrink-0 rounded-lg border border-gray-200 px-3.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
                  >
                    {searching ? "Searching…" : "Find"}
                  </button>
                </div>

                {searchResults.length > 0 && (
                  <div className="max-h-32 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                    {searchResults.map((item, idx) => (
                      <button
                        key={`${item.latitude}-${item.longitude}-${idx}`}
                        type="button"
                        onClick={() => {
                          setLatStr(String(item.latitude));
                          setLngStr(String(item.longitude));
                          setAddress(item.display_name);
                          setSearchResults([]);
                        }}
                        className="block w-full px-3 py-2 text-left text-xs text-gray-700 hover:bg-brand-50 dark:text-gray-200 dark:hover:bg-white/5"
                      >
                        {item.display_name}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="loc-lat"
                      className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                    >
                      Latitude
                    </label>
                    <input
                      id="loc-lat"
                      type="text"
                      inputMode="decimal"
                      value={latStr}
                      onChange={(event) => setLatStr(event.target.value)}
                      placeholder="11.0168"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="loc-lng"
                      className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                    >
                      Longitude
                    </label>
                    <input
                      id="loc-lng"
                      type="text"
                      inputMode="decimal"
                      value={lngStr}
                      onChange={(event) => setLngStr(event.target.value)}
                      placeholder="76.9558"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="loc-address"
                    className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                  >
                    Address label (optional)
                  </label>
                  <input
                    id="loc-address"
                    type="text"
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    placeholder="Street, city, state"
                    className={inputClass}
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={gpsLoading}
                    onClick={handleUseCurrentLocation}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
                  >
                    <MapPin size={14} />
                    {gpsLoading ? "Locating…" : "Use my current location"}
                  </button>
                  <a
                    href={
                      coordsValid
                        ? `https://www.google.com/maps?q=${parsedLat},${parsedLng}`
                        : "#"
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-disabled={!coordsValid}
                    onClick={(event) => {
                      if (!coordsValid) event.preventDefault();
                    }}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-medium dark:border-gray-700 ${
                      coordsValid
                        ? "text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-white/5"
                        : "pointer-events-none opacity-45 text-gray-400"
                    }`}
                  >
                    <ExternalLink size={14} />
                    Check on Google Maps
                  </a>
                </div>

                <GeofenceMap
                  lat={coordsValid ? parsedLat : null}
                  lng={coordsValid ? parsedLng : null}
                  radius={parsedRadius}
                  onPick={(nextLat, nextLng) => void handlePickFromMap(nextLat, nextLng)}
                />

                <svg
                  viewBox="0 0 320 90"
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900"
                  role="img"
                  aria-label="Preview of the marked geofence radius"
                >
                  <circle
                    cx="82"
                    cy="45"
                    r={previewR}
                    className="fill-brand-500/15 stroke-brand-500"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                  <circle cx="82" cy="45" r="4" className="fill-brand-500" />
                  <line
                    x1="82"
                    y1="45"
                    x2={82 + previewR}
                    y2="45"
                    className="stroke-brand-500"
                    strokeWidth="1"
                  />
                  <text
                    x={82 + previewR / 2}
                    y="39"
                    textAnchor="middle"
                    fontSize="10"
                    className="fill-brand-600 dark:fill-brand-300"
                  >
                    {parsedRadius} m
                  </text>
                  <text
                    x="156"
                    y="40"
                    fontSize="11"
                    fontWeight="600"
                    className="fill-gray-800 dark:fill-gray-100"
                  >
                    {coordsValid ? "Area marked" : "Area not marked yet"}
                  </text>
                  <text
                    x="156"
                    y="56"
                    fontSize="10"
                    className="fill-gray-500 dark:fill-gray-400"
                  >
                    {coordsValid
                      ? `${parsedLat.toFixed(4)}, ${parsedLng.toFixed(4)}`
                      : "Add latitude and longitude"}
                  </text>
                </svg>
              </div>

              <div>
                <label
                  htmlFor="loc-ips"
                  className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300"
                >
                  Office IP addresses
                </label>
                <textarea
                  id="loc-ips"
                  rows={2}
                  value={ipsText}
                  onChange={(event) => setIpsText(event.target.value)}
                  placeholder="103.21.4.17, 103.21.4.0/28"
                  className="w-full rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Public IPv4 of the office internet. Supports CIDR ranges such as 103.21.4.0/28.
                </p>
              </div>

              <div>
                <label
                  htmlFor="loc-mode"
                  className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300"
                >
                  Attendance counts as at the office when
                </label>
                <select
                  id="loc-mode"
                  value={verificationMode}
                  onChange={(event) =>
                    setVerificationMode(event.target.value as VerificationMode)
                  }
                  className={inputClass}
                >
                  <option value="both">GPS and IP both match</option>
                  <option value="either">GPS or IP matches</option>
                  <option value="gps">GPS matches (no IP check)</option>
                  <option value="ip">IP matches (no GPS check)</option>
                </select>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save location"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
