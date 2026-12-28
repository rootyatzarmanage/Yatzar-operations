import { usePageView } from "@/hooks/usePageQuery";
import {
  listContactStage,
  updateContact,
  type Contact,
} from "@/api/contacts";
import {
  createEmailMarketingCampaign,
  createEmailMarketingCampaignDraft,
  deleteEmailMarketingCampaign,
  getEmailMarketingCampaign,
  getEmailMarketingReport,
  listEmailMarketingCampaigns,
  uploadEmailImage,
  updateEmailMarketingCampaign,
  type EmailMarketingCampaign as ApiEmailCampaign,
  type EmailMarketingCreatePayload,
  type EmailMarketingListItem,
  type EmailMarketingReport,
} from "@/api/emailMarketing";
import { listTags, type Tag } from "@/api/tags";
import { getWorkspace } from "@/api/workspaces";
import { useWorkspace } from "@/context/WorkspaceContext";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { getVisiblePageNumbers } from "@/utils/pagination";
import {
  Mail,
  X,
  Plus,
  Search,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  BarChart3,
  Copy,
  Trash2,
  Tag as TagIcon,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import SummernoteEditor from "@/components/activities/SummernoteEditor";
import EmailHtmlPreview from "@/components/activities/EmailHtmlPreview";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { Link, useLocation, useNavigate } from "react-router";
import RecordChartView, { RecordViewSwitch } from "@/components/records/RecordChartView";
import { clearRecordActionSearch, recordActionSearch } from "@/utils/recordActionUrl";

const isContentEmpty = (html: string) =>
  html.replace(/<[^>]*>/g, "").trim().length === 0 && !/<(img|hr|table)/.test(html);

type MailType = "test" | "bulk";
type CampaignSortKey = "status" | "scheduledAt" | "sendTo";

type EmailCampaign = {
  id: string;
  campaignName: string;
  subject: string;
  status: string;
  sendTo: number;
  opens: number;
  clicks: number;
  lastEdited: string | null;
  sender: string;
  content: string;
  mailType: MailType;
  testEmail: string;
  tagIds: string[];
  scheduledAt: string | null;
};

type EmailCampaignForm = {
  campaignName: string;
  sender: string;
  testEmail: string;
  tagIds: string[];
  selectedUserIds: string[] | null;
  subject: string;
  content: string;
  mailType: MailType;
  scheduledAt: string;
};

function fromApiCampaign(campaign: ApiEmailCampaign): EmailCampaign {
  return {
    id: campaign.id,
    campaignName: campaign.campaign_name,
    subject: campaign.subject,
    status: campaign.status,
    sendTo: campaign.sent_count,
    opens: campaign.open_count,
    clicks: campaign.click_count,
    lastEdited: campaign.updated_at ?? campaign.created_at,
    sender: campaign.from_email,
    content: campaign.content,
    mailType: campaign.mail_type === "Test Email" ? "test" : "bulk",
    testEmail: campaign.to_email ?? "",
    tagIds: campaign.tag_ids?.length
      ? campaign.tag_ids
      : campaign.tag_id
        ? [campaign.tag_id]
        : [],
    scheduledAt: campaign.scheduled_at,
  };
}

function fromApiListItem(campaign: EmailMarketingListItem): EmailCampaign {
  return {
    id: campaign.id,
    campaignName: campaign.campaign_name,
    subject: campaign.subject,
    status: campaign.status,
    sendTo: campaign.sent_count,
    opens: campaign.open_count,
    clicks: campaign.click_count,
    lastEdited: campaign.updated_at,
    sender: "",
    content: "",
    mailType: campaign.mail_type === "Test Email" ? "test" : "bulk",
    testEmail: "",
    tagIds: campaign.tag_ids ?? [],
    scheduledAt: campaign.scheduled_at,
  };
}

function formatLastEdited(value: string | null) {
  return value ? new Date(value).toLocaleString() : "—";
}

function toDateTimeLocal(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function currentDateTimeLocal(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

const inputClass =
  "w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-700 outline-none transition focus:border-brand-300 focus:bg-white focus:ring-2 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-white/[0.03] dark:text-white/90 dark:focus:border-brand-500 dark:focus:bg-white/[0.05]";

const labelClass =
  "mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300";

const thClass =
  "px-3 py-3 text-start text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400";

/* -------------------------------------------------------------------------- */
/* Email Recipient Modal                                                      */
/* -------------------------------------------------------------------------- */

function EmailListModal({
  tagGroups,
  onClose,
  onToggleContact,
  onViewContact,
}: {
  tagGroups: Array<{ id: string; name: string; contacts: Contact[] }>;
  onClose: () => void;
  onToggleContact?: (contact: Contact) => Promise<void>;
  onViewContact: (contact: Contact) => void;
}) {
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [activeTagId, setActiveTagId] = useState(tagGroups[0]?.id ?? "");
  const activeTag = tagGroups.find((tag) => tag.id === activeTagId) ?? tagGroups[0];
  const contacts = activeTag?.contacts ?? [];
  const mutualContacts = useMemo(() => {
    const memberships = new Map<string, { contact: Contact; tags: Set<string> }>();
    for (const tag of tagGroups) {
      for (const contact of tag.contacts) {
        const entry = memberships.get(contact.id) ?? { contact, tags: new Set<string>() };
        entry.tags.add(tag.id);
        memberships.set(contact.id, entry);
      }
    }
    return [...memberships.values()]
      .filter((entry) => entry.tags.size > 1)
      .map((entry) => entry.contact);
  }, [tagGroups]);

  const totalPages = Math.max(
    1,
    Math.ceil(contacts.length / perPage),
  );

  const currentPage = Math.min(page, totalPages);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);

  const visibleContacts = contacts.slice(
    (currentPage - 1) * perPage,
    currentPage * perPage,
  );

  return (
    <div
      className="fixed inset-0 z-99999 flex items-center justify-center bg-gray-950/50 p-4"
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="email-list-title"
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-theme-xl dark:bg-gray-dark"
      >
        <header className="flex items-center justify-between border-b border-gray-200 px-6 py-5 dark:border-gray-800">
          <div>
            <h2 id="email-list-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Send E-mail List
            </h2>

            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              <>{contacts.length} {contacts.length === 1 ? "person" : "people"} in {activeTag?.name}</>
            </p>
          </div>
          
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recipient list"
            className="rounded-lg p-2 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10 dark:hover:text-red-400"
          >
            <X size={20} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="mb-4 flex gap-2 overflow-x-auto border-b border-gray-200 dark:border-gray-800" role="tablist" aria-label="Recipient tags">
            {tagGroups.map((tag) => (
              <button
                key={tag.id}
                type="button"
                role="tab"
                aria-selected={activeTag?.id === tag.id}
                onClick={() => {
                  setActiveTagId(tag.id);
                  setPage(1);
                }}
                className={`shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  activeTag?.id === tag.id
                    ? "border-brand-500 text-brand-600 dark:text-brand-400"
                    : "border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
                }`}
              >
                <TagIcon size={16} aria-hidden="true" />
                {tag.name}
              </button>
            ))}
          </div>

          <div className="mb-4 flex items-center">
            <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
              Show
              <select
                value={perPage}
                onChange={(event) => {
                  setPerPage(Number(event.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
              >
                {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
              entries
            </label>
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-white/[0.03]">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                    S.No
                  </th>

                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                    Name
                  </th>

                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                    Email
                  </th>

                  {onToggleContact && <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-gray-500">
                    Action
                  </th>}
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {visibleContacts.map((contact, index) => (
                  <tr key={contact.id}>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {(currentPage - 1) * perPage + index + 1}
                    </td>

                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
                      <button type="button" onClick={() => onViewContact(contact)} className="text-left font-medium hover:text-brand-600 hover:underline dark:hover:text-brand-400">
                        {[contact.first_name, contact.last_name].filter(Boolean).join(" ") || "Unnamed contact"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
                      <button type="button" onClick={() => onViewContact(contact)} className="text-left hover:text-brand-600 hover:underline dark:hover:text-brand-400">
                        {contact.email}
                      </button>
                    </td>

                    {onToggleContact && <td className="px-4 py-3 text-right">
                      <div
                        role="group"
                        aria-label={`Email delivery status for ${contact.email}`}
                        className="ml-auto inline-flex h-9 items-center rounded-lg border border-[#00a6f4] bg-white p-0.5 dark:bg-transparent"
                      >
                        {(["enabled", "disabled"] as const).map((status) => {
                          const isEnabled = status === "enabled";
                          const isSelected = isEnabled !== contact.email_opt_out;
                          return (
                            <button
                              key={status}
                              type="button"
                              aria-pressed={isSelected}
                              aria-label={`Set email delivery ${status} for ${contact.email}`}
                              disabled={updatingId === contact.id || isSelected}
                              onClick={() => {
                                if (!onToggleContact || isSelected) return;
                                setUpdatingId(contact.id);
                                void onToggleContact(contact).finally(() =>
                                  setUpdatingId(null),
                                );
                              }}
                              className={`h-7 rounded-md px-2.5 text-xs font-semibold transition-colors hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#00a6f4] dark:hover:bg-white/[0.08] ${
                                isSelected
                                  ? "bg-[#e6f7ff] text-[#00a6f4] dark:bg-[#00a6f4]/15"
                                  : "text-gray-600 dark:text-gray-300"
                              }`}
                            >
                              {updatingId === contact.id && isSelected
                                ? "Saving..."
                                : isEnabled ? "Enabled" : "Disabled"}
                            </button>
                          );
                        })}
                      </div>
                    </td>}
                  </tr>
                ))}

                {!visibleContacts.length && (
                  <tr>
                    <td
                      colSpan={onToggleContact ? 3 : 2}
                      className="px-4 py-10 text-center text-sm text-gray-500"
                    >
                      No recipients found for this tag.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {mutualContacts.length > 0 && (
            <section className="mt-6" aria-labelledby="mutual-recipients-title">
              <div className="mb-3">
                <h3 id="mutual-recipients-title" className="text-sm font-semibold text-gray-800 dark:text-white/90">
                  {mutualContacts.length} mutual user{mutualContacts.length === 1 ? "" : "s"} identified
                </h3>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  These recipients are assigned to more than one selected tag.
                </p>
              </div>
              <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
                <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
                  <thead className="bg-gray-50 dark:bg-white/[0.03]">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-gray-500">Name</th>
                      <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-gray-500">Email</th>
                      {onToggleContact && <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-gray-500">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {mutualContacts.map((contact) => (
                      <tr key={contact.id}>
                        <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
                          <button type="button" onClick={() => onViewContact(contact)} className="text-left font-medium hover:text-brand-600 hover:underline dark:hover:text-brand-400">
                            {[contact.first_name, contact.last_name].filter(Boolean).join(" ") || "Unnamed contact"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300"><button type="button" onClick={() => onViewContact(contact)} className="text-left hover:text-brand-600 hover:underline dark:hover:text-brand-400">{contact.email}</button></td>
                        {onToggleContact && <td className="px-4 py-3 text-right">
                          <div role="group" aria-label={`Email delivery status for ${contact.email}`} className="ml-auto inline-flex h-9 items-center rounded-lg border border-[#00a6f4] bg-white p-0.5 dark:bg-transparent">
                            {(["enabled", "disabled"] as const).map((status) => {
                              const isEnabled = status === "enabled";
                              const isSelected = isEnabled !== contact.email_opt_out;
                              return (
                                <button
                                  key={status}
                                  type="button"
                                  aria-pressed={isSelected}
                                  aria-label={`Set email delivery ${status} for ${contact.email}`}
                                  disabled={updatingId === contact.id || isSelected}
                                  onClick={() => {
                                    if (!onToggleContact || isSelected) return;
                                    setUpdatingId(contact.id);
                                    void onToggleContact(contact).finally(() => setUpdatingId(null));
                                  }}
                                  className={`h-7 rounded-md px-2.5 text-xs font-semibold transition-colors hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#00a6f4] dark:hover:bg-white/[0.08] ${isSelected ? "bg-[#e6f7ff] text-[#00a6f4] dark:bg-[#00a6f4]/15" : "text-gray-600 dark:text-gray-300"}`}
                                >
                                  {updatingId === contact.id && isSelected ? "Saving..." : isEnabled ? "Enabled" : "Disabled"}
                                </button>
                              );
                            })}
                          </div>
                        </td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-between border-t border-gray-200 px-6 py-4 dark:border-gray-800">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300"
            >
              Prev
            </button>
            {pageNumbers.map((pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                onClick={() => setPage(pageNumber)}
                aria-current={currentPage === pageNumber ? "page" : undefined}
                className={`size-9 rounded-lg border text-sm ${currentPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-700 dark:border-gray-800 dark:text-gray-300"}`}
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              disabled={currentPage === totalPages}
              onClick={() => setPage(currentPage + 1)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300"
            >
              Next
            </button>
            <button type="button" className="rounded-md bg-[#00a6f4] px-4 py-2 text-sm text-white transition-colors hover:bg-[#008ecf]" onClick={onClose}>Submit</button>
          </div>
        </footer>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* View Campaign Modal                                                        */
/* -------------------------------------------------------------------------- */

function ViewCampaignModal({
  campaign,
  onClose,
}: {
  campaign: EmailCampaign;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-99999 flex items-center justify-center bg-gray-950/50 p-4"
    >
      <section className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-theme-xl dark:bg-gray-dark">
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-5 dark:border-gray-800">
          <div>
            <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Email content
            </h2>

            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {campaign.subject}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-300 p-2 text-gray-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-gray-700 dark:text-gray-300 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-300"
          >
            <X size={20} />
          </button>
        </div>

        <div className="mx-auto max-w-sm p-4 sm:p-6">
          <EmailHtmlPreview
            content={campaign.content}
            height="h-[70vh] min-h-[420px]"
            fitToWidth
            showNavigationControls
          />
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Report Modal                                                               */
/* -------------------------------------------------------------------------- */

function ReportCampaignModal({
  campaign,
  report,
  onClose,
}: {
  campaign: EmailCampaign;
  report: EmailMarketingReport | null;
  onClose: () => void;
}) {
  const recipients = report?.recipients ?? [];
  const [recipientsPage, setRecipientsPage] = useState(1);
  const [recipientsPerPage, setRecipientsPerPage] = useState(5);
  const [recipientSortKey, setRecipientSortKey] = useState<
    "sent" | "opens" | "clicks" | null
  >(null);
  const [recipientSortDirection, setRecipientSortDirection] = useState<
    "asc" | "desc"
  >("asc");
  const sortedRecipients = recipientSortKey
    ? [...recipients].sort((first, second) => {
        const firstValue =
          recipientSortKey === "sent"
            ? Number(first.sent)
            : first[recipientSortKey];
        const secondValue =
          recipientSortKey === "sent"
            ? Number(second.sent)
            : second[recipientSortKey];
        const comparison = firstValue - secondValue;
        return recipientSortDirection === "asc" ? comparison : -comparison;
      })
    : recipients;
  const recipientsTotalPages = Math.max(
    1,
    Math.ceil(sortedRecipients.length / recipientsPerPage),
  );
  const currentRecipientsPage = Math.min(recipientsPage, recipientsTotalPages);
  const recipientPageNumbers = getVisiblePageNumbers(
    currentRecipientsPage,
    recipientsTotalPages,
  );
  const visibleRecipients = sortedRecipients.slice(
    (currentRecipientsPage - 1) * recipientsPerPage,
    currentRecipientsPage * recipientsPerPage,
  );
  const handleRecipientSort = (key: "sent" | "opens" | "clicks") => {
    setRecipientSortDirection((direction) =>
      recipientSortKey === key && direction === "asc" ? "desc" : "asc",
    );
    setRecipientSortKey(key);
    setRecipientsPage(1);
  };

  return (
    <div
      className="fixed inset-0 z-99999 flex items-center justify-center bg-gray-950/50 p-4"
    >
      <section className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-theme-xl dark:bg-gray-dark">
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-5 dark:border-gray-800">
          <div>
            <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Campaign report
            </h2>

            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {campaign.campaignName}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 p-2 text-gray-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-gray-700 dark:text-gray-300 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-300"
          >
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-4 p-6">
          <ReportCard
            label="Sent"
            value={report?.sent ?? campaign.sendTo}
          />

          <ReportCard
            label="Opens"
            value={report?.opens ?? campaign.opens}
          />

          <ReportCard
            label="Clicks"
            value={report?.clicks ?? campaign.clicks}
          />
        </div>

        <div className="border-t border-gray-200 px-6 py-5 dark:border-gray-800">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">Recipient activity</h3>
          </div>
          <div className="mb-3 flex items-center">
            <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              Show
              <select
                value={recipientsPerPage}
                onChange={(event) => {
                  setRecipientsPerPage(Number(event.target.value));
                  setRecipientsPage(1);
                }}
                className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
              >
                {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
              entries
            </label>
          </div>
          <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-white/[0.03]">
                <tr>
                  {([
                    { label: "Email", key: null },
                    { label: "Sent", key: "sent" },
                    { label: "Opens", key: "opens" },
                    { label: "Clicks", key: "clicks" },
                  ] as const).map(({ label, key }) => (
                    <th
                      key={label}
                      className="px-4 py-3 text-start text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400"
                      aria-sort={
                        key
                          ? recipientSortKey === key
                            ? recipientSortDirection === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                          : undefined
                      }
                    >
                      {key ? (
                        <button
                          type="button"
                          onClick={() => handleRecipientSort(key)}
                          className="inline-flex items-center gap-1.5"
                        >
                          {label}
                          {recipientSortKey === key
                            ? recipientSortDirection === "asc"
                              ? <ChevronUp size={14} aria-hidden="true" />
                              : <ChevronDown size={14} aria-hidden="true" />
                            : <ArrowUpDown size={14} aria-hidden="true" />}
                        </button>
                      ) : (
                        label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {visibleRecipients.map((recipient) => (
                  <tr key={recipient.email}>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">{recipient.email}</td>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">{recipient.sent ? "Sent" : "Not sent"}</td>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">{recipient.opens}</td>
                    <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">{recipient.clicks}</td>
                  </tr>
                ))}
                {!recipients.length && <tr><td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">No sent recipients to report yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-500 dark:text-gray-400">
            <span>
              Showing {recipients.length ? (currentRecipientsPage - 1) * recipientsPerPage + 1 : 0} to{" "}
              {Math.min(currentRecipientsPage * recipientsPerPage, recipients.length)} of {recipients.length}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={currentRecipientsPage === 1}
                onClick={() => setRecipientsPage(currentRecipientsPage - 1)}
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm disabled:opacity-40 dark:border-gray-800"
              >
                Previous
              </button>
              {recipientPageNumbers.map((pageNumber) => (
                <button
                  key={pageNumber}
                  type="button"
                  onClick={() => setRecipientsPage(pageNumber)}
                  aria-current={currentRecipientsPage === pageNumber ? "page" : undefined}
                  className={`size-9 rounded-lg border text-sm ${currentRecipientsPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-700 dark:border-gray-800 dark:text-gray-300"}`}
                >
                  {pageNumber}
                </button>
              ))}
              <button
                type="button"
                disabled={currentRecipientsPage === recipientsTotalPages}
                onClick={() => setRecipientsPage(currentRecipientsPage + 1)}
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm disabled:opacity-40 dark:border-gray-800"
              >
                Next
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-gray-200 px-6 py-4 dark:border-gray-800">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Last edited
          </p>

          <p className="mt-1 text-sm font-medium text-gray-800 dark:text-white/90">
            {formatLastEdited(report?.last_edited || campaign.lastEdited)}
          </p>
        </div>

        <div className="flex justify-end border-t border-gray-200 px-6 py-4 dark:border-gray-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Email Marketing Page                                                  */
/* -------------------------------------------------------------------------- */

export default function EmailMarketing() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canCreate = hasPermission(user, "Email Marketing", "create");
  const canUpdate = hasPermission(user, "Email Marketing", "update");
  const canDelete = hasPermission(user, "Email Marketing", "delete");
  const { currentWorkspace } = useWorkspace();
  const workspaceKey = currentWorkspace?.id ?? "__all_workspaces__";
  const [showNewCampaign, setShowNewCampaign] =
    useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  useAutoDismissMessage(pageError, setPageError, 6000);
  const [page, setPage] = useState(1);
  const [entriesPerPage, setEntriesPerPage] = useState(5);

  const [campaignsByWorkspace, setCampaignsByWorkspace] =
    useState<Record<string, EmailCampaign[]>>({});
  const campaigns = campaignsByWorkspace[workspaceKey] ?? [];
  const setCampaigns = (update: (current: EmailCampaign[]) => EmailCampaign[]) =>
    setCampaignsByWorkspace((current) => ({
      ...current,
      [workspaceKey]: update(current[workspaceKey] ?? []),
    }));

  const [search, setSearch] = useState("");
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortKey, setSortKey] = useState<CampaignSortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [displayMode, setDisplayMode] = usePageView("view", ["list", "chart"], "list");

  const [selectedCampaign, setSelectedCampaign] =
    useState<EmailCampaign | null>(null);

  const [showViewModal, setShowViewModal] =
    useState(false);

  const [showReportModal, setShowReportModal] =
    useState(false);
  const [campaignReport, setCampaignReport] = useState<EmailMarketingReport | null>(null);

  const [replicateCampaign, setReplicateCampaign] =
    useState<EmailCampaign | null>(null);
  const [isReplicating, setIsReplicating] = useState(false);
  const handledActionRef = useRef("");

  const searchTerm = search.toLowerCase();
  const rangeStart = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : -Infinity;
  const rangeEnd = toDate ? new Date(`${toDate}T00:00:00`).setHours(24, 0, 0, 0) : Infinity;
  const hasDateFilter = Boolean(fromDate || toDate);
  const invalidDateRange = rangeStart >= rangeEnd;
  const filteredCampaigns = campaigns.filter((campaign) => {
    const matchesSearch = campaign.campaignName.toLowerCase().includes(searchTerm) ||
      campaign.subject.toLowerCase().includes(searchTerm);
    if (!matchesSearch || !hasDateFilter) return matchesSearch;

    const lastEdited = Date.parse(campaign.lastEdited ?? "");
    return lastEdited >= rangeStart && lastEdited < rangeEnd;
  });
  const dateFilterInputClass = "h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300 dark:[color-scheme:dark]";
  const sortedCampaigns = sortKey
    ? [...filteredCampaigns].sort((first, second) => {
        let comparison = 0;
        if (sortKey === "sendTo") {
          comparison = first.sendTo - second.sendTo;
        } else if (sortKey === "scheduledAt") {
          if (!first.scheduledAt || !second.scheduledAt) {
            comparison = first.scheduledAt ? -1 : second.scheduledAt ? 1 : 0;
          } else {
            comparison =
              Date.parse(first.scheduledAt) - Date.parse(second.scheduledAt);
          }
        } else {
          comparison = first.status.localeCompare(second.status, undefined, {
            sensitivity: "base",
          });
        }
        return sortDirection === "asc" ? comparison : -comparison;
      })
    : filteredCampaigns;
  const totalPages = Math.max(1, Math.ceil(sortedCampaigns.length / entriesPerPage));
  const currentPage = Math.min(page, totalPages);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const startIndex = (currentPage - 1) * entriesPerPage;
  const visibleCampaigns = sortedCampaigns.slice(
    startIndex,
    startIndex + entriesPerPage,
  );
  const handleSort = (key: CampaignSortKey) => {
    setSortDirection((direction) =>
      sortKey === key && direction === "asc" ? "desc" : "asc",
    );
    setSortKey(key);
    setPage(1);
  };
  const canEditCampaign = (campaign: EmailCampaign) =>
    canUpdate && (
      ["Draft", "Queued", "Scheduled"].includes(campaign.status) ||
      ((campaign.status === "Email Sent" || campaign.status === "Test") && campaign.sendTo === 0) ||
      (campaign.mailType === "test" && campaign.status === "Failed")
    );

  /* ---------------------------------------------------------------------- */
  /* Add Campaign                                                           */
  /* ---------------------------------------------------------------------- */

  const refreshCampaigns = async () => {
    setIsLoading(true);
    setPageError("");
    try {
      const result = await listEmailMarketingCampaigns();
      setCampaignsByWorkspace((current) => ({
        ...current,
        [workspaceKey]: result.map(fromApiListItem),
      }));
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to load campaigns.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void refreshCampaigns();
  }, [workspaceKey]);

  useEffect(() => {
    let active = true;
    const refreshDeliveryStats = async () => {
      try {
        const result = await listEmailMarketingCampaigns();
        if (active) {
          setCampaignsByWorkspace((current) => ({
            ...current,
            [workspaceKey]: result.map(fromApiListItem),
          }));
        }
      } catch {
        // Keep the last visible state if a background refresh fails.
      }
    };
    const timer = window.setInterval(() => void refreshDeliveryStats(), 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [workspaceKey]);

  useEffect(() => {
    const campaignId = selectedCampaign?.id;
    if (!showReportModal || !campaignId) return;
    let active = true;
    const refreshReport = async () => {
      try {
        const report = await getEmailMarketingReport(campaignId);
        if (active) setCampaignReport(report);
      } catch {
        // Keep the last report values visible if a refresh fails.
      }
    };
    const timer = window.setInterval(() => void refreshReport(), 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [showReportModal, selectedCampaign?.id]);

  const handleSaveCampaign = async (form: EmailCampaignForm, saveAsDraft = false) => {
    if (isReplicating ? !canCreate : replicateCampaign ? !canUpdate : !canCreate) return;
    if (!currentWorkspace?.id) {
      setPageError("Open a workspace before creating an email campaign.");
      setShowNewCampaign(false);
      return;
    }
    setIsSaving(true);
    setPageError("");
    try {
      const payload: EmailMarketingCreatePayload = {
        workspace_id: currentWorkspace.id,
        campaign_name: form.campaignName,
        platform: "Email",
        from_email: form.sender,
        mail_type: form.mailType === "test" ? "Test Email" : "Bulk Email",
        to_email: form.mailType === "test" ? form.testEmail : null,
        tag_id: form.mailType === "bulk" ? form.tagIds[0] ?? null : null,
        tag_ids: form.mailType === "bulk" ? form.tagIds : [],
        selection_mode: form.mailType === "bulk" ? (form.selectedUserIds ? "selected" : "all") : null,
        selected_user_ids: form.mailType === "bulk" ? (form.selectedUserIds ?? []) : [],
        subject: form.subject,
        content: form.content,
        scheduled_at: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null,
      };
      if (isReplicating) {
        if (saveAsDraft) await createEmailMarketingCampaignDraft(payload);
        else await createEmailMarketingCampaign(payload);
      } else if (replicateCampaign) {
        await updateEmailMarketingCampaign(replicateCampaign.id, payload, saveAsDraft);
      } else if (saveAsDraft) {
        await createEmailMarketingCampaignDraft(payload);
      } else {
        await createEmailMarketingCampaign(payload);
      }
      await refreshCampaigns();
      setReplicateCampaign(null);
      setIsReplicating(false);
      setShowNewCampaign(false);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to create campaign.");
      throw error;
    } finally {
      setIsSaving(false);
    }
  };

  /* ---------------------------------------------------------------------- */
  /* View                                                                   */
  /* ---------------------------------------------------------------------- */

  const handleViewCampaign = async (campaign: EmailCampaign) => {
    try {
      const detail = await getEmailMarketingCampaign(campaign.id);
      setSelectedCampaign(fromApiCampaign(detail));
      setShowViewModal(true);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to load campaign.");
    }
  };

  /* ---------------------------------------------------------------------- */
  /* Report                                                                 */
  /* ---------------------------------------------------------------------- */

  const handleReportCampaign = async (campaign: EmailCampaign) => {
    try {
      setCampaignReport(await getEmailMarketingReport(campaign.id));
      setSelectedCampaign(campaign);
      setShowReportModal(true);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to load campaign report.");
    }
  };

  /* ---------------------------------------------------------------------- */
  /* Replicate                                                              */
  /* ---------------------------------------------------------------------- */

  const handleReplicateCampaign = async (campaign: EmailCampaign) => {
    if (!canCreate) return;
    try {
      const source = fromApiCampaign(await getEmailMarketingCampaign(campaign.id));
      const draft = {
        ...source,
        id: "",
        campaignName: `${source.campaignName} - Copy`,
        status: "Draft",
        sendTo: 0,
        opens: 0,
        clicks: 0,
        scheduledAt: null,
      };
      setReplicateCampaign(draft);
      setIsReplicating(true);
      setShowNewCampaign(true);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to replicate campaign.");
    }
  };

  const handleEditCampaign = async (campaign: EmailCampaign) => {
    if (!canUpdate) return;
    try {
      const detail = await getEmailMarketingCampaign(campaign.id);
      setReplicateCampaign(fromApiCampaign(detail));
      setIsReplicating(false);
      setShowNewCampaign(true);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to load campaign for editing.");
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get("email_campaign_record_id");
    const action = params.get("email_campaign_record_action");
    if (!id || (action !== "view" && action !== "edit")) {
      if (handledActionRef.current) {
        handledActionRef.current = "";
        setShowNewCampaign(false);
        setReplicateCampaign(null);
        setIsReplicating(false);
        setSelectedCampaign(null);
        setShowViewModal(false);
      }
      return;
    }
    if (isLoading) return;
    const actionKey = `${id}:${action}`;
    if (handledActionRef.current === actionKey) return;
    handledActionRef.current = actionKey;
    const campaign = campaigns.find((item) => item.id === id);
    if (campaign) {
      if (action === "view") void handleViewCampaign(campaign);
      else void handleEditCampaign(campaign);
      return;
    }
    void getEmailMarketingCampaign(id).then((detail) => {
      const source = fromApiCampaign(detail);
      if (action === "view") {
        setSelectedCampaign(source);
        setShowViewModal(true);
      } else if (canUpdate) {
        setReplicateCampaign(source);
        setIsReplicating(false);
        setShowNewCampaign(true);
      }
    }).catch((error: unknown) => setPageError(error instanceof Error ? error.message : "Unable to open campaign."));
  }, [campaigns, canUpdate, isLoading, location.search]);

  const clearEmailCampaignAction = () => {
    navigate({ pathname: location.pathname, search: clearRecordActionSearch(location.search, "email_campaign_record") }, { replace: true });
    setShowNewCampaign(false);
    setReplicateCampaign(null);
    setIsReplicating(false);
    setSelectedCampaign(null);
    setShowViewModal(false);
  };

  /* ---------------------------------------------------------------------- */
  /* Delete                                                                 */
  /* ---------------------------------------------------------------------- */

  const handleDeleteCampaign = async (id: string) => {
    if (!canDelete) return;
    try {
      await deleteEmailMarketingCampaign(id);
      setCampaigns((previous) => previous.filter((campaign) => campaign.id !== id));
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to delete campaign.");
    }
  };

  useEffect(() => {
    setShowNewCampaign(false);
    setReplicateCampaign(null);
    setIsReplicating(false);
    setSelectedCampaign(null);
    setShowViewModal(false);
    setShowReportModal(false);
  }, [workspaceKey]);

  /* ---------------------------------------------------------------------- */
  /* New Campaign Page                                                      */
  /* ---------------------------------------------------------------------- */

  if (showNewCampaign) {
    return (
      <EmailCampaignForm
        initialCampaign={replicateCampaign}
        onCancel={clearEmailCampaignAction}
        onSave={handleSaveCampaign}
        isSaving={isSaving}
      />
    );
  }

  return (
    <>
      <PageMeta
        title="Email marketing | Yatzar Operations"
        description="Create and send email marketing campaigns."
      />

      <PageBreadcrumb
        pageTitle="Email marketing"
        parent={{ label: "Marketing" }}
      />

      <div className="space-y-6">

        {/* Campaign Card */}

        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
          {/* Header */}

          <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
            <div>
              <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                Emails
              </h2>

              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Create, send and track email campaigns.
              </p>
            </div>

            {canCreate && <button
              type="button"
              onClick={() => {
                setReplicateCampaign(null);
                setIsReplicating(false);
                setShowNewCampaign(true);
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600"
            >
              <Plus size={16} />
              New email
            </button>}
          </div>

          {pageError && <div role="alert" className="mx-5 mt-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">{pageError}</div>}

          {/* Search / Entries */}

          <div className="flex flex-col gap-3 border-b border-gray-200 p-4 dark:border-gray-800 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-5">
            <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              Show
              <select
                value={entriesPerPage}
                onChange={(event) => {
                  setEntriesPerPage(Number(event.target.value));
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
              >
                {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
              entries
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <RecordViewSwitch value={displayMode} onChange={(mode) => setDisplayMode(mode === "chart" ? "chart" : "list")} />
              <button
                type="button"
                aria-expanded={showDateFilter}
                aria-controls="email-date-filter"
                onClick={() => setShowDateFilter((open) => !open)}
                className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition ${
                  hasDateFilter
                    ? "border-brand-200 bg-brand-50 text-[#00a6f4] dark:border-brand-500/40 dark:bg-brand-500/15 dark:text-brand-400"
                    : "border-gray-200 text-gray-500 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-400 dark:hover:bg-white/5"
                }`}
              >
                <CalendarDays size={16} aria-hidden="true" />
                Date filter
                {hasDateFilter && <span className="sr-only"> active</span>}
              </button>
              <div className="relative w-full sm:w-64">
                <Search
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search emails"
                  className="h-11 w-full rounded-lg border border-gray-200 bg-transparent pl-9 pr-3 text-sm text-gray-800 outline-none transition placeholder:text-gray-400 focus:border-brand-300 focus:ring-2 focus:ring-brand-500/10 dark:border-gray-800 dark:text-white/90 dark:placeholder:text-gray-500"
                />
              </div>
            </div>

          </div>

          <div id="email-date-filter" hidden={!showDateFilter} className="border-b border-gray-200 p-4 dark:border-gray-800 sm:px-5">
            <div role="group" aria-labelledby="email-date-filter-label" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600 dark:text-gray-300">
              <span id="email-date-filter-label" className="font-medium">Last edited</span>
              <label className="flex items-center gap-2">
                From date
                <input
                  type="date"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(event) => {
                    setFromDate(event.target.value);
                    setPage(1);
                  }}
                  className={dateFilterInputClass}
                />
              </label>
              <label className="flex items-center gap-2">
                To date
                <input
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  aria-invalid={invalidDateRange || undefined}
                  aria-describedby={invalidDateRange ? "email-date-filter-error" : undefined}
                  onChange={(event) => {
                    setToDate(event.target.value);
                    setPage(1);
                  }}
                  className={dateFilterInputClass}
                />
              </label>
              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                    setPage(1);
                  }}
                  className="rounded-lg px-2 py-1 font-medium text-[#00a6f4] dark:text-brand-400 dark:hover:bg-white/10"
                >
                  Clear dates
                </button>
              )}
            </div>
            {invalidDateRange && (
              <p id="email-date-filter-error" role="alert" className="mt-2 text-sm text-error-600 dark:text-error-400">
                To date must be on or after From date.
              </p>
            )}
          </div>

          {/* Table */}

          {displayMode === "chart" ? <div className="p-5"><RecordChartView rows={filteredCampaigns} title="Email marketing chart" fields={[{ label: "Status", get: (item) => item.status }, { label: "Recipients", get: (item) => item.sendTo }, { label: "Campaign", get: (item) => item.campaignName }]} /></div> : <div className="custom-scrollbar overflow-x-auto">
            <table className="w-full min-w-[1100px] text-start">
              <thead className="border-y border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.02]">
                <tr>
                  <TableHeader>S.NO</TableHeader>
                  <TableHeader>
                    CAMPAIGN NAME
                  </TableHeader>
                  <TableHeader>SUBJECT</TableHeader>
                  <TableHeader
                    onSort={() => handleSort("status")}
                    sortDirection={sortKey === "status" ? sortDirection : undefined}
                  >
                    STATUS
                  </TableHeader>
                  <TableHeader
                    onSort={() => handleSort("scheduledAt")}
                    sortDirection={sortKey === "scheduledAt" ? sortDirection : undefined}
                  >
                    SCHEDULE
                  </TableHeader>
                  <TableHeader
                    onSort={() => handleSort("sendTo")}
                    sortDirection={sortKey === "sendTo" ? sortDirection : undefined}
                  >
                    SENT
                  </TableHeader>
                  <TableHeader>ANALYTICS</TableHeader>
                  <TableHeader>LAST EDITED</TableHeader>
                  <TableHeader>ACTIONS</TableHeader>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {!isLoading && visibleCampaigns.map(
                  (campaign, index) => (
                    <tr
                      key={campaign.id}
                      className="transition hover:bg-gray-50 dark:hover:bg-white/[0.02]"
                    >
                      <td className="px-3 py-4 text-sm text-gray-500 sm:px-5">
                        {startIndex + index + 1}
                      </td>

                      <td className="px-3 py-4 sm:px-5">
                        <button
                          type="button"
                          onClick={() =>
                            handleViewCampaign(
                              campaign,
                            )
                          }
                          className="text-sm font-medium text-gray-800 hover:text-brand-500 dark:text-white/90"
                        >
                          {campaign.campaignName}
                        </button>
                      </td>

                      <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                        {campaign.subject}
                      </td>

                      <td className="px-3 py-4 sm:px-5">
                        <StatusBadge
                          mailType={campaign.mailType}
                          status={campaign.status}
                        />
                      </td>

                      <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                        {campaign.scheduledAt
                          ? new Date(campaign.scheduledAt).toLocaleString()
                          : "Immediate"}
                      </td>

                      {/* SEND TO IS A NUMBER */}

                      <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                        {campaign.sendTo}
                      </td>

                      {/* ANALYTICS */}

                      <td className="px-3 py-4 sm:px-5">
                        <div className="flex gap-5 text-xs text-gray-500 dark:text-gray-400">
                          <div>
                            <p>Opens</p>

                            <p className="mt-1 text-center font-medium text-gray-800 dark:text-white/90">
                              {campaign.opens}
                            </p>
                          </div>

                          <div>
                            <p>Clicks</p>

                            <p className="mt-1 text-center font-medium text-gray-800 dark:text-white/90">
                              {campaign.clicks}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                        {formatLastEdited(campaign.lastEdited)}
                      </td>

                      {/* ICON ACTIONS */}

                      <td className="px-3 py-4 sm:px-5">
                        <div className="flex items-center gap-1">
                          {canEditCampaign(campaign) && <Link
                            to={{ pathname: location.pathname, search: recordActionSearch(location.search, "email_campaign_record", campaign.id, "edit") }}
                            title="Edit draft"
                            aria-label={`Edit draft ${campaign.campaignName}`}
                            onClick={() => void handleEditCampaign(campaign)}
                            className="action-icon rounded-md p-1.5"
                          >
                            <Pencil size={16} aria-hidden="true" />
                          </Link>}
                          {/* VIEW */}

                          <Link
                            to={{ pathname: location.pathname, search: recordActionSearch(location.search, "email_campaign_record", campaign.id, "view") }}
                            title="View"
                            aria-label={`View ${campaign.campaignName}`}
                            onClick={() =>
                              handleViewCampaign(
                                campaign,
                              )
                            }
                            className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200"
                          >
                            <Eye size={16} aria-hidden="true" />
                          </Link>

                          {/* REPORT */}

                          {campaign.sendTo > 0 && <button
                            type="button"
                            title="Report"
                            aria-label={`Report for ${campaign.campaignName}`}
                            onClick={() =>
                              handleReportCampaign(
                                campaign,
                              )
                            }
                            className="rounded-md p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-[#00a6f4] dark:text-gray-400 dark:hover:bg-white/10"
                          >
                            <BarChart3 size={16} aria-hidden="true" />
                          </button>}

                          {/* REPLICATE */}

                          {canCreate && <button
                            type="button"
                            title="Replicate"
                            aria-label={`Replicate ${campaign.campaignName}`}
                            onClick={() =>
                              handleReplicateCampaign(
                                campaign,
                              )
                            }
                            className="rounded-md p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-amber-600 dark:text-gray-400 dark:hover:bg-white/10"
                          >
                            <Copy size={16} aria-hidden="true" />
                          </button>}

                          {/* DELETE */}

                          {canDelete && <button
                            type="button"
                            title="Delete"
                            aria-label={`Delete ${campaign.campaignName}`}
                            onClick={() =>
                              handleDeleteCampaign(
                                campaign.id,
                              )
                            }
                            className="rounded-md p-1.5 text-gray-500 transition hover:bg-error-50 hover:text-error-600 dark:text-gray-400 dark:hover:bg-error-500/10"
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>}
                        </div>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>}

          {/* Empty State */}

          {isLoading ? (
            <div className="mx-5 my-5 py-10 text-center text-sm text-gray-500">Loading campaigns…</div>
          ) : filteredCampaigns.length === 0 && (
            <div className="mx-5 my-5 rounded-xl border border-dashed border-gray-200 bg-gray-50 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-white/[0.02] dark:text-gray-400">
              No email campaigns found.
            </div>
          )}

          {/* Footer */}

          <div className="flex items-center justify-between border-t border-gray-200 p-4 text-sm text-gray-500 sm:p-5 dark:border-gray-800 dark:text-gray-400">
            <span>
              Showing{" "}
              <span className="font-medium text-gray-800 dark:text-white/90">
                {filteredCampaigns.length === 0 ? 0 : startIndex + 1} to{" "}
                {Math.min(startIndex + entriesPerPage, filteredCampaigns.length)} of {filteredCampaigns.length}
              </span>{" "}
              campaigns
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-gray-200 px-3 text-sm text-gray-500 transition disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800"
              >
                <ChevronLeft size={14} />
                Previous
              </button>
              {pageNumbers.map((pageNumber) => (
                <button
                  key={pageNumber}
                  type="button"
                  onClick={() => setPage(pageNumber)}
                  aria-current={currentPage === pageNumber ? "page" : undefined}
                  className={`size-9 rounded-lg border text-sm ${currentPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}
                >
                  {pageNumber}
                </button>
              ))}

              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 transition disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:text-gray-300"
              >
                Next
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* View Modal */}

      {showViewModal && selectedCampaign && (
        <ViewCampaignModal
          campaign={selectedCampaign}
          onClose={() => {
            clearEmailCampaignAction();
          }}
        />
      )}

      {/* Report Modal */}

      {showReportModal && selectedCampaign && (
        <ReportCampaignModal
          campaign={selectedCampaign}
          report={campaignReport}
          onClose={() => {
            setShowReportModal(false);
            setSelectedCampaign(null);
          }}
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* New Email Campaign Form                                                    */
/* -------------------------------------------------------------------------- */

function EmailCampaignForm({
  initialCampaign,
  onCancel,
  onSave,
  isSaving,
}: {
  initialCampaign: EmailCampaign | null;
  onCancel: () => void;
  onSave: (form: EmailCampaignForm, saveAsDraft?: boolean) => Promise<void>;
  isSaving: boolean;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canUpdateContacts = hasPermission(user, "Contacts", "update");
  const { currentWorkspace } = useWorkspace();
  const isEditing = Boolean(initialCampaign);
  const [mailType, setMailType] =
    useState<MailType>(
      initialCampaign?.mailType ?? "test",
    );

  const [campaignName, setCampaignName] =
    useState(
      initialCampaign?.campaignName ?? "",
    );

  const [sender, setSender] = useState(
    initialCampaign?.sender ?? "",
  );

  useEffect(() => {
    if (initialCampaign || !currentWorkspace?.id) return;
    let active = true;
    void getWorkspace(currentWorkspace.id)
      .then((workspace) => {
        const fromAddress = workspace.mail_from_address?.trim();
        if (active && fromAddress) {
          setSender((current) => current || fromAddress);
        }
      })
      .catch(() => {
        // Keep the From field editable when workspace settings are unavailable.
      });
    return () => {
      active = false;
    };
  }, [currentWorkspace?.id, initialCampaign]);

  const [testEmail, setTestEmail] =
    useState(
      initialCampaign?.testEmail ?? "",
    );

  const [tagIds, setTagIds] = useState<string[]>(
    initialCampaign?.tagIds ?? [],
  );
  const [isTagDropdownOpen, setIsTagDropdownOpen] = useState(false);
  const [tagSearch, setTagSearch] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState<string[] | null>(null);

  const [subject, setSubject] = useState(
    initialCampaign?.subject ?? "",
  );

  const [content, setContent] = useState(
    initialCampaign?.content ?? "",
  );

  const [scheduledAt, setScheduledAt] = useState(() => {
    return toDateTimeLocal(initialCampaign?.scheduledAt ?? null);
  });

  const [tags, setTags] = useState<Tag[]>([]);
  const [contacts, setContacts] =
    useState<Contact[]>([]);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAutoDismissMessage(notice, setNotice);

  const [showRecipients, setShowRecipients] =
    useState(false);

  useEffect(() => {
    setTags([]);
    setContacts([]);
    void Promise.all([
      currentWorkspace?.id ? listTags() : Promise.resolve([]),
      currentWorkspace?.id
        ? Promise.all(["contact", "lead", "customer"].map((stage) => listContactStage(stage as "contact" | "lead" | "customer"))).then((groups) => {
            const unique = new Map(groups.flat().map((contact) => [contact.id, contact]));
            return [...unique.values()];
          })
        : Promise.resolve([]),
    ])
      .then(
        ([loadedTags, loadedContacts]) => {
          setTags(loadedTags);

          setContacts(
            loadedContacts.filter(
              (contact) =>
                Boolean(contact.email),
            ),
          );
        },
      )
      .catch((requestError: unknown) => {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load tags and contacts.",
        );
      });
  }, [currentWorkspace?.id]);

  const selectedTags = tags.filter((tag) => tagIds.includes(tag.id));

  const bulkRecipients = useMemo(
    () =>
      contacts.filter(
        (contact) =>
          (contact.tag_ids?.length ? contact.tag_ids.some((tagId) => tagIds.includes(tagId)) : Boolean(contact.tag_id && tagIds.includes(contact.tag_id))),
      ),
    [contacts, tagIds],
  );
  const enabledBulkRecipientCount = bulkRecipients.filter(
    (contact) => !contact.email_opt_out,
  ).length;

  async function toggleEmailOptOut(
    contact: Contact,
  ) {
    if (!canUpdateContacts) return;
    try {
      const updatedContact =
        await updateContact(
          contact.id,
          {
            email_opt_out:
              !contact.email_opt_out,
          },
        );

      setContacts((current) =>
        current.map((item) =>
          item.id === updatedContact.id
            ? updatedContact
            : item,
        ),
      );
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update email status.",
      );
    }
  }

  async function handleSubmit(
    event?: FormEvent<HTMLFormElement>,
    saveAsDraft = false,
  ) {
    event?.preventDefault();

    setError("");
    setNotice("");

    if (scheduledAt && new Date(scheduledAt).getTime() <= Date.now()) {
      setError("Scheduled send time must be in the future.");
      return;
    }

    if (
      !campaignName.trim() ||
      !sender.trim() ||
      !subject.trim() ||
      isContentEmpty(content)
    ) {
      setError(
        "Campaign name, sender, subject, and content are required.",
      );

      return;
    }

    /* -------------------------------------------------------------- */
    /* TEST EMAIL                                                      */
    /* -------------------------------------------------------------- */

    if (mailType === "test") {
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
          testEmail.trim(),
        )
      ) {
        setError(
          "Enter one valid test email address.",
        );

        return;
      }

      /*
       * Test email = 1 recipient
       */

      try {
        await onSave({
          campaignName: campaignName.trim(),
          sender: sender.trim(),
          testEmail: testEmail.trim(),
          tagIds: [],
          selectedUserIds: null,
          subject: subject.trim(),
          content: content.trim(),
          mailType,
          scheduledAt,
        }, saveAsDraft);
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : "Unable to queue campaign.");
      }

      return;
    }

    /* -------------------------------------------------------------- */
    /* BULK EMAIL                                                      */
    /* -------------------------------------------------------------- */

    if (selectedTags.length === 0) {
      setError(
        "Select at least one tag for the bulk email.",
      );

      return;
    }

    /*
     * Bulk email = number of contacts
     * inside selected tag
     */

    try {
      await onSave({
        campaignName: campaignName.trim(),
        sender: sender.trim(),
        testEmail: "",
        tagIds,
        selectedUserIds,
        subject: subject.trim(),
        content: content.trim(),
        mailType,
        scheduledAt,
      }, saveAsDraft);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to queue campaign.");
    }
  }

  return (
    <>
      <PageMeta
        title="New campaign | Yatzar Operations"
        description="Create and send email marketing campaigns."
      />

      <PageBreadcrumb
        pageTitle={isEditing ? "Edit campaign" : "Campaign"}
        parent={{
          label: "Email marketing",
        }}
      />

      <div className="space-y-6">
        {/* Header */}

        {/* <div>
          <h1 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            Email marketing
          </h1>

          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Create and send email marketing
            campaigns.
          </p>
        </div> */}

        {/* Form + Preview */}

        <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(340px,0.9fr)]">
          <form
            onSubmit={handleSubmit}
            className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-6 shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark"
          >
            <div className="mb-6 flex items-center gap-3 border-b border-gray-200 pb-5 dark:border-gray-800">
              <span className="rounded-xl bg-brand-50 p-3 text-brand-500 dark:bg-brand-500/15">
                <Mail size={20} />
              </span>

              <div>
                <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                  New email
                </h2>

                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Send a test or bulk email to
                  your contacts.
                </p>
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="ml-auto rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/[0.03]"
              >
                ← Back to table
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="mb-5 rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700"
              >
                {notice}
              </div>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              {/* Campaign name */}

              <label>
                <span className={labelClass}>
                  Campaign name
                </span>

                <input
                  value={campaignName}
                  onChange={(event) =>
                    setCampaignName(
                      event.target.value,
                    )
                  }
                  className={inputClass}
                  placeholder="Campaign name"
                />
              </label>

              {/* Sender */}

              <label>
                <span className={labelClass}>
                  From
                </span>

                <input
                  type="email"
                  value={sender}
                  onChange={(event) =>
                    setSender(
                      event.target.value,
                    )
                  }
                  className={inputClass}
                  placeholder="marketing@example.com"
                />
              </label>

              {/* Mail type */}

              <label>
                <span className={labelClass}>
                  Mail type
                </span>

                <select
                  value={mailType}
                  onChange={(event) => {
                    setMailType(
                      event.target
                        .value as MailType,
                    );

                    setError("");
                    setNotice("");
                  }}
                  className={inputClass}
                >
                  <option value="test">
                    Test email
                  </option>

                  <option value="bulk">
                    Send bulk email
                  </option>
                </select>
              </label>
            </div>

            {/* To */}

            <div className="mt-5">
              <label className={labelClass}>
                To
              </label>

              {mailType === "test" ? (
                <input
                  type="email"
                  value={testEmail}
                  onChange={(event) =>
                    setTestEmail(
                      event.target.value,
                    )
                  }
                  className={inputClass}
                  placeholder="one-person@example.com"
                />
              ) : (
                <>
                  <div className="relative">
                    <button
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={isTagDropdownOpen}
                      onClick={() => setIsTagDropdownOpen((open) => !open)}
                      className={`${inputClass} flex items-center justify-between gap-3 text-left`}
                    >
                      <span className={selectedTags.length ? "truncate" : "text-gray-400"}>
                        {selectedTags.length
                          ? selectedTags.map((tag) => tag.name).join(", ")
                          : "Select recipient tags"}
                      </span>
                      <ChevronRight className={`size-4 shrink-0 transition-transform ${isTagDropdownOpen ? "rotate-90" : ""}`} />
                    </button>

                    {isTagDropdownOpen && (
                      <div
                        role="listbox"
                        aria-multiselectable="true"
                        className="absolute z-30 mt-1 flex max-h-72 w-full flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900"
                      >
                        <div className="border-b border-gray-200 p-2 dark:border-gray-700">
                          <div className="flex items-center gap-2 rounded-md border border-gray-200 px-2.5 dark:border-gray-700">
                            <Search size={15} className="shrink-0 text-gray-400" />
                            <input autoFocus value={tagSearch} onChange={(event) => setTagSearch(event.target.value)} placeholder="Search tags..." aria-label="Search recipient tags" className="h-9 min-w-0 flex-1 bg-transparent text-sm text-gray-700 outline-none placeholder:text-gray-400 dark:text-gray-200" />
                          </div>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto p-2">
                        {tags.filter((tag) => tag.name.toLowerCase().includes(tagSearch.trim().toLowerCase())).map((tag) => (
                          <label key={tag.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/[0.05]">
                            <input
                              type="checkbox"
                              checked={tagIds.includes(tag.id)}
                              onChange={(event) => {
                                setTagIds((current) => event.target.checked
                                  ? [...current, tag.id]
                                  : current.filter((id) => id !== tag.id));
                                setSelectedUserIds(null);
                              }}
                              className="size-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500"
                            />
                            {tag.name}
                          </label>
                        ))}
                        {tags.length === 0 && <p className="px-2 py-3 text-sm text-gray-500">No recipient tags are available.</p>}
                        {tags.length > 0 && !tags.some((tag) => tag.name.toLowerCase().includes(tagSearch.trim().toLowerCase())) && <p className="px-2 py-3 text-sm text-gray-500">No matching tags.</p>}
                        </div>
                        <div className="shrink-0 border-t border-gray-200 p-2 dark:border-gray-700">
                          <button
                            type="button"
                            onClick={() => { setIsTagDropdownOpen(false); setTagSearch(""); }}
                            className="ml-auto block rounded-md px-3 py-2 text-sm font-medium text-[#00a6f4] transition-colors hover:bg-[#e6f7ff] dark:hover:bg-[#00a6f4]/10"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {selectedTags.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-100 bg-brand-25 px-4 py-3 dark:border-brand-500/20 dark:bg-brand-500/10">
                      <p className="rounded-md border border-[#d1efff] bg-[#f0f9ff] px-3 py-2 text-sm font-medium text-gray-700 dark:border-[#00a6f4]/25 dark:bg-[#00a6f4]/10 dark:text-gray-300">
                        {selectedTags.length} tag{selectedTags.length === 1 ? "" : "s"} selected ·{" "}
                        <span className="font-semibold text-brand-600">
                          {enabledBulkRecipientCount}
                        </span>{" "}
                        {enabledBulkRecipientCount === 1 ? "enabled contact" : "enabled contacts"} across the selected tags.
                      </p>

                      <button
                        type="button"
                        onClick={() =>
                          setShowRecipients(
                            true,
                          )
                        }
                        disabled={
                          !bulkRecipients.length
                        }
                        className="inline-flex items-center gap-2 rounded-lg bg-[#00a6f4] px-3 py-2 text-sm font-normal text-white transition-colors hover:bg-[#008ecf] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Click to view
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Subject */}

            <label className="mt-5 block">
              <span className={labelClass}>
                Subject
              </span>

              <input
                value={subject}
                onChange={(event) =>
                  setSubject(
                    event.target.value,
                  )
                }
                className={inputClass}
                placeholder="Email subject"
              />
            </label>

            {/* Content */}

            <div className="mt-5 flex grow flex-col">
              <span className={labelClass}>Content</span>
              <SummernoteEditor
                value={content}
                onChange={setContent}
                onUploadImage={async (file) => (await uploadEmailImage(file)).url}
                fillHeight
              />
            </div>

            <label className="mt-5 block">
              <span className={labelClass}>Schedule send (optional)</span>
              <input
                type="datetime-local"
                min={currentDateTimeLocal()}
                value={scheduledAt}
                onChange={(event) => setScheduledAt(event.target.value)}
                className={inputClass}
              />
              <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">
                Leave empty to queue the campaign for immediate delivery.
              </span>
            </label>

            {/* Buttons */}

            <div className="mt-6 flex justify-end gap-3">
  {!isEditing && (
    <button
      type="button"
      onClick={() => {
        setCampaignName("");
        setSender("");
        setTestEmail("");
        setTagIds([]);
        setSubject("");
        setContent("");
        setScheduledAt("");
        setError("");
        setNotice("");
      }}
      className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/[0.03]"
    >
      Clear
    </button>
  )}

  <button
    type="button"
    onClick={() => void handleSubmit(undefined, true)}
    disabled={isSaving}
    className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/[0.03]"
  >
    {isSaving ? "Saving draft…" : "Save as draft"}
  </button>

  <button
    type="submit"
    disabled={isSaving}
    className="rounded-lg bg-[#00a6f4] px-4 py-2.5 text-sm font-normal text-white transition-colors hover:bg-[#008ecf] disabled:cursor-wait disabled:opacity-60"
  >
    {isSaving ? "Saving…" : scheduledAt ? (isEditing ? "Save and schedule" : "Schedule email") : (isEditing ? "Save and send" : "Send email")}
  </button>
</div>
          </form>

          {/* Preview */}

          <section className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
            <h2 className="border-b border-gray-200 pb-2 text-center text-lg font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90 mt-2">
              Preview
            </h2>

            <div className="mt-5 flex min-w-0 grow flex-col overflow-x-hidden rounded-xl bg-gray-100 dark:bg-white/[0.03]">
              <article className="flex min-h-64 w-full grow flex-col bg-white text-sm text-gray-600 dark:bg-gray-900 dark:text-gray-300">
                {/* <h3 className="mb-6 text-center font-semibold">
                  {campaignName ||
                    "Campaign preview"}
                </h3> */}

                {isContentEmpty(content) ? (
                  <p>Your email content will appear here.</p>
                ) : (
                  // <p>Your email content will appear here.</p>
                  <EmailHtmlPreview content={content} fitToWidth showNavigationControls />
                )}
              </article>
            </div>
          </section>
        </div>
      </div>

      {/* Recipient Modal */}

      {showRecipients && selectedTags.length > 0 && (
        <EmailListModal
          tagGroups={selectedTags.map((tag) => ({
            id: tag.id,
            name: tag.name,
            contacts: contacts.filter((contact) =>
              contact.tag_ids?.includes(tag.id) || contact.tag_id === tag.id,
            ),
          }))}
          onClose={() =>
            setShowRecipients(false)
          }
          onViewContact={(contact) => {
            setShowRecipients(false);
            const section = contact.stage === "lead" ? "leads" : contact.stage === "customer" ? "customers" : "contacts";
            navigate(`/workspace/${currentWorkspace?.id}/${section}`, { state: { openContactId: contact.id } });
          }}
          onToggleContact={
            canUpdateContacts ? toggleEmailOptOut : undefined
          }
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Reusable Components                                                        */
/* -------------------------------------------------------------------------- */

function StatusBadge({
  mailType,
  status,
}: {
  mailType: MailType;
  status: string;
}) {
  const label = campaignStatusLabel(mailType, status);
  const isComplete = ["Email Sent", "Test"].includes(status);
  const isPending = ["Queued", "Scheduled", "Sending"].includes(status);

  return (
    <span
      className={`inline-flex rounded-md px-2.5 py-1 text-xs font-medium ${
        isComplete
          ? (mailType === "test"
            ? "bg-brand-50 text-brand-500 dark:bg-blue-500/15 dark:text-blue-400"
            : "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-400")
          : isPending
            ? "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400"
            : status === "Failed"
              ? "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400"
              : "bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300"
      }`}
    >
      {label}
    </span>
  );
}

function campaignStatusLabel(mailType: MailType, status: string): string {
  if (status === "Test") return "Test sent";
  if (status === "Partially Sent") return "Partially sent";
  if (status === "Email Sent") return "Email Sent";
  if (["Draft", "Queued", "Scheduled", "Sending", "Failed"].includes(status)) return status;
  return mailType === "test" ? "Test" : status || "Unknown";
}

function TableHeader({
  children,
  onSort,
  sortDirection,
}: {
  children: React.ReactNode;
  onSort?: () => void;
  sortDirection?: "asc" | "desc";
}) {
  return (
    <th
      className={thClass}
      aria-sort={
        onSort
          ? sortDirection === "asc"
            ? "ascending"
            : sortDirection === "desc"
              ? "descending"
              : "none"
          : undefined
      }
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className="inline-flex items-center gap-1.5 text-inherit uppercase"
        >
          {children}
          {sortDirection === "asc" ? (
            <ChevronUp size={14} aria-hidden="true" />
          ) : sortDirection === "desc" ? (
            <ChevronDown size={14} aria-hidden="true" />
          ) : (
            <ArrowUpDown size={14} aria-hidden="true" />
          )}
        </button>
      ) : (
        children
      )}
    </th>
  );
}

function ReportCard({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-center dark:border-gray-800 dark:bg-white/[0.03]">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {label}
      </p>

      <p className="mt-2 text-xl font-semibold text-gray-800 dark:text-white/90">
        {value}
      </p>
    </div>
  );
}
