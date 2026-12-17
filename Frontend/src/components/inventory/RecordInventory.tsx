import { useEffect, useRef, useState } from "react";
import {
  getDocument, getInventory, getInventoryMail, getInventoryRecord, issueDocument, saveInventoryProfile, setDocumentStatus,
  type Company, type InventoryRecord, type IssuedDocument, type Profile, type Template,
} from "@/api/inventory";
import { DEFAULT_RATE, DEFAULT_SETTINGS, CLIENT_FIELD_MAP, SETTINGS_FIELD_MAP, DOC_STATUSES, PARAM_DEFS, STAGES, calc, pageHTML, renderDoc } from "./documentEngine";
import { DocumentPreview, downloadCsv, downloadWord, printDocument, safeDocument } from "./DocumentPreview";
import { Field, InventoryMessage, TextField, buttonClass, inputClass, inventoryCard, primaryClass, tableClass } from "./InventoryFields";
import { makeClient, RecordPricing, RecordProgress } from "./RecordPricing";
import InventoryComposer, { draftFromMail, type MailDraft } from "./InventoryComposer";

export type RecordInventoryTab = "Documents" | "Register" | "Pricing" | "Progress" | "Mail";
export type RecordInventoryProps = {
  workspace: string; record: string; stage: string; customerNumber?: string; canUpdate: boolean; canIssue: boolean;
};
const blankProfile = (plan: string, years: number): Profile => ({
  version: 0, fields: {}, params: {}, products: [], options: { plan, years, express: false, existing: 0, optional: {} },
  steps: { lead: { done: true } }, batches: { delivered: 0, approved: 0 }, outcome: "",
});
const errorText = (error: unknown) => error instanceof Error ? error.message : "Unable to complete the inventory action.";
const labelFor = (key: string) => key.toLowerCase().replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
const mailDocumentCodes: Record<string, string[]> = { E01: ["NDA", "IRQ"], E02: ["QUO", "PSC"], E03: ["BDN"], E04: ["INV"], E05: ["INV", "CCA"] };

