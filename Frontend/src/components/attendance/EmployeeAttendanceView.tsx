import { usePageView } from "@/hooks/usePageQuery";
import { useEffect, useState } from "react";
import { Building2, Clock, MapPin, Star } from "lucide-react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import ApprovalsTab from "./ApprovalsTab";
import LeaveDocumentsTab from "./LeaveDocumentsTab";
import { hasPermission, useAuth } from "@/context/AuthContext";
import AttendanceSummaryPanel from "@/components/attendance/AttendanceSummaryPanel";
import EmployeeLeaveBalance from "@/components/attendance/EmployeeLeaveBalance";
import {
  getEmployeeAttendanceSettings,
  setEmployeeDefaultLocation,
  type EmployeeAttendanceLocation,
  type EmployeeAttendanceSettings,
  type OfficeShiftPolicy,
} from "@/api/attendance";

type AttendanceTab = "summary" | "shift" | "leave" | "documents" | "approvals";

const TABS: ReadonlyArray<{ id: AttendanceTab; label: string }> = [
  { id: "summary", label: "Attendance Summary" },
  { id: "shift", label: "Shift & locations" },
  { id: "leave", label: "My leave balance" },
  { id: "documents", label: "Leave Documents" },
  { id: "approvals", label: "Approvals" },
];

const VERIFICATION_LABELS: Record<string, string> = {
  both: "GPS and IP must match",
  either: "GPS or IP matches",
  gps: "GPS only",
  ip: "IP only",
};

const LOCATION_LABELS: Record<string, string> = {
  office: "Office",
  site: "Project site",
  client: "Client visit",
};

function PolicyRow({
  label,
  value,
  meta,
}: {
  label: string;
  value: string;
  meta?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-gray-100 py-3 last:border-b-0 dark:border-gray-800">
      <span className="text-sm text-gray-500 dark:text-gray-400">{label}</span>
      <div className="text-right">
        <div className="text-sm font-semibold text-gray-800 dark:text-white/90">
          {value}
        </div>
        {meta && (
          <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {meta}
          </div>
        )}
      </div>
    </div>
  );
}

function GeneralShiftCard({
  policy,
  offices,
  selectedOfficeId,
  onOfficeChange,
}: {
  policy: OfficeShiftPolicy | null;
  offices: OfficeShiftPolicy[];
  selectedOfficeId: string;
  onOfficeChange: (officeId: string) => void;
}) {
  const rows = policy
    ? [
        {
          label: "Working hours",
          value: `${policy.start_display} – ${policy.end_display}`,
          meta: `Total: ${policy.total_working_display}`,
        },
        {
          label: "Morning slot",
          value: policy.morning_display,
          meta: `Total: ${policy.morning_total_display}`,
        },
        {
          label: "Afternoon slot",
          value: policy.afternoon_display,
          meta: `Total: ${policy.afternoon_total_display}`,
        },
        {
          label: "Half day from",
          value: policy.half_day_display,
          meta: `${policy.half_day_percentage}% of full day`,
        },
        {
          label: "Full day from",
          value: policy.full_day_display,
          meta:
            policy.break_allowance_minutes > 0
              ? `Break/gap: ${policy.break_allowance_display}`
              : "Matches slot total",
        },
        {
          label: "Late check-in grace",
          value: `${policy.late_grace_minutes} minutes`,
          meta: `Late after ${policy.late_after_display}`,
        },
        {
          label: "Auto-absent cut-off",
          value: policy.auto_absent_display,
          meta: policy.cutoff_after_end_display,
        },
      ]
    : [];

  return (
    <section className="rounded-2xl border border-gray-200 p-4 dark:border-gray-800 sm:p-5">
      <div className="flex items-start gap-2">
        <Clock size={18} className="mt-0.5 shrink-0 text-brand-500" />
        <div>
          <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">
            General shift
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Office-wise shift policy. Set by your Super Admin.
          </p>
        </div>
      </div>
      {offices.length > 0 && (
        <div className="relative mt-4 w-full sm:max-w-xs">
          <Building2
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <select
            aria-label="Choose office shift"
            value={selectedOfficeId}
            onChange={(event) => onOfficeChange(event.target.value)}
            className="h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent pl-9 pr-3 text-sm font-medium text-gray-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
          >
            {offices.map((office) => (
              <option key={office.location_id} value={office.location_id}>
                {office.office_name}
              </option>
            ))}
          </select>
        </div>
      )}
      {policy ? (
        <div className="mt-4 divide-y divide-gray-100 dark:divide-gray-800">
          {rows.map((row) => (
            <PolicyRow key={row.label} {...row} />
          ))}
        </div>
      ) : (
        <p className="mt-4 rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
          No general shift is configured yet.
        </p>
      )}
    </section>
  );
}

