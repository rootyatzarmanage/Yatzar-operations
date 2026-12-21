import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { ArrowLeft, CheckCircle2, ChevronRight, Clock, Eye, FileText, Mail, Paperclip, Pencil, Plus, Search, Send, Tag, X } from "lucide-react";
import { Component, type Dispatch, type ErrorInfo, type ReactNode, type SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import SummernoteEditor from "@/components/activities/SummernoteEditor";
import { findTemplateVersion, getInventory, getInventoryRecord, saveInventoryBatch, saveInventoryProfile, saveInventorySettings, type InventoryBatchMessage, type InventoryRecord, type IssuedDocument, type Mail as InventoryMailType, type Profile, type Sender, type Template } from "@/api/inventory";
import { DocumentPreview, safeDocument } from "./DocumentPreview";
import { CLIENT_FIELD_MAP, DEFAULT_RATE, DEFAULT_SETTINGS, SETTINGS_FIELD_MAP, documentFieldKeys, renderDoc, pageHTML } from "./documentEngine";
import { Field, InventoryMessage, TextField, buttonClass, inputClass, primaryClass } from "./InventoryFields";
import { enabledPricingRate, makeClient } from "./RecordPricing";
import { columnsFor, inventoryLabels } from "./InventoryColumns";
import { listContactStage } from "@/api/contacts";
import { hasPermission, useAuth } from "@/context/AuthContext";

type Target = { id: string; name: string; email: string; module?: string; fields?: Record<string, unknown> };
type TagOption = { id: string; name: string };
const split = (text: string) => text.split(/[,;\s]+/).filter(Boolean);
type CopyRecipient = { id: string; address: string };

function addCopyRecipient(setRows: Dispatch<SetStateAction<CopyRecipient[]>>) {
  const row = { id: crypto.randomUUID(), address: "" };
  setRows((current) => [...current, row]);
}

function CopyRecipients({ label, rows, setRows }: {
  label: "Cc" | "Bcc"; rows: CopyRecipient[]; setRows: Dispatch<SetStateAction<CopyRecipient[]>>;
}) {
  return <fieldset className="min-w-0 space-y-2">
    <legend className="mb-1 text-sm font-medium">{label}</legend>
    {rows.map((row, index) => <div key={row.id} className="flex items-center gap-2">
      <input aria-label={`${label} address ${index + 1}`} className={`${inputClass} flex-1`}
        type="email" multiple placeholder="Email address" value={row.address} onChange={(event) => {
          const address = event.target.value;
          setRows((current) => current.map((entry) => entry.id === row.id ? { ...entry, address } : entry));
        }} />
      <button type="button" aria-label={`Remove ${label} address ${index + 1}`} title={`Remove ${label} address ${index + 1}`}
        className={buttonClass + " hover:bg-error-50 hover:text-error-600 dark:hover:bg-error-500/15 dark:hover:text-error-400"}
        onClick={() => setRows((current) => current.filter((entry) => entry.id !== row.id))}><X size={16}/></button>
    </div>)}
    <button type="button" className="inline-flex min-h-8 items-center gap-1 text-sm font-medium text-brand-500 hover:underline"
      onClick={() => addCopyRecipient(setRows)}><Plus size={15}/>Add {label}</button>
  </fieldset>;
}
const emptyBody = "<p>Dear {{CONTACT_NAME}},</p><p><br></p><p>Kind regards,<br>{{SIGNATORY}}<br>{{YATZAR_NAME}}</p>";
const defaultBodyFor = (module: string) => emptyBody
  .replaceAll("{{CONTACT_NAME}}", `{${module}.name}`)
  .replaceAll("{{SIGNATORY}}", "{company.signatory}")
  .replaceAll("{{YATZAR_NAME}}", "{company.name}");
const readText = (html: string) => new DOMParser().parseFromString(safeDocument(html), "text/html").body.textContent?.trim() ?? "";

const companyTokens: Record<string, string> = {
  name: "YATZAR_NAME", email: "YATZAR_EMAIL", phone: "YATZAR_PHONE", web: "YATZAR_WEB",
  signatory: "SIGNATORY", signTitle: "SIGNATORY_TITLE", addr: "YATZAR_ADDRESS",
  cin: "YATZAR_CIN", gstin: "YATZAR_GSTIN", pan: "YATZAR_PAN",
};
const fieldLabel = (key: string) => key.replace(/^company\.(details\.)?/, "Company ").replace(/^[a-z]+\./, "")
  .replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ").toLowerCase().replace(/^./, c => c.toUpperCase());
const panel = "min-w-0 space-y-4 p-4 sm:p-5";

type BulkMailProps = {
  workspace: string; targets: Target[]; initialSelectedIds: string[]; tagOptions?: TagOption[]; singleRecipient?: boolean;
  initialTemplateCode?: string; initialDocumentCodes?: string[]; initialIssuedDocument?: IssuedDocument; initialTemplateVersion?: { code: string; version: number }; onClose: () => void; onSaved: (message: string, mails?: InventoryMailType[]) => void;
};

class InventoryBulkMailBoundary extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean; message: string }> {
  state = { failed: false, message: "" };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Inventory mail composer failed to render", error, info.componentStack);
    this.setState({ message: error.message });
  }

  render() {
    if (this.state.failed) return <main className="mx-auto max-w-3xl space-y-3 rounded-xl border border-error-200 bg-white p-6 text-gray-800 shadow-sm dark:border-error-900 dark:bg-gray-900 dark:text-gray-200">
      <h1 className="text-xl font-semibold">This document could not be opened</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400">The mail editor hit an error while loading the selected document. Return to the records list and try again.</p>
      {import.meta.env.DEV && this.state.message && <pre className="overflow-auto rounded bg-error-50 p-3 text-xs text-error-800 dark:bg-error-950/30 dark:text-error-200">{this.state.message}</pre>}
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

function InventoryBulkMailContent({ workspace, targets: suppliedTargets, initialSelectedIds, tagOptions = [], singleRecipient = false, initialTemplateCode, initialDocumentCodes = [], initialIssuedDocument, initialTemplateVersion, onClose, onSaved }: BulkMailProps) {
  const { user } = useAuth();
  const canEditCompany = hasPermission(user, "Products", "update");
  const [tagTargets, setTagTargets] = useState<Target[]>([]);
  const targets = [...suppliedTargets, ...tagTargets.filter((target) => !suppliedTargets.some((entry) => entry.id === target.id))];
  const [config, setConfig] = useState<Awaited<ReturnType<typeof getInventory>>>();
  const [records, setRecords] = useState<Record<string, InventoryRecord>>({});
  const [chosen, setChosen] = useState(initialSelectedIds);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [tagDropdownOpen, setTagDropdownOpen] = useState(false);
  const [tagSearch, setTagSearch] = useState("");
  const [recipientListOpen, setRecipientListOpen] = useState(false);
  const [activeTagId, setActiveTagId] = useState("");
  const [recipientPage, setRecipientPage] = useState(1);
  const [recipientsPerPage, setRecipientsPerPage] = useState(10);
  const [recipientSearch, setRecipientSearch] = useState("");
  const [to, setTo] = useState<Record<string, string>>(Object.fromEntries(suppliedTargets.map((target) => [target.id, target.email])));
  const [preview, setPreview] = useState(false);
  const [previewId, setPreviewId] = useState(targets[0]?.id);
  const [template, setTemplate] = useState("");
  const [emailVersion, setEmailVersion] = useState<number>();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState(() => defaultBodyFor(targets[0]?.module ?? "contacts"));
  const [issuedAttachment, setIssuedAttachment] = useState(initialIssuedDocument);
  const [attachments, setAttachments] = useState(() => [...new Set(initialDocumentCodes)]);
  const [openAttachmentPreviews, setOpenAttachmentPreviews] = useState<string[]>([]);
  const insertedLines = useRef(new Map<string, string>());
  const removeAttachment = (code: string) => {
    setAttachments(current => current.filter(value => value !== code));
    setOpenAttachmentPreviews(current => current.filter(value => value !== code));
    const line = insertedLines.current.get(code);
    if (line) setBody(current => current.replace(line, ""));
    insertedLines.current.delete(code);
  };
  const [sender, setSender] = useState<Sender>("workspace");
  const [ccRows, setCcRows] = useState<CopyRecipient[]>([]);
  const [bccRows, setBccRows] = useState<CopyRecipient[]>([]);
  const cc = ccRows.flatMap((row) => split(row.address));
  const bcc = bccRows.flatMap((row) => split(row.address));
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
  useAutoDismissMessage(notice, setNotice);
  useAutoDismissMessage(config ? error : "", setError, 6000);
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
    if (singleRecipient || !tagOptions.length) return;
    let active = true;
    void Promise.allSettled([listContactStage("contact"), listContactStage("lead"), listContactStage("customer")]).then((results) => {
      if (!active) return;
      const people = results.flatMap((result) => result.status === "fulfilled" ? result.value : [])
        .filter((person) => person.workspace_id === workspace)
        .map((person): Target => ({
          id: person.id,
          name: [person.first_name, person.last_name].filter(Boolean).join(" ") || person.email || "Unnamed recipient",
          email: person.email ?? "",
          module: person.stage === "lead" ? "leads" : person.stage === "customer" ? "customers" : "contacts",
          fields: person as unknown as Record<string, unknown>,
        }));
      setTagTargets(people);
      setTo((current) => ({ ...Object.fromEntries(people.map((person) => [person.id, person.email])), ...current }));
    });
    return () => { active = false; };
  }, [workspace, singleRecipient, tagOptions.length]);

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

  const savedRate = config?.rate ?? DEFAULT_RATE;
  const rate = useMemo(() => enabledPricingRate(savedRate), [savedRate]);
  const company: Record<string, string | boolean> = { ...DEFAULT_SETTINGS, email: config?.workspace_from ?? "", ...config?.company };
  const workspaceLabel = inventoryLabels(config?.columns, config?.order_option_titles);
  const mergeFields = [
    ...["contacts", "leads", "customers"].flatMap((module) => ["name", "first_name", "last_name", "company", "email", "phone", "address", "city", "tag", "lead_source", "lead_status", "owner", "customer_id", ...(module === "customers" ? ["gstin", "pan", "tax_id", "country", "website", "industry"] : [])].map((field) => ({ token: `{${module}.${field}}`, label: `${module === "customers" ? "Customer" : module} · ${field.replaceAll("_", " ")}` }))),
    ...[...new Set([...Object.keys(company), ...columnsFor("company", config?.columns).map(({ key }) => key)])]
      .filter((key) => typeof company[key] !== "boolean")
      .map((key) => ({ token: `{company.details.${key}}`, label: workspaceLabel("company", key, key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase())) })),
  ];
  const currentEmailTemplate = config?.templates.find((item) => item.code === template && item.kind === "email");
  const emailTemplate = currentEmailTemplate && (emailVersion === undefined
    ? currentEmailTemplate : findTemplateVersion(currentEmailTemplate, emailVersion));
  const docOptions = config?.templates.filter((item) => item.kind === "doc" && !item.internal) ?? [];
  const selected = targets.filter((target) => chosen.includes(target.id));
  const active = selected.find((target) => target.id === previewId) ?? selected[0] ?? targets[0];
  const pricingFieldTokens = ["QUOTE_TABLE", "SCHEDULE_TABLE", "PAYMENT_TABLE", "OPTIONAL_TABLE", "RENEWAL_TABLE", "INVOICE_TABLE", "INVOICE_AMOUNT", "NO_PRODUCTS", "NO_SKUS", "PLAN", "TERM_YEARS", "SUBTOTAL", "TOTAL", "CREATION_TOTAL", "ONBOARDING", "HOSTING_TOTAL", "M1", "M2", "M3", "TAX_NOTE", "CURRENCY_NOTE"];
  const orderFieldTokens = ["ORDER_REF", "AGREEMENT_REF", "PRODUCT_CATEGORIES", "NO_BATCHES", "WORKING_DAYS", "DELIVERY_MODE", "BATCH_SIZE", "RATE_VERSION", "RATE_EXISTING", "RATE_CHANGE", "RATE_SKU", "INCL_SKUS", "FMT_PCT", "EXPRESS_PCT", "RENEW_CAP", "PAY_DAYS"];
  const tokenLabels: Record<string, string> = {
    NO_SKUS: workspaceLabel("products", "skus", "NO SKUS"),
    PLAN: workspaceLabel("plans", "name", "PLAN"),
    TERM_YEARS: workspaceLabel("years", "years", "TERM YEARS"),
    ONBOARDING: workspaceLabel("plans", "onb", "ONBOARDING"),
    HOSTING_TOTAL: workspaceLabel("plans", "host", workspaceLabel("plans", "", "HOSTING TOTAL")),
    OPTIONAL_TABLE: workspaceLabel("optional", "", "OPTIONAL TABLE"),
    RENEWAL_TABLE: workspaceLabel("years", "", "RENEWAL TABLE"),
    PRODUCT_CATEGORIES: workspaceLabel("products", "category", "PRODUCT CATEGORIES"),
    BATCH_SIZE: workspaceLabel("rate", "batch", "BATCH SIZE"),
    RATE_VERSION: workspaceLabel("rate", "version", "RATE VERSION"),
    RATE_EXISTING: workspaceLabel("rate", "existing", "RATE EXISTING"),
    RATE_CHANGE: workspaceLabel("rate", "change", "RATE CHANGE"),
    RATE_SKU: workspaceLabel("rate", "sku", "RATE SKU"),
    INCL_SKUS: workspaceLabel("rate", "inclSku", "INCL SKUS"),
    FMT_PCT: workspaceLabel("rate", "fmtPct", "FMT PCT"),
    EXPRESS_PCT: workspaceLabel("rate", "expressPct", "EXPRESS PCT"),
    RENEW_CAP: workspaceLabel("rate", "renewCap", "RENEW CAP"),
    PAY_DAYS: workspaceLabel("rate", "payDays", "PAY DAYS"),
  };
  const mergeToken = (token: string) => ({ token: `{{${token}}}`, label: tokenLabels[token] ?? token.replaceAll("_", " ") });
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
      if (clientKey) client[clientKey] = value;
    }
    const renderCompany = { ...company };
    for (const [key, token] of Object.entries(companyTokens)) {
      const value = targetFields[`company.details.${key}`] ?? targetFields[`company.${key}`]
        ?? targetFields[token] ?? profile.params[token] ?? profile.params[`company.details.${key}`];
      if (value !== undefined) renderCompany[key] = value;
    }
    for (const [token, key] of Object.entries(SETTINGS_FIELD_MAP)) {
      if (profile.fields[token] !== undefined) renderCompany[key] = profile.fields[token];
    }
    for (const [key, value] of Object.entries(targetFields)) {
      const setting = SETTINGS_FIELD_MAP[key];
      if (setting) renderCompany[setting] = value;
    }
    const templateDefaults = emailTemplate?.defaults ?? {};
    const tpl = "code" in item ? item as Template : { ...item, code: "MAIL", kind: "email", name: "", stage: "", version: 1, versioned: false, builtin: false, internal: false, fy: false, subject: "", defaults: templateDefaults, params: [] } satisfies Template;
    const params = { ...tpl.defaults, ...client.params, ...targetFields };
    let result: ReturnType<typeof renderDoc>;
    try {
      result = renderDoc({ ...client, contactEmail: to[target.id], params },
        tpl, { draft: !pending, pending }, rate, renderCompany, { strip: true, label: workspaceLabel });
    } catch {
      return { html: safeDocument(item.body ?? ""), missing: [], calc: undefined, invoice: undefined, values: {}, fieldText: undefined, company: renderCompany, renderFailed: true };
    }
    const crmValues: Record<string, unknown> = { ...target.fields, name: target.name, email: to[target.id] };
    const valueFor = (token: string) => {
      const valueKey = token.replace(/^\{/, "").replace(/\}$/, "");
      const override = fieldValue(target, valueKey);
      if (override !== undefined) return override;
      if (params[valueKey] !== undefined) return params[valueKey];
      if (valueKey.startsWith("company.details.")) return renderCompany[valueKey.slice("company.details.".length)] ?? "";
      if (valueKey.startsWith("company.")) return renderCompany[valueKey.slice(8)] ?? "";
      const [, field] = valueKey.split(".");
      const camel = field?.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
      const aliases: Record<string, string> = { lead_source: "leadSource", lead_status: "leadStatus", customer_id: "customerId", owner: "leadOwner", address: "addressLine1", first_name: "firstName", last_name: "lastName" };
      return crmValues[aliases[field] ?? camel] ?? crmValues[field] ?? "";
    };
    const resolved = result.html.replace(/\{(contacts|leads|customers)\.([a-z_]+)\}|\{company\.(?:details\.)?([a-zA-Z0-9_]+)\}/g, (token) => {
      const value = String(valueFor(token) ?? "").trim();
      return value ? value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!) : `<span class="ph">${token}</span>`;
    });
    const fieldText = (key: string) => {
      if (key.includes(".")) return String(valueFor(key) ?? "");
      if (params[key] !== undefined) return params[key];
      const value = result.values[key];
      return value == null ? "" : readText(String(value));
    };
    return {
      ...result, html: resolved, company: renderCompany, fieldText, renderFailed: false,
      missing: result.missing.filter((key) => !key.includes(".") || !fieldText(key).trim()),
    };
    } catch {
      return { html: safeDocument(item.body ?? ""), missing: [], calc: undefined, invoice: undefined, values: {}, fieldText: undefined, company, renderFailed: true };
    }
  };
  const loadTemplate = (code: string, version?: number) => {
    insertedLines.current.clear();
    setTemplate(code);
    setEmailVersion(version);
    setNotice("");
    const current = config?.templates.find((entry) => entry.code === code && entry.kind === "email");
    const item = current && (version === undefined ? current : findTemplateVersion(current, version));
    if (!item) { setSubject(""); setBody(defaultBodyFor(targets[0]?.module ?? "contacts")); return; }
    const doc = new DOMParser().parseFromString(safeDocument(item.body ?? ""), "text/html");
    const first = doc.body.firstElementChild;
    const title = first?.textContent?.trim() ?? "";
    if (/^subject:/i.test(title)) first?.remove();
    setSubject(item.subject || (/^subject:/i.test(title) ? title.replace(/^subject:\s*/i, "") : item.name));
    const module = targets[0]?.module ?? "contacts";
    if (singleRecipient) { setBody(doc.body.innerHTML); return; }
    setBody(doc.body.innerHTML.replace(/\{\{([A-Z0-9_]+)\}\}/g, (token, key: string) => {
      const aliases: Record<string, string> = { CONTACT_NAME: `${module}.name`, CONTACT_EMAIL: `${module}.email`, CONTACT_PHONE: `${module}.phone`, CLIENT_LEGAL_NAME: `${module}.company`, CLIENT_SHORT_NAME: `${module}.company`, CLIENT_ADDRESS: `${module}.address`, CUSTOMER_NO: `${module}.customer_id`, YATZAR_NAME: "company.name", YATZAR_EMAIL: "company.email", YATZAR_PHONE: "company.phone", YATZAR_WEB: "company.web", SIGNATORY: "company.signatory", SIGNATORY_TITLE: "company.signTitle" };
      return aliases[key] ? `{${aliases[key]}}` : token;
    }));
  };
  useEffect(() => {
    if (!config || !initialTemplateCode || initialTemplateApplied.current) return;
    initialTemplateApplied.current = true;
    loadTemplate(initialTemplateCode, initialTemplateVersion?.code === initialTemplateCode ? initialTemplateVersion?.version : undefined);
  }, [config, initialTemplateCode, initialTemplateVersion]);
  const rendered = active && config ? render(active, { body }) : undefined;
  // Reuse a document snapshot for the field list, completion count and preview in this render.
  const snapshots = new Map<string, ReturnType<typeof render>>();
  const snapshotFor = (target: Target, item: Template) => {
    const key = target.id + "::" + item.code;
    if (!snapshots.has(key)) snapshots.set(key, render(target, item, true));
    return snapshots.get(key)!;
  };
  const fieldTargets = selected.length ? selected : active ? [active] : [];
  const message = { kind: "email", body, subject } as const;
  const emailFieldKeys = documentFieldKeys(message);
  const attachmentFields = attachments.flatMap((code) => {
    const item = docOptions.find((option) => option.code === code);
    if (!item) return [];
    const keys = documentFieldKeys(item);
    if (fieldTargets.some((target) => snapshotFor(target, item).invoice?.milestone === "CUSTOM")) {
      keys.push(...["INV_CUSTOM_AMOUNT", "INV_CUSTOM_DESC"].filter((key) => !keys.includes(key)));
    }
    return [{ item, keys }];
  });
  const isWorkspaceField = (key: string) => key.startsWith("company.") || Boolean(SETTINGS_FIELD_MAP[key]);
  const changeField = (target: Target, key: string, value: string, documentCode?: string) => {
    setFields((current) => ({ ...current, [isWorkspaceField(key) ? key : fieldKey(target, key)]: value }));
    if (preview && documentCode) {
      setOpenAttachmentPreviews((current) => current.includes(documentCode) ? current : [...current, documentCode]);
    }
  };
  const templateFieldsPanel = (name: string, keys: string[], valueFor: (target: Target, key: string) => string, documentCode?: string) => {
    const sharedTarget = fieldTargets[0];
    const workspaceKeys = keys.filter(isWorkspaceField);
    const recipientKeys = keys.filter((key) => !isWorkspaceField(key));
    const document = documentCode ? docOptions.find((item) => item.code === documentCode) : undefined;
    const blankCount = document
      ? fieldTargets.reduce((count, target) => count + snapshotFor(target, document).missing.length, 0)
      : (sharedTarget ? workspaceKeys.filter((key) => !valueFor(sharedTarget, key).trim()).length : 0)
        + fieldTargets.reduce((count, target) => count + recipientKeys.filter((key) => !valueFor(target, key).trim()).length, 0);
    const input = (target: Target, key: string) => <TextField key={key} label={fieldLabel(key)}
      disabled={isWorkspaceField(key) && !canEditCompany}
      value={valueFor(target, key)} onChange={(value) => changeField(target, key, value, documentCode)} />;
    return <details key={documentCode ?? template} className="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
      <summary className="cursor-pointer text-sm font-medium">
        {name}
        <span className="mt-1 flex items-center gap-1 pl-4 text-xs font-normal">
          {blankCount ? <span className="text-warning-600 dark:text-warning-400">{blankCount} blank</span> :
            <span className="inline-flex items-center gap-1 text-success-600 dark:text-success-400"><CheckCircle2 size={13}/>Complete</span>}
        </span>
      </summary>
      {sharedTarget && workspaceKeys.map((key) => input(sharedTarget, key))}
      {!!recipientKeys.length && fieldTargets.map((target) => <div key={target.id} className="space-y-2">
        {!singleRecipient && <p className="text-sm font-medium">{target.name}</p>}
        {recipientKeys.map((key) => input(target, key))}
      </div>)}
      {!keys.length && <p className="text-xs text-gray-500">No merge fields.</p>}
    </details>;
  };
  const emailSnapshots = new Map(fieldTargets.map((target) => [target.id, render(target, { body: subject + " " + body })]));
  const valueForTemplate = (snapshot: ReturnType<typeof render> | undefined, target: Target, key: string) =>
    fieldValue(target, key) ?? snapshot?.fieldText?.(key) ?? "";
  const idFor = (key: string) => {
    if (!requestIds.current.has(key)) requestIds.current.set(key, crypto.randomUUID());
    return requestIds.current.get(key)!;
  };
  const persistDetails = async () => {
    if (!config || !hasUnsavedDetails) return;
    const companyDraft = { ...config.company };
    let changedCompany = false;
    for (const [token, value] of Object.entries(fields).filter(([key]) => !key.includes("::"))) {
      const companyKey = token.match(/^company\.(?:details\.)?([a-zA-Z0-9_]+)$/)?.[1] ?? SETTINGS_FIELD_MAP[token];
      if (companyKey) { companyDraft[companyKey] = value; changedCompany = true; }
    }
    if (changedCompany) {
      await saveInventorySettings(workspace, { company: companyDraft });
      setConfig((current) => current && { ...current, company: companyDraft });
    }
    for (const target of selected) {
      const targetFields = fieldsFor(target);
      const updated = Object.entries(targetFields).filter(([token]) =>
        /^(contacts|leads|customers)\.[a-z_]+$/.test(token) || Boolean(CLIENT_FIELD_MAP[token]) ||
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
        const key = token.split(".")[1];
        profileParams[token] = value;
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
    try { await persistDetails(); setSavedFields({ ...fields }); setNotice("Details saved."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save the details."); }
    finally { setBusy(false); }
  };
  const submit = async (mode: "send" | "schedule" | "draft") => {
    if (busy || !config) return;
    setBusy(true);
    setError("");
    try {
      if (template && !emailTemplate) throw new Error("The selected email template version is no longer available.");
      const fromAddress = sender === "workspace" ? config.workspace_from : config.user_smtp_from;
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
          const snapshot = snapshotFor(target, item);
          if (mode === "draft") continue;
          if (snapshot.renderFailed) throw new Error(`Could not render ${item.name} for ${target.name}. Review its template before sending.`);
          if (snapshot.missing.length) throw new Error(`${item.name} for ${target.name} needs ${snapshot.missing.join(", ")}. Complete its document fields before sending.`);
          issue_documents.push({
            id: idFor(`${target.id}:${code}`), code, name: item.name, template_version: item.version,
            html: pageHTML(snapshot.html, snapshot.company, workspaceLabel), meta: snapshot.invoice ? { milestone: snapshot.invoice.milestone, totalText: snapshot.invoice.fmt(snapshot.invoice.total) } : {},
          });
        }
        return { record_id: target.id, issue_documents, mail: {
          id: idFor(target.id), mode, sender, manual_from: null,
          template_code: template || null, to_emails: split(to[target.id] ?? ""), cc_emails: cc, bcc_emails: bcc,
          subject: readText(render(target, { body: subject }).html), html: render(target, { body }).html,
          attachment_ids: issuedAttachment && target.id === initialSelectedIds[0] ? [issuedAttachment.id] : [], document_codes: attachments, scheduled_at: mode === "schedule" ? new Date(when).toISOString() : null,
        } };
      });
      const result = await saveInventoryBatch(workspace, messages);
      onSaved(`${result.length} email(s) ${mode === "draft" ? "saved as drafts" : mode === "schedule" ? "scheduled" : "queued for delivery"}.`, result);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not submit the emails."); }
    finally { setBusy(false); }
  };

  const targetTags = (target: Target) => {
    const raw = target.fields?.tagIds ?? target.fields?.tag_ids;
    let ids = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(/[,;\s]+/) : [];
    if (typeof raw === "string" && raw.startsWith("[")) { try { ids = JSON.parse(raw) as string[]; } catch { /* keep delimited values */ } }
    const tagId = String(target.fields?.tagId ?? target.fields?.tag_id ?? "");
    return [...new Set([tagId, ...ids].filter(Boolean))];
  };
  const selectedTags = tagOptions.filter((tag) => selectedTagIds.includes(tag.id));
  const taggedTargets = targets.filter((target) => targetTags(target).some((id) => selectedTagIds.includes(id)));
  const mutualTargets = taggedTargets.filter((target) => new Set(targetTags(target).filter((id) => selectedTagIds.includes(id))).size > 1);
  const listTargets = activeTagId === "selected" || !selectedTags.length
    ? targets.filter((target) => chosen.includes(target.id))
    : targets.filter((target) => targetTags(target).includes(activeTagId));
  const filteredListTargets = listTargets.filter((target) => `${target.name} ${to[target.id] ?? target.email}`.toLowerCase().includes(recipientSearch.trim().toLowerCase()));
  const totalRecipientPages = Math.max(1, Math.ceil(filteredListTargets.length / recipientsPerPage));
  const currentRecipientPage = Math.min(recipientPage, totalRecipientPages);
  const visibleTargets = filteredListTargets.slice((currentRecipientPage - 1) * recipientsPerPage, currentRecipientPage * recipientsPerPage);
  const toggleTag = (tagId: string, checked: boolean) => {
    const nextTags = checked ? [...selectedTagIds, tagId] : selectedTagIds.filter((id) => id !== tagId);
    setSelectedTagIds(nextTags);
    setChosen((current) => checked
      ? [...new Set([...current, ...targets.filter((target) => targetTags(target).includes(tagId)).map((target) => target.id)])]
      : current.filter((id) => {
        const target = targets.find((entry) => entry.id === id);
        return initialSelectedIds.includes(id) || !target || !targetTags(target).includes(tagId)
          || targetTags(target).some((memberTag) => nextTags.includes(memberTag));
      }));
    setRecipientPage(1);
  };
  const fieldOptions = fieldGroup === "Contacts" || fieldGroup === "Leads" || fieldGroup === "Customers"
    ? mergeFields.filter((field) => field.token.startsWith(`{${fieldGroup.toLowerCase()}.`))
    : fieldGroup === "Company details" ? mergeFields.filter((field) => field.token.startsWith("{company.details."))
      : fieldGroup === "Pricing" ? pricingFieldTokens.map(mergeToken)
        : fieldGroup === "Order options" ? orderFieldTokens.map(mergeToken) : [];
  const templateChoices = (config?.templates ?? []).filter((item) => !templateStage || item.stage === templateStage)
    .filter((item) => picker === "email" ? item.kind === "email" : picker === "documents" ? item.kind === "doc" && !item.internal : item.kind === "email" || !item.internal)
    .filter((item) => `${item.name} ${item.stage}`.toLowerCase().includes(fieldSearch.toLowerCase()));

  const attachmentPanel = <section className="border-t border-gray-200 pt-4 dark:border-gray-800">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Paperclip size={16}/>Attachments ({attachments.length + Number(Boolean(issuedAttachment))})</h2>
      <button type="button" className={primaryClass + " hover:!bg-[#008ecf]"}
        onClick={() => { setFieldSearch(""); setTemplateStage(""); setPicker("documents"); }}><Plus size={16}/>Add document</button>
    </div>
    <p className="mt-2 text-xs text-gray-500">{attachments.length ? "Draft documents will be issued when you send." : issuedAttachment ? "This email includes the selected issued version." : "No documents attached."}</p>
    {issuedAttachment && <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-3 text-sm dark:border-gray-800">
      <div className="flex min-w-0 items-center gap-2">
        <FileText size={17} className="shrink-0 text-brand-500" />
        <span className="break-words">{issuedAttachment.name} · {issuedAttachment.reference}{issuedAttachment.versioned ? ` · Rev ${issuedAttachment.revision}` : ""}</span>
      </div>
      <button type="button" className="rounded-lg p-2 text-gray-500 hover:bg-error-50 hover:text-error-600 dark:hover:bg-error-500/15 dark:hover:text-error-400"
        aria-label="Remove issued document" onClick={() => setIssuedAttachment(undefined)}><X size={16}/></button>
    </div>}
    {attachments.map(code => {
      const item = docOptions.find(option => option.code === code);
      const name = item?.name ?? code;
      const snapshot = preview && active && item ? snapshotFor(active, item) : undefined;
      const label = <span className="flex min-w-0 items-center gap-2 text-sm">
        <span className="rounded-lg bg-[#e6f7ff] p-2 text-brand-500 dark:bg-brand-500/15 dark:text-[#42bdff]"><FileText size={17}/></span>
        <span className="min-w-0 break-words">{name}</span>
      </span>;
      return <div key={code} className="relative mt-3 border-t border-gray-100 pt-3 dark:border-gray-800">
        {snapshot && active ? <details open={openAttachmentPreviews.includes(code)}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 pr-11 hover:text-[#008ecf]"
            onClick={(event) => {
              event.preventDefault();
              setOpenAttachmentPreviews((current) => current.includes(code) ? current.filter((item) => item !== code) : [...current, code]);
            }}>
            {label}<span className="flex shrink-0 items-center gap-1 text-xs text-brand-500 dark:text-[#42bdff]"><Eye size={15}/>PDF preview</span>
          </summary>
          <div className="mt-3"><DocumentPreview title={name + " attachment for " + active.name}
            html={pageHTML(snapshot.html.replace("INVENTORY_DOCUMENT_REFERENCE", "Draft · Reference assigned on issue"), snapshot.company, workspaceLabel)}/></div>
        </details> : <div className="pr-11">{label}</div>}
        <button type="button" className="absolute right-0 top-3 rounded-lg p-2 text-gray-500 hover:bg-error-50 hover:text-error-600 dark:hover:bg-error-500/15 dark:hover:text-error-400"
          aria-label={"Remove " + name} onClick={() => removeAttachment(code)}><X size={16}/></button>
      </div>;
    })}
  </section>;

  const showFields = attachmentFields.length > 0 || emailFieldKeys.length > 0 || Boolean(emailTemplate);
  const showSidebar = !singleRecipient || showFields;
  const recipientPanel = <aside className="min-w-0 divide-y divide-gray-200 border-t border-gray-200 lg:border-t-0 lg:border-l dark:divide-gray-800 dark:border-gray-800">
    {!singleRecipient && <section className="space-y-3 p-4 sm:p-5">
      <div className="flex items-center justify-between"><h2 className="font-semibold">Recipients</h2><span className="text-sm text-brand-500">{selected.length} selected</span></div>
      <div className="relative">
        <label className="mb-1 block text-sm font-medium">To</label>
        <button type="button" className={`${inputClass} flex items-center justify-between gap-3 text-left`} aria-haspopup="listbox" aria-expanded={tagDropdownOpen}
          onClick={() => setTagDropdownOpen((open) => !open)}>
          <span className={selectedTags.length ? "truncate" : "text-gray-400"}>{selectedTags.length ? selectedTags.map((tag) => tag.name).join(", ") : "Select recipient tags"}</span>
          <ChevronRight size={16} className={`shrink-0 transition-transform ${tagDropdownOpen ? "rotate-90" : ""}`}/>
        </button>
        {tagDropdownOpen && <div role="listbox" aria-multiselectable="true" className="absolute z-30 mt-1 flex max-h-72 w-full flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
          <div className="border-b border-gray-200 p-2 dark:border-gray-700"><div className="flex items-center gap-2 rounded-md border border-gray-200 px-2.5 dark:border-gray-700">
            <Search size={15} className="shrink-0 text-gray-400"/><input autoFocus value={tagSearch} onChange={(event) => setTagSearch(event.target.value)} placeholder="Search tags..." aria-label="Search recipient tags" className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-400"/>
          </div></div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {tagOptions.filter((tag) => tag.name.toLowerCase().includes(tagSearch.trim().toLowerCase())).map((tag) => <label key={tag.id} role="option" aria-selected={selectedTagIds.includes(tag.id)} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-gray-50 dark:hover:bg-white/[0.05]">
              <input type="checkbox" checked={selectedTagIds.includes(tag.id)} onChange={(event) => toggleTag(tag.id, event.target.checked)} className="size-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500"/>{tag.name}
            </label>)}
            {!tagOptions.length && <p className="px-2 py-3 text-sm text-gray-500">No recipient tags are available.</p>}
            {!!tagOptions.length && !tagOptions.some((tag) => tag.name.toLowerCase().includes(tagSearch.trim().toLowerCase())) && <p className="px-2 py-3 text-sm text-gray-500">No matching tags.</p>}
          </div>
          <div className="border-t border-gray-200 p-2 dark:border-gray-700"><button type="button" className="ml-auto block rounded-md px-3 py-2 text-sm font-medium text-brand-500 hover:bg-brand-50 dark:hover:bg-brand-500/10" onClick={() => { setTagDropdownOpen(false); setTagSearch(""); }}>Done</button></div>
        </div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-100 bg-brand-25 px-3 py-3 dark:border-brand-500/20 dark:bg-brand-500/10">
        <p className="text-sm">{selectedTags.length} tag{selectedTags.length === 1 ? "" : "s"} selected · <strong className="text-brand-600">{selected.length}</strong> recipient{selected.length === 1 ? "" : "s"}</p>
        <button type="button" className={primaryClass} onClick={() => { setActiveTagId(selectedTags[0]?.id ?? "selected"); setRecipientSearch(""); setRecipientPage(1); setRecipientListOpen(true); }}>Click to view</button>
      </div>
    </section>}
    {showFields && <section className="p-4 sm:p-5 lg:sticky lg:top-20">
      <h2 className="text-sm font-semibold">Message and document fields</h2>
      <div role="region" aria-label="Message and document fields" tabIndex={0}
        className="mt-3 max-h-[min(55dvh,30rem)] space-y-4 overflow-y-auto overscroll-contain px-1 pb-1 [scrollbar-gutter:stable] focus-visible:outline-brand-500">
        {!!attachmentFields.length && <section className="space-y-2">
          <h3 className="text-sm font-semibold">Documents</h3>
          {attachmentFields.map(({ item, keys }) => templateFieldsPanel(item.name, keys,
            (target, key) => valueForTemplate(snapshotFor(target, item), target, key), item.code))}
        </section>}
        {(emailTemplate || emailFieldKeys.length > 0) && <section className="space-y-2">
          <h3 className="text-sm font-semibold">Email</h3>
          {templateFieldsPanel(emailTemplate?.name ?? "Blank message", emailFieldKeys,
            (target, key) => valueForTemplate(emailSnapshots.get(target.id), target, key))}
        </section>}
      </div>
      <button type="button" className={primaryClass + " mt-3 w-full hover:!bg-[#008ecf]"}
        disabled={busy || !hasUnsavedDetails} onClick={() => void saveDetails()}>Save details</button>
    </section>}
  </aside>;

  return <main className="mx-auto max-w-screen-2xl pb-20 text-gray-800 dark:text-gray-200">
    <div className="rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
      <header className="flex items-center px-4 py-3 sm:px-5">
        <div className="flex items-center gap-3">
          <button type="button" className={buttonClass + " bg-white dark:bg-gray-dark"} disabled={busy} onClick={onClose}
            aria-label={singleRecipient ? "Back to record" : "Back to records"}><ArrowLeft size={17}/></button>
          <h1 className="text-xl font-semibold">Send mail</h1>
          <span className="border-l border-gray-200 pl-3 text-sm text-gray-500 dark:border-gray-700">{singleRecipient ? active?.name : selected.length + " recipients"}</span>
        </div>
      </header>
      <div className="flex gap-6 px-4 sm:px-5" role="tablist" aria-label="Email editor">
        {[false, true].map(mode => <button key={String(mode)} type="button" role="tab" aria-selected={preview === mode}
          className="app-tab" onClick={() => setPreview(mode)}>{mode ? <><Eye size={16}/>Preview</> : <><Pencil size={15}/>Compose</>}</button>)}
      </div>
      <InventoryMessage error={error || (selected.length > 100 ? "Select up to 100 records per send." : "")} message={notice} />
      {!config && !error && selected.length <= 100 && <p role="status">Loading recipients…</p>}
      {config && <>
        <div className={showSidebar ? "grid min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,30%)]" : "min-w-0"}>
          {preview ? <div className={panel}>
            {!singleRecipient && <Field label="Preview as"><select className={inputClass} value={active?.id ?? ""} onChange={(event) => setPreviewId(event.target.value)}>
              {selected.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}
            </select></Field>}
            {active && rendered && <>
              <h2 className="break-words text-lg font-semibold">{readText(render(active, { body: subject }).html) || "(No subject)"}</h2>
              <div className="flex items-center gap-3 border-b border-gray-100 pb-4 dark:border-gray-800">
                <span className="rounded-full bg-brand-50 p-2 text-brand-500"><Mail size={18}/></span>
                <div className="min-w-0 break-words text-sm">
                  <p>{sender === "user" ? config.user_smtp_from || config.user_from : config.workspace_from || "Choose a sender"}</p>
                  <p className="text-gray-500">To {to[active.id] || active.name}</p>
                  {!!cc.length && <p className="text-gray-500">Cc {cc.join(", ")}</p>}
                  {!!bcc.length && <p className="text-gray-500">Bcc {bcc.join(", ")}</p>}
                </div>
              </div>
              <div className="[&_iframe]:h-80"><DocumentPreview title="Email preview" html={rendered.html} /></div>
            </>}
            {attachmentPanel}
          </div> : <div className={panel}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="From address"><select className={inputClass} value={sender} onChange={(event) => setSender(event.target.value as Sender)}>
                <option value="workspace">Workspace · {config.workspace_from || "Address required"}</option>
                <option value="user" disabled={!config.user_smtp_configured}>Signed-in user · {config.user_from}{!config.user_smtp_configured ? " · SMTP not configured" : ""}</option>
              </select></Field>
              <Field label="Email template"><button type="button" className={`${buttonClass} w-full truncate text-left`} onClick={() => { setFieldSearch(""); setTemplateStage(""); setPicker("email"); }}>
                {emailTemplate ? `${emailTemplate.name}${emailVersion === undefined ? "" : ` · Version ${emailTemplate.version}`}` : "Blank message · Choose template"}
              </button></Field>
            </div>
            <div className="flex items-end gap-3">
              {singleRecipient && active && <div className="min-w-0 flex-1">
                <TextField label="To" type="email" value={to[active.id] ?? ""} onChange={value => setTo(current => ({ ...current, [active.id]: value }))}/>
              </div>}
              {!ccRows.length && <button type="button" className="py-2 text-sm font-medium text-brand-500 hover:underline" onClick={() => addCopyRecipient(setCcRows)}>Cc</button>}
              {!bccRows.length && <button type="button" className="py-2 text-sm font-medium text-brand-500 hover:underline" onClick={() => addCopyRecipient(setBccRows)}>Bcc</button>}
            </div>
            {!!ccRows.length && <CopyRecipients label="Cc" rows={ccRows} setRows={setCcRows} />}
            {!!bccRows.length && <CopyRecipients label="Bcc" rows={bccRows} setRows={setBccRows} />}
            <TextField label="Subject" value={subject} onChange={setSubject} />
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-sm font-medium">
                <span>Message</span>
                <button type="button" className="inline-flex items-center gap-1 text-brand-500 hover:underline dark:text-[#42bdff]"
                  onClick={() => { setFieldGroup(active?.module === "leads" ? "Leads" : active?.module === "customers" ? "Customers" : "Contacts"); setFieldSearch(""); setPicker("merge"); }}>
                  <Plus size={15}/>Insert merge field
                </button>
              </div>
              <SummernoteEditor value={body} onChange={setBody} />
            </div>
            {attachmentPanel}
          </div>}
          {showSidebar && recipientPanel}
        </div>
        <footer className="flex flex-wrap items-end justify-end gap-2 border-t border-gray-200 px-4 py-3 sm:px-5 dark:border-gray-800">
          {schedule && <TextField label="Delivery time" type="datetime-local" value={when} onChange={setWhen} />}
          <button type="button" className={buttonClass} disabled={busy || selected.length > 100} onClick={() => setSchedule(!schedule)}><Clock size={16}/>{schedule ? "Cancel schedule" : "Send later"}</button>
          <button type="button" className={buttonClass} disabled={busy || selected.length > 100} onClick={() => void submit("draft")}>Save as draft</button>
          <button type="button" className={primaryClass + " hover:!bg-[#008ecf]"} disabled={busy || selected.length > 100} onClick={() => void submit(schedule ? "schedule" : "send")}><Send size={16}/>{schedule ? "Schedule mail" : "Send mail"}</button>
        </footer>
      </>}
    </div>
    {recipientListOpen && <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-950/50 p-4" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="mail-recipient-list-title" className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-theme-xl dark:bg-gray-dark">
        <header className="flex items-center justify-between border-b border-gray-200 px-6 py-5 dark:border-gray-800">
          <div><h2 id="mail-recipient-list-title" className="text-lg font-semibold">Send E-mail List</h2><p className="mt-1 text-sm text-gray-500">{listTargets.length} {listTargets.length === 1 ? "person" : "people"} in {activeTagId === "selected" ? "selected recipients" : selectedTags.find((tag) => tag.id === activeTagId)?.name}</p></div>
          <button type="button" aria-label="Close recipient list" className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10" onClick={() => setRecipientListOpen(false)}><X size={20}/></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="mb-4 flex gap-2 overflow-x-auto" role="tablist" aria-label="Recipient tags">
            {[...selectedTags, { id: "selected", name: "Selected recipients" }].map((tag) => <button key={tag.id} type="button" role="tab" aria-selected={activeTagId === tag.id} className="app-tab" onClick={() => { setActiveTagId(tag.id); setRecipientPage(1); }}><Tag size={16}/>{tag.name}</button>)}
          </div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">Show <select className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 dark:border-gray-700 dark:bg-gray-900" value={recipientsPerPage} onChange={(event) => { setRecipientsPerPage(Number(event.target.value)); setRecipientPage(1); }}>{[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}</select> entries</label>
            <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 dark:border-gray-700"><Search size={16} className="text-gray-400"/><input aria-label="Search recipients" placeholder="Search recipients" className="h-9 bg-transparent text-sm outline-none" value={recipientSearch} onChange={(event) => { setRecipientSearch(event.target.value); setRecipientPage(1); }}/></div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800"><table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500 dark:bg-white/[0.03]"><tr><th className="px-4 py-3">S.No</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">{visibleTargets.map((target, index) => <tr key={target.id}>
              <td className="px-4 py-3 text-gray-500">{(currentRecipientPage - 1) * recipientsPerPage + index + 1}</td>
              <td className="px-4 py-3 font-medium">{target.name}</td>
              <td className="px-4 py-2"><input type="email" aria-label={`Email address for ${target.name}`} className={`${inputClass} min-w-48`} value={to[target.id] ?? ""} onChange={(event) => setTo((current) => ({ ...current, [target.id]: event.target.value }))}/></td>
              <td className="px-4 py-3 text-right"><div role="group" aria-label={`Email selection for ${target.name}`} className="ml-auto inline-flex items-center rounded-lg border border-brand-500 p-0.5">
                {[true, false].map((enabled) => <button key={String(enabled)} type="button" aria-pressed={chosen.includes(target.id) === enabled} className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${chosen.includes(target.id) === enabled ? "bg-brand-50 text-brand-500 dark:bg-brand-500/15" : "text-gray-600 dark:text-gray-300"}`} onClick={() => setChosen((current) => enabled ? [...new Set([...current, target.id])] : current.filter((id) => id !== target.id))}>{enabled ? "Enabled" : "Disabled"}</button>)}
              </div></td>
            </tr>)}{!visibleTargets.length && <tr><td colSpan={4} className="px-4 py-10 text-center text-gray-500">No recipients found for this tag.</td></tr>}</tbody>
          </table></div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-500"><span>Showing {filteredListTargets.length ? (currentRecipientPage - 1) * recipientsPerPage + 1 : 0} to {Math.min(currentRecipientPage * recipientsPerPage, filteredListTargets.length)} of {filteredListTargets.length}</span><div className="flex items-center gap-2"><button type="button" className={buttonClass} disabled={currentRecipientPage === 1} onClick={() => setRecipientPage(currentRecipientPage - 1)}>Prev</button><span className="rounded-lg bg-brand-500 px-3 py-2 text-white">{currentRecipientPage}</span><button type="button" className={buttonClass} disabled={currentRecipientPage === totalRecipientPages} onClick={() => setRecipientPage(currentRecipientPage + 1)}>Next</button></div></div>
          {mutualTargets.length > 0 && <section className="mt-6" aria-labelledby="mutual-recipients-title">
            <h3 id="mutual-recipients-title" className="text-sm font-semibold">{mutualTargets.length} mutual user{mutualTargets.length === 1 ? "" : "s"} identified</h3>
            <p className="mt-1 mb-3 text-xs text-gray-500">These recipients are assigned to more than one selected tag. Each person will receive one email.</p>
            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800"><table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500 dark:bg-white/[0.03]"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">{mutualTargets.map((target) => <tr key={target.id}>
                <td className="px-4 py-3 font-medium">{target.name}</td>
                <td className="px-4 py-2"><input type="email" aria-label={`Email address for mutual recipient ${target.name}`} className={`${inputClass} min-w-48`} value={to[target.id] ?? ""} onChange={(event) => setTo((current) => ({ ...current, [target.id]: event.target.value }))}/></td>
                <td className="px-4 py-3 text-right"><div role="group" aria-label={`Email selection for mutual recipient ${target.name}`} className="ml-auto inline-flex items-center rounded-lg border border-brand-500 p-0.5">
                  {[true, false].map((enabled) => <button key={String(enabled)} type="button" aria-pressed={chosen.includes(target.id) === enabled} className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${chosen.includes(target.id) === enabled ? "bg-brand-50 text-brand-500 dark:bg-brand-500/15" : "text-gray-600 dark:text-gray-300"}`} onClick={() => setChosen((current) => enabled ? [...new Set([...current, target.id])] : current.filter((id) => id !== target.id))}>{enabled ? "Enabled" : "Disabled"}</button>)}
                </div></td>
              </tr>)}</tbody>
            </table></div>
          </section>}
        </div>
        <footer className="border-t border-gray-200 px-6 py-4 dark:border-gray-800"><button type="button" className={primaryClass} onClick={() => setRecipientListOpen(false)}>Done</button></footer>
      </section>
    </div>}
    {picker && <div role="dialog" aria-modal="true" aria-label={picker === "merge" ? "Insert merge field" : picker === "email" ? "Choose email template" : "Attach documents"} className="fixed inset-0 z-[100000] grid place-items-center bg-black/40 p-4">
      <section className="flex max-h-[85vh] w-full max-w-2xl flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-xl dark:border-gray-700 dark:bg-gray-900">
        <header className="flex items-center justify-between"><h2 className="text-lg font-semibold">{picker === "merge" ? "Insert merge field" : picker === "email" ? "Choose email template" : "Attach documents"}</h2><button className={buttonClass + " hover:text-error-600"} type="button" onClick={() => setPicker(null)}>Close</button></header>
        <input aria-label={picker === "merge" ? "Search merge fields" : picker === "email" ? "Search email templates" : "Search documents"} className={inputClass} placeholder={picker === "merge" ? "Search contacts, templates, pricing…" : "Search by template name"} value={fieldSearch} onChange={(event) => setFieldSearch(event.target.value)} />
        {picker === "merge" && <div className="flex flex-wrap gap-2">{["Contacts", "Leads", "Customers", "Templates", "Pricing", "Order options", "Company details"].map((group) =>
          <button key={group} type="button" className={`${buttonClass} ${fieldGroup === group ? "border-brand-500 text-brand-500" : ""}`} onClick={() => { setFieldGroup(group); setTemplateStage(""); }}>{group}</button>)}</div>}
        {(picker === "documents" || (picker === "merge" && fieldGroup === "Templates")) && <div className="flex gap-2"><Field label="Template category"><select className={inputClass} value={templateStage} onChange={(event) => setTemplateStage(event.target.value)}>
          <option value="">All stages</option>{Array.from(new Set((config?.templates ?? []).map((item) => item.stage))).map((stage) => <option key={stage}>{stage}</option>)}
        </select></Field></div>}
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2 dark:border-gray-700">
          {picker !== "merge" || fieldGroup === "Templates" ? templateChoices.map((item) => <button key={item.code} type="button" className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5" onClick={() => {
            if (item.kind === "email") { loadTemplate(item.code); setPicker(null); }
            else {
              if (attachments.includes(item.code)) removeAttachment(item.code);
              else {
                setAttachments(current => [...current, item.code]);
                if (picker === "documents") {
                  if (!subject.trim()) setSubject(item.name + " — {company.name}");
                  const paragraph = document.createElement("p");
                  paragraph.textContent = "Please find attached the " + item.name + ". Let us know if you have any questions.";
                  const line = paragraph.outerHTML;
                  if (body.includes("<p><br></p>") && !body.includes(line)) {
                    insertedLines.current.set(item.code, line);
                    setBody(body.replace("<p><br></p>", () => line + "<p><br></p>"));
                  }
                }
              }
              if (picker !== "documents") setPicker(null);
            }
          }}><span>{item.stage} · {item.name}</span><span className="text-xs text-gray-500">{item.kind === "email" ? "Email template" : attachments.includes(item.code) ? "Attached · click to remove" : "Add as attachment"}</span></button>)
            : fieldOptions.filter((field) => `${field.label} ${field.token}`.toLowerCase().includes(fieldSearch.toLowerCase())).map((field) => <button key={field.token} type="button" className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5" onClick={() => {
              setBody((current) => `${current}<p>${field.token}</p>`); setPicker(null); setFieldSearch("");
            }}><span>{field.label}</span><code className="text-xs text-gray-500">{field.token}</code></button>)}
        </div>
      </section>
    </div>}
  </main>;
}