export default function RecordInventory({ workspace, record, customerNumber, canUpdate, canIssue, tab, setTab }: RecordInventoryProps & {
  tab: RecordInventoryTab; setTab: (tab: RecordInventoryTab) => void;
}) {
  const [config, setConfig] = useState<Awaited<ReturnType<typeof getInventory>>>();
  const [entry, setEntry] = useState<InventoryRecord>();
  const [profile, setProfile] = useState<Profile>();
  const [savedProfile, setSavedProfile] = useState<Profile>();
  const [code, setCode] = useState("");
  const [showMissing, setShowMissing] = useState(false);
  const [preview, setPreview] = useState<{ title: string; html: string }>();
  const [composer, setComposer] = useState<MailDraft>();
  const [mailFilter, setMailFilter] = useState("All");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const pendingIssue = useRef<{ key: string; id: string }>(null);
  const dirty = profile !== savedProfile;

  useEffect(() => {
    let current = true;
    Promise.all([getInventory(workspace), getInventoryRecord(workspace, record)]).then(([settings, details]) => {
      if (!current) return;
      setConfig(settings);
      setEntry(details);
      const rate = settings.rate ?? DEFAULT_RATE;
      const initial = details.profile ?? blankProfile(rate.plans.find((plan) => plan.name === "Starter")?.name ?? rate.plans[0].name, rate.years[0][0]);
      setProfile(initial);
      setSavedProfile(initial);
      setCode((value) => value || settings.templates.find((template) => template.kind === "doc")?.code || "");
    }).catch((reason: unknown) => { if (current) setError(errorText(reason)); });
    return () => { current = false; };
  }, [workspace, record]);

  useEffect(() => {
    if (tab !== "Mail" || !entry?.mails.some((mail) => ["Queued", "Sending", "Scheduled"].includes(mail.status) || ["Pending", "Sending"].includes(mail.summary_status))) return;
    const timer = window.setInterval(() => {
      void getInventoryRecord(workspace, record).then((latest) => {
        setEntry((current) => current && { ...current, mails: latest.mails, documents: latest.documents });
      }).catch(() => {});
    }, 6000);
    return () => window.clearInterval(timer);
  }, [workspace, record, tab, entry?.mails]);

  const perform = async (action: () => Promise<void>, success = "") => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try { await action(); setMessage(success); }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  };
  if (!entry || !config || !profile) return <div className={inventoryCard}>
    <InventoryMessage error={error} />{!error && <p role="status">Loading record inventory…</p>}
  </div>;

  const rate = config.rate ?? DEFAULT_RATE;
  const company: Company = { ...DEFAULT_SETTINGS, email: config.workspace_from ?? "", ...config.company };
  for (const [key, setting] of Object.entries(SETTINGS_FIELD_MAP)) {
    const editedValue = profile.fields[key];
    if (editedValue !== undefined) company[setting] = editedValue;
  }
  const template = config.templates.find((item) => item.code === code);
  const client = makeClient(profile, entry.defaults, entry.documents, customerNumber || record);
  if (!rate.plans.some((plan) => plan.name === client.opt.plan)) client.opt = { ...client.opt, plan: rate.plans[0].name };
  const getRender = (item: Template, pending = false) => {
    const values = { ...client };
    const settings = { ...company };
    const params = { ...item.defaults, ...profile.params };
    Object.entries(item.defaults).forEach(([key, value]) => {
      const field = CLIENT_FIELD_MAP[key];
      const setting = SETTINGS_FIELD_MAP[key];
      if (field && !values[field]) values[field] = value;
      if (setting && !settings[setting]) settings[setting] = value;
    });
    for (const [key, setting] of Object.entries(SETTINGS_FIELD_MAP)) {
      if (profile.fields[key] !== undefined) settings[setting] = profile.fields[key];
    }
    return renderDoc({ ...values, params }, item, { draft: !pending, pending }, rate, settings, { strip: pending });
  };
  const render = template ? getRender(template) : undefined;
  const missing = render?.missing ?? [];
  const documentFields = template ? Array.from(new Set([
    ...missing,
    ...[...template.body.matchAll(/\{\{([A-Z0-9_]+)\}\}|\{(company\.details\.[a-zA-Z0-9_]+|(?:contacts|leads|customers)\.[a-z_]+)\}/g)].map((match) => match[1] ?? match[2])
      .filter((key) => CLIENT_FIELD_MAP[key] || key in profile.params || key in template.defaults),
    ...(template.params.includes("MILESTONE") && profile.params.MILESTONE === "CUSTOM" ? ["INV_CUSTOM_AMOUNT", "INV_CUSTOM_DESC"] : []),
  ])).filter((key) => !PARAM_DEFS[key] && (key.includes(".") || CLIENT_FIELD_MAP[key] || key in profile.params || key in template.defaults)) : [];
  const saveDetails = async () => {
    if (!dirty) return;
    const saved = await saveInventoryProfile(workspace, record, profile);
    setProfile(saved);
    setSavedProfile(saved);
  };
  const openTemplate = (next: string) => {
    setCode(next);
    setShowMissing(false);
    setTab("Documents");
  };
  const compose = (item?: Template, attachment?: IssuedDocument) => {
    let subject = attachment?.name ?? "";
    let body = "";
    const selected = new Set(attachment ? [attachment.id] : []);
    if (item?.kind === "email") {
      const loaded = new DOMParser().parseFromString(safeDocument(getRender(item, true).html), "text/html");
      const first = loaded.body.firstElementChild;
      const text = first?.textContent?.trim() ?? "";
      const explicit = item.subject ? getRender({ ...item, body: item.subject }, true).html : "";
      if (/^subject:/i.test(text)) first?.remove();
      subject = explicit ? new DOMParser().parseFromString(safeDocument(explicit), "text/html").body.textContent ?? "" :
        /^subject:/i.test(text) ? text.replace(/^subject:\s*/i, "") : item.name;
      body = loaded.body.innerHTML;
      for (const related of mailDocumentCodes[item.code] ?? []) {
        const doc = [...entry.documents].reverse().find((value) => value.code === related && !["Void", "Superseded"].includes(value.status));
        if (doc) selected.add(doc.id);
      }
    }
    setComposer({
      id: crypto.randomUUID(), templateCode: item?.kind === "email" ? item.code : undefined, sender: "workspace", from: "", to: String(client.contactEmail ?? ""), cc: "",
      subject, html: body, attachments: [...selected], scheduledAt: "",
    });
    setTab("Mail");
  };
  const issue = (item: Template, asNew: boolean, send: boolean) => perform(async () => {
    await saveDetails();
    const snapshot = getRender(item, true);
    const key = JSON.stringify([item.code, item.version, asNew, snapshot.html]);
    if (pendingIssue.current?.key !== key) pendingIssue.current = { key, id: crypto.randomUUID() };
    const invoice = snapshot.invoice;
    const document = await issueDocument(workspace, record, pendingIssue.current.id, item,
      pageHTML(snapshot.html, company), invoice ? { milestone: invoice.milestone, totalText: invoice.fmt(invoice.total) } : {}, asNew);
    const [latest, content] = await Promise.all([getInventoryRecord(workspace, record), getDocument(workspace, record, document.id)]);
    pendingIssue.current = null;
    setEntry(latest);
    if (latest.profile) {
      setProfile(latest.profile);
      setSavedProfile(latest.profile);
    }
    if (send) compose(undefined, document);
    else {
      setPreview({ title: document.reference, html: content.html });
      setTab("Register");
    }
  }, "Document issued.");
  const updateToken = (key: string, value: string) => {
    const field = CLIENT_FIELD_MAP[key];
    const setting = SETTINGS_FIELD_MAP[key];
    setProfile(field ? { ...profile, fields: { ...profile.fields, [field]: value } } : setting ?
      { ...profile, fields: { ...profile.fields, [key]: value } } :
      { ...profile, params: { ...profile.params, [key]: value } });
  };
  const selectDocument = (document: IssuedDocument) => perform(async () => {
    const content = await getDocument(workspace, record, document.id);
    setPreview({ title: `${document.reference}${document.versioned ? ` · Rev ${document.revision}` : ""}`, html: content.html });
  });
  const exportDocument = (document: IssuedDocument) => perform(async () => {
    const content = await getDocument(workspace, record, document.id);
    downloadWord(content.html, `${document.reference}-R${document.revision}`);
  });
  return <div className="space-y-4 text-gray-800 dark:text-gray-200" aria-busy={busy}>
    <InventoryMessage error={error} message={message} />
    {canUpdate && (tab === "Documents" || tab === "Pricing" || tab === "Progress") && <div className="flex flex-wrap items-center justify-end gap-3">
      {dirty && <p className="text-sm text-gray-500">You have unsaved record details.</p>}
      <button type="button" className={primaryClass} disabled={busy || !dirty}
        onClick={() => void perform(saveDetails, "Record details saved.")}>Save details</button>
    </div>}
    {tab === "Pricing" && <RecordPricing profile={{ ...profile, options: client.opt }} setProfile={setProfile}
      defaults={entry.defaults} rate={rate} company={company} products={config.products} columns={config.columns} readOnly={!canUpdate || busy} />}
    {tab === "Progress" && <RecordProgress profile={profile} setProfile={setProfile} readOnly={!canUpdate || busy}
      openDocument={openTemplate} batchTotal={calc(client, rate, company).batches} />}
    {tab === "Documents" && <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className={`${inventoryCard} max-h-[75vh] overflow-y-auto`}>
        {STAGES.map((stage) => {
          const templates = config.templates.filter((item) => item.stage === stage);
          return templates.length > 0 && <div key={stage}>
            <h2 className="mb-1 text-xs font-semibold uppercase text-gray-500">{stage}</h2>
            {templates.map((item) => <button type="button" key={item.code} aria-pressed={code === item.code}
              className="block w-full rounded-lg p-2 text-left text-sm hover:bg-brand-50 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 dark:hover:bg-white/5 dark:aria-pressed:bg-brand-500/15 dark:aria-pressed:text-brand-300"
              onClick={() => openTemplate(item.code)}>{item.name}</button>)}
          </div>;
        })}
      </aside>
      {template && render && <section className={inventoryCard}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold">{template.name}</h2><p className="text-xs text-gray-500">Template v{template.version}</p></div>
          {template.kind === "doc" ? <div className="flex flex-wrap gap-2">
            {canIssue && <>
              <button type="button" className={primaryClass} disabled={busy} onClick={() => {
                if (missing.length && !showMissing) { setShowMissing(true); return; }
                void issue(template, false, false);
              }}>{showMissing && missing.length ? "Issue with blanks" : "Issue document"}</button>
              {template.versioned && entry.documents.some((doc) => doc.code === code && doc.status !== "Void") &&
                <button type="button" className={buttonClass} disabled={busy} onClick={() => {
                  if (missing.length && !showMissing) { setShowMissing(true); return; }
                  void issue(template, true, false);
                }}>Issue with new reference</button>}
              {!template.internal && <button type="button" className={buttonClass} disabled={busy} onClick={() => {
                if (missing.length && !showMissing) { setShowMissing(true); return; }
                void issue(template, false, true);
              }}>Issue and compose</button>}
            </>}
            <button type="button" className={buttonClass} onClick={() => downloadWord(pageHTML(render.html, company), `${template.code}-draft`)}>Word draft</button>
            <button type="button" className={buttonClass} onClick={() => {
              try { printDocument(pageHTML(render.html, company)); } catch (reason) { setError(errorText(reason)); }
            }}>Print draft</button>
          </div> : canIssue && <button type="button" className={primaryClass} onClick={() => compose(template)}>Use email template</button>}
        </div>
        {showMissing && missing.length > 0 && <div role="status" className="rounded-lg bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-950/30 dark:text-warning-300">
          Complete the highlighted fields or confirm issuance with blanks.
        </div>}
        <fieldset disabled={!canUpdate || busy} className="space-y-3">
          {template.params.map((param) => PARAM_DEFS[param] && <Field key={param} label={PARAM_DEFS[param].label}>
            <select className={inputClass} value={profile.params[param] || PARAM_DEFS[param].options[0][0]}
              onChange={(event) => updateToken(param, event.target.value)}>
              {PARAM_DEFS[param].options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>)}
          <details open={showMissing || undefined} className="rounded-lg border border-gray-200 p-3 dark:border-gray-800">
          <summary className="cursor-pointer text-sm font-medium">Document fields — edit here, saved to the record{missing.length ? ` · ${missing.length} blank` : ""}</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {documentFields.map((key) => {
                const setting = SETTINGS_FIELD_MAP[key];
                const field = CLIENT_FIELD_MAP[key];
                const companyKey = key.match(/^company\.details\.(.+)$/)?.[1]?.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
                return <TextField label={labelFor(key.replaceAll(".", " "))} key={key}
                  value={String(field ? profile.fields[field] ?? client[field] ?? template.defaults[key] ?? "" : setting ? profile.fields[key] ?? company[setting] ?? template.defaults[key] ?? "" : profile.params[key] ?? template.defaults[key] ?? (companyKey ? company[companyKey] : "") ?? "")}
                  onChange={(value) => updateToken(key, value)} />;
              })}
            </div>
          </details>
        </fieldset>
        <DocumentPreview html={pageHTML(render.html, company)} title={`${template.name} preview`} />
      </section>}
    </div>}
    {tab === "Register" && <section className={inventoryCard}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Document register</h2>
        <button type="button" className={buttonClass} disabled={!entry.documents.length} onClick={() => downloadCsv([
          ["Reference", "Revision", "Document", "Issued", "Status", "Template version"],
          ...entry.documents.map((doc) => [doc.reference, doc.revision, doc.name, doc.issued_at, doc.status, doc.template_version]),
        ], "document-register")}>Export register</button>
      </div>
      {!entry.documents.length ? <p className="text-sm text-gray-500">No documents issued.</p> : <div className="overflow-x-auto"><table className={tableClass}>
        <thead><tr>{["Reference", "Document", "Issued", "Status", "Actions"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{[...entry.documents].reverse().map((doc) => <tr key={doc.id}>
          <td className="whitespace-nowrap">{doc.reference}{doc.versioned && <small className="block text-gray-500">Rev {doc.revision}</small>}</td>
          <td>{doc.name}<small className="block text-gray-500">Template v{doc.template_version}</small></td>
          <td>{new Date(doc.issued_at).toLocaleDateString()}</td>
          <td>{canUpdate ? <select aria-label={`Status for ${doc.reference} revision ${doc.revision}`} className={inputClass}
            value={doc.status} disabled={busy} onChange={(event) => {
              const status = event.target.value;
              void perform(async () => { const saved = await setDocumentStatus(workspace, record, doc.id, status);
                setEntry({ ...entry, documents: entry.documents.map((item) => item.id === saved.id ? saved : item) });
              }, "Document status updated.");
            }}>{DOC_STATUSES.map((status) => <option key={status}>{status}</option>)}</select> : doc.status}</td>
          <td><div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass} onClick={() => void selectDocument(doc)}>Open</button>
            <button type="button" className={buttonClass} onClick={() => void exportDocument(doc)}>Word</button>
            {canIssue && doc.status !== "Void" && !config.templates.find((item) => item.code === doc.code)?.internal &&
              <button type="button" className={buttonClass} onClick={() => compose(undefined, doc)}>Email</button>}
          </div></td>
        </tr>)}</tbody>
      </table></div>}
      {preview && <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{preview.title}</h3>
          <div className="flex gap-2">
            <button type="button" className={buttonClass} onClick={() => {
              try { printDocument(preview.html); } catch (reason) { setError(errorText(reason)); }
            }}>Print / PDF</button>
            <button type="button" className={buttonClass} onClick={() => setPreview(undefined)}>Close preview</button>
          </div>
        </div>
        <DocumentPreview html={preview.html} title={preview.title} />
      </div>}
    </section>}
    {tab === "Mail" && <>
      <section className={inventoryCard}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Inventory mail</h2>
          <div className="flex gap-2">
            <select aria-label="Filter inventory mail" className={inputClass} value={mailFilter} onChange={(event) => setMailFilter(event.target.value)}>
              {["All", "Draft", "Scheduled", "Sent", "Failed"].map((status) => <option key={status}>{status}</option>)}
            </select>
            {canIssue && <button type="button" className={`${primaryClass} whitespace-nowrap`} onClick={() => compose()}>Compose email</button>}
          </div>
        </div>
        <div className="overflow-x-auto"><table className={tableClass}>
          <thead><tr>{["Subject", "To", "Status", "Notification", "Date", ""].map((label) => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{entry.mails.filter((mail) => mailFilter === "All" || mail.status === mailFilter).map((mail) => <tr key={mail.id}>
            <td>{mail.subject || "Untitled email"}</td><td>{mail.to_emails.join(", ") || "—"}</td>
            <td>{mail.status}{mail.error && <small className="block text-error-500">{mail.error}</small>}</td>
            <td>{mail.summary_status === "Skipped" ? "—" : mail.summary_status}</td>
            <td>{new Date(mail.completed_at ?? mail.scheduled_at ?? mail.created_at).toLocaleString()}</td>
            <td><button type="button" className={buttonClass} onClick={() => void perform(async () => {
              const loaded = draftFromMail(await getInventoryMail(workspace, record, mail.id));
              setComposer({ ...loaded, locked: loaded.locked || !canIssue });
            })}>Open</button></td>
          </tr>)}
          {!entry.mails.some((mail) => mailFilter === "All" || mail.status === mailFilter) &&
            <tr><td colSpan={6} className="text-gray-500">No messages in this view.</td></tr>}</tbody>
        </table></div>
      </section>
      {composer && <InventoryComposer key={composer.id} initial={composer} documents={entry.documents} workspace={workspace} record={record}
        workspaceFrom={config.workspace_from} userFrom={config.user_from} onClose={() => setComposer(undefined)} onSaved={(mail) => {
          setEntry({ ...entry, mails: [mail, ...entry.mails.filter((item) => item.id !== mail.id)] });
          setComposer(undefined);
          setMessage(mail.status === "Draft" ? "Draft saved." : mail.status === "Scheduled" ? "Email scheduled." : "Email queued for delivery.");
        }} />}
    </>}
  </div>;
}
