import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { useEffect, useState, type FormEvent } from "react";
import { Megaphone, Send } from "lucide-react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { createAnnouncement, listAnnouncementRecipients, listSentAnnouncements, type Announcement, type AnnouncementRecipient } from "@/api/utility";

const inputClass = "w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-700 outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90";

export default function Announcements() {
  const [recipients, setRecipients] = useState<AnnouncementRecipient[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [allEmployees, setAllEmployees] = useState(true);
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAutoDismissMessage(notice, setNotice);
  useAutoDismissMessage(error, setError, 6000);

  const refresh = () => Promise.all([listAnnouncementRecipients(), listSentAnnouncements()])
    .then(([people, items]) => { setRecipients(people); setAnnouncements(items); })
    .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load announcements."));

  useEffect(() => { void refresh().finally(() => setLoading(false)); }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      const saved = await createAnnouncement({
        title: title.trim(), message: message.trim(), all_employees: allEmployees,
        recipient_ids: allEmployees ? [] : selectedRecipients,
      });
      setAnnouncements((current) => [saved, ...current]);
      setTitle(""); setMessage(""); setSelectedRecipients([]);
      setNotice("Announcement sent.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to send announcement.");
    } finally { setSaving(false); }
  };

  return <>
    <PageMeta title="Announcements | Yatzar Operations" description="Send company announcements to employees." />
    <PageBreadcrumb pageTitle="Announcements" />
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.8fr)]">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-black sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-500 dark:bg-brand-500/15 dark:text-brand-300"><Megaphone size={20} /></span>
          <div><h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Send an announcement</h2><p className="text-sm text-gray-500 dark:text-gray-400">It will appear in each recipient’s Announcements panel.</p></div>
        </div>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <div><label htmlFor="announcement-title" className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">Title</label><input id="announcement-title" required maxLength={255} value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} placeholder="Announcement title" /></div>
          <div><label htmlFor="announcement-message" className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">Message</label><textarea id="announcement-message" required maxLength={10000} rows={5} value={message} onChange={(event) => setMessage(event.target.value)} className={inputClass} placeholder="Write your announcement" /></div>
          <fieldset className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
            <legend className="px-1 text-sm font-medium text-gray-700 dark:text-gray-300">Recipients</legend>
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="radio" name="announcement-audience" checked={allEmployees} onChange={() => setAllEmployees(true)} className="accent-brand-500" /> All active employees</label>
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="radio" name="announcement-audience" checked={!allEmployees} onChange={() => setAllEmployees(false)} className="accent-brand-500" /> Select employees</label>
            {!allEmployees && <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2 dark:border-gray-800">
              {recipients.map((person) => <label key={person.user_id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-gray-50 dark:hover:bg-white/5"><input type="checkbox" checked={selectedRecipients.includes(person.user_id)} onChange={(event) => setSelectedRecipients((current) => event.target.checked ? [...current, person.user_id] : current.filter((id) => id !== person.user_id))} className="size-4 accent-brand-500" /><span className="min-w-0"><span className="block truncate text-sm text-gray-800 dark:text-gray-200">{person.name}</span><span className="block truncate text-xs text-gray-500 dark:text-gray-400">{person.email}</span></span></label>)}
              {recipients.length === 0 && <p className="px-2 py-3 text-sm text-gray-500">No active employees available.</p>}
            </div>}
          </fieldset>
          {error && <p role="alert" className="text-sm text-error-600">{error}</p>}{notice && <p role="status" className="text-sm text-success-600">{notice}</p>}
          <button disabled={saving || loading} type="submit" className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"><Send size={16} />{saving ? "Sending…" : "Send announcement"}</button>
        </form>
      </section>
      <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-black sm:p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-800 dark:text-white/90">Recent announcements</h2>
        {loading ? <p className="py-6 text-sm text-gray-500">Loading…</p> : announcements.length ? <ul className="divide-y divide-gray-100 dark:divide-gray-800">{announcements.map((item) => <li key={item.id} className="py-4 first:pt-0"><div className="flex items-start justify-between gap-3"><h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{item.title}</h3><time className="shrink-0 text-xs text-gray-500" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></div><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-gray-600 dark:text-gray-400">{item.message}</p></li>)}</ul> : <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No announcements yet.</p>}
      </section>
    </div>
  </>;
}
