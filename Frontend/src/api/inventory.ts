import { API_BASE, getAuthToken, request } from "@/api/client";

export type ColumnType = "text" | "number" | "percent" | "yesno" | "date" | "status";
export type InventoryColumn = { key: string; label: string; type: ColumnType; showInPricing?: boolean };
export type OrderOptionGroup = "plans" | "years" | "vol" | "optional";
export type ColumnGroup = "products" | "rate" | "company" | OrderOptionGroup;
export type OrderOptionTitles = Partial<Record<"rate" | OrderOptionGroup, string>>;
export type ColumnValues = Record<string, string | number | boolean>;
export type InventoryColumns = Partial<Record<ColumnGroup, InventoryColumn[]>>;
export type DiscountRow = [number, number, ColumnValues?];

export type Product = {
  id: string;
  name: string;
  model: string;
  category: string;
  description: string;
  q1: "Y" | "N";
  q2: "Y" | "N";
  skus: number;
  formats: number;
  active: boolean;
  extra?: ColumnValues;
};

export type Template = {
  code: string;
  reference_code?: string;
  show_pricing?: boolean | null;
  name: string;
  stage: string;
  kind: "doc" | "email";
  body: string;
  subject: string;
  version: number;
  versioned: boolean;
  fy: boolean;
  internal: boolean;
  builtin: boolean;
  params: string[];
  defaults: Record<string, string>;
  history?: Template[];
};

export function findTemplateVersion(template: Template, version: number): Template | undefined {
  if (template.version === version) return template;
  const earlier = template.history?.find((item) => item.version === version && item.kind === template.kind);
  return earlier ? {
    ...earlier, code: template.code, reference_code: template.reference_code,
    internal: template.internal || earlier.internal,
  } : undefined;
}

export type Company = Record<string, string | boolean>;
export type OptionalUnit = {
  name: string;
  quantity: "manual" | "order" | "products" | "skus" | "extraSkus" | "formats" | "years" | "months";
};
export type PricingFormulaKey = BuiltinAdjustment | "Simple" | "Standard" | "Complex" | "gst" | "creationTotal";
export type PricingFormulaColumn = { key: string; name: string; formula: string; apply: "reference" | "add" | "subtract" };
export type PricingInput = { key: string; name: string; value: number };
export type PricingCondition = { key: string; name: string; formula: string };
export type PricingGroup = { key: string; name: string };
export type CreationAdjustment = {
  conditionKey?: string;
  groupKey?: string;
  formula?: string;
  signedFormula?: boolean;
  metric?: "always" | "products" | "skus" | "extraSkus" | "formats" | "productSkus" | "subtotal";
  comparison?: "gt" | "gte" | "eq" | "lt" | "lte";
  threshold?: number;
  name: string;
  enabled: boolean;
  operation: "add" | "subtract";
  basis: "tiers" | "sku" | "formats" | "creation" | "afterDiscount" | "product" | "extraSku" | "format" | "order" | "matched" | "excess";
  value: number;
};
export type BuiltinAdjustment = "sku" | "formats" | "volume" | "express" | "existing" | "onboarding" | "hosting" | "term" | "optional";
export type PricingPreset = { key: string; name: string; rule: PricingFormulaKey; formula: string; signed?: boolean };
export type CustomOrderTab = {
  key: string;
  groupKey?: string;
  name: string;
  enabled: boolean;
  target: "volume" | "creation" | "onboarding" | "hosting" | "optional";
  selection: "all" | "highest" | "lowest";
  customerQuantity?: boolean;
  fields: InventoryColumn[];
  rows: { key: string; enabled: boolean; values: ColumnValues }[];
  condition: string;
  priority?: string;
  formula: string;
};
export type RateCard = {
  signedPricingRules?: PricingFormulaKey[];
  disabledPricingRules?: PricingFormulaKey[];
  hiddenPricingInputs?: string[];
  pricingRuleConditions?: Partial<Record<PricingFormulaKey, string>>;
  pricingFieldOverrides?: Record<string, { name?: string | null; formula?: string | null; hidden?: boolean }>;
  customOrderTabs?: CustomOrderTab[];
  pricingPresets?: PricingPreset[];
  pricingInputs?: PricingInput[];
  pricingConditions?: PricingCondition[];
  pricingGroups?: PricingGroup[];
  pricingRuleGroups?: Partial<Record<PricingFormulaKey, string>>;
  pricingRateSources?: Partial<Record<PricingFormulaKey, string>>;
  pricingFormulas?: Partial<Record<PricingFormulaKey, string>>;
  formulaColumns?: PricingFormulaColumn[];
  adjustmentOperations?: Partial<Record<BuiltinAdjustment, CreationAdjustment["operation"]>>;
  tierBases?: Partial<Record<"Simple" | "Standard" | "Complex", "product" | "skus" | "formats">>;
  skuMode?: "excess" | "all" | "once";
  formatBase?: "tiers" | "tiersAndSkus" | "sku" | "Simple" | "Standard" | "Complex";
  volumeBase?: "creation" | "tiers" | "tiersAndSkus" | "sku" | "formats";
  expressBase?: "afterDiscount" | "creation" | "tiers" | "sku" | "formats";
  existingBase?: "files" | "products" | "order";
  onboardingBase?: "order" | "products";
  hostingBase?: "plan" | "flat" | "products" | "combined";
  termBase?: "gross" | "annual";
  optionalBase?: "unit" | OptionalUnit["quantity"];
  adjustments?: CreationAdjustment[];
  enabled?: boolean;
  version: string;
  date: string;
  tiers: Record<"Simple" | "Standard" | "Complex", number>;
  inclSku: number;
  sku: number;
  fmtPct: number;
  expressPct: number;
  expressOn?: boolean;
  existingOn?: boolean;
  existing: number;
  change: number;
  gst: number;
  batch: number;
  validity: number;
  payDays: number;
  renewCap: number;
  extra?: ColumnValues;
};
export type OrderOptionValues = {
  optionalUnits?: OptionalUnit[];
  groupsEnabled?: Partial<Record<OrderOptionGroup, boolean>>;
  plans: { name: string; max: number; onb: number; host: number; per: number; enabled?: boolean; extra?: ColumnValues }[];
  vol: DiscountRow[];
  years: DiscountRow[];
  optional: { k: string; name: string; rate: number; unit: string; enabled?: boolean; extra?: ColumnValues }[];
};
export type Rate = RateCard & OrderOptionValues;
type OrderOptionSave =
  | { group: "rate"; rate: RateCard | { enabled: false } }
  | { [Group in OrderOptionGroup]: { group: Group; enabled: boolean; rows: OrderOptionValues[Group]; optionalUnits?: OptionalUnit[] } }[OrderOptionGroup];

