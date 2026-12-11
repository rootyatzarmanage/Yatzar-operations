import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { linkedinHref } from "@/utils/linkedin";
import TagBadge from "@/components/common/TagBadge";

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
};

const card =
  "rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark";

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

const websiteHref = (value: string) => {
  const candidate = value.trim();
  if (!candidate) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
};

export default function RecordView({
  singular,
  plural,
  name,
  subtitle,
  badge,
  tagBadge,
  imageUrl,
  blocks,
  actions,
  onBack,
  onEdit,
  related = [],
  timeline = [],
}: Props) {
  const [tab, setTab] = useState<"overview" | "timeline">("overview");
  const [emailTab, setEmailTab] = useState<"Mails" | "Drafts" | "Scheduled">("Mails");
  const initials = initialsOf(name);
  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="text-sm font-medium text-[#00a6f4] hover:underline"
        >
          &larr; Back to {plural}
        </button>
        <div className="flex flex-wrap items-center gap-3">
          {actions}
          {onEdit && <button
            type="button"
            onClick={onEdit}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs transition hover:bg-brand-600"
          >
            Edit {singular.toLowerCase()}
          </button>}
        </div>
      </div>

      <section className={`${card} mb-6 flex items-center gap-5 p-5 sm:p-6`}>
        {imageUrl ? (
          <img src={imageUrl} alt="" className="size-20 shrink-0 rounded-full object-cover" />
        ) : (
          <span className="grid size-20 shrink-0 place-items-center rounded-full bg-gray-100 text-xl font-semibold text-brand-500 dark:bg-white/10">
            {initials || "?"}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold break-words text-gray-800 dark:text-white/90">
            {name || `Unnamed ${singular.toLowerCase()}`}
          </h2>
          <p className="mt-1 text-sm break-words text-gray-500 dark:text-gray-400">{subtitle}</p>
          {(badge || tagBadge) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {badge && (
                <span className="inline-block rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700 dark:bg-white/10 dark:text-gray-300">
                  {badge}
                </span>
              )}
              {tagBadge && (
                <TagBadge name={tagBadge.name} color={tagBadge.color} />
              )}
            </div>
          )}
        </div>
      </section>

      <div className="mb-4 flex border-b border-gray-200 dark:border-gray-800" role="tablist" aria-label={`${singular} details`}>
        {(["overview", "timeline"] as const).map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`relative px-5 py-3 text-sm font-medium transition ${tab === item ? "text-[#00a6f4] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-[#00a6f4]" : "text-gray-600 hover:text-[#00a6f4] dark:text-gray-300"}`}>{item === "overview" ? "Overview" : "Timeline"}</button>)}
      </div>
      {tab === "timeline" ? <section className={`${card} min-h-96 p-5 sm:p-6`}>
        <h3 className="border-b border-gray-200 pb-3 text-base font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">Timeline History</h3>
        <div className="mt-5">{timeline.length ? <div className="relative space-y-6 pl-7 before:absolute before:bottom-1 before:left-[5px] before:top-1 before:w-0.5 before:bg-[#00a6f4]/35">{timeline.map((event, index) => <div key={`${event.title}-${index}`} className="relative"><span className="absolute -left-7 top-1 size-3 rounded-full border-2 border-white bg-[#00a6f4] ring-1 ring-[#00a6f4] dark:border-gray-900"/><p className="text-sm font-medium text-[#344054] dark:text-white/90">{event.title}</p>{event.detail && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{event.detail}</p>}{event.date && <p className="mt-1 text-xs text-gray-400">{new Date(event.date).toLocaleString()}</p>}</div>)}</div> : <p className="text-sm text-gray-500">No timeline activity found.</p>}</div>
      </section> : <div className="space-y-6">
        {blocks.map((block) => (
          <section key={block.title} className={`${card} p-5 sm:p-6`}>
            <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">{block.title}</h3>
            {block.subtitle && (
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{block.subtitle}</p>
            )}
            <div className="mt-5 grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
              {block.items.map((item) => (
                <div key={item.label} className={item.label === "Description" ? "md:col-span-2" : undefined}>
                  <p className="mb-1 text-xs text-gray-500 dark:text-gray-400">{item.label}</p>
                  <p className="text-sm font-medium break-words whitespace-pre-wrap text-gray-800 dark:text-gray-200">
                    {item.link
                      ? (() => {
                          const href = item.label === "LinkedIn" ? linkedinHref(item.value) : websiteHref(item.value);
                          return href
                            ? <a href={href} target="_blank" rel="noreferrer" className="text-brand-500 hover:underline">{item.label === "LinkedIn" ? "LinkedIn" : item.value}</a>
                            : item.value || "—";
                        })()
                      : item.value || "—"}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ))}
        {related.map((block) => {
          const visibleItems = block.title === "Emails" ? block.items.filter((item) => {
            const status = (item.detail ?? "").toLowerCase();
            if (emailTab === "Drafts") return status.includes("draft");
            if (emailTab === "Scheduled") return status.includes("scheduled") || status.includes("queued");
            return !status.includes("draft") && !status.includes("scheduled") && !status.includes("queued");
          }) : block.items;
          return <section key={block.title} className={`${card} overflow-hidden`}><h3 className="border-b border-gray-200 px-5 py-4 text-base font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">{block.title}</h3>{block.title === "Emails" && <div className="flex border-b border-gray-200 px-5 dark:border-gray-800" role="tablist" aria-label="Email status">{(["Mails", "Drafts", "Scheduled"] as const).map((item) => <button key={item} type="button" role="tab" aria-selected={emailTab === item} onClick={() => setEmailTab(item)} className={`relative px-3 py-3 text-sm ${emailTab === item ? "font-medium text-[#00a6f4] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-[#00a6f4]" : "text-gray-600 dark:text-gray-300"}`}>{item}</button>)}</div>}{visibleItems.length ? <ul className="max-h-80 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">{visibleItems.map((item, index) => <li key={`${item.title}-${index}`} className="px-5 py-4">{item.href ? <Link to={item.href} className="block rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[#00a6f4]"><p className="text-sm font-medium text-[#344054] hover:text-[#00a6f4] dark:text-white/90">{item.title}</p>{item.detail && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{item.detail}</p>}</Link> : <><p className="text-sm font-medium text-gray-800 dark:text-white/90">{item.title}</p>{item.detail && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{item.detail}</p>}</>}</li>)}</ul> : <p className="px-5 py-4 text-sm text-gray-500 dark:text-gray-400">No records found</p>}</section>;
        })}
      </div>}
    </div>
  );
}
