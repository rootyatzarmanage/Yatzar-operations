import { usePageView } from "@/hooks/usePageQuery";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Eye, FileText, Mail as MailIcon, X } from "lucide-react";
import { linkedinHref } from "@/utils/linkedin";
import TagBadge from "@/components/common/TagBadge";
import RecordInventory, { type InventoryMailFlow, type RecordInventoryProps, type RecordInventoryTab } from "@/components/inventory/RecordInventory";
import InventoryBulkMail from "@/components/inventory/InventoryBulkMail";
import { getInventoryDocumentPdf, getInventoryMail, type IssuedDocument, type Mail } from "@/api/inventory";
import InventoryDialog from "@/components/inventory/InventoryDialog";
import { DocumentPreview } from "@/components/inventory/DocumentPreview";
import { InventoryMessage, primaryClass } from "@/components/inventory/InventoryFields";

export type ViewItem = { label: string; value: string; link?: boolean };
export type ViewBlock = { title: string; subtitle?: string; items: ViewItem[] };
type RelatedItem = { title: string; detail?: string; href?: string; status?: string; mailId?: string };

type Props = {
  singular: string;
  plural: string;
  name: string;
  subtitle: string;
  badge?: string;
  tagBadge?: { name: string; color: string };
  imageUrl?: string;
  blocks: ViewBlock[];
  actions?: ReactNode;
  onBack: () => void;
  onEdit?: () => void;
  related?: { title: string; items: RelatedItem[] }[];
  timeline?: { title: string; detail?: string; date?: string }[];
  inventory?: RecordInventoryProps;
};

const card = "rounded-xl border border-[#d8edf8] bg-white shadow-[0_1px_3px_rgba(15,76,117,0.06)] dark:border-gray-800 dark:bg-gray-dark";
const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
const websiteHref = (value: string) => {
  if (!value.trim()) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch { return null; }
};