export type Profile = {
  version: number;
  fields: Record<string, string>;
  params: Record<string, string>;
  products: Product[];
  options: { onboardingPlan?: string; termDiscounts?: Record<string, number>; autoPlan?: boolean; plan: string; years: number; express: boolean; existing: number; optional: Record<string, number>; customOptional?: Record<string, number> };
  steps: Record<string, { done?: boolean; na?: boolean; date?: string; note?: string }>;
  batches: { delivered: number; approved: number };
  outcome: string;
  outcome_label?: string;
};

export type ProgressItem = {
  id: string;
  label: string;
  template: string | null;
  completion_template: string | null;
  invoice_milestone: "M1" | "M2" | "M3" | null;
  optional: boolean;
  initially_complete: boolean;
  show_note: boolean;
};
export type ProgressStage = { id: string; label: string; steps: ProgressItem[] };
export type ProgressWorkflow = {
  revision: number;
  stages: ProgressStage[];
  outcomes: { id: string; label: string }[];
  batch_step: string | null;
  go_live_step: string | null;
  note_label: string;
  optional_label: string;
  delivered_label: string;
  approved_label: string;
  outcome_label: string;
};
export type ProgressTemplate = Pick<Template, "code" | "reference_code" | "name" | "kind" | "params">;

export function withProfileDefaults(profile: Profile | null | undefined, plan: string, years: number, workflow?: ProgressWorkflow): Profile {
  const initialSteps = workflow?.stages.flatMap(({ steps }) => steps).filter(({ initially_complete }) => initially_complete) ?? [];
  return {
    version: 0, fields: {}, params: {}, products: [],
    options: { autoPlan: true, plan, years, express: false, existing: 0, optional: {} },
    steps: Object.fromEntries(initialSteps.map(({ id }) => [id, { done: true }])),
    batches: { delivered: 0, approved: 0 }, outcome: "",
    ...profile,
  };
}

export type IssuedDocument = {
  id: string;
  code: string;
  name: string;
  reference: string;
  revision: number;
  template_version: number;
  versioned: boolean;
  can_attach: boolean;
  status: string;
  issued_at: string;
  meta: Record<string, string | boolean>;
};
export type InventoryFile = {
  id: string;
  name: string;
  content_type: string;
  size: number;
  uploaded_at: string;
  folder_id?: string | null;
  favourite?: boolean;
  uploader_name?: string;
};
export type InventoryFolder = { id: string; name: string; parent_id?: string | null };

