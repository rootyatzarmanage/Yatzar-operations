import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Clock, Edit3, MapPin, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import {
  createAttendanceLocation,
  deleteAttendanceLocation,
  getShiftAndLocations,
  updateAttendanceLocation,
  updateOfficeShiftPolicy,
  type AttendanceLocation,
  type AttendanceLocationPayload,
  type OfficeShiftPolicy,
  type OfficeShiftPolicyUpdatePayload,
} from "@/api/attendance";
import EditShiftModal from "@/components/attendance/EditShiftModal";
import LocationModal from "@/components/attendance/LocationModal";
import VerifyLocationModal from "@/components/attendance/VerifyLocationModal";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";

const TYPE_LABELS = {
  office: "Office",
  site: "Project site",
  client: "Client visit",
} as const;

const MODE_LABELS = {
  both: "GPS and IP must match",
  either: "GPS or IP matches",
  gps: "GPS only",
  ip: "IP only",
} as const;

const selectClass =
  "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent pl-9 pr-3 text-sm font-medium text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

export default function ShiftAndLocationsTab() {
  const [offices, setOffices] = useState<OfficeShiftPolicy[]>([]);
  const [locations, setLocations] = useState<AttendanceLocation[]>([]);
  const [selectedOfficeId, setSelectedOfficeId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [savingShift, setSavingShift] = useState(false);
  const [savingLoc, setSavingLoc] = useState(false);
  const [deletingLoc, setDeletingLoc] = useState(false);
  const [editingShift, setEditingShift] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editingLocation, setEditingLocation] = useState<AttendanceLocation | null | undefined>(
    undefined,
  );
  const [removingLocation, setRemovingLocation] = useState<AttendanceLocation | null>(null);
  const [verifyingLocation, setVerifyingLocation] = useState<AttendanceLocation | null>(null);

  useAutoDismissMessage(success, setSuccess);

  const loadData = useCallback(async (preferredOfficeId?: string) => {
    try {
      const data = await getShiftAndLocations();
      setOffices(data.offices);
      setLocations(data.locations);
      setSelectedOfficeId((current) => {
        const candidate = preferredOfficeId ?? current;
        if (candidate && data.offices.some((o) => o.location_id === candidate)) {
          return candidate;
        }
        return data.offices[0]?.location_id ?? "";
      });
      setError("");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load shift and location settings.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getShiftAndLocations()
      .then((data) => {
        if (!active) return;
        setOffices(data.offices);
        setLocations(data.locations);
        setSelectedOfficeId(data.offices[0]?.location_id ?? "");
        setError("");
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(
          reason instanceof Error
            ? reason.message
            : "Unable to load shift and location settings.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activePolicy = useMemo(
    () => offices.find((o) => o.location_id === selectedOfficeId) ?? null,
    [offices, selectedOfficeId],
  );

  const handleSaveShift = async (payload: OfficeShiftPolicyUpdatePayload) => {
    if (!activePolicy) return;
    setSavingShift(true);
    setError("");
    setSuccess("");
    try {
      const updated = await updateOfficeShiftPolicy(activePolicy.location_id, payload);
      setOffices((prev) =>
        prev.map((item) =>
          item.location_id === updated.location_id ? updated : item,
        ),
      );
      setEditingShift(false);
      setSuccess(`General shift updated for ${updated.office_name}.`);
    } finally {
      setSavingShift(false);
    }
  };

  const handleSaveLocation = async (
    payload: AttendanceLocationPayload,
    id?: string,
  ) => {
    setSavingLoc(true);
    setError("");
    setSuccess("");
    try {
      const saved = id
        ? await updateAttendanceLocation(id, payload)
        : await createAttendanceLocation(payload);
      setEditingLocation(undefined);
      await loadData(saved.location_type === "office" ? saved.id : undefined);
      setSuccess(
        id ? `Location updated: ${saved.name}` : `Location added: ${saved.name}`,
      );
    } finally {
      setSavingLoc(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!removingLocation) return;
    setDeletingLoc(true);
    setError("");
    setSuccess("");
    try {
      await deleteAttendanceLocation(removingLocation.id);
      const removedName = removingLocation.name;
      setRemovingLocation(null);
      await loadData();
      setSuccess(`Location removed: ${removedName}`);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to remove location.",
      );
    } finally {
      setDeletingLoc(false);
    }
  };

  if (loading) {
    return (
      <p className="py-6 text-sm text-gray-500 dark:text-gray-400">
        Loading shift and location policies…
      </p>
    );
  }

  const shiftRows = activePolicy
    ? [
        {
          label: "Working hours",
          value: `${activePolicy.start_display} – ${activePolicy.end_display}`,
          meta: `Total: ${activePolicy.total_working_display}`,
          auto: false,
        },
        {
          label: "Morning slot",
          value: activePolicy.morning_display,
          meta: `Total: ${activePolicy.morning_total_display}`,
          auto: false,
        },
        {
          label: "Afternoon slot",
          value: activePolicy.afternoon_display,
          meta: `Total: ${activePolicy.afternoon_total_display}`,
          auto: false,
        },
        {
          label: "Half day from",
          value: activePolicy.half_day_display,
          meta: `${activePolicy.half_day_percentage}% of full day`,
          auto: true,
        },
        {
          label: "Full day from",
          value: activePolicy.full_day_display,
          meta:
            activePolicy.break_allowance_minutes > 0
              ? `Break/gap: ${activePolicy.break_allowance_display}`
              : "Matches slot total",
          auto: true,
        },
        {
          label: "Late check-in grace",
          value: `${activePolicy.late_grace_minutes} minutes`,
          meta: `Late after ${activePolicy.late_after_display}`,
          auto: false,
        },
        {
          label: "Auto-absent cut-off",
          value: activePolicy.auto_absent_display,
          meta: activePolicy.cutoff_after_end_display,
          auto: false,
        },
      ]
    : [];

  return (
    <div className="space-y-4">
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
        >
          {error}
        </p>
      )}
      {success && (
        <p
          role="status"
          className="rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-300"
        >
          {success}
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Left card: General shift as reference-style list with Office dropdown + Edit popup icon */}
        <section className="flex flex-col rounded-xl border border-gray-200 p-4 dark:border-gray-800 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">
                <Clock size={18} className="text-brand-500" />
                General shift
              </h3>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Office-wise shift policy. Super Admin can edit every rule.
              </p>
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <div className="relative min-w-0 flex-1 sm:w-52">
                <Building2
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <select
                  id="office-shift-select"
                  aria-label="Select office"
                  value={selectedOfficeId}
                  onChange={(event) => setSelectedOfficeId(event.target.value)}
                  disabled={offices.length === 0}
                  className={selectClass}
                >
                  {offices.length === 0 ? (
                    <option value="">No offices available</option>
                  ) : (
                    offices.map((office) => (
                      <option key={office.location_id} value={office.location_id}>
                        {office.office_name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <button
                type="button"
                disabled={!activePolicy}
                onClick={() => setEditingShift(true)}
                title={
                  activePolicy
                    ? `Edit General shift for ${activePolicy.office_name}`
                    : "Select an office to edit"
                }
                aria-label="Edit General shift"
                className="grid size-10 shrink-0 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-brand-600 disabled:opacity-45 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
              >
                <Edit3 size={16} />
              </button>
            </div>
          </div>

          {!activePolicy ? (
            <div className="mt-2 rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
              No office locations configured yet. Add an <b>Office</b> in “Places where a punch is valid” to configure its General shift timing.
            </div>
          ) : (
            <div className="divide-y divide-gray-100 border-t border-gray-100 dark:divide-gray-800 dark:border-gray-800">
              {shiftRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 py-3 text-sm"
                >
                  <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                    <span>{row.label}</span>
                    {row.auto && (
                      <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:bg-white/10 dark:text-gray-400">
                        Auto
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-gray-800 dark:text-white/90">
                      {row.value}
                    </div>
                    {row.meta && (
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        {row.meta}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right card: Places where a punch is valid */}
        <section className="flex flex-col rounded-xl border border-gray-200 p-4 dark:border-gray-800 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 pb-4 dark:border-gray-800">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">
                <MapPin size={18} className="text-brand-500" />
                Places where a punch is valid
              </h3>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Add, edit, or remove company offices, project sites, and client visits. Punches outside boundaries go for approval.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingLocation(null)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600"
            >
              <Plus size={16} />
              Add location
            </button>
          </div>

          <div className="mt-4 flex-1 divide-y divide-gray-100 dark:divide-gray-800">
            {locations.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
                No locations yet. Add an office or project site so employees can check in.
              </div>
            ) : (
              locations.map((loc) => {
                const ruleText =
                  loc.location_type === "client"
                    ? "No geo-fence · On Duty request first"
                    : `${TYPE_LABELS[loc.location_type]} · ${loc.radius_meters} m area · ${MODE_LABELS[loc.verification_mode]}`;
                const markText =
                  loc.location_type === "client"
                    ? "Marked per visit"
                    : `${
                        loc.latitude != null && loc.longitude != null
                          ? `Marked at ${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`
                          : "Area not marked yet"
                      } · ${
                        loc.allowed_ips.length
                          ? `${loc.allowed_ips.length} office IP${loc.allowed_ips.length > 1 ? "s" : ""}`
                          : "no office IP"
                      }`;

                return (
                  <div
                    key={loc.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-gray-800 dark:text-white/90">
                          {loc.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            loc.location_type === "office"
                              ? "bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
                              : loc.location_type === "site"
                                ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300"
                                : "bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300"
                          }`}
                        >
                          {TYPE_LABELS[loc.location_type]}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">
                        {ruleText}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-500">
                        {markText}
                        {loc.address ? ` · ${loc.address}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {loc.location_type !== "client" && (
                        <button
                          type="button"
                          onClick={() => setVerifyingLocation(loc)}
                          title="Test GPS & IP verification (geopy)"
                          aria-label={`Test geofence for ${loc.name}`}
                          className="grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-brand-600 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                        >
                          <ShieldCheck size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingLocation(loc)}
                        title="Edit location"
                        aria-label={`Edit ${loc.name}`}
                        className="grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-brand-600 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                      >
                        <Edit3 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRemovingLocation(loc)}
                        title="Remove location"
                        aria-label={`Remove ${loc.name}`}
                        className="grid size-8 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-error-50 hover:text-error-600 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-error-500/10"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {editingShift && activePolicy && (
        <EditShiftModal
          policy={activePolicy}
          saving={savingShift}
          onClose={() => setEditingShift(false)}
          onSave={handleSaveShift}
        />
      )}

      {editingLocation !== undefined && (
        <LocationModal
          location={editingLocation}
          saving={savingLoc}
          onClose={() => setEditingLocation(undefined)}
          onSave={handleSaveLocation}
        />
      )}

      {verifyingLocation && (
        <VerifyLocationModal
          location={verifyingLocation}
          onClose={() => setVerifyingLocation(null)}
        />
      )}

      {removingLocation && (
        <div
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-location-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setRemovingLocation(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-800 dark:bg-gray-dark sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2
                id="remove-location-title"
                className="text-lg font-semibold text-gray-800 dark:text-white/90"
              >
                Remove location?
              </h2>
              <button
                type="button"
                onClick={() => setRemovingLocation(null)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              <b>{removingLocation.name}</b> will no longer be a valid place to check in.
              {removingLocation.location_type === "office"
                ? " Its office General shift policy will also be removed."
                : " Past records remain unchanged."}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemovingLocation(null)}
                className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                Keep location
              </button>
              <button
                type="button"
                disabled={deletingLoc}
                onClick={() => void handleConfirmDelete()}
                className="h-10 rounded-lg bg-error-600 px-4 text-sm font-medium text-white hover:bg-error-700 disabled:opacity-60"
              >
                {deletingLoc ? "Removing…" : "Remove location"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