function formatMarkedLocation(location: EmployeeAttendanceLocation) {
  if (location.location_type === "client") return "Marked per visit";
  if (location.latitude == null || location.longitude == null) {
    return "Area not marked yet";
  }
  return `Marked at ${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`;
}

function PunchLocationsCard({
  locations,
  savingDefaultId,
  onSetDefault,
}: {
  locations: EmployeeAttendanceLocation[];
  savingDefaultId: string | null;
  onSetDefault: (locationId: string) => void;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 p-4 dark:border-gray-800 sm:p-5">
      <div className="flex items-start gap-2">
        <MapPin size={18} className="mt-0.5 shrink-0 text-brand-500" />
        <div>
          <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">
            Places where a punch is valid
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Click the star icon on an office or site to set it as your default check-in location.
          </p>
        </div>
      </div>
      {locations.length ? (
        <div className="mt-4 divide-y divide-gray-100 dark:divide-gray-800">
          {locations.map((location) => {
            const rule =
              location.location_type === "client"
                ? "No geo-fence · On Duty request first"
                : `${LOCATION_LABELS[location.location_type] ?? "Location"} · ${location.radius_meters} m area · ${VERIFICATION_LABELS[location.verification_mode] ?? location.verification_mode}`;
            const ipSummary =
              location.allowed_ip_count === 0
                ? "no office IP"
                : `${location.allowed_ip_count} office IP${location.allowed_ip_count === 1 ? "" : "s"}`;

            return (
              <article
                key={location.id}
                className="flex items-start justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-semibold text-gray-800 dark:text-white/90">
                      {location.name}
                    </h4>
                    {location.is_default && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-warning-50 px-2 py-0.5 text-[11px] font-semibold text-warning-700 dark:bg-warning-500/15 dark:text-warning-300">
                        <Star size={11} className="fill-current" />
                        My default
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                    {rule}
                  </p>
                  <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                    {formatMarkedLocation(location)}
                    {location.location_type !== "client" &&
                      location.latitude != null &&
                      location.longitude != null &&
                      ` · ${ipSummary}`}
                  </p>
                </div>
                {location.location_type !== "client" && (
                  <button
                    type="button"
                    disabled={location.is_default || savingDefaultId === location.id}
                    onClick={() => onSetDefault(location.id)}
                    title={
                      location.is_default
                        ? `${location.name} is your default location`
                        : `Set ${location.name} as your default location`
                    }
                    aria-label={
                      location.is_default
                        ? `${location.name} is your default location`
                        : `Set ${location.name} as your default location`
                    }
                    className={`grid size-8 shrink-0 place-items-center rounded-lg border transition ${
                      location.is_default
                        ? "border-warning-200 bg-warning-50 text-warning-600 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-300"
                        : "border-gray-200 text-gray-400 hover:bg-gray-50 hover:text-warning-600 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/5"
                    } disabled:cursor-default`}
                  >
                    <Star
                      size={15}
                      className={location.is_default ? "fill-current" : ""}
                    />
                  </button>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
          No punch locations are configured yet.
        </p>
      )}
    </section>
  );
}

export default function EmployeeAttendanceView() {
  const { user } = useAuth();
  const canReview = hasPermission(user, "Attendance", "update");
  const tabs = TABS.filter((tab) => tab.id !== "approvals" || canReview);
  const [activeTab, setActiveTab] = usePageView<AttendanceTab>("tab", tabs.map(({ id }) => id), "summary");
  const [settings, setSettings] =
    useState<EmployeeAttendanceSettings | null>(null);
  const [selectedOfficeId, setSelectedOfficeId] = useState("");
  const [savingDefaultId, setSavingDefaultId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getEmployeeAttendanceSettings()
      .then((data) => {
        if (!active) return;
        setSettings(data);
        const workLocation = data.employee_work_location?.trim().toLowerCase();
        const preferredOffice = data.offices.find((office) => {
          const officeName = office.office_name.trim().toLowerCase();
          return (
            workLocation &&
            (officeName === workLocation || officeName.startsWith(workLocation))
          );
        });
        const defaultOffice = data.offices.find((o) => o.is_default);
        setSelectedOfficeId(
          defaultOffice?.location_id ??
            preferredOffice?.location_id ??
            data.offices[0]?.location_id ??
            "",
        );
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load attendance settings.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSetMyDefault = async (locationId: string) => {
    setSavingDefaultId(locationId);
    setError("");
    try {
      const updated = await setEmployeeDefaultLocation(locationId);
      setSettings(updated);
      if (updated.offices.some((o) => o.location_id === locationId)) {
        setSelectedOfficeId(locationId);
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to save your default location.",
      );
    } finally {
      setSavingDefaultId(null);
    }
  };

  const activePolicy =
    settings?.offices.find(
      (office) => office.location_id === selectedOfficeId,
    ) ?? null;

  return (
    <>
      <PageMeta
        title="Attendance | Yatzar Operations"
        description="View your shift, valid punch locations, and leave policies."
      />
      <PageBreadcrumb pageTitle="Attendance" />
      <section className="w-full rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
        <div
          className="flex overflow-x-auto border-b border-gray-200 px-3 dark:border-gray-800 sm:px-5"
          role="tablist"
          aria-label="Attendance sections"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`employee-attendance-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`employee-attendance-pane-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className="app-tab whitespace-nowrap"
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div
          id={`employee-attendance-pane-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`employee-attendance-tab-${activeTab}`}
          className="p-3 sm:p-5"
        >
          {activeTab === "summary" && (
            <AttendanceSummaryPanel
              mode="employee"
              canCreateRequest={hasPermission(user, "Attendance", "create")}
              locations={settings?.locations ?? []}
              onSettingsUpdated={setSettings}
            />
          )}
          {activeTab === "shift" && (
            <>
              {loading && (
                <p className="py-6 text-sm text-gray-500 dark:text-gray-400">
                  Loading your shift and punch locations…
                </p>
              )}
              {error && (
                <p
                  role="alert"
                  className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
                >
                  {error}
                </p>
              )}
              {!loading && !error && settings && (
                <div className="grid gap-6 xl:grid-cols-2">
                  <GeneralShiftCard
                    policy={activePolicy}
                    offices={settings.offices}
                    selectedOfficeId={selectedOfficeId}
                    onOfficeChange={setSelectedOfficeId}
                  />
                  <PunchLocationsCard
                    locations={settings.locations}
                    savingDefaultId={savingDefaultId}
                    onSetDefault={(locId) => void handleSetMyDefault(locId)}
                  />
                </div>
              )}
            </>
          )}
          {activeTab === "leave" && <EmployeeLeaveBalance />}
          {activeTab === "documents" && <LeaveDocumentsTab />}
          {activeTab === "approvals" && canReview && <ApprovalsTab />}
        </div>
      </section>
    </>
  );
}