export type Sender = "workspace" | "user" | "manual";
export type Mail = {
  id: string;
  status: string;
  summary_status: string;
  sender: Sender;
  template_code?: string | null;
  from_address: string;
  to_emails: string[];
  cc_emails: string[];
  bcc_emails?: string[];
  subject: string;
  attachment_ids: string[];
  document_codes?: string[];
  created_at: string;
  scheduled_at: string | null;
  completed_at: string | null;
  error: string | null;
};

type Inventory = {
  products: Product[];
  columns?: InventoryColumns;
  order_option_titles?: OrderOptionTitles;
  templates: Template[];
  reserved_template_codes?: string[];
  company: Company;
  rate: Rate | null;
  order_options?: OrderOptionValues;
  progress: ProgressWorkflow;
  progress_templates: ProgressTemplate[];
  workspace_from: string | null;
  user_from: string;
  user_smtp_configured: boolean;
  user_smtp_from: string | null;
};

export type InventoryRecord = {
  stage: "contact" | "lead" | "customer";
  defaults: Record<string, string>;
  profile: Profile | null;
  draft?: Profile | null;
  documents: IssuedDocument[];
  files: InventoryFile[];
  folders?: InventoryFolder[];
  mails: Mail[];
};

const inventoryPath = (workspace: string) => `/inventory/${workspace}`;
const recordPath = (workspace: string, record: string) => `${inventoryPath(workspace)}/records/${record}`;
const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const getInventory = (workspace: string, section?: "templates" | "products") =>
  request<Inventory>(inventoryPath(workspace) + (section ? `?section=${section}` : ""), { cache: "no-cache" });
export const saveProduct = (workspace: string, product: Product) =>
  request<Product>(`${inventoryPath(workspace)}/products/${product.id}`, json("PUT", product));
export const deleteProduct = (workspace: string, id: string) =>
  request<boolean>(`${inventoryPath(workspace)}/products/${id}`, { method: "DELETE" });
const inventoryUpdatesChannel = (workspace: string) =>
  typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel(`inventory-updates:${workspace}`);

export function subscribeToInventoryUpdates(workspace: string, refresh: () => void) {
  const channel = inventoryUpdatesChannel(workspace);
  channel?.addEventListener("message", refresh);
  return () => channel?.close();
}

function notifyInventoryUpdate(workspace: string) {
  const channel = inventoryUpdatesChannel(workspace);
  channel?.postMessage("updated");
  channel?.close();
}

export const saveTemplate = async (workspace: string, template: Template) => {
  const { code, name, stage, kind, body, subject, version, versioned, fy, internal, params, defaults } = template;
  const saved = await request<Template>(`${inventoryPath(workspace)}/templates/${code}`,
    json("PUT", { code, name, stage, kind, body, subject, versioned, fy, internal, params, defaults, show_pricing: template.show_pricing, expected_version: version }));
  notifyInventoryUpdate(workspace);
  return saved;
};
export const deleteTemplate = async (workspace: string, code: string) => {
  const deleted = await request<boolean>(`${inventoryPath(workspace)}/templates/${code}`, { method: "DELETE" });
  if (deleted) notifyInventoryUpdate(workspace);
  return deleted;
};
type InventorySettings = { company?: Company; rate?: Rate };
export const saveInventorySettings = async (workspace: string, settings: InventorySettings) => {
  const saved = await request<InventorySettings>(`${inventoryPath(workspace)}/settings`, json("PUT", settings));
  notifyInventoryUpdate(workspace);
  return saved;
};
export const saveOrderOption = async (workspace: string, option: OrderOptionSave) => {
  const saved = await request<{ rate: Rate | null; order_options: OrderOptionValues }>(
    `${inventoryPath(workspace)}/order-options`, json("PUT", option),
  );
  notifyInventoryUpdate(workspace);
  return saved;
};
export const saveInventoryProgress = async (workspace: string, workflow: ProgressWorkflow) => {
  const saved = await request<ProgressWorkflow>(`${inventoryPath(workspace)}/progress`, json("PUT", workflow));
  notifyInventoryUpdate(workspace);
  return saved;
};
export const getInventoryRecord = (workspace: string, record: string) =>
  request<InventoryRecord>(recordPath(workspace, record));
export const createInventoryFolder = (workspace: string, record: string, name: string, parentId?: string) =>
  request<InventoryFolder>(`${recordPath(workspace, record)}/folders`, json("POST", { name, parent_id: parentId ?? null }));
export const moveInventoryFile = (workspace: string, record: string, file: string, folderId: string | null) =>
  request<InventoryFile>(`${recordPath(workspace, record)}/files/${file}`, json("PATCH", { folder_id: folderId }));
