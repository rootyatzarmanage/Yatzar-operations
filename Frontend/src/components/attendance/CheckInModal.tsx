import { useEffect, useState, type FormEvent } from "react";
import { MapPin, RefreshCw, Wifi, X } from "lucide-react";
import {
  getEmployeeClientIp,
  type EmployeeAttendanceLocation,
} from "@/api/attendance";

type Props = {
  locations: EmployeeAttendanceLocation[];
  preferredWorkLocation: string | null;
  note: string;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    location_id: string | null;
    latitude: number | null;
    longitude: number | null;
  }) => Promise<void>;
};

const LOCATION_LABELS: Record<string, string> = {
  office: "Office",
  site: "Project site",
};

const MODE_LABELS: Record<string, string> = {
  both: "GPS and IP must match",
  either: "GPS or IP matches",
  gps: "GPS only",
  ip: "IP only",
};

export default function CheckInModal({
  locations,
  preferredWorkLocation,
  note,
  submitting,
  onClose,
  onConfirm,
}: Props) {
  const punchLocations = locations.filter((l) => l.location_type !== "client");
  const defaultPlaceId = (() => {
    const work = preferredWorkLocation?.trim().toLowerCase();
    if (work) {
      const matched = punchLocations.find(
        (l) =>
          l.name.trim().toLowerCase() === work ||
          l.name.trim().toLowerCase().startsWith(work),
      );
      if (matched) return matched.id;
    }
    return punchLocations[0]?.id ?? "outside";
  })();

  const [selectedPlace, setSelectedPlace] = useState<string>(defaultPlaceId);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<"fetching" | "ready" | "error">("fetching");
  const [gpsMessage, setGpsMessage] = useState("Reading your GPS location…");
  const [detectedIp, setDetectedIp] = useState<string | null>(null);
  const [ipLoading, setIpLoading] = useState(true);
  const [error, setError] = useState("");

  const captureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("error");
      setGpsMessage("Browser geolocation is unavailable.");
      return;
    }
    setGpsStatus("fetching");
    setGpsMessage("Reading your GPS location…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setGpsStatus("ready");
        setGpsMessage(
          `GPS captured: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
        );
      },
      () => {
        setCoords(null);
        setGpsStatus("error");
        setGpsMessage("GPS permission blocked or unavailable. Punch will be flagged if GPS is required.");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  useEffect(() => {
    let active = true;
    getEmployeeClientIp()
      .then((info) => {
        if (active) setDetectedIp(info.ip_address);
      })
      .catch(() => {
        if (active) setDetectedIp(null);
      })
      .finally(() => {
        if (active) setIpLoading(false);
      });

    if (!navigator.geolocation) {
      Promise.resolve().then(() => {
        if (!active) return;
        setGpsStatus("error");
        setGpsMessage("Browser geolocation is unavailable.");
      });
    } else {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!active) return;
          setCoords({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
          });
          setGpsStatus("ready");
          setGpsMessage(
            `GPS captured: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          );
        },
        () => {
          if (!active) return;
          setCoords(null);
          setGpsStatus("error");
          setGpsMessage(
            "GPS permission blocked or unavailable. Punch will be flagged if GPS is required.",
          );
        },
        { enableHighAccuracy: true, timeout: 8000 },
      );
    }

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      await onConfirm({
        location_id: selectedPlace === "outside" ? null : selectedPlace,
        latitude: coords?.lat ?? null,
        longitude: coords?.lng ?? null,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to check in.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="employee-checkin-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2
            id="employee-checkin-title"
            className="text-lg font-semibold text-gray-800 dark:text-white/90"
          >
            Check in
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

          <div className="space-y-2">
            {punchLocations.map((loc) => {
              const selected = selectedPlace === loc.id;
              return (
                <button
                  key={loc.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedPlace(loc.id)}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                    selected
                      ? "border-brand-500 bg-brand-50/70 dark:border-brand-400 dark:bg-brand-500/10"
                      : "border-gray-200 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-white/[0.02]"
                  }`}
                >
                  <MapPin
                    size={17}
                    className={`mt-0.5 shrink-0 ${
                      selected ? "text-brand-500" : "text-gray-400"
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-gray-800 dark:text-white/90">
                      {loc.name}
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      {LOCATION_LABELS[loc.location_type] ?? "Location"} · {loc.radius_meters} m area ·{" "}
                      {MODE_LABELS[loc.verification_mode] ?? loc.verification_mode}
                    </span>
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              aria-pressed={selectedPlace === "outside"}
              onClick={() => setSelectedPlace("outside")}
              className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                selectedPlace === "outside"
                  ? "border-brand-500 bg-brand-50/70 dark:border-brand-400 dark:bg-brand-500/10"
                  : "border-gray-200 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-white/[0.02]"
              }`}
            >
              <MapPin
                size={17}
                className={`mt-0.5 shrink-0 ${
                  selectedPlace === "outside" ? "text-brand-500" : "text-gray-400"
                }`}
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-gray-800 dark:text-white/90">
                  Somewhere else
                </span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">
                  Outside registered boundaries · flagged for Super Admin approval
                </span>
              </span>
            </button>
          </div>

          <div className="space-y-2.5 rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 text-xs dark:border-gray-800 dark:bg-white/[0.02]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-gray-700 dark:text-gray-200">
                Live device verification
              </span>
              <button
                type="button"
                onClick={captureGps}
                disabled={gpsStatus === "fetching"}
                className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-300"
              >
                <RefreshCw size={12} />
                Refresh GPS
              </button>
            </div>
            <div className="flex items-center gap-2 text-gray-600 dark:text-gray-300">
              <MapPin size={14} className="shrink-0 text-brand-500" />
              <span>{gpsMessage}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-gray-600 dark:text-gray-300">
              <span className="flex items-center gap-2">
                <Wifi size={14} className="shrink-0 text-brand-500" />
                Detected network IP (auto)
              </span>
              <span className="font-mono font-semibold text-gray-800 dark:text-white/90">
                {ipLoading ? "Detecting…" : detectedIp || "Unavailable"}
              </span>
            </div>
            {note.trim() && (
              <div className="text-gray-500 dark:text-gray-400">
                Note: <span className="text-gray-700 dark:text-gray-200">{note.trim()}</span>
              </div>
            )}
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400">
            GPS distance is verified on the server using geopy along with your detected office IP. Punches outside the rule are recorded and routed to Approvals.
          </p>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || gpsStatus === "fetching"}
              className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {submitting ? "Checking in…" : "Check in"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