function AttachmentPdf({ workspace, record, id, name }: { workspace: string; record: string; id: string; name: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    void getInventoryDocumentPdf(workspace, record, id, controller.signal).then((pdf) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(pdf);
      setUrl(objectUrl);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load the PDF.");
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [workspace, record, id]);

  if (error) return <InventoryMessage error={error} />;
  if (!url) return <p role="status" className="text-sm text-gray-500">Loading PDF…</p>;
  return <div className="space-y-2">
    <a href={url} target="_blank" rel="noopener" className={`${primaryClass} hover:!bg-[#008ecf]`}>Open PDF in a new tab</a>
    <iframe src={url} title={name} className="h-[28rem] w-full rounded-lg border border-[#d8edf8] bg-white dark:border-gray-800" />
  </div>;
}

function MailOverview({ workspace, record, mail, documents, onClose }: {
  workspace: string; record: string; mail: Mail; documents: IssuedDocument[]; onClose: () => void;
}) {
  const [html, setHtml] = useState<string>();
  const [error, setError] = useState("");
  const [attachmentId, setAttachmentId] = useState<string>();
  useEffect(() => {
    let active = true;
    void getInventoryMail(workspace, record, mail.id).then((result) => {
      if (active) setHtml(result.html);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load the email.");
    });
    return () => { active = false; };
  }, [workspace, record, mail.id]);

  const details = [
    { label: mail.sender === "workspace" ? "From" : "Reply to", value: mail.from_address || "—" },
    { label: "To", value: mail.to_emails.join(", ") || "—" },
    { label: "Cc", value: mail.cc_emails.join(", ") },
    { label: "Bcc", value: mail.bcc_emails?.join(", ") },
    { label: "Created", value: new Date(mail.created_at).toLocaleString() },
    { label: "Scheduled for", value: mail.status === "Scheduled" && mail.scheduled_at ? new Date(mail.scheduled_at).toLocaleString() : "" },
    { label: mail.status === "Sent" ? "Sent" : "Completed", value: mail.completed_at ? new Date(mail.completed_at).toLocaleString() : "" },
  ];
  const attachedDocuments = mail.attachment_ids.map((id) => {
    const document = documents.find((item) => item.id === id);
    return { id, name: document ? `${document.name} · ${document.reference}${document.versioned ? ` · Rev ${document.revision}` : ""}` : "PDF attachment" };
  });
  const pendingDocuments = (mail.document_codes ?? []).filter((code) =>
    !documents.some((document) => document.code === code && mail.attachment_ids.includes(document.id)));

  return <InventoryDialog title="Email overview" wide flush onClose={onClose}>
    <header className="sticky top-0 z-10 flex items-start gap-3 border-b border-gray-200 bg-white px-5 py-4 dark:border-gray-800 dark:bg-gray-dark sm:px-6">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-500/10 text-brand-500 dark:bg-brand-500/15"><MailIcon size={19} /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400">Email overview</p>
        <h2 className="mt-0.5 break-words text-[17px] font-semibold text-gray-800 dark:text-white/90">{mail.subject || "Untitled email"}</h2>
      </div>
      <button type="button" autoFocus aria-label="Close email overview" title="Close"
        className="shrink-0 rounded-lg border border-gray-200 p-2 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
        onClick={onClose}><X size={18} /></button>
    </header>
    <div className="grid items-start gap-4 bg-gray-50 p-5 dark:bg-gray-950/40 sm:p-6 md:grid-cols-[minmax(0,1fr)_minmax(14rem,16rem)]">
      <aside aria-label="Message details" className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-dark md:col-start-2 md:row-start-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">Details</h3>
          <span className="rounded-full bg-brand-500/10 px-2.5 py-1 text-xs font-semibold text-brand-500 dark:bg-brand-500/15">{mail.status}</span>
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-1">
          {details.filter(({ value }) => value).map(({ label, value }) => <div key={label} className="min-w-0">
            <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className="mt-1 break-words text-sm text-gray-800 dark:text-gray-200">{value}</dd>
          </div>)}
        </dl>
      </aside>
      <div className="min-w-0 space-y-4 md:col-start-1 md:row-start-1">
        <InventoryMessage error={error || mail.error || ""} />
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-dark">
          <h3 className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">Message</h3>
          {html === undefined && !error && <p role="status" className="p-4 text-sm text-gray-500">Loading email…</p>}
          {html !== undefined && (html.trim()
            ? <div className="[&_iframe]:block [&_iframe]:h-[clamp(17rem,43dvh,30rem)] [&_iframe]:rounded-none [&_iframe]:border-0">
              <DocumentPreview html={html} title="Email message" appearance="email" />
            </div>
            : <p className="p-4 text-sm text-gray-500">No message body.</p>)}
        </section>
        {(attachedDocuments.length > 0 || pendingDocuments.length > 0) && <section className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-dark">
          <h3 className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">Attachments</h3>
          <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
            {attachedDocuments.map(({ id, name }) => {
              const expanded = attachmentId === id;
              return <li key={id}>
                <div className="flex items-center justify-between gap-3 px-4 py-3 text-gray-800 dark:text-gray-200">
                  <span className="flex min-w-0 items-center gap-2"><FileText size={16} className="shrink-0 text-brand-500" /><span className="break-words">{name}</span></span>
                  <button type="button" aria-expanded={expanded} aria-label={`${expanded ? "Hide" : "View"} PDF: ${name}`}
                    className={`${primaryClass} shrink-0 hover:!bg-[#008ecf]`} onClick={() => setAttachmentId(expanded ? undefined : id)}>
                    <Eye size={15} />{expanded ? "Hide PDF" : "View PDF"}
                  </button>
                </div>
                {expanded && <div className="px-4 pb-4"><AttachmentPdf key={id} workspace={workspace} record={record} id={id} name={name} /></div>}
              </li>;
            })}
            {pendingDocuments.map((code) => <li key={code} className="px-4 py-3">{code} · Document template</li>)}
          </ul>
        </section>}
      </div>
    </div>
  </InventoryDialog>;
}

export default function RecordView({
  singular, plural, name, subtitle, badge, tagBadge, imageUrl, blocks, actions,
  onBack, onEdit, related = [], timeline = [], inventory,
}: Props) {
  const inventoryTabs: RecordInventoryTab[] = inventory
    ? ["Documents", "Register", ...(inventory.stage === "customer" ? ["Pricing", "Progress"] as const : [])]
    : [];
  const storageKey = inventory ? `record-view-tab:${inventory.workspace}:${inventory.record}` : undefined;
  const readSavedTab = (): "overview" | "timeline" | RecordInventoryTab => {
    if (!storageKey) return "overview";
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved === "overview" || saved === "timeline" || inventoryTabs.includes(saved as RecordInventoryTab)) return saved as "overview" | "timeline" | RecordInventoryTab;
    } catch { /* Storage can be disabled by browser privacy settings. */ }
    return "overview";
  };
  const [initialTab] = useState(readSavedTab);
  const [tab, setTab] = usePageView<"overview" | "timeline" | RecordInventoryTab>(
    "recordTab", ["overview", "timeline", ...inventoryTabs, ...(inventory ? ["Mail" as const] : [])], initialTab,
  );
  const inventoryTab = tab === "Mail" || inventoryTabs.includes(tab as RecordInventoryTab)
    ? tab as RecordInventoryTab : "Documents";
  useEffect(() => {
    if (!storageKey || tab === "Mail") return;
    try { sessionStorage.setItem(storageKey, tab); } catch { /* Storage can be disabled by browser privacy settings. */ }
  }, [storageKey, tab]);
  const [emailTab, setEmailTab] = useState<"Mails" | "Drafts" | "Scheduled">("Mails");
  const [mailFlow, setMailFlow] = useState<InventoryMailFlow>();
  const [mailNotice, setMailNotice] = useState("");
  useAutoDismissMessage(mailNotice, setMailNotice);
  const [pendingMailIds, setPendingMailIds] = useState<string[]>([]);
  const [recordMail, setRecordMail] = useState<{ record: string; mails: Mail[]; documents: IssuedDocument[] }>();
  const [openMailId, setOpenMailId] = useState<string>();
  const updateRecordMail = useCallback((record: string, mails: Mail[], documents: IssuedDocument[]) => setRecordMail({ record, mails, documents }), []);
  useEffect(() => {
    const latestMailList = recordMail;
    if (!pendingMailIds.length || !latestMailList || latestMailList.record !== inventory?.record) return;
    const tracked = pendingMailIds.map((id) => latestMailList.mails.find((mail) => mail.id === id)).filter((mail): mail is Mail => Boolean(mail));
    if (tracked.length !== pendingMailIds.length || tracked.some((mail) => ["Queued", "Sending", "Scheduled"].includes(mail.status))) return;
    const sent = tracked.filter((mail) => mail.status === "Sent").length;
    const failed = tracked.filter((mail) => mail.status === "Failed").length;
    const partial = tracked.filter((mail) => mail.status === "Partially Sent").length;
    setMailNotice(failed || partial
      ? `${sent} sent, ${failed + partial} need attention. Open the email for delivery details.`
      : `${sent} email(s) sent successfully.`);
    setPendingMailIds([]);
  }, [pendingMailIds, recordMail, inventory?.record]);
  const openMail = recordMail?.record === inventory?.record ? recordMail?.mails.find((mail) => mail.id === openMailId) : undefined;
  const inventoryMailItems: RelatedItem[] = recordMail && recordMail.record === inventory?.record ? recordMail.mails.map((mail) => ({
    title: mail.subject || "Untitled email",
    status: mail.status,
    mailId: mail.id,
    detail: [mail.status, mail.from_address && `From ${mail.from_address}`, mail.error].filter(Boolean).join(" · "),
  })) : [];
  const relatedBlocks = related.some((block) => block.title === "Emails")
    ? related.map((block) => block.title === "Emails" ? { ...block, items: [...inventoryMailItems, ...block.items] } : block)
    : inventory ? [...related, { title: "Emails", items: inventoryMailItems }] : related;
  const initials = initialsOf(name);

  if (mailFlow && inventory) return <InventoryBulkMail workspace={inventory.workspace} targets={[mailFlow.target]}
    initialSelectedIds={[mailFlow.target.id]} singleRecipient initialTemplateCode={mailFlow.templateCode} initialDocumentCodes={mailFlow.documentCodes} initialIssuedDocument={mailFlow.issuedDocument} initialTemplateVersion={mailFlow.templateVersion}
    onClose={() => setMailFlow(undefined)} onSaved={(notice, mails) => {
      setMailFlow(undefined);
      setMailNotice(notice);
      setPendingMailIds(notice.includes("queued") ? (mails ?? []).map((mail) => mail.id) : []);
    }} />;

  return (
    <div className="w-full">
      {openMail && inventory && recordMail && <MailOverview key={openMail.id} workspace={inventory.workspace}
        record={inventory.record} mail={openMail} documents={recordMail.documents} onClose={() => setOpenMailId(undefined)} />}
      {mailNotice && <div role="status" className="mb-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300">{mailNotice}</div>}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-[#00a6f4] hover:underline">
          <span aria-hidden="true">←</span> Back to {plural}
        </button>
        {onEdit && <button type="button" onClick={onEdit} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#00a6f4] px-4 text-sm font-medium text-white shadow-sm transition hover:bg-[#008ecf]"><span aria-hidden="true">✎</span> Edit {singular.toLowerCase()}</button>}
      </div>

      <section className={`${card} mb-4 flex flex-wrap items-center gap-4 p-4 sm:p-5`}>
        {imageUrl ? <img src={imageUrl} alt="" className="size-14 shrink-0 rounded-full object-cover ring-4 ring-[#e7f6ff]" /> : <span className="grid size-14 shrink-0 place-items-center rounded-full bg-[#c8e9fb] text-lg font-semibold text-[#1673a5] dark:bg-[#00a6f4]/20 dark:text-[#73cefa]">{initials || "?"}</span>}
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-xl font-semibold text-[#183b50] dark:text-white/90">{name || `Unnamed ${singular.toLowerCase()}`}</h2>
          {subtitle && <p className="mt-1 break-words text-sm text-[#668397] dark:text-gray-400">{subtitle}</p>}
          {(badge || tagBadge) && <div className="mt-2 flex flex-wrap items-center gap-2">
            {badge && <span className="inline-block rounded-full bg-[#e7f6ff] px-2.5 py-1 text-xs font-medium text-[#1673a5] dark:bg-[#00a6f4]/15 dark:text-[#84d5ff]">{badge}</span>}
            {tagBadge && <TagBadge name={tagBadge.name} color={tagBadge.color} />}
          </div>}
        </div>
        {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">{actions}</div>}
      </section>

      <div className="mb-3 flex overflow-x-auto border-b border-[#d8edf8] dark:border-gray-800" role="tablist" aria-label={`${singular} details`}>
        <button type="button" role="tab" aria-selected={tab === "overview"} onClick={() => setTab("overview")} className="app-tab">Overview</button>
        {inventoryTabs.map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item}
          onClick={() => setTab(item)} className="app-tab">{item}</button>)}
        <button type="button" role="tab" aria-selected={tab === "timeline"} onClick={() => setTab("timeline")} className="app-tab">Timeline</button>
      </div>
      {inventory && inventoryTab && <div hidden={!inventoryTabs.some((item) => item === tab) && tab !== "Mail"}>
        <RecordInventory key={`${inventory.workspace}:${inventory.record}`} {...inventory}
          onOpenMail={setMailFlow} onMailsChange={updateRecordMail} tab={inventoryTab} setTab={setTab} />
      </div>}

      {tab === "timeline" ? <section className={`${card} min-h-96 p-5 sm:p-6`}>
        <h3 className="border-b border-[#e5f2f9] pb-3 text-base font-semibold text-[#183b50] dark:border-gray-800 dark:text-white/90">Timeline History</h3>
        <div className="mt-5">{timeline.length ? <div className="relative space-y-6 pl-7 before:absolute before:bottom-1 before:left-[5px] before:top-1 before:w-0.5 before:bg-[#00a6f4]/35">{timeline.map((event, index) => <div key={`${event.title}-${index}`} className="relative"><span className="absolute -left-7 top-1 size-3 rounded-full border-2 border-white bg-[#00a6f4] ring-1 ring-[#00a6f4] dark:border-gray-900"/><p className="text-sm font-medium text-[#24485d] dark:text-white/90">{event.title}</p>{event.detail && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{event.detail}</p>}{event.date && <p className="mt-1 text-xs text-gray-400">{new Date(event.date).toLocaleString()}</p>}</div>)}</div> : <p className="text-sm text-gray-500">No timeline activity found.</p>}</div>
      </section> : tab === "overview" ? <div className={`grid grid-cols-1 items-start gap-4 ${relatedBlocks.length ? "min-[600px]:grid-cols-12" : ""}`}>
        <div className={`space-y-4 ${relatedBlocks.length ? "min-[600px]:col-span-7" : ""}`}>
          {blocks.map((block) => <section key={block.title} className={`${card} overflow-hidden`}>
            <div className="border-b border-[#e7f2f8] px-4 py-3 dark:border-gray-800"><h3 className="text-sm font-semibold text-[#183b50] dark:text-white/90">{block.title}</h3>{block.subtitle && <p className="mt-0.5 text-xs text-[#7892a3] dark:text-gray-400">{block.subtitle}</p>}</div>
            <div className="grid grid-cols-1 gap-x-5 gap-y-4 p-4 sm:grid-cols-2">
              {block.items.map((item) => <div key={item.label} className={item.label === "Description" ? "sm:col-span-2" : undefined}>
                <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-[#7892a3]">{item.label}</p>
                <p className="min-h-4 break-words whitespace-pre-wrap text-sm text-[#24485d] dark:text-gray-200">
                  {item.link ? (() => { const href = item.label === "LinkedIn" ? linkedinHref(item.value) : websiteHref(item.value); return href ? <a href={href} target="_blank" rel="noreferrer" className="text-[#008ecf] hover:underline">{item.label === "LinkedIn" ? "LinkedIn" : item.value}</a> : item.value || "—"; })() : item.value || "—"}
                </p>
              </div>)}
            </div>
          </section>)}
        </div>

        {relatedBlocks.length > 0 && <aside className="space-y-4 min-[600px]:col-span-5">
          {relatedBlocks.map((block) => {
            const visibleItems = block.title === "Emails" ? block.items.filter((item) => {
              const status = (item.status ?? item.detail ?? "").toLowerCase();
              if (emailTab === "Drafts") return status.includes("draft");
              if (emailTab === "Scheduled") return status.includes("scheduled") || status.includes("queued") || status === "sending";
              return !status.includes("draft") && !status.includes("scheduled") && !status.includes("queued") && status !== "sending";
            }) : block.items;
            return <section key={block.title} className={`${card} overflow-hidden`}>
              <h3 className="border-b border-[#e7f2f8] px-4 py-3 text-sm font-semibold text-[#183b50] dark:border-gray-800 dark:text-white/90">{block.title}</h3>
              {block.title === "Emails" && <div className="flex border-b border-[#e7f2f8] px-3 dark:border-gray-800" role="tablist" aria-label="Email status">{(["Mails", "Drafts", "Scheduled"] as const).map((item) => <button key={item} type="button" role="tab" aria-selected={emailTab === item} onClick={() => setEmailTab(item)} className={`relative px-3 py-2.5 text-xs ${emailTab === item ? "font-medium text-[#008ecf] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-[#00a6f4]" : "text-[#688397] dark:text-gray-300"}`}>{item}</button>)}</div>}
              {visibleItems.length ? <ul className={`${visibleItems.length > 3 ? "max-h-60 overflow-y-auto" : ""} divide-y divide-[#edf5fa] dark:divide-gray-800`}>
                {visibleItems.map((item, index) => {
                  const content = <>
                    <span className="block break-words text-sm font-medium text-[#24485d] dark:text-white/90">{item.title}</span>
                    {item.detail && <span className="mt-1 block break-words text-xs text-[#7892a3] dark:text-gray-400">{item.detail}</span>}
                  </>;
                  const rowClass = "block w-full px-4 py-3 text-left hover:bg-brand-50 focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-brand-500 dark:hover:bg-white/5";
                  return <li key={item.mailId ?? `${item.title}-${index}`}>
                    {item.mailId ? <button type="button" className={rowClass} onClick={() => setOpenMailId(item.mailId)}>{content}</button>
                      : item.href ? <Link to={item.href} className={rowClass}>{content}</Link>
                        : <div className="px-4 py-3">{content}</div>}
                  </li>;
                })}
              </ul> : <p className="px-4 py-8 text-center text-xs text-[#7892a3] dark:text-gray-400">No records found</p>}
            </section>;
          })}
        </aside>}
      </div> : null}
    </div>
  );
}
