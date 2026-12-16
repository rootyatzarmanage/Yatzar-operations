import { useEffect, useState, type FormEvent } from "react";
import { MapPin, ShieldCheck, Wifi, X } from "lucide-react";
import {
  getClientIp,
  verifyAttendanceLocation,
  type AttendanceLocation,
  type AttendanceVerifyResult,
} from "@/api/attendance";

type Props = {
  location: AttendanceLocation;
  onClose: () => void;
};

const inputClass =
  "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

export default function VerifyLocationModal({ location, onClose }: Props) {
  const [latStr, setLatStr] = useState(
    location.latitude != null ? String(location.latitude) : "",
  );
  const [lngStr, setLngStr] = useState(
    location.longitude != null ? String(location.longitude) : "",
  );
  const [detectedIp, setDetectedIp] = useState<string | null>(null);
  const [ipLoading, setIpLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [result, setResult] = useState<AttendanceVerifyResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getClientIp()
      .then((info) => {
        if (active) setDetectedIp(info.ip_address);
      })
      .catch(() => {
        if (active) setDetectedIp(null);
      })
      .finally(() => {
        if (active) setIpLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const useCurrentGps = () => {
    if (!navigator.geolocation) {
      setError("Browser geolocation is unavailable.");
      return;
    }
    setGpsBusy(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatStr(pos.coords.latitude.toFixed(6));
        setLngStr(pos.coords.longitude.toFixed(6));
        setGpsBusy(false);
      },
      () => {
        setGpsBusy(false);
        setError("Location permission denied. Enter coordinates manually.");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const runVerify = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setResult(null);

    const hasLat = latStr.trim() !== "";
    const hasLng = lngStr.trim() !== "";
    if (hasLat !== hasLng) {
      setError("Provide both latitude and longitude.");
      return;
    }

    const latitude = hasLat ? Number(latStr) : null;
    const longitude = hasLng ? Number(lngStr) : null;
    if (
      latitude !== null &&
      longitude !== null &&
      (Number.isNaN(latitude) || Number.isNaN(longitude))
    ) {
      setError("Coordinates must be valid decimal numbers.");
      return;
    }

    setChecking(true);
    try {
      const res = await verifyAttendanceLocation(location.id, {
        latitude,
        longitude,
      });
      setResult(res);
      if (res.detected_ip) setDetectedIp(res.detected_ip);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Verification failed.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-location-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-brand-50 text-brand-500 dark:bg-brand-500/15 dark:text-brand-300">
              <ShieldCheck size={18} />
            </span>
            <div>
              <h2
                id="verify-location-title"
                className="text-base font-semibold text-gray-800 dark:text-white/90"
              >
                Test geofence &amp; IP check
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Uses backend geopy geodesic distance and automatic IP detection for {location.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(event) => void runVerify(event)} className="space-y-4">
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
            >
              {error}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="verify-lat"
                className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
              >
                GPS latitude
              </label>
              <input
                id="verify-lat"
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
                htmlFor="verify-lng"
                className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
              >
                GPS longitude
              </label>
              <input
                id="verify-lng"
                type="text"
                inputMode="decimal"
                value={lngStr}
                onChange={(event) => setLngStr(event.target.value)}
                placeholder="76.9558"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={gpsBusy}
              onClick={useCurrentGps}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >
              <MapPin size={14} />
              {gpsBusy ? "Fetching GPS…" : "Use my current GPS"}
            </button>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              Radius limit: {location.radius_meters} m
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-2.5 text-sm dark:border-gray-800 dark:bg-white/[0.02]">
            <span className="flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-400">
              <Wifi size={15} className="text-brand-500" />
              Detected network IP (auto)
            </span>
            <span className="font-mono text-xs font-semibold text-gray-800 dark:text-white/90">
              {ipLoading ? "Detecting…" : detectedIp || "Unavailable"}
            </span>
          </div>

          {result && (
            <div
              className={`space-y-2 rounded-xl border p-3.5 text-sm ${
                result.is_valid
                  ? "border-success-200 bg-success-50/70 dark:border-success-500/30 dark:bg-success-500/10"
                  : "border-error-200 bg-error-50/70 dark:border-error-500/30 dark:bg-error-500/10"
              }`}
            >
              <div className="flex flex-wrap gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    result.gps_matched
                      ? "bg-success-100 text-success-700 dark:bg-success-500/20 dark:text-success-300"
                      : "bg-error-100 text-error-700 dark:bg-error-500/20 dark:text-error-300"
                  }`}
                >
                  GPS:{" "}
                  {result.distance_meters != null
                    ? `${result.distance_meters} m (limit ${result.radius_meters} m)`
                    : "Not provided"}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    result.ip_matched
                      ? "bg-success-100 text-success-700 dark:bg-success-500/20 dark:text-success-300"
                      : "bg-error-100 text-error-700 dark:bg-error-500/20 dark:text-error-300"
                  }`}
                >
                  IP ({result.detected_ip ?? "none"}):{" "}
                  {result.ip_matched === null
                    ? "Not detected"
                    : result.ip_matched
                      ? "Matched"
                      : "Not matched"}
                </span>
              </div>
              <p className="font-medium text-gray-800 dark:text-gray-100">
                {result.message}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={checking}
              className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
            >
              {checking ? "Verifying…" : "Run geopy check"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
