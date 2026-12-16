import { useState } from "react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import LeaveAndHolidayPolicyTab from "@/components/attendance/LeaveAndHolidayPolicyTab";
import ShiftAndLocationsTab from "@/components/attendance/ShiftAndLocationsTab";

type AttendanceTab = "summary" | "shift" | "leave" | "approvals";

const TABS: ReadonlyArray<{ id: AttendanceTab; label: string }> = [
  { id: "summary", label: "Attendance Summary" },
  { id: "shift", label: "Shift & locations" },
  { id: "leave", label: "Leave & holiday policy" },
  { id: "approvals", label: "Approvals" },
];

export default function Attendance() {
  const [activeTab, setActiveTab] = useState<AttendanceTab>("shift");

  return (
    <>
      <PageMeta
        title="Attendance | Yatzar Operations"
        description="Manage attendance shift timings and office check-in locations"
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
              id={`attendance-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`attendance-pane-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className="app-tab"
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div
          id={`attendance-pane-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`attendance-tab-${activeTab}`}
          className="p-5"
        >
          {activeTab === "shift" ? (
            <ShiftAndLocationsTab />
          ) : activeTab === "leave" ? (
            <LeaveAndHolidayPolicyTab />
          ) : null}
        </div>
      </section>
    </>
  );
}
