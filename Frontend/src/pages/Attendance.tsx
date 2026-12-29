import { usePageView } from "@/hooks/usePageQuery";
import { useEffect, useState } from "react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import AttendanceSmtpTab from "@/components/attendance/AttendanceSmtpTab";
import ApprovalsTab from "@/components/attendance/ApprovalsTab";
import AttendanceSummaryPanel from "@/components/attendance/AttendanceSummaryPanel";
import LeaveDocumentsTab from "@/components/attendance/LeaveDocumentsTab";
import LeaveAndHolidayPolicyTab from "@/components/attendance/LeaveAndHolidayPolicyTab";
import ShiftAndLocationsTab from "@/components/attendance/ShiftAndLocationsTab";
import { listAttendanceApprovals } from "@/api/attendance";

type AttendanceTab = "summary" | "shift" | "leave" | "approvals" | "documents" | "smtp";

const TABS: ReadonlyArray<{ id: AttendanceTab; label: string }> = [
  { id: "summary", label: "Attendance Summary" },
  { id: "shift", label: "Shift & locations" },
  { id: "leave", label: "Leave & holiday policy" },
  { id: "approvals", label: "Approvals" },
  { id: "documents", label: "Documents" },
  { id: "smtp", label: "SMTP" },
];

export default function Attendance() {
  const [activeTab, setActiveTab] = usePageView<AttendanceTab>("tab", TABS.map(({ id }) => id), "summary");
  const [pendingCount, setPendingCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    listAttendanceApprovals({ status: "pending", per_page: 1 })
      .then((res) => {
        if (active) setPendingCount(res.pending_count);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <PageMeta
        title="Attendance | Yatzar Operations"
        description="Manage employee attendance summary, shift timings, locations, leave policy, and approvals"
      />
      <PageBreadcrumb pageTitle="Attendance" />
      <section className="w-full rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
        <div
          className="flex overflow-x-auto border-b border-gray-200 px-3 dark:border-gray-800 sm:px-5"
          role="tablist"
          aria-label="Attendance sections"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              id={`attendance-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`attendance-pane-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className="app-tab"
            >
              <span>{tab.label}</span>
              {tab.id === "approvals" && (
                <span className="app-tab-count">{pendingCount}</span>
              )}
            </button>
          ))}
        </div>

        <div
          id={`attendance-pane-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`attendance-tab-${activeTab}`}
          className="p-3 sm:p-5"
        >
          {activeTab === "summary" ? (
            <AttendanceSummaryPanel
              mode="admin"
              onPendingCountChange={setPendingCount}
            />
          ) : activeTab === "shift" ? (
            <ShiftAndLocationsTab />
          ) : activeTab === "leave" ? (
            <LeaveAndHolidayPolicyTab />
          ) : activeTab === "documents" ? (
            <LeaveDocumentsTab admin />
          ) : activeTab === "smtp" ? (
            <AttendanceSmtpTab />
          ) : (
            <ApprovalsTab onPendingCountChange={setPendingCount} />
          )}
        </div>
      </section>
    </>
  );
}
