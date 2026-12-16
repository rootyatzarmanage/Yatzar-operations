import { useEffect, useState } from "react";
import { Building2, Clock, MapPin } from "lucide-react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import AttendanceSummaryPanel from "@/components/attendance/AttendanceSummaryPanel";
import EmployeeLeaveBalance from "@/components/attendance/EmployeeLeaveBalance";
import {
  getEmployeeAttendanceSettings,
  type EmployeeAttendanceLocation,
  type EmployeeAttendanceSettings,
  type OfficeShiftPolicy,
} from "@/api/attendance";

type AttendanceTab = "summary" | "shift" | "leave";

const TABS: ReadonlyArray<{ id: AttendanceTab; label: string }> = [
  { id: "summary", label: "Attendance Summary" },
  { id: "shift", label: "Shift & locations" },
  { id: "leave", label: "My leave balance" },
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
    <section className="rounded-2xl border border-gray-200 p-5 dark:border-gray-800">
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
}: {
  locations: EmployeeAttendanceLocation[];
}) {
  return (
    <section className="rounded-2xl border border-gray-200 p-5 dark:border-gray-800">
      <div className="flex items-start gap-2">
        <MapPin size={18} className="mt-0.5 shrink-0 text-brand-500" />
        <div>
          <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">
            Places where a punch is valid
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Set by your Super Admin. Check in from one of these places, or the
            punch goes for approval.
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
                className="py-3.5 first:pt-0 last:pb-0"
              >
                <h4 className="font-semibold text-gray-800 dark:text-white/90">
                  {location.name}
                </h4>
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
  const [activeTab, setActiveTab] = useState<AttendanceTab>("summary");
  const [settings, setSettings] =
    useState<EmployeeAttendanceSettings | null>(null);
  const [selectedOfficeId, setSelectedOfficeId] = useState("");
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
        setSelectedOfficeId(
          preferredOffice?.location_id ?? data.offices[0]?.location_id ?? "",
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
          className="flex overflow-x-auto border-b border-gray-200 px-5 dark:border-gray-800"
          role="tablist"
          aria-label="Attendance sections"
        >
          {TABS.map((tab) => (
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
          className="p-5"
        >
          {activeTab === "summary" && (
            <AttendanceSummaryPanel
              mode="employee"
              locations={settings?.locations ?? []}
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
                  <PunchLocationsCard locations={settings.locations} />
                </div>
              )}
            </>
          )}
          {activeTab === "leave" && <EmployeeLeaveBalance />}
        </div>
      </section>
    </>
  );
}
