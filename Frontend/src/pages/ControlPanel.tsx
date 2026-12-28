import { usePageView } from "@/hooks/usePageQuery";
import { useEffect, useState, type FormEvent } from "react";
import { Bell, Mail, Plus, X } from "lucide-react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { getActivityMailSettings, getActivityNotificationRecipients, getEmailNotificationSettings, saveActivityMailSettings, saveActivityNotificationRecipients, saveEmailNotificationSettings, type ActivityMailSettings, type ActivityNotificationRecipients } from "@/api/controlPanel";
import { getAttendanceMailTemplates, saveAttendanceMailTemplates, type AttendanceMailTemplates } from "@/api/controlPanel";
import AttendanceMailEditor from "@/components/attendance/AttendanceMailEditor";
import SummernoteEditor from "@/components/activities/SummernoteEditor";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";

type AddressGroupProps = {
  title: string;
  description: string;
  value: string[];
  onChange: (value: string[]) => void;
};

function AddressGroup({ title, description, value, onChange }: AddressGroupProps) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const address = draft.trim().toLowerCase();
    if (address && !value.includes(address)) onChange([...value, address]);
    setDraft("");
  };
  return (
    <section className="rounded-xl border border-gray-200 p-5 dark:border-gray-800">
      <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">{title}</h3>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{description}</p>
      <form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={(event: FormEvent) => { event.preventDefault(); add(); }}>
        <input type="email" value={draft} onChange={(event) => setDraft(event.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 dark:border-gray-800 dark:text-white/90" placeholder="name@example.com" />
        <button type="submit" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600"><Plus size={16} /> Add</button>
      </form>
      <ul className="mt-4 divide-y divide-gray-100 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
        {value.length === 0 && <li className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">No email addresses added.</li>}
        {value.map((address) => <li key={address} className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-gray-700 dark:text-gray-300"><span>{address}</span><button type="button" onClick={() => onChange(value.filter((item) => item !== address))} className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-error-500 dark:hover:bg-white/5" aria-label={`Remove ${address}`}><X size={16} /></button></li>)}
      </ul>
    </section>
  );
}

export default function ControlPanel() {
  const [toEmails, setToEmails] = useState<string[]>([]);
  const [ccEmails, setCcEmails] = useState<string[]>([]);
  const [activityRecipients, setActivityRecipients] = useState<ActivityNotificationRecipients>({
    calls: { to_emails: [], cc_emails: [] }, meetings: { to_emails: [], cc_emails: [] }, tasks: { to_emails: [], cc_emails: [] },
    inventory: { to_emails: [], cc_emails: [] },
    attendance: { to_emails: [], cc_emails: [] },
    attendance_req: { to_emails: [], cc_emails: [] },
  });
  const [summarySubject, setSummarySubject] = useState("Email delivery summary: {campaign_name}");
  const [summaryTemplate, setSummaryTemplate] = useState(
    "<h2>Email marketing delivery summary</h2><p><strong>Campaign:</strong> {campaign_name}</p><p><strong>Subject:</strong> {campaign_subject}</p><p><strong>Sent on:</strong> {sent_on}</p><p>{successful_count} successful email(s) sent; {failed_count} unsuccessful.</p><p><strong>Successful:</strong> {successful_count}</p><p><strong>Unsuccessful recipients:</strong></p><ul>{failed_recipients}</ul>",
  );
  const [activeSection, setActiveSection] = usePageView("tab", ["recipients", "summary"], "recipients");
  const [activitySettings, setActivitySettings] = useState<ActivityMailSettings | null>(null);
  const [attendanceTemplates, setAttendanceTemplates] = useState<AttendanceMailTemplates | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  useAutoDismissMessage(success, setSuccess);

  useEffect(() => {
    Promise.all([getEmailNotificationSettings(), getActivityMailSettings(), getActivityNotificationRecipients(), getAttendanceMailTemplates()]).then(([settings, activity, recipients, attendance]) => {
      setToEmails(settings.to_emails);
      setCcEmails(settings.cc_emails);
      setSummarySubject(settings.summary_subject);
      setSummaryTemplate(settings.summary_template);
      setActivitySettings(activity);
      setActivityRecipients(recipients);
      setAttendanceTemplates(attendance);
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load settings.")).finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true); setError(""); setSuccess("");
    try {
      if (activeSection === "recipients") {
        const settings = await saveEmailNotificationSettings({ to_emails: toEmails, cc_emails: ccEmails, summary_subject: summarySubject, summary_template: summaryTemplate });
        setToEmails(settings.to_emails); setCcEmails(settings.cc_emails);
        setActivityRecipients(await saveActivityNotificationRecipients(activityRecipients));
      } else {
        const settings = await saveEmailNotificationSettings({ to_emails: toEmails, cc_emails: ccEmails, summary_subject: summarySubject, summary_template: summaryTemplate });
        setSummarySubject(settings.summary_subject); setSummaryTemplate(settings.summary_template);
        if (activitySettings) setActivitySettings(await saveActivityMailSettings(activitySettings));
        if (attendanceTemplates) setAttendanceTemplates(await saveAttendanceMailTemplates(attendanceTemplates));
      }
      setSuccess("Email notification settings saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save settings.");
    } finally { setSaving(false); }
  };

  return <>
    <PageMeta title="Control Panel | Yatzar Operations" description="Configure email marketing delivery notifications" />
    <PageBreadcrumb pageTitle="Control Panel" />
    <section className="w-full rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
      <header className="border-b border-gray-200 p-5 dark:border-gray-800"><h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Mail Settings</h2><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Edit email summaries and activity reminders.</p></header>
      <div className="space-y-5 p-5">
        {error && <p role="alert" className="rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600">{error}</p>}
        {success && <p role="status" className="rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-600">{success}</p>}
        {loading ? <p className="text-sm text-gray-500">Loading settings…</p> : <>
          <div className="flex gap-2 border-b border-gray-200 dark:border-gray-800" role="tablist" aria-label="Email marketing settings">
            {([["recipients", "Notification Recipients"], ["summary", "Mail Editor"]] as const).map(([section, label]) => <button key={section} type="button" role="tab" aria-selected={activeSection === section} onClick={() => setActiveSection(section)} className="app-tab">{section === "recipients" ? <Bell size={16} aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}{label}</button>)}
          </div>
          {activeSection === "recipients" ? <>
            <section className="space-y-5 rounded-xl border border-gray-200 p-5 dark:border-gray-800">
              <div><h3 className="text-base font-semibold text-gray-800 dark:text-white/90">Email marketing summary notification recipients</h3><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Recipients for email campaign delivery summaries.</p></div>
              <div className="grid gap-5 xl:grid-cols-2"><AddressGroup title="To" description="Required recipients for campaign summaries." value={toEmails} onChange={setToEmails} /><AddressGroup title="Cc" description="Optional copied recipients for campaign summaries." value={ccEmails} onChange={setCcEmails} /></div>
            </section>
            <section className="space-y-5 rounded-xl border border-gray-200 p-5 dark:border-gray-800">
              <div>
                <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">Inventory email notification recipients</h3>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Receive delivery summaries and copies of inventory emails. Recipients already on the original email receive the summary only.</p>
              </div>
              <div className="grid gap-5 xl:grid-cols-2">
                <AddressGroup title="To" description="Primary inventory notification recipients." value={activityRecipients.inventory.to_emails}
                  onChange={(to_emails) => setActivityRecipients((value) => ({ ...value, inventory: { ...value.inventory, to_emails } }))} />
                <AddressGroup title="Cc" description="Copied inventory notification recipients." value={activityRecipients.inventory.cc_emails}
                  onChange={(cc_emails) => setActivityRecipients((value) => ({ ...value, inventory: { ...value.inventory, cc_emails } }))} />
              </div>
            </section>
            <section className="space-y-5 rounded-xl border border-gray-200 p-5 dark:border-gray-800">
              <div>
                <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">Attendance admin notification recipients</h3>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Receive admin emails for new requests and flagged punches. When this list is empty, emails go to the default attendance approvers. Access to Approvals is managed in App Permission.</p>
              </div>
              <div className="grid gap-5 xl:grid-cols-2">
                {(["to_emails", "cc_emails"] as const).map((field) => (
                  <AddressGroup key={field} title={field === "to_emails" ? "To" : "Cc"}
                    description={field === "to_emails" ? "Primary recipients for attendance admin emails." : "Optional copied recipients."}
                    value={activityRecipients.attendance_req?.[field] ?? []}
                    onChange={(addresses) => setActivityRecipients((current) => ({
                      ...current,
                      attendance_req: { ...(current.attendance_req ?? { to_emails: [], cc_emails: [] }), [field]: addresses },
                    }))} />
                ))}
              </div>
            </section>
            <section className="space-y-5 rounded-xl border border-gray-200 p-5 dark:border-gray-800">
              <div>
                <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">Attendance delivery summary recipients</h3>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Receive a delivery summary after each attendance request or decision email.</p>
              </div>
              <div className="grid gap-5 xl:grid-cols-2">
                {(["to_emails", "cc_emails"] as const).map((field) => (
                  <AddressGroup key={field} title={field === "to_emails" ? "To" : "Cc"}
                    description={field === "to_emails" ? "Primary recipients for attendance summaries." : "Optional copied recipients."}
                    value={activityRecipients.attendance[field]}
                    onChange={(addresses) => setActivityRecipients((current) => ({
                      ...current, attendance: { ...current.attendance, [field]: addresses },
                    }))} />
                ))}
              </div>
            </section>
            {([ ["calls", "Calls reminder summary notification recipients"], ["meetings", "Meetings reminder summary notification recipients"], ["tasks", "Task reminder email notification recipients"] ] as const).map(([kind, title]) => <section key={kind} className="space-y-5 rounded-xl border border-gray-200 p-5 dark:border-gray-800">
              <div><h3 className="text-base font-semibold text-gray-800 dark:text-white/90">{title}</h3><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{kind === "tasks" ? "These addresses receive task reminder email delivery reports. In-app task popups go to the task owner and assignee." : `Recipients for ${kind} reminder delivery summaries.`}</p></div>
              <div className="grid gap-5 xl:grid-cols-2"><AddressGroup title="To" description="Required recipients for this activity summary." value={activityRecipients[kind].to_emails} onChange={(value) => setActivityRecipients({ ...activityRecipients, [kind]: { ...activityRecipients[kind], to_emails: value } })} /><AddressGroup title="Cc" description="Optional copied recipients for this activity summary." value={activityRecipients[kind].cc_emails} onChange={(value) => setActivityRecipients({ ...activityRecipients, [kind]: { ...activityRecipients[kind], cc_emails: value } })} /></div>
            </section>)}
          </> : <>
            <div className="grid gap-5 xl:grid-cols-2">
              <section className="space-y-4 rounded-xl border border-gray-200 p-5 dark:border-gray-800"><h3 className="text-base font-semibold">Email marketing summary</h3><div><label htmlFor="summary-subject" className="mb-2 block text-sm font-medium">Email subject</label><input id="summary-subject" value={summarySubject} onChange={(event) => setSummarySubject(event.target.value)} maxLength={500} className="h-11 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm" /></div><div><label className="mb-2 block text-sm font-medium">Email body</label><SummernoteEditor value={summaryTemplate} onChange={setSummaryTemplate} /></div><p className="text-xs text-gray-500">Placeholders: {"{campaign_name}"}, {"{campaign_subject}"}, {"{sent_on}"}, {"{successful_count}"}, {"{failed_count}"}, {"{failed_recipients}"}.</p></section>
              {activitySettings && (["calls", "meetings"] as const).map((kind) => <section key={kind} className="space-y-4 rounded-xl border border-gray-200 p-5 dark:border-gray-800"><h3 className="text-base font-semibold">{kind === "calls" ? "Calls reminder summary" : "Meetings reminder summary"}</h3><div className="flex flex-wrap items-center gap-4"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={activitySettings[kind].enabled} onChange={(event) => setActivitySettings({ ...activitySettings, [kind]: { ...activitySettings[kind], enabled: event.target.checked } })} />Enable reminder email</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={activitySettings[kind].at_time_enabled} onChange={(event) => setActivitySettings({ ...activitySettings, [kind]: { ...activitySettings[kind], at_time_enabled: event.target.checked } })} />Send at event time</label><label className="flex items-center gap-2 text-sm">Minutes before<input type="number" min={0} max={10080} value={activitySettings[kind].lead_minutes} onChange={(event) => setActivitySettings({ ...activitySettings, [kind]: { ...activitySettings[kind], lead_minutes: Number(event.target.value) } })} className="h-10 w-20 rounded-lg border border-gray-200 px-2" /></label></div><div><label className="mb-2 block text-sm font-medium">Email subject</label><input value={activitySettings[kind].subject} onChange={(event) => setActivitySettings({ ...activitySettings, [kind]: { ...activitySettings[kind], subject: event.target.value } })} className="h-11 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm" /></div><div><label className="mb-2 block text-sm font-medium">Email body</label><SummernoteEditor value={activitySettings[kind].template} onChange={(template) => setActivitySettings({ ...activitySettings, [kind]: { ...activitySettings, template } })} /></div><p className="text-xs text-gray-500">Placeholders: {"{title}"}, {"{when}"}, {"{details}"}, {"{location}"}, {"{meeting_link}"}.</p></section>)}
              {activitySettings && <section className="space-y-4 rounded-xl border border-gray-200 p-5 dark:border-gray-800"><h3 className="text-base font-semibold">Task reminder email and popup</h3><div className="flex flex-wrap items-center gap-4"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={activitySettings.tasks.enabled} onChange={(event) => setActivitySettings({ ...activitySettings, tasks: { ...activitySettings.tasks, enabled: event.target.checked } })} />Enable task reminder emails</label><label className="flex items-center gap-2 text-sm">Popup lead time before due date (minutes)<input aria-label="Popup lead time before due date in minutes" type="number" min={0} max={10080} value={activitySettings.tasks.popup_lead_minutes} onChange={(event) => setActivitySettings({ ...activitySettings, tasks: { ...activitySettings.tasks, popup_lead_minutes: Number(event.target.value) } })} className="h-10 w-24 rounded-lg border border-gray-200 px-2" /></label></div><div><label className="mb-2 block text-sm font-medium">Email subject</label><input value={activitySettings.tasks.subject} onChange={(event) => setActivitySettings({ ...activitySettings, tasks: { ...activitySettings.tasks, subject: event.target.value } })} className="h-11 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm" /></div><div><label className="mb-2 block text-sm font-medium">Email body</label><SummernoteEditor value={activitySettings.tasks.template} onChange={(template) => setActivitySettings({ ...activitySettings, tasks: { ...activitySettings.tasks, template } })} /></div><p className="text-xs text-gray-500">Placeholders: {"{title}"}, {"{when}"}, {"{details}"}. A popup is sent on the due date; the lead time adds an earlier popup.</p></section>}
            </div>
            {attendanceTemplates && <AttendanceMailEditor templates={attendanceTemplates} onChange={setAttendanceTemplates} />}
          </>}
          <div className="flex justify-end"><button type="button" disabled={saving} onClick={() => void save()} className="h-11 rounded-lg bg-brand-500 px-5 text-sm text-white hover:bg-brand-600 disabled:opacity-60">{saving ? "Saving…" : "Save settings"}</button></div>
        </>}
      </div>
    </section>
  </>;
}
