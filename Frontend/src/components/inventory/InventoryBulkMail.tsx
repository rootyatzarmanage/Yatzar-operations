import { Component, type ErrorInfo, type ReactNode, useEffect, useRef, useState } from "react";
import SummernoteEditor from "@/components/activities/SummernoteEditor";
import { getInventory, getInventoryRecord, saveInventoryBatch, saveInventoryProfile, saveInventorySettings, type InventoryBatchMessage, type InventoryRecord, type Profile, type Sender, type Template } from "@/api/inventory";
import { DocumentPreview, safeDocument } from "./DocumentPreview";
import { CLIENT_FIELD_MAP, DEFAULT_RATE, DEFAULT_SETTINGS, SETTINGS_FIELD_MAP, renderDoc, pageHTML } from "./documentEngine";
import { Field, Flag, InventoryMessage, TextField, buttonClass, inputClass, primaryClass } from "./InventoryFields";
import { makeClient } from "./RecordPricing";

type Target = { id: string; name: string; email: string; module?: string; fields?: Record<string, unknown> };
type TagOption = { id: string; name: string };
const split = (text: string) => text.split(/[,;\s]+/).filter(Boolean);
const emptyBody = "<p>Dear {{CONTACT_NAME}},</p><p><br></p><p>Kind regards,<br>{{SIGNATORY}}<br>{{YATZAR_NAME}}</p>";
const defaultBodyFor = (module: string) => emptyBody
  .replaceAll("{{CONTACT_NAME}}", `{${module}.name}`)
  .replaceAll("{{SIGNATORY}}", "{company.signatory}")
  .replaceAll("{{YATZAR_NAME}}", "{company.name}");
const readText = (html: string) => new DOMParser().parseFromString(safeDocument(html), "text/html").body.textContent?.trim() ?? "";

type BulkMailProps = {
  workspace: string; targets: Target[]; initialSelectedIds: string[]; tagOptions?: TagOption[]; singleRecipient?: boolean;
  initialTemplateCode?: string; initialDocumentCodes?: string[]; onClose: () => void; onSaved: (message: string) => void;
};

class InventoryBulkMailBoundary extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean; message: string }> {
  state = { failed: false, message: "" };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Inventory mail composer failed to render", error, info.componentStack);
    this.setState({ message: error.message });
  }

  render() {
    if (this.state.failed) return <main className="mx-auto max-w-3xl space-y-3 rounded-xl border border-red-200 bg-white p-6 text-gray-800 shadow-sm dark:border-red-900 dark:bg-gray-900 dark:text-gray-200">
      <h1 className="text-xl font-semibold">This document could not be opened</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400">The mail editor hit an error while loading the selected document. Return to the records list and try again.</p>
      {import.meta.env.DEV && this.state.message && <pre className="overflow-auto rounded bg-red-50 p-3 text-xs text-red-800 dark:bg-red-950/30 dark:text-red-200">{this.state.message}</pre>}
      <button type="button" className={buttonClass} onClick={this.props.onClose}>Back to records</button>
    </main>;
    return this.props.children;
  }
}

export default function InventoryBulkMail(props: BulkMailProps) {
  return <InventoryBulkMailBoundary key={`${props.workspace}:${props.initialSelectedIds.join(",")}`} onClose={props.onClose}>
    <InventoryBulkMailContent {...props} />
  </InventoryBulkMailBoundary>;
}

