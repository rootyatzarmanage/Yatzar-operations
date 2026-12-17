import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { linkedinHref } from "@/utils/linkedin";
import TagBadge from "@/components/common/TagBadge";
import RecordInventory, { type InventoryMailFlow, type RecordInventoryProps, type RecordInventoryTab } from "@/components/inventory/RecordInventory";
import InventoryBulkMail from "@/components/inventory/InventoryBulkMail";

export type ViewItem = { label: string; value: string; link?: boolean };
export type ViewBlock = { title: string; subtitle?: string; items: ViewItem[] };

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
  related?: { title: string; items: { title: string; detail?: string; href?: string }[] }[];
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
  const [tab, setTab] = useState<"overview" | "timeline" | RecordInventoryTab>(readSavedTab);
  const [inventoryTab, setInventoryTab] = useState<RecordInventoryTab>(() => {
    const saved = readSavedTab();
    return inventoryTabs.includes(saved as RecordInventoryTab) ? saved as RecordInventoryTab : "Documents";
  });
  useEffect(() => {
    if (!storageKey) return;
    try { sessionStorage.setItem(storageKey, tab); } catch { /* Storage can be disabled by browser privacy settings. */ }
  }, [storageKey, tab]);
  const openInventoryTab = (item: RecordInventoryTab) => {
    setInventoryTab(item);
    setTab(item);
  };
  const [emailTab, setEmailTab] = useState<"Mails" | "Drafts" | "Scheduled">("Mails");
  const [mailFlow, setMailFlow] = useState<InventoryMailFlow>();
  const [mailNotice, setMailNotice] = useState("");
  const initials = initialsOf(name);

  if (mailFlow && inventory) return <InventoryBulkMail workspace={inventory.workspace} targets={[mailFlow.target]}
    initialSelectedIds={[mailFlow.target.id]} singleRecipient initialTemplateCode={mailFlow.templateCode} initialDocumentCodes={mailFlow.documentCodes}
    onClose={() => setMailFlow(undefined)} onSaved={(notice) => { setMailFlow(undefined); setMailNotice(notice); }} />;

  return (
    <div className="w-full">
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
          onClick={() => openInventoryTab(item)} className="app-tab">{item}</button>)}
        <button type="button" role="tab" aria-selected={tab === "timeline"} onClick={() => setTab("timeline")} className="app-tab">Timeline</button>
      </div>
      {inventory && inventoryTab && <div hidden={!inventoryTabs.some((item) => item === tab) && tab !== "Mail"}>
        <RecordInventory key={`${inventory.workspace}:${inventory.record}`} {...inventory} onOpenMail={setMailFlow} tab={inventoryTab} setTab={openInventoryTab} />
      </div>}

      {tab === "timeline" ? <section className={`${card} min-h-96 p-5 sm:p-6`}>
        <h3 className="border-b border-[#e5f2f9] pb-3 text-base font-semibold text-[#183b50] dark:border-gray-800 dark:text-white/90">Timeline History</h3>
        <div className="mt-5">{timeline.length ? <div className="relative space-y-6 pl-7 before:absolute before:bottom-1 before:left-[5px] before:top-1 before:w-0.5 before:bg-[#00a6f4]/35">{timeline.map((event, index) => <div key={`${event.title}-${index}`} className="relative"><span className="absolute -left-7 top-1 size-3 rounded-full border-2 border-white bg-[#00a6f4] ring-1 ring-[#00a6f4] dark:border-gray-900"/><p className="text-sm font-medium text-[#24485d] dark:text-white/90">{event.title}</p>{event.detail && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{event.detail}</p>}{event.date && <p className="mt-1 text-xs text-gray-400">{new Date(event.date).toLocaleString()}</p>}</div>)}</div> : <p className="text-sm text-gray-500">No timeline activity found.</p>}</div>
      </section> : tab === "overview" ? <div className={`grid grid-cols-1 items-start gap-4 ${related.length ? "min-[600px]:grid-cols-12" : ""}`}>
        <div className={`space-y-4 ${related.length ? "min-[600px]:col-span-7" : ""}`}>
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

        {related.length > 0 && <aside className="space-y-4 min-[600px]:col-span-5">
          {related.map((block) => {
            const visibleItems = block.title === "Emails" ? block.items.filter((item) => {
              const status = (item.detail ?? "").toLowerCase();
              if (emailTab === "Drafts") return status.includes("draft");
              if (emailTab === "Scheduled") return status.includes("scheduled") || status.includes("queued");
              return !status.includes("draft") && !status.includes("scheduled") && !status.includes("queued");
            }) : block.items;
            return <section key={block.title} className={`${card} overflow-hidden`}>
              <h3 className="border-b border-[#e7f2f8] px-4 py-3 text-sm font-semibold text-[#183b50] dark:border-gray-800 dark:text-white/90">{block.title}</h3>
              {block.title === "Emails" && <div className="flex border-b border-[#e7f2f8] px-3 dark:border-gray-800" role="tablist" aria-label="Email status">{(["Mails", "Drafts", "Scheduled"] as const).map((item) => <button key={item} type="button" role="tab" aria-selected={emailTab === item} onClick={() => setEmailTab(item)} className={`relative px-3 py-2.5 text-xs ${emailTab === item ? "font-medium text-[#008ecf] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-[#00a6f4]" : "text-[#688397] dark:text-gray-300"}`}>{item}</button>)}</div>}
              {visibleItems.length ? <ul className={`${visibleItems.length > 3 ? "max-h-60 overflow-y-auto" : ""} divide-y divide-[#edf5fa] dark:divide-gray-800`}>{visibleItems.map((item, index) => <li key={`${item.title}-${index}`} className="px-4 py-3">{item.href ? <Link to={item.href} className="block rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[#00a6f4]"><p className="text-sm font-medium text-[#24485d] hover:text-[#008ecf] dark:text-white/90">{item.title}</p>{item.detail && <p className="mt-1 text-xs text-[#7892a3] dark:text-gray-400">{item.detail}</p>}</Link> : <><p className="text-sm font-medium text-[#24485d] dark:text-white/90">{item.title}</p>{item.detail && <p className="mt-1 text-xs text-[#7892a3] dark:text-gray-400">{item.detail}</p>}</>}</li>)}</ul> : <p className="px-4 py-8 text-center text-xs text-[#7892a3] dark:text-gray-400">No records found</p>}
            </section>;
          })}
        </aside>}
      </div> : null}
    </div>
  );
}
