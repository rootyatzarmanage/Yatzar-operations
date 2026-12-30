import { useEffect, useState, type FormEvent } from "react";
import { MapPin, RefreshCw, ShieldAlert, ShieldCheck, Star, Wifi, X } from "lucide-react";
import {
  verifyEmployeeCheckIn,
  type AttendanceVerifyResult,
  type EmployeeAttendanceLocation,
} from "@/api/attendance";
import AttendanceSelfieStep from "./AttendanceSelfieStep";

type CheckInLocation = {
  location_id: string;
  latitude: number | null;
  longitude: number | null;
  late_reason?: string;
};

type Props = {
  locations: EmployeeAttendanceLocation[];
  preferredWorkLocation: string | null;
  note: string;
  submitting: boolean;
  onClose: () => void;
  onSetDefaultLocation?: (locationId: string) => Promise<void>;
  onConfirm: (payload: CheckInLocation & { selfie: Blob }) => Promise<void>;
};

const GPS_SEARCH_TIMEOUT_MS = 12000;
const GPS_SETTLE_MS = 1500;

type GpsReading = { lat: number; lng: number; accuracy: number };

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
  onSetDefaultLocation,
  onConfirm,
}: Props) {
  const punchLocations = locations.filter((l) => l.location_type !== "client");
  const defaultPlaceId = (() => {
    const flaggedDefault = punchLocations.find((l) => l.is_default);
    if (flaggedDefault) return flaggedDefault.id;
    const work = preferredWorkLocation?.trim().toLowerCase();
    if (work) {
      const matched = punchLocations.find(
        (l) =>
          l.name.trim().toLowerCase() === work ||
          l.name.trim().toLowerCase().startsWith(work),
      );
      if (matched) return matched.id;
    }
    return punchLocations[0]?.id ?? "";
  })();

  const [selectedPlace, setSelectedPlace] = useState<string>(defaultPlaceId);
  const [savingDefaultId, setSavingDefaultId] = useState<string | null>(null);
  const [coords, setCoords] = useState<GpsReading | null>(null);
  const [gpsAttempt, setGpsAttempt] = useState(0);
  const [gpsStatus, setGpsStatus] = useState<"fetching" | "ready" | "error">("fetching");
  const [gpsMessage, setGpsMessage] = useState("Reading your GPS location…");
  const [verifying, setVerifying] = useState(false);
  const [verdict, setVerdict] = useState<AttendanceVerifyResult | null>(null);
  const [error, setError] = useState("");
  const [lateReason, setLateReason] = useState("");
  const [selfieLocation, setSelfieLocation] = useState<CheckInLocation | null>(null);

  const selectedLocation = punchLocations.find((location) => location.id === selectedPlace);
  const targetAccuracy = Math.max(1, Math.min(50, (selectedLocation?.radius_meters ?? 100) / 2));

  const captureGps = () => {
    setCoords(null);
    setVerdict(null);
    setGpsStatus("fetching");
    setGpsMessage("Reading your GPS location…");
    setGpsAttempt((attempt) => attempt + 1);
  };

  useEffect(() => {
    if (!selectedPlace || !navigator.geolocation) {
      if (selectedPlace) {
        const unavailable = window.setTimeout(() => {
          setGpsStatus("error");
          setGpsMessage("Browser geolocation is unavailable.");
        }, 0);
        return () => window.clearTimeout(unavailable);
      }
      return;
    }

    const geolocation = navigator.geolocation;
    let best: GpsReading | null = null;
    let watchId: number | undefined;
    let settleTimer: number | undefined;
    let finished = false;

    function stop() {
      if (watchId !== undefined) geolocation.clearWatch(watchId);
      window.clearTimeout(deadline);
      window.clearTimeout(settleTimer);
    }

    function finish(error = "GPS location is unavailable.") {
      if (finished) return;
      finished = true;
      stop();
      if (best) {
        setCoords(best);
        setGpsStatus("ready");
        setGpsMessage(`GPS captured: ${best.lat.toFixed(4)}, ${best.lng.toFixed(4)} · accuracy ±${Math.ceil(best.accuracy)} m`);
      } else {
        setCoords(null);
        setGpsStatus("error");
        setGpsMessage(error);
      }
    }

    const deadline = window.setTimeout(() => finish(), GPS_SEARCH_TIMEOUT_MS);
    watchId = geolocation.watchPosition(
      ({ coords: { latitude, longitude, accuracy } }) => {
        if (finished || !Number.isFinite(accuracy) || accuracy < 0) return;
        if (!best || accuracy <= best.accuracy) best = { lat: latitude, lng: longitude, accuracy };
        if (best.accuracy <= targetAccuracy) {
          settleTimer ??= window.setTimeout(() => finish(), GPS_SETTLE_MS);
        } else {
          setGpsMessage(`Improving GPS accuracy · currently ±${Math.ceil(best.accuracy)} m…`);
        }
      },
      (error) => {
        if (error.code === 1) finish("GPS permission is blocked.");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: GPS_SEARCH_TIMEOUT_MS },
    );

    return () => {
      finished = true;
      stop();
    };
  }, [gpsAttempt, selectedPlace, targetAccuracy]);

  useEffect(() => {
    if (!selectedPlace || gpsStatus === "fetching" || selfieLocation) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setVerifying(true);
        return verifyEmployeeCheckIn({
          location_id: selectedPlace,
          latitude: coords?.lat ?? null,
          longitude: coords?.lng ?? null,
        });
      })
      .then((res) => {
        if (active) {
          setVerdict(res);
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setVerdict(null);
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to verify office location and IP.",
          );
        }
      })
      .finally(() => {
        if (active) setVerifying(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPlace, coords, gpsStatus, selfieLocation]);

  const canCheckIn =
    Boolean(selectedPlace) &&
    gpsStatus !== "fetching" &&
    !verifying &&
    Boolean(verdict?.is_valid) &&
    !verdict?.checkin_blocked_reason &&
    (!verdict?.late_reason_required || Boolean(lateReason.trim()));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canCheckIn || selfieLocation) return;
    setError("");
    setSelfieLocation({
      location_id: selectedPlace,
      latitude: coords?.lat ?? null,
      longitude: coords?.lng ?? null,
      late_reason: verdict?.late_reason_required ? lateReason.trim() : undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="employee-checkin-title"
      onMouseDown={(event) => {
        if (!submitting && event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2
            id="employee-checkin-title"
            className="text-lg font-semibold text-gray-800 dark:text-white/90"
          >
            {selfieLocation ? "Verify your selfie" : "Check in"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        {selfieLocation && (
          <AttendanceSelfieStep
            submitting={submitting}
            onBack={() => setSelfieLocation(null)}
            onConfirm={(selfie) => onConfirm({ ...selfieLocation, selfie })}
          />
        )}
        <form onSubmit={handleSubmit} className={selfieLocation ? "hidden" : "space-y-4"}>
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
            >
              {error}
            </p>
          )}

          {verdict?.morning_checkin_window && (
            <dl className="grid gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs dark:border-gray-800 sm:grid-cols-2">
              <div>
                <dt className="text-gray-500 dark:text-gray-400">Morning check-in</dt>
                <dd className="font-semibold text-gray-800 dark:text-gray-100">{verdict.morning_checkin_window}</dd>
              </div>
              <div>
                <dt className="text-gray-500 dark:text-gray-400">Afternoon check-in</dt>
                <dd className="font-semibold text-gray-800 dark:text-gray-100">{verdict.afternoon_checkin_window}</dd>
              </div>
            </dl>
          )}
          {verdict?.checkin_blocked_reason && (
            <p role="alert" className="rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
              {verdict.checkin_blocked_reason}
            </p>
          )}

          {punchLocations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
              No registered office or site locations configured. Ask your Super Admin to add a check-in location.
            </div>
          ) : (
            <div className="space-y-2">
              {punchLocations.map((loc) => {
                const selected = selectedPlace === loc.id;
                return (
                  <div
                    key={loc.id}
                    className={`flex w-full items-start gap-2 rounded-xl border p-3 transition ${
                      selected
                        ? "border-brand-500 bg-brand-50/70 dark:border-brand-400 dark:bg-brand-500/10"
                        : "border-gray-200 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-white/[0.02]"
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setSelectedPlace(loc.id);
                        captureGps();
                        setError("");
                      }}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <MapPin
                        size={17}
                        className={`mt-0.5 shrink-0 ${
                          selected ? "text-brand-500" : "text-gray-400"
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-gray-800 dark:text-white/90">
                          <span>{loc.name}</span>
                          {loc.is_default && (
                            <span className="rounded-full bg-warning-50 px-2 py-0.5 text-[10px] font-semibold text-warning-700 dark:bg-warning-500/15 dark:text-warning-300">
                              My default
                            </span>
                          )}
                        </span>
                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                          {LOCATION_LABELS[loc.location_type] ?? "Location"}
                          {loc.shift_start_display && loc.shift_end_display
                            ? ` · ${loc.shift_start_display} – ${loc.shift_end_display}`
                            : ""}
                          {" · "}
                          {loc.radius_meters} m area ·{" "}
                          {MODE_LABELS[loc.verification_mode] ?? loc.verification_mode}
                        </span>
                      </span>
                    </button>
                    {onSetDefaultLocation && (
                      <button
                        type="button"
                        disabled={loc.is_default || savingDefaultId === loc.id}
                        title={
                          loc.is_default
                            ? `${loc.name} is your default location`
                            : `Set ${loc.name} as my default location`
                        }
                        aria-label={
                          loc.is_default
                            ? `${loc.name} is your default location`
                            : `Set ${loc.name} as my default location`
                        }
                        onClick={async () => {
                          setSavingDefaultId(loc.id);
                          try {
                            await onSetDefaultLocation(loc.id);
                          } finally {
                            setSavingDefaultId(null);
                          }
                        }}
                        className={`grid size-8 shrink-0 place-items-center rounded-lg border transition ${
                          loc.is_default
                            ? "border-warning-200 bg-warning-50 text-warning-600 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-300"
                            : "border-gray-200 text-gray-400 hover:bg-white hover:text-warning-600 dark:border-gray-700 dark:hover:bg-white/10"
                        } disabled:cursor-default`}
                      >
                        <Star
                          size={14}
                          className={loc.is_default ? "fill-current" : ""}
                        />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2.5 rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 text-xs dark:border-gray-800 dark:bg-white/[0.02]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-gray-700 dark:text-gray-200">
                Location &amp; IP verification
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
            {selectedLocation?.verification_mode !== "gps" && (
              <div className="flex items-center justify-between gap-2 text-gray-600 dark:text-gray-300">
                <span className="flex items-center gap-2">
                  <Wifi size={14} className="shrink-0 text-brand-500" />
                  Detected network IP (auto)
                </span>
                <span className="font-mono font-semibold text-gray-800 dark:text-white/90">
                  {verifying ? "Checking…" : verdict?.detected_ip || "Unavailable"}
                </span>
              </div>
            )}

            {verdict && (
              <div
                className={`mt-1 rounded-lg border p-2.5 ${
                  verdict.is_valid
                    ? "border-success-200 bg-success-50/80 text-success-800 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-200"
                    : "border-error-200 bg-error-50/80 text-error-800 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-200"
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {verdict.is_valid ? (
                    <ShieldCheck size={14} className="shrink-0" />
                  ) : (
                    <ShieldAlert size={14} className="shrink-0" />
                  )}
                  <span className="font-semibold">
                    {verdict.is_valid
                      ? "Location verified."
                      : "Check-in blocked: location/IP requirement not met."}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded-full bg-white/75 px-2 py-0.5 font-medium dark:bg-black/25">
                    GPS:{" "}
                    {verdict.distance_meters != null
                      ? `${verdict.distance_meters} m (limit ${verdict.radius_meters} m)`
                      : "Unavailable"}
                  </span>
                  {verdict.verification_mode !== "gps" && (
                    <span className="rounded-full bg-white/75 px-2 py-0.5 font-medium dark:bg-black/25">
                      IP:{" "}
                      {verdict.ip_matched === null
                        ? "Not detected"
                        : verdict.ip_matched
                          ? "Matched"
                          : "Not matched"}
                    </span>
                  )}
                </div>
                {!verdict.is_valid && coords && coords.accuracy > verdict.radius_meters && verdict.verification_mode !== "ip" && (
                  <p className="mt-2">
                    GPS uncertainty exceeds the allowed radius. Refresh GPS or try checking in from a GPS-enabled phone.
                  </p>
                )}
              </div>
            )}

            {note.trim() && (
              <div className="text-gray-500 dark:text-gray-400">
                Note: <span className="text-gray-700 dark:text-gray-200">{note.trim()}</span>
              </div>
            )}
          </div>

          {verdict?.late_reason_required && !verdict.checkin_blocked_reason && (
            <div>
              <label htmlFor="late-check-in-reason" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
                Reason for late check-in
              </label>
              <textarea
                id="late-check-in-reason"
                value={lateReason}
                onChange={(event) => setLateReason(event.target.value)}
                rows={2}
                maxLength={500}
                required
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              />
              <p className="text-xs text-gray-500 dark:text-gray-400">Late check-ins are sent to Admin for approval.</p>
            </div>
          )}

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
              disabled={submitting || Boolean(selfieLocation) || !canCheckIn}
              className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verifying ? "Verifying…" : "Continue to selfie"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
