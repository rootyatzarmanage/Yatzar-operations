import { useState } from "react";
import type { AttendanceMailTemplates } from "@/api/controlPanel";
import SummernoteEditor from "@/components/activities/SummernoteEditor";

const labels: Record<string, string> = {
  duty: "On Duty", leave: "Leave", reg: "Regularization", flag: "Flagged punch",
};
const actions: Record<string, string> = {
  submitted: "request to approvers", approved: "approved email", rejected: "rejected email",
};
const fields = ["employee_name", "employee_code", "request_type", "event", "date", "slot",
  "details", "reason", "review_note", "attendance_url"];

export default function AttendanceMailEditor({ templates, onChange }: {
  templates: AttendanceMailTemplates;
  onChange: (templates: AttendanceMailTemplates) => void;
}) {
  const [selected, setSelected] = useState("duty_submitted");
  const current = templates[selected];
  if (!current) return null;
  const placeholders = selected === "summary"
    ? [...fields, "sent_count", "failed_count", "failed_recipients"] : fields;

  return (
    <section className="space-y-4 rounded-xl border border-gray-200 p-5 dark:border-gray-800">
      <h3 className="text-base font-semibold">Attendance emails</h3>
      <label className="block space-y-2 text-sm font-medium">
        <span>Email type</span>
        <select value={selected} onChange={(event) => setSelected(event.target.value)}
          className="h-11 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm dark:border-gray-800 sm:w-auto">
          {Object.keys(templates).map((key) => {
            const [kind, action] = key.split("_");
            return <option key={key} value={key}>{key === "summary" ? "Delivery summary" : `${labels[kind]} · ${kind === "flag" && action === "submitted" ? "admin alert" : actions[action]}`}</option>;
          })}
        </select>
      </label>
      <label className="block space-y-2 text-sm font-medium">
        <span>Email subject</span>
        <input value={current.subject} maxLength={500}
          onChange={(event) => onChange({ ...templates, [selected]: { ...current, subject: event.target.value } })}
          className="h-11 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm dark:border-gray-800" />
      </label>
      <div>
        <p className="mb-2 text-sm font-medium">Email body</p>
        <SummernoteEditor key={selected} value={current.template}
          onChange={(template) => onChange({ ...templates, [selected]: { ...current, template } })} />
      </div>
      <p className="text-xs text-gray-500">Placeholders: {placeholders.map((field) => `{${field}}`).join(", ")}.</p>
    </section>
  );
}