export const uploadInventoryFile = (workspace: string, record: string, file: File, folderId?: string) => {
  const form = new FormData();
  form.append("file", file);
  if (folderId) form.append("folder_id", folderId);
  return request<InventoryFile>(`${recordPath(workspace, record)}/files`, { method: "POST", body: form });
};
export const deleteInventoryFile = (workspace: string, record: string, file: string) =>
  request<boolean>(`${recordPath(workspace, record)}/files/${file}`, { method: "DELETE" });
export const renameInventoryFile = (workspace: string, record: string, file: string, name: string) =>
  request<InventoryFile>(`${recordPath(workspace, record)}/files/${file}/name`, json("PATCH", { name }));
export const setInventoryFileFavourite = (workspace: string, record: string, file: string, favourite: boolean) =>
  request<boolean>(`${recordPath(workspace, record)}/files/${file}/favourite`, json("PUT", { favourite }));
export const fetchInventoryFile = async (workspace: string, record: string, fileId: string, signal?: AbortSignal) => {
  const token = getAuthToken();
  const response = await fetch(`${API_BASE}${recordPath(workspace, record)}/files/${fileId}`, {
    signal, credentials: "include", headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) throw new Error("Unable to download this file.");
  return response.blob();
};
export const downloadInventoryFile = async (workspace: string, record: string, file: InventoryFile) => {
  const url = URL.createObjectURL(await fetchInventoryFile(workspace, record, file.id));
  const link = document.createElement("a"); link.href = url; link.download = file.name; link.click(); URL.revokeObjectURL(url);
};
export const saveInventoryProfile = (workspace: string, record: string, profile: Profile, mode: "save" | "draft" | "finish" = "save") =>
  request<Profile>(`${recordPath(workspace, record)}/profile${mode === "save" ? "" : `?mode=${mode}`}`, json("PUT", profile));
export const discardInventoryDraft = (workspace: string, record: string) =>
  request<boolean>(`${recordPath(workspace, record)}/profile/draft`, { method: "DELETE" });
export const issueDocument = (workspace: string, record: string, id: string, template: Template,
  html: string, meta: Record<string, string>, new_reference: boolean) =>
  request<IssuedDocument>(`${recordPath(workspace, record)}/documents`, json("POST", {
    id, code: template.code, name: template.name, template_version: template.version,
    versioned: template.versioned, fy: template.fy, new_reference, html, meta,
  }));
export const getDocument = (workspace: string, record: string, id: string) =>
  request<{ html: string }>(`${recordPath(workspace, record)}/documents/${id}`);
export const getInventoryDocumentPdf = async (workspace: string, record: string, id: string, signal?: AbortSignal) => {
  const token = getAuthToken();
  const response = await fetch(`${API_BASE}${recordPath(workspace, record)}/documents/${id}/pdf`, {
    credentials: "include", headers: token ? { Authorization: `Bearer ${token}` } : undefined, signal,
  });
  if (!response.ok) throw new Error("Unable to load the PDF.");
  return response.blob();
};
export const setDocumentStatus = (workspace: string, record: string, id: string, status: string) =>
  request<IssuedDocument>(`${recordPath(workspace, record)}/documents/${id}`, json("PATCH", { status }));
export const getInventoryMail = (workspace: string, record: string, id: string) =>
  request<Mail & { html: string }>(`${recordPath(workspace, record)}/mail/${id}`);
export type InventoryMailInput = {
  id: string;
  mode: "send" | "schedule" | "draft";
  sender: Sender;
  template_code?: string | null;
  manual_from: string | null;
  to_emails: string[];
  cc_emails: string[];
  bcc_emails?: string[];
  subject: string;
  html: string;
  attachment_ids: string[];
  document_codes?: string[];
  scheduled_at: string | null;
};
export const saveInventoryMail = (workspace: string, record: string, payload: InventoryMailInput) =>
  request<Mail>(`${recordPath(workspace, record)}/mail`, json("POST", payload));

export type InventoryBatchMessage = {
  record_id: string;
  mail: InventoryMailInput;
  issue_documents: { id: string; code: string; name: string; template_version: number; html: string; meta: Record<string, string> }[];
};
export const saveInventoryBatch = (workspace: string, messages: InventoryBatchMessage[]) =>
  request<Mail[]>(`${inventoryPath(workspace)}/mail/batch`, json("POST", { messages }));


export const saveInventoryColumns = async (workspace: string, group: ColumnGroup, columns: InventoryColumn[], title?: string) => {
  const saved = await request<InventoryColumn[]>(`${inventoryPath(workspace)}/columns/${group}`, json("PUT", { columns, title }));
  notifyInventoryUpdate(workspace);
  return saved;
};