function InventoryBulkMailContent({ workspace, targets, initialSelectedIds, tagOptions = [], singleRecipient = false, initialTemplateCode, initialDocumentCodes = [], onClose, onSaved }: BulkMailProps) {
  const [config, setConfig] = useState<Awaited<ReturnType<typeof getInventory>>>();
  const [records, setRecords] = useState<Record<string, InventoryRecord>>({});
  const [chosen, setChosen] = useState(initialSelectedIds);
  const [tagChoice, setTagChoice] = useState("");
  const [recipientSearch, setRecipientSearch] = useState("");
  const [to, setTo] = useState<Record<string, string>>(Object.fromEntries(targets.map((target) => [target.id, target.email])));
  const [preview, setPreview] = useState(false);
  const [previewId, setPreviewId] = useState(targets[0]?.id);
  const [template, setTemplate] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState(() => defaultBodyFor(targets[0]?.module ?? "contacts"));
  const [attachments, setAttachments] = useState<string[]>(initialDocumentCodes);
  const [sender, setSender] = useState<Sender>("workspace");
  const [from, setFrom] = useState("");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [showBcc, setShowBcc] = useState(false);
  const [schedule, setSchedule] = useState(false);
  const [when, setWhen] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [savedFields, setSavedFields] = useState<Record<string, string>>({});
  const [picker, setPicker] = useState<"merge" | "email" | "documents" | null>(null);
  const [fieldSearch, setFieldSearch] = useState("");
  const [fieldGroup, setFieldGroup] = useState("Contacts");
  const [templateStage, setTemplateStage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestIds = useRef(new Map<string, string>());
  const initialTemplateApplied = useRef(false);
  const targetsKey = chosen.join(",");
  const fieldKey = (target: Target, key: string) => `${target.id}::${key}`;
  const hasUnsavedDetails = Object.entries(fields).some(([key, value]) => savedFields[key] !== value);
  const fieldValue = (target: Target, key: string) => fields[fieldKey(target, key)] ?? fields[key];
  const fieldsFor = (target: Target) => Object.fromEntries(Object.entries(fields).flatMap(([key, value]) => {
    if (!key.includes("::")) return [[key, value]];
    const prefix = `${target.id}::`;
    return key.startsWith(prefix) ? [[key.slice(prefix.length), value]] : [];
  }));

  useEffect(() => {
    let mounted = true;
    const ids = targetsKey.split(",").filter(Boolean).slice(0, 100);
    // Bound concurrent reads while keeping the composer responsive for large selections.
    const load = async () => {
      const settings = await getInventory(workspace);
      const details: [string, InventoryRecord][] = [];
      for (let index = 0; index < ids.length; index += 10) {
        details.push(...await Promise.all(ids.slice(index, index + 10).map(async (id) =>
          [id, await getInventoryRecord(workspace, id)] as [string, InventoryRecord])));
      }
      if (mounted) { setConfig(settings); setRecords(Object.fromEntries(details)); }
    };
    void load().catch((reason: unknown) => { if (mounted) setError(reason instanceof Error ? reason.message : "Unable to load mail details."); });
    return () => { mounted = false; };
  }, [workspace, targetsKey]);

  const rate = config?.rate ?? DEFAULT_RATE;
  const company: Record<string, string | boolean> = { ...DEFAULT_SETTINGS, email: config?.workspace_from ?? "", ...config?.company };
  const mergeFields = [
    ...["contacts", "leads", "customers"].flatMap((module) => ["name", "first_name", "last_name", "company", "email", "phone", "address", "city", "tag", "lead_source", "lead_status", "owner", "customer_id", ...(module === "customers" ? ["gstin", "pan", "tax_id", "country", "website", "industry"] : [])].map((field) => ({ token: `{${module}.${field}}`, label: `${module === "customers" ? "Customer" : module} · ${field.replaceAll("_", " ")}` }))),
    ...Object.keys(company).filter((key) => typeof company[key] !== "boolean").map((key) => ({ token: `{company.details.${key}}`, label: String(key).replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase()) })),
  ];
  const docOptions = config?.templates.filter((item) => item.kind === "doc" && !item.internal) ?? [];
  const selected = targets.filter((target) => chosen.includes(target.id));
  const active = selected.find((target) => target.id === previewId) ?? selected[0] ?? targets[0];
  const pricingFieldTokens = ["QUOTE_TABLE", "SCHEDULE_TABLE", "PAYMENT_TABLE", "OPTIONAL_TABLE", "RENEWAL_TABLE", "INVOICE_TABLE", "INVOICE_AMOUNT", "NO_PRODUCTS", "NO_SKUS", "PLAN", "TERM_YEARS", "SUBTOTAL", "TOTAL", "CREATION_TOTAL", "ONBOARDING", "HOSTING_TOTAL", "M1", "M2", "M3", "TAX_NOTE", "CURRENCY_NOTE"];
  const orderFieldTokens = ["ORDER_REF", "AGREEMENT_REF", "PRODUCT_CATEGORIES", "NO_BATCHES", "WORKING_DAYS", "DELIVERY_MODE", "BATCH_SIZE", "RATE_VERSION", "RATE_EXISTING", "RATE_CHANGE", "RATE_SKU", "INCL_SKUS", "FMT_PCT", "EXPRESS_PCT", "RENEW_CAP", "PAY_DAYS"];
  const render = (target: Target, item: Pick<Template, "body">, pending = false) => {
    try {
    const record = records[target.id];
    const stored = record?.profile;
    const profile: Profile = {
      version: stored?.version ?? 0, fields: stored?.fields ?? {}, params: stored?.params ?? {},
      products: stored?.products ?? [], steps: stored?.steps ?? {}, batches: stored?.batches ?? { delivered: 0, approved: 0 }, outcome: stored?.outcome ?? "",
      options: stored?.options ?? { plan: rate.plans[0]?.name ?? "Starter", years: rate.years[0]?.[0] ?? 1, express: false, existing: 0, optional: {} },
    };
    const client = makeClient(profile, record?.defaults ?? {}, Array.isArray(record?.documents) ? record.documents : [], target.id);
    const targetFields = fieldsFor(target);
    for (const [key, value] of Object.entries(targetFields)) {
      const clientKey = CLIENT_FIELD_MAP[key];
      if (clientKey && value !== "") client[clientKey] = value;
    }
    const renderCompany = { ...company };
    for (const [key, value] of Object.entries(targetFields)) {
      const setting = SETTINGS_FIELD_MAP[key];
      if (setting && value !== "") renderCompany[setting] = value;
    }
    const tpl = "code" in item ? item as Template : { ...item, code: "MAIL", kind: "email", name: "", stage: "", version: 1, versioned: false, builtin: false, internal: false, fy: false, subject: "", defaults: {}, params: [] } satisfies Template;
    let result: ReturnType<typeof renderDoc>;
    try {
      const recipientParams = Object.fromEntries(Object.entries(targetFields).map(([key, value]) => [key.replace(/^\{+|\}+$/g, ""), value]));
      result = renderDoc({ ...client, contactEmail: to[target.id], params: { ...tpl.defaults, ...client.params, ...recipientParams } },
        tpl, { draft: !pending, pending }, rate, renderCompany, { strip: true });
    } catch (reason) {
      return { html: safeDocument(item.body ?? ""), missing: [], calc: undefined, invoice: undefined, values: {}, company: renderCompany };
    }
    const crmValues: Record<string, unknown> = { ...target.fields, name: target.name, email: to[target.id] };
    const valueFor = (token: string) => {
      const valueKey = token.replace(/^\{/, "").replace(/\}$/, "");
      const override = fieldValue(target, valueKey);
      if (override !== undefined) return override;
      const templateDefault = config?.templates.find((item) => item.code === template)?.defaults?.[valueKey];
      if (templateDefault) return templateDefault;
      if (valueKey.startsWith("company.details.")) return company[valueKey.slice("company.details.".length)] ?? "";
      if (valueKey.startsWith("company.")) return company[valueKey.slice(8)] ?? "";
      const [, field] = valueKey.split(".");
      const camel = field?.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
      const aliases: Record<string, string> = { lead_source: "leadSource", lead_status: "leadStatus", customer_id: "customerId", owner: "leadOwner", address: "addressLine1", first_name: "firstName", last_name: "lastName" };
      return crmValues[aliases[field] ?? camel] ?? crmValues[field] ?? "";
    };
    const resolved = result.html.replace(/\{(contacts|leads|customers)\.([a-z_]+)\}|\{company\.(?:details\.)?([a-zA-Z0-9_]+)\}/g, (token) => {
      const value = String(valueFor(token) ?? "").trim();
      return value ? value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!) : `<span class="ph">${token}</span>`;
    });
    return { ...result, html: resolved, company: renderCompany };
    } catch {
      return { html: safeDocument(item.body ?? ""), missing: [], calc: undefined, invoice: undefined, values: {}, company };
    }
  };
  const loadTemplate = (code: string) => {
    setTemplate(code);
    setFields({});
    const item = config?.templates.find((entry) => entry.code === code);
    if (!item) { setSubject(""); setBody(defaultBodyFor(targets[0]?.module ?? "contacts")); return; }
    const doc = new DOMParser().parseFromString(safeDocument(item.body ?? ""), "text/html");
    const first = doc.body.firstElementChild;
    const title = first?.textContent?.trim() ?? "";
    if (/^subject:/i.test(title)) first?.remove();
    setSubject(item.subject || (/^subject:/i.test(title) ? title.replace(/^subject:\s*/i, "") : item.name));
    const module = targets[0]?.module ?? "contacts";
    setBody(doc.body.innerHTML.replace(/\{\{([A-Z0-9_]+)\}\}/g, (token, key: string) => {
      const aliases: Record<string, string> = { CONTACT_NAME: `${module}.name`, CONTACT_EMAIL: `${module}.email`, CONTACT_PHONE: `${module}.phone`, CLIENT_LEGAL_NAME: `${module}.company`, CLIENT_SHORT_NAME: `${module}.company`, CLIENT_ADDRESS: `${module}.address`, CUSTOMER_NO: `${module}.customer_id`, YATZAR_NAME: "company.name", YATZAR_EMAIL: "company.email", YATZAR_PHONE: "company.phone", YATZAR_WEB: "company.web", SIGNATORY: "company.signatory", SIGNATORY_TITLE: "company.signTitle" };
      return aliases[key] ? `{${aliases[key]}}` : token;
    }));
  };
  useEffect(() => {
    if (!config || !initialTemplateCode || initialTemplateApplied.current) return;
    initialTemplateApplied.current = true;
    loadTemplate(initialTemplateCode);
  }, [config, initialTemplateCode]);
  const rendered = active && config ? render(active, { body }) : undefined;
  const unresolved = (target: Target, code: string) => docOptions.find((item) => item.code === code &&
    !(records[target.id]?.documents ?? []).some((doc) => doc.code === code && !["Void", "Superseded"].includes(doc.status)));
  const fieldTargets = selected.length ? selected : active ? [active] : [];
  const missing = Array.from(new Set([...Object.keys(fields), ...fieldTargets.flatMap((target) => config ? [
    ...render(target, { body }).missing, ...render(target, { body: subject }).missing,
    ...attachments.flatMap((code) => {
      const item = unresolved(target, code);
      return item ? render(target, item, true).missing : [];
    }),
  ] : [])]));
  const mergeToken = (token: string, target: Target) => {
    const record = records[target.id];
    const normalized = token.replace(/^\{+|\}+$/g, "");
    if (normalized.startsWith("company.details.")) return String(company[normalized.slice(16)] ?? "");
    if (normalized.startsWith("company.")) return String(company[normalized.slice(8)] ?? "");
    const legacyCompany: Record<string, string> = { YATZAR_NAME: "name", YATZAR_EMAIL: "email", YATZAR_PHONE: "phone", YATZAR_WEB: "web", SIGNATORY: "signatory", SIGNATORY_TITLE: "signTitle" };
    if (legacyCompany[normalized]) return String(company[legacyCompany[normalized]] ?? "");
    const legacyClient: Record<string, string> = { CONTACT_NAME: "name", CONTACT_EMAIL: "email", CONTACT_PHONE: "phone", CLIENT_LEGAL_NAME: "company", CLIENT_SHORT_NAME: "company", CLIENT_ADDRESS: "address", CUSTOMER_NO: "customer_id" };
    const [, rawField = ""] = normalized.split(".");
    const field = rawField || legacyClient[normalized] || "";
    if (!field) return String(record?.profile?.params?.[normalized] ?? record?.defaults?.[normalized] ?? config?.templates.find((item) => item.code === template)?.defaults?.[normalized] ?? "");
    const aliases: Record<string, string> = { lead_source: "leadSource", lead_status: "leadStatus", customer_id: "customerId", owner: "leadOwner", address: "addressLine1", first_name: "firstName", last_name: "lastName" };
    const key = aliases[field] ?? field.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
    const legacyKey = normalized === "CLIENT_LEGAL_NAME" || normalized === "CLIENT_SHORT_NAME" ? "legalName" : normalized === "CLIENT_ADDRESS" ? "addr1" : "";
    return String(fieldValue(target, token) ?? fieldValue(target, normalized) ?? (field === "name" ? target.name : field === "email" ? to[target.id] : target.fields?.[key] ?? target.fields?.[field]) ?? record?.profile?.fields?.[legacyKey || key] ?? "");
  };
  const customMissing = [...new Set([...body.matchAll(/\{(?:contacts|leads|customers)\.[a-z_]+\}|\{company\.(?:details\.)?[a-zA-Z0-9_]+\}/g), ...subject.matchAll(/\{(?:contacts|leads|customers)\.[a-z_]+\}|\{company\.(?:details\.)?[a-zA-Z0-9_]+\}/g)].map(([token]) => token))]
    .filter((token) => selected.some((target) => !mergeToken(token, target).trim()));
  const canonicalField = (key: string) => key.replace(/^\{+|\}+$/g, "");
  const detailFields = [...new Set([...missing, ...customMissing].map(canonicalField))];
  const attachmentFields = attachments.flatMap((code) => {
    const item = docOptions.find((option) => option.code === code);
    if (!item || !active) return [];
    const documentTokens = [...(item.body ?? "").matchAll(/\{\{([A-Z0-9_]+)\}\}/g)].map((match) => match[1]);
    const editable = fieldTargets.flatMap((target) => {
      const targetProfile = records[target.id]?.profile;
      const snapshot = render(target, item, true);
      const missingForTarget = snapshot.missing as string[];
      return documentTokens.filter((key) => {
        const value = (snapshot.values as Record<string, unknown> | undefined)?.[key];
        const scalarValue = typeof value !== "string" || !/<\/?[a-z][^>]*>/i.test(value);
        return scalarValue && (CLIENT_FIELD_MAP[key] || SETTINGS_FIELD_MAP[key] || key in (targetProfile?.params ?? {}) || key in (item.defaults ?? {}) || missingForTarget.includes(key) || value != null);
      });
    });
    return [{ code, item, fields: [...new Set(editable)] }];
  });
  const attachmentPreviews = active ? attachments.flatMap((code) => {
    const item = docOptions.find((option) => option.code === code);
    if (!item) return [];
    const snapshot = render(active, item, true);
    return [{ code, item, html: pageHTML(snapshot.html, snapshot.company), missing: snapshot.missing }];
  }) : [];
  const documentFieldValue = (target: Target, item: Template, key: string) => {
    if (fieldValue(target, key) !== undefined) return fieldValue(target, key)!;
    const profile = records[target.id]?.profile;
    const clientKey = CLIENT_FIELD_MAP[key];
    const setting = SETTINGS_FIELD_MAP[key];
    const clientValue = clientKey === "custNo" ? target.id : profile?.fields?.[clientKey] ?? records[target.id]?.defaults?.[clientKey];
    return String(clientKey ? clientValue ?? item.defaults?.[key] ?? "" : setting ? company[setting] ?? item.defaults?.[key] ?? "" : profile?.params?.[key] ?? item.defaults?.[key] ?? (render(target, item, true).values as Record<string, unknown> | undefined)?.[key] ?? "");
  };
  const attachedDocumentFieldKeys = new Set(attachmentFields.flatMap((group) => group.fields));
  const remainingDetailFields = detailFields.filter((key) => !attachedDocumentFieldKeys.has(key));
  const idFor = (key: string) => {
    if (!requestIds.current.has(key)) requestIds.current.set(key, crypto.randomUUID());
    return requestIds.current.get(key)!;
  };
  const persistDetails = async () => {
    if (!config) return;
    const companyDraft = { ...company };
    let changedCompany = false;
    for (const [token, value] of Object.entries(fields).filter(([key]) => !key.includes("::"))) {
      const companyKey = token.match(/^\{company\.(?:details\.)?([a-zA-Z0-9_]+)\}$/)?.[1] ?? SETTINGS_FIELD_MAP[token];
      if (companyKey) { companyDraft[companyKey] = value; changedCompany = true; }
    }
    if (changedCompany) {
      const saved = await saveInventorySettings(workspace, companyDraft, rate);
      setConfig((current) => current && { ...current, company: saved.company, rate: saved.rate });
    }
    for (const target of selected) {
      const targetFields = fieldsFor(target);
      const updated = Object.entries(targetFields).filter(([token]) =>
        new RegExp(`^\\{${target.module}\\.[a-z_]+\\}$`).test(token) || Boolean(CLIENT_FIELD_MAP[token]) ||
        (!SETTINGS_FIELD_MAP[token] && /^[A-Z][A-Z0-9_]+$/.test(token)));
      if (!updated.length) continue;
      const base: Profile = records[target.id]?.profile ?? {
        version: 0, fields: {}, params: {}, products: [], options: { plan: rate.plans[0]?.name ?? "Starter", years: rate.years[0]?.[0] ?? 1, express: false, existing: 0, optional: {} },
        steps: {}, batches: { delivered: 0, approved: 0 }, outcome: "",
      };
      const profileFields = { ...(base.fields ?? {}) };
      const profileParams = { ...(base.params ?? {}) };
      for (const [token, value] of updated) {
        if (CLIENT_FIELD_MAP[token]) { profileFields[CLIENT_FIELD_MAP[token]] = value; continue; }
        if (/^[A-Z][A-Z0-9_]+$/.test(token)) {
          if (!SETTINGS_FIELD_MAP[token]) profileParams[token] = value;
          continue;
        }
        const key = token.slice(1, -1).split(".")[1];
        const aliases: Record<string, string> = { name: "contactName", email: "contactEmail", phone: "contactPhone", company: "legalName", address: "addr1", first_name: "firstName", last_name: "lastName", lead_source: "source", lead_status: "leadStatus", customer_id: "custNo", owner: "owner" };
        profileFields[aliases[key] ?? key.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase())] = value;
      }
      const saved = await saveInventoryProfile(workspace, target.id, { ...base, fields: profileFields, params: profileParams });
      setRecords((current) => ({ ...current, [target.id]: { ...current[target.id], profile: saved } }));
    }
  };
  const saveDetails = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try { await persistDetails(); setSavedFields({ ...fields }); setNotice("Recipient and workspace details saved."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save the details."); }
    finally { setBusy(false); }
  };
  const submit = async (mode: "send" | "schedule" | "draft") => {
    if (busy || !config) return;
    setBusy(true);
    setError("");
    try {
      const fromAddress = sender === "workspace" ? config.workspace_from : sender === "user" ? config.user_from : from.trim();
      const seen = new Set<string>();
      const recipients = selected.filter((target) => {
        const email = to[target.id]?.trim().toLowerCase();
        if (!email) return mode === "draft";
        if (seen.has(email)) return false;
        seen.add(email);
        return true;
      });
      if (!recipients.length || (mode !== "draft" && (!fromAddress || !subject.trim() || !readText(body)))) {
        throw new Error("Enter a sender, recipient, subject and message.");
      }
      if (mode !== "draft" && selected.some((target) => !to[target.id]?.trim())) throw new Error("Enter an email for each selected record or deselect the records without one.");
      if (mode === "schedule" && (!when || new Date(when).getTime() <= Date.now())) throw new Error("Choose a future delivery time.");
      await persistDetails();
      const messages: InventoryBatchMessage[] = recipients.map((target) => {
        const issue_documents: InventoryBatchMessage["issue_documents"] = [];
        for (const code of attachments) {
          const item = docOptions.find((option) => option.code === code);
          if (!item) continue;
          const snapshot = render(target, item, true);
          if (mode === "draft") continue;
          if (snapshot.missing.length) throw new Error(`${item.name} for ${target.name} needs ${snapshot.missing.join(", ")}. Complete its document fields before sending.`);
          issue_documents.push({
            id: idFor(`${target.id}:${code}`), code, name: item.name, template_version: item.version,
            html: pageHTML(snapshot.html, snapshot.company), meta: snapshot.invoice ? { milestone: snapshot.invoice.milestone, totalText: snapshot.invoice.fmt(snapshot.invoice.total) } : {},
          });
        }
        return { record_id: target.id, issue_documents, mail: {
          id: idFor(target.id), mode, sender, manual_from: sender === "manual" ? from.trim() || null : null,
          template_code: template || null, to_emails: split(to[target.id] ?? ""), cc_emails: split(cc), bcc_emails: split(bcc),
          subject: readText(render(target, { body: subject }).html), html: render(target, { body }).html,
          attachment_ids: [], document_codes: attachments, scheduled_at: mode === "schedule" ? new Date(when).toISOString() : null,
        } };
      });
      const result = await saveInventoryBatch(workspace, messages);
      onSaved(`${result.length} email(s) ${mode === "draft" ? "saved as drafts" : mode === "schedule" ? "scheduled" : "queued for delivery"}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not submit the emails."); }
    finally { setBusy(false); }
  };

  const targetTags = (target: Target) => {
    const raw = target.fields?.tagIds;
    let ids = typeof raw === "string" ? raw.split(/[,;\s]+/) : [];
    if (typeof raw === "string" && raw.startsWith("[")) { try { ids = JSON.parse(raw) as string[]; } catch { /* keep delimited values */ } }
    const tagId = String(target.fields?.tagId ?? "");
    return [tagId, ...ids].filter(Boolean);
  };
  const visibleTargets = targets.filter((target) => `${target.name} ${target.email}`.toLowerCase().includes(recipientSearch.toLowerCase())).slice(0, 150);
  const fieldOptions = fieldGroup === "Contacts" || fieldGroup === "Leads" || fieldGroup === "Customers"
    ? mergeFields.filter((field) => field.token.startsWith(`{${fieldGroup.toLowerCase()}.`))
    : fieldGroup === "Company details" ? mergeFields.filter((field) => field.token.startsWith("{company.details."))
      : fieldGroup === "Pricing" ? pricingFieldTokens.map((token) => ({ token: `{{${token}}}`, label: token.replaceAll("_", " ") }))
        : fieldGroup === "Order options" ? orderFieldTokens.map((token) => ({ token: `{{${token}}}`, label: token.replaceAll("_", " ") })) : [];
  const templateChoices = (config?.templates ?? []).filter((item) => !templateStage || item.stage === templateStage)
    .filter((item) => picker === "email" ? item.kind === "email" : picker === "documents" ? item.kind === "doc" && !item.internal : true)
    .filter((item) => `${item.name} ${item.stage}`.toLowerCase().includes(fieldSearch.toLowerCase()));

  const recipientPanel = <aside className="min-w-0 self-start space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-dark lg:sticky lg:top-24">
    <div className="flex items-center justify-between gap-3"><h3 className="font-medium">To</h3><span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">{selected.length} selected</span></div>
    {singleRecipient ? <div className="space-y-2 rounded-lg bg-gray-50 p-3 dark:bg-white/5">
      <p className="text-sm font-medium">{selected[0]?.name ?? targets[0]?.name}</p>
      <TextField label="Email address" type="email" value={to[selected[0]?.id ?? targets[0]?.id] ?? ""}
        onChange={(value) => setTo((current) => ({ ...current, [selected[0]?.id ?? targets[0]?.id]: value }))} />
    </div> : <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Field label="Add recipients by tag"><select aria-label="Select recipients by tag" className={inputClass} value={tagChoice} onChange={(event) => setTagChoice(event.target.value)}>
          <option value="">Choose a tag…</option>{tagOptions.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
        </select></Field>
        <button type="button" className={`${buttonClass} self-end`} disabled={!tagChoice} onClick={() => {
          const tagged = targets.filter((target) => targetTags(target).includes(tagChoice)).map((target) => target.id);
          setChosen((current) => [...new Set([...current, ...tagged])]);
        }}>Add tag</button>
      </div>
      <input aria-label="Search recipients" className={inputClass} placeholder="Search recipients" value={recipientSearch} onChange={(event) => setRecipientSearch(event.target.value)} />
      <div className="max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-700">
        {visibleTargets.map((target) => <div key={target.id} className="space-y-2 p-3">
          <Flag label={target.name} checked={chosen.includes(target.id)} onChange={(checked) => setChosen(checked ? [...chosen, target.id] : chosen.filter((id) => id !== target.id))} />
          {chosen.includes(target.id) && <TextField label="Email address" type="email" value={to[target.id] ?? ""} onChange={(value) => setTo({ ...to, [target.id]: value })} />}
        </div>)}
        {!visibleTargets.length && <p className="p-3 text-sm text-gray-500">No recipients match this search.</p>}
      </div>
      {targets.length > visibleTargets.length && <p className="text-xs text-gray-500">Showing {visibleTargets.length} recipients. Search to narrow the list.</p>}
    </div>}
    <div className="border-t border-gray-200 pt-4 dark:border-gray-700">
      <h3 className="font-medium">Details to complete</h3>
      <p className="mt-1 text-xs text-gray-500">Recipient fields are saved to that record. Company fields apply to the workspace.</p>
      <div className="mt-3 space-y-3">
        {attachmentFields.map(({ code, item, fields: documentKeys }) => {
          const sharedTarget = (active ?? targets[0])!;
          const workspaceKeys = documentKeys.filter((key) => SETTINGS_FIELD_MAP[key]);
          const recipientKeys = documentKeys.filter((key) => !SETTINGS_FIELD_MAP[key]);
          const blankCount = documentKeys.reduce((count, key) => count + (workspaceKeys.includes(key)
            ? (fieldValue(sharedTarget, key) ?? documentFieldValue(sharedTarget, item, key)).trim() ? 0 : 1
            : selected.reduce((sum, target) => sum + (documentFieldValue(target, item, key).trim() ? 0 : 1), 0)), 0);
          const labelFor = (key: string) => key.replace(/^CLIENT_/, "Client ").replace(/^CONTACT_/, "Contact ").replace(/^YATZAR_/, "Yatzar ").replaceAll("_", " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase());
          return <details key={code} open className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
            <summary className="cursor-pointer text-sm font-medium">{item.name} · {blankCount} blank</summary>
            {workspaceKeys.map((key) => <TextField key={key} label={labelFor(key)} value={documentFieldValue(sharedTarget, item, key)}
              onChange={(value) => setFields((current) => ({ ...current, [key]: value }))} />)}
            {selected.map((target) => <details key={target.id} open={target.id === active?.id} className="space-y-2 rounded-md bg-gray-50 p-2 dark:bg-white/5">
              <summary className="cursor-pointer text-sm">{target.name}</summary>
              {recipientKeys.map((key) => <TextField key={key} label={labelFor(key)} value={documentFieldValue(target, item, key)}
                onChange={(value) => setFields((current) => ({ ...current, [fieldKey(target, key)]: value }))} />)}
            </details>)}
            {!documentKeys.length && <p className="text-xs text-gray-500">This template has no editable fields.</p>}
          </details>;
        })}
        {remainingDetailFields.filter((key) => key.startsWith("company.")).map((key) => <TextField key={key} label={mergeFields.find((field) => field.token === `{${key}}`)?.label ?? key}
          value={fields[key] ?? (active ? mergeToken(key, active) : "")} onChange={(value) => setFields((current) => ({ ...current, [key]: value }))} />)}
        {selected.map((target) => {
          const targetKeys = remainingDetailFields.filter((key) => !key.startsWith("company."));
          return targetKeys.length ? <details key={target.id} open={target.id === active?.id} className="space-y-2 rounded-md bg-gray-50 p-2 dark:bg-white/5">
            <summary className="cursor-pointer text-sm">{target.name} · message fields</summary>
            {targetKeys.map((key) => <TextField key={key} label={mergeFields.find((field) => field.token === `{${key}}`)?.label ?? key.split(".").slice(1).join(" ").replaceAll("_", " ")}
              value={fieldValue(target, key) ?? mergeToken(key, target)} onChange={(value) => setFields((current) => ({ ...current, [fieldKey(target, key)]: value }))} />)}
          </details> : null;
        })}
        {singleRecipient && <button type="button" className={`${buttonClass} w-full`} disabled={busy || !hasUnsavedDetails} onClick={() => void saveDetails()}>
          {hasUnsavedDetails ? "Save recipient details" : "Details saved"}
        </button>}
        <button type="button" className={buttonClass} onClick={() => { setFieldGroup("Contacts"); setFieldSearch(""); setPicker("merge"); }}>Insert merge field</button>
      </div>
    </div>
  </aside>;

  return <main className="mx-auto max-w-screen-2xl space-y-5 px-4 pb-10 pt-4 text-gray-800 dark:text-gray-200 sm:px-6">
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-dark">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{singleRecipient ? "Individual message" : "Email campaign"}</p><h1 className="mt-1 text-xl font-semibold">Send mail</h1><p className="mt-1 text-sm text-gray-500">{selected.length} {singleRecipient ? "recipient" : "selected · Merge fields resolve per record"}</p></div>
        <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>{singleRecipient ? "Back to record" : "Back to records"}</button>
      </header>
      <InventoryMessage error={error || (selected.length > 100 ? "Select up to 100 records per send." : "")} message={notice} />
      {!config && !error && selected.length <= 100 && <p role="status">Loading recipients…</p>}
      {config && <>
        <div className="flex gap-4 border-b border-gray-200 dark:border-gray-700" role="tablist" aria-label="Email editor">
          <button type="button" className="app-tab" role="tab" aria-selected={!preview} onClick={() => setPreview(false)}>Compose</button>
          <button type="button" className="app-tab" role="tab" aria-selected={preview} onClick={() => setPreview(true)}>Preview</button>
        </div>
        {preview ? <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(21rem,0.9fr)]">
          <div className="min-w-0 space-y-4">
            <Field label="Preview as"><select className={inputClass} value={active?.id ?? ""} onChange={(event) => setPreviewId(event.target.value)}>
              {selected.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}
            </select></Field>
            {active && rendered && <>
              <p className="text-sm">To {to[active.id]} · {readText(render(active, { body: subject }).html)}</p>
              <DocumentPreview title="Email preview" html={rendered.html} />
              {attachmentPreviews.map(({ code, item, html, missing: missingFields }) => <section key={code} className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                <div><h2 className="font-medium">{item.name} · PDF attachment preview</h2><p className="text-xs text-gray-500">Issued for {active.name} when sent{missingFields.length ? ` · ${missingFields.length} field(s) still blank` : " · all fields filled"}</p></div>
                <DocumentPreview title={`${item.name} attachment for ${active.name}`} html={html} />
              </section>)}
            </>}
          </div>
          {recipientPanel}
        </div> : <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-dark sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="From address"><select className={inputClass} value={sender} onChange={(event) => setSender(event.target.value as Sender)}>
                <option value="workspace">Workspace · {config.workspace_from || "Address required"}</option>
                <option value="user">Signed-in user · {config.user_from}</option>
                <option value="manual">Enter manually</option>
              </select></Field>
              <Field label="Email template"><button type="button" className={`${buttonClass} h-10 w-full text-left`} onClick={() => { setFieldSearch(""); setTemplateStage(""); setPicker("email"); }}>
                {config.templates.find((entry) => entry.code === template)?.name ?? "Blank message · Choose template"}
              </button></Field>
            </div>
            {sender === "manual" && <TextField label="Manual From address" value={from} onChange={setFrom} type="email" />}
            <TextField label="Cc" value={cc} onChange={setCc} />
            {showBcc ? <TextField label="Bcc" value={bcc} onChange={setBcc} /> : <button type="button" className={buttonClass} onClick={() => setShowBcc(true)}>Add Bcc</button>}
            <TextField label="Subject" value={subject} onChange={setSubject} />
            <SummernoteEditor value={body} onChange={setBody} />
            <section className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/70 p-4 dark:border-gray-700 dark:bg-white/5">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Documents to issue and attach</h3><p className="mt-1 text-xs text-gray-500">{attachments.length ? `${attachments.length} selected · issued as PDF when sent` : "Choose documents to issue and attach to this message."}</p></div>
                <button type="button" className={buttonClass} onClick={() => { setFieldSearch(""); setTemplateStage(""); setPicker("documents"); }}>Choose documents</button></div>
              <div className="flex flex-wrap gap-2">{attachments.map((code) => <span key={code} className="rounded-md bg-gray-100 px-2 py-1 text-xs dark:bg-white/10">📄 {docOptions.find((item) => item.code === code)?.name} · issue on send
                <button className="ml-2" type="button" aria-label={`Remove ${code}`} onClick={() => setAttachments(attachments.filter((item) => item !== code))}>×</button></span>)}</div>
            </section>
          </div>
          {recipientPanel}
        </div>}
        <footer className="sticky bottom-0 z-20 flex flex-wrap items-end justify-end gap-2 rounded-xl border border-gray-200 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-gray-700 dark:bg-gray-900/95">
          {schedule && <TextField label="Delivery time" type="datetime-local" value={when} onChange={setWhen} />}
          <button type="button" className={buttonClass} disabled={busy || selected.length > 100} onClick={() => setSchedule(!schedule)}>{schedule ? "Cancel schedule" : "Send later"}</button>
          <button type="button" className={buttonClass} disabled={busy || selected.length > 100} onClick={() => void submit("draft")}>Save as draft</button>
          <button type="button" className={primaryClass} disabled={busy || selected.length > 100} onClick={() => void submit(schedule ? "schedule" : "send")}>{schedule ? "Schedule mail" : "Send mail"}</button>
        </footer>
      </>}
    </div>
    {picker && <div role="dialog" aria-modal="true" aria-label={picker === "merge" ? "Insert merge field" : picker === "email" ? "Choose email template" : "Attach documents"} className="fixed inset-0 z-[100000] grid place-items-center bg-black/40 p-4">
      <section className="flex max-h-[85vh] w-full max-w-2xl flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-xl dark:border-gray-700 dark:bg-gray-900">
        <header className="flex items-center justify-between"><h2 className="text-lg font-semibold">{picker === "merge" ? "Insert merge field" : picker === "email" ? "Choose email template" : "Attach documents"}</h2><button className={buttonClass} type="button" onClick={() => setPicker(null)}>Close</button></header>
        <input aria-label={picker === "merge" ? "Search merge fields" : picker === "email" ? "Search email templates" : "Search documents"} className={inputClass} placeholder={picker === "merge" ? "Search contacts, templates, pricing…" : "Search by template name"} value={fieldSearch} onChange={(event) => setFieldSearch(event.target.value)} />
        {picker === "merge" && <div className="flex flex-wrap gap-2">{["Contacts", "Leads", "Customers", "Templates", "Pricing", "Order options", "Company details"].map((group) =>
          <button key={group} type="button" className={`${buttonClass} ${fieldGroup === group ? "border-brand-500 text-brand-600" : ""}`} onClick={() => { setFieldGroup(group); setTemplateStage(""); }}>{group}</button>)}</div>}
        {(picker === "documents" || (picker === "merge" && fieldGroup === "Templates")) && <div className="flex gap-2"><Field label="Template category"><select className={inputClass} value={templateStage} onChange={(event) => setTemplateStage(event.target.value)}>
          <option value="">All stages</option>{Array.from(new Set((config?.templates ?? []).map((item) => item.stage))).map((stage) => <option key={stage}>{stage}</option>)}
        </select></Field></div>}
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2 dark:border-gray-700">
          {picker !== "merge" || fieldGroup === "Templates" ? templateChoices.map((item) => <button key={item.code} type="button" className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5" onClick={() => {
            if (item.kind === "email") { loadTemplate(item.code); setPicker(null); }
            else if (picker === "documents") {
              const wasAttached = attachments.includes(item.code);
              setAttachments((current) => current.includes(item.code) ? current.filter((code) => code !== item.code) : [...current, item.code]);
              if (!wasAttached) {
                if (!subject.trim()) setSubject(`${item.name} — {company.name}`);
                setBody((html) => html.includes(`Please find attached the ${item.name}`) ? html : html.replace("<p><br></p>", `<p>Please find attached the ${item.name}. Let us know if you have any questions.</p><p><br></p>`));
              }
            }
            else { setAttachments((current) => current.includes(item.code) ? current.filter((code) => code !== item.code) : [...current, item.code]); setPicker(null); }
          }}><span>{item.stage} · {item.name}</span><span className="text-xs text-gray-500">{item.kind === "email" ? "Email template" : attachments.includes(item.code) ? "Attached · click to remove" : "Add as attachment"}</span></button>)
            : fieldOptions.filter((field) => `${field.label} ${field.token}`.toLowerCase().includes(fieldSearch.toLowerCase())).map((field) => <button key={field.token} type="button" className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5" onClick={() => {
              setBody((current) => `${current}<p>${field.token}</p>`); setPicker(null); setFieldSearch("");
            }}><span>{field.label}</span><code className="text-xs text-gray-500">{field.token}</code></button>)}
        </div>
      </section>
    </div>}
  </main>;
}
