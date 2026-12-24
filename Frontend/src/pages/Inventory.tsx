import { usePageView } from "@/hooks/usePageQuery";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { useEffect, useMemo, useState } from "react";
import { withProfileDefaults, deleteProduct, deleteTemplate, getInventory, saveInventoryColumns, saveInventoryProgress, saveInventorySettings, saveOrderOption, saveProduct, saveTemplate, type ColumnGroup, type InventoryColumn, type OrderOptionGroup, type OrderOptionTitles, type Product, type ProgressWorkflow, type Rate, type Template } from "@/api/inventory";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import SummernoteEditor from "@/components/activities/SummernoteEditor";
import { DocumentPreview, safeDocument } from "@/components/inventory/DocumentPreview";
import { PRICING_FIELDS, isPercentage, usesPricing, showPricingEditor, renderDoc, DEFAULT_SETTINGS, STAGES, TOKEN_HELP, documentFieldKeys } from "@/components/inventory/documentEngine";
import { PricingConfiguration, pricingConfigurationTabs } from "@/components/inventory/PricingConfiguration";
import { validateOrderTabs } from "@/components/inventory/orderTabSettings";
import { validatePricingFormulas } from "@/components/inventory/pricingFormulaSettings";
import InventoryDialog from "@/components/inventory/InventoryDialog";
import { enabledPricingRate, makeClient } from "@/components/inventory/RecordPricing";
import { inventoryLabels, ColumnInput, InventoryColumnEditor, ManageColumnsButton, columnValue, columnsFor, displayColumn, inventoryColumnLabel } from "@/components/inventory/InventoryColumns";
import { CompanySettings, OrderOptions } from "@/components/inventory/OrderOptions";
import ProgressWorkflowEditor from "@/components/inventory/ProgressWorkflowEditor";
import { Field, Flag, InventoryMessage, TextField, TemplateTypeSelect, buttonClass, inputClass, inventoryCard, pricingTableClass, primaryClass } from "@/components/inventory/InventoryFields";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { useWorkspace } from "@/context/WorkspaceContext";
import { Eye, FileCode2, FilePlus2, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";

const newProduct = (): Product => ({
  id: crypto.randomUUID(), name: "", model: "", category: "", description: "", q1: "N", q2: "N", skus: 1, formats: 0, active: true,
});
const newTemplate = (): Template => ({
  code: "", name: "", stage: STAGES[0], kind: "doc", subject: "", body: "<h1>Title</h1>{{DOC_REF_LINE}}<p>Dear {{CONTACT_NAME}},</p><p>Text.</p>",
  version: 0, versioned: true, fy: false, internal: false, builtin: false, defaults: {}, params: [],
});
const messageOf = (reason: unknown) => reason instanceof Error ? reason.message : "Inventory could not be updated.";
// NaN keeps unentered numeric fields blank in the form and distinct from a saved zero.
const emptyRate: Rate = {
  enabled: false,
  version: "",
  date: "",
  tiers: { Simple: NaN, Standard: NaN, Complex: NaN },
  inclSku: NaN,
  sku: NaN,
  fmtPct: NaN,
  expressPct: NaN,
  existing: NaN,
  change: NaN,
  gst: NaN,
  batch: NaN,
  validity: NaN,
  payDays: NaN,
  renewCap: NaN,
  plans: [],
  years: [],
  vol: [],
  optional: [],
};
const TEMPLATE_PREFIX: Record<string, string> = { Enquiry: "ENQ", Proposal: "PRO", Order: "ORD", Delivery: "DEL", "Go-live": "GOL", Account: "ACC" };
// Match the backend's built-in order, including codes for templates hidden in a workspace.
const BUILTIN_TEMPLATE_CODES = {
  Enquiry: ["DCN", "IRQ", "NDA", "CDS", "E01"],
  Proposal: ["QUO", "PSC", "MOU", "E02"],
  Order: ["AGR", "OCF", "PRF", "INV", "KOA"],
  Delivery: ["BDN", "CRF", "PRC", "E03", "E04"],
  "Go-live": ["CCA", "E05"],
  Account: ["RNW", "FBK", "CRN", "EXH"],
};
const STANDARD_TEMPLATE_CODE = /^[A-Z]+-\d{4}-\d{4,}$/;
const LEGACY_TEMPLATE_YEAR = 2026;

const availableTemplateCode = (stage: string, year: number, used: Set<string>) => {
  const prefix = `${TEMPLATE_PREFIX[stage] ?? "DOC"}-${year}-`;
  let number = 1;
  while (used.has(prefix + String(number).padStart(4, "0"))) number += 1;
  return prefix + String(number).padStart(4, "0");
};

const nextTemplateCode = (templates: Template[], stage: string, reserved: string[] = [], year = new Date().getFullYear()) => {
  const used = new Set([...reserved, ...templates.map((item) => item.reference_code ?? item.code)]);
  return availableTemplateCode(stage, year, used);
};

const withTemplateReferenceCodes = (inventory: Awaited<ReturnType<typeof getInventory>>) => {
  if (inventory.reserved_template_codes) return inventory;

  const templates = [...inventory.templates].sort((first, second) =>
    first.code < second.code ? -1 : first.code > second.code ? 1 : 0);
  const references = new Map(templates.filter(({ code }) => STANDARD_TEMPLATE_CODE.test(code)).map(({ code }) => [code, code]));
  const used = new Set(references.values());
  for (const { code, reference_code } of templates) {
    if (!references.has(code) && reference_code && STANDARD_TEMPLATE_CODE.test(reference_code) && !used.has(reference_code)) {
      references.set(code, reference_code);
      used.add(reference_code);
    }
  }

  const orderedStages = new Map(Object.entries(BUILTIN_TEMPLATE_CODES).flatMap(([stage, codes]) =>
    codes.map((code) => [code, stage] as const)));
  for (const { code, stage } of templates) {
    if (!orderedStages.has(code)) orderedStages.set(code, stage);
  }
  for (const [code, stage] of orderedStages) {
    if (references.has(code)) continue;
    const reference = availableTemplateCode(stage, LEGACY_TEMPLATE_YEAR, used);
    references.set(code, reference);
    used.add(reference);
  }

  return {
    ...inventory,
    templates: inventory.templates.map((template) => ({ ...template, reference_code: references.get(template.code) })),
    reserved_template_codes: [...used].sort(),
  };
};

const PRODUCT_TABS = ["Products", "Order options", "Company details", "Progress"] as const;

export default function Inventory({ section }: { section: "products" | "templates" }) {
  const { currentWorkspace } = useWorkspace();
  const { user } = useAuth();
  const workspace = currentWorkspace?.id ?? "";
  const permissionMenu = section === "products" ? "Products" : "Templates";
  const canCreate = hasPermission(user, permissionMenu, "create");
  const canEdit = hasPermission(user, permissionMenu, "update");
  const canDelete = hasPermission(user, permissionMenu, "delete");
  const [data, setData] = useState<Awaited<ReturnType<typeof getInventory>>>();
  const [product, setProduct] = useState<Product | null>(null);
  const [templateKind, setTemplateKind] = useState<Template["kind"]>("doc");
  const [template, setTemplate] = useState<Template | null>(null);
  const templateFields = useMemo(() => template ? documentFieldKeys(template) : [], [template]);
  const [newTemplateDraft, setNewTemplateDraft] = useState<Template>();
  const [uploadedHtmlName, setUploadedHtmlName] = useState("");
  const [createError, setCreateError] = useState("");
  const [query, setQuery] = useState("");
  const [pricingConfigTab, setPricingConfigTab] = useState<typeof pricingConfigurationTabs[number]>("Columns");
  const [columnEditor, setColumnEditor] = useState<{ group: ColumnGroup; title: string }>();
  const [tab, setTab] = usePageView("tab", PRODUCT_TABS, "Products");
  const [rate, setRate] = useState(emptyRate);
  const [company, setCompany] = useState(DEFAULT_SETTINGS);
  const [progressDraft, setProgressDraft] = useState<ProgressWorkflow>();
  const [source, setSource] = useState(false);
  const [fieldSearch, setFieldSearch] = useState("");
  const [selectedMergeField, setSelectedMergeField] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState<{ label: string; run: () => Promise<void> }>();

  useAutoDismissMessage(message, setMessage);
  useAutoDismissMessage(data ? error : "", setError, 6000);
  useAutoDismissMessage(createError, setCreateError, 6000);

  useEffect(() => {
    let current = true;
    setData(undefined);
    setProgressDraft(undefined);
    getInventory(workspace, section).then((next) => {
      if (!current) return;
      setData(section === "templates" ? withTemplateReferenceCodes(next) : next);
      const savedRate = { ...emptyRate, ...next.rate, ...next.order_options };
      setRate({
        ...savedRate,
        enabled: Boolean(next.rate) && next.rate?.enabled !== false,
        groupsEnabled: {
          plans: savedRate.plans.length > 0,
          years: savedRate.years.length > 0,
          vol: savedRate.vol.length > 0,
          optional: savedRate.optional.length > 0,
          ...savedRate.groupsEnabled,
        },
      });
      setCompany({ ...DEFAULT_SETTINGS, email: next.workspace_from ?? "", ...next.company });
    }).catch((reason: unknown) => { if (current) setError(messageOf(reason)); });
    return () => { current = false; };
  }, [section, workspace]);

  const save = async (work: () => Promise<void>, success: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try { await work(); setMessage(success); }
    catch (reason) { setError(messageOf(reason)); }
    finally { setBusy(false); }
  };
  const updateProduct = (patch: Partial<Product>) => setProduct((value) => value ? { ...value, ...patch } : value);
  const updateTemplate = (patch: Partial<Template>) => setTemplate((value) => value ? { ...value, ...patch } : value);
  const title = section === "products" ? "Products" : "Templates";
  const productColumns = columnsFor("products", data?.columns);
  const openColumnEditor = (group: ColumnGroup, title: string) => {
    setPricingConfigTab("Columns");
    setColumnEditor({ group, title });
  };
  const saveColumns = async (group: ColumnGroup, columns: InventoryColumn[], title?: string) => {
    const saved = await saveInventoryColumns(workspace, group, columns, title);
    setData((current) => current && {
      ...current,
      columns: { ...current.columns, [group]: saved },
      order_option_titles: title === undefined ? current.order_option_titles
        : { ...current.order_option_titles, [group as keyof OrderOptionTitles]: title },
    });
  };
  const saveOption = async (group: "rate" | OrderOptionGroup) => {
    if (group === "rate") {
      const { plans, years, vol, optional, optionalUnits, groupsEnabled, ...card } = rate;
      const numbers = [...Object.values(card), ...Object.values(card.tiers)].filter(
        (value): value is number => typeof value === "number",
      );
      const hasValues = Boolean(card.version.trim() || card.date || Object.keys(card.extra ?? {}).length)
        || numbers.some(Number.isFinite) || Boolean(card.customOrderTabs?.length || card.pricingPresets?.length);
      if (!card.enabled && !hasValues) {
        await saveOrderOption(workspace, { group, rate: { enabled: false } });
        return;
      }
      if (!card.version.trim() || numbers.some(Number.isNaN)) {
        throw new Error("Enter a rate card version and fill in the rate card amounts.");
      }
      validatePricingFormulas(card);
      validateOrderTabs(card);
      for (const rule of card.adjustments ?? []) {
        if (!rule.name.trim() || rule.name.trim().length > 100) throw new Error("Enter an adjustment name of 1 to 100 characters.");
        if (!rule.signedFormula && (!Number.isFinite(rule.value) || rule.value < 0 || (isPercentage(rule.basis) && rule.value > 1))) {
          throw new Error(`Check the amount for ${rule.name}. Percentages must be between 0 and 100.`);
        }
      }
      const result = await saveOrderOption(workspace, { group, rate: { ...card, version: card.version.trim() } });
      if (result.rate) {
        const savedCard = result.rate;
        setRate({ ...savedCard, plans, years, vol, optional, optionalUnits, groupsEnabled });
      }
      return;
    }
    const enabled = rate.groupsEnabled?.[group] ?? rate[group].length > 0;
    if (group === "optional" && rate.optionalUnits) {
      const names = rate.optionalUnits.map((unit) => unit.name.trim().toLowerCase());
      if (names.some((name) => !name || name.length > 100) || names.length !== new Set(names).size) {
        throw new Error("Give each unit a unique name of 1 to 100 characters.");
      }
    }
    const result = await saveOrderOption(workspace, group === "plans" ? { group, enabled, rows: rate.plans }
      : group === "optional" ? { group, enabled, rows: rate.optional, optionalUnits: rate.optionalUnits } : { group, enabled, rows: rate[group] });
    setRate((current) => ({ ...current, [group]: result.order_options[group],
      optionalUnits: group === "optional" ? result.order_options.optionalUnits : current.optionalUnits,
      groupsEnabled: { ...current.groupsEnabled, [group]: result.order_options.groupsEnabled?.[group] } }));
  };
  const beginTemplate = (draft: Template) => {
    setNewTemplateDraft({ ...draft, code: nextTemplateCode(data?.templates ?? [], draft.stage, data?.reserved_template_codes) });
    setCreateError("");
    setUploadedHtmlName("");
  };
  const importHtml = (file: File | undefined, onBody: (body: string) => void, onError: (message: string) => void) => {
    if (!file) return;
    if (!/\.html?$/i.test(file.name) || file.size > 120000) { onError("Choose an HTML file under 120 KB."); return; }
    void file.text().then((body) => onBody(safeDocument(body))).catch(() => onError("Unable to read the HTML file."));
  };
  const createTemplate = async () => {
    if (!newTemplateDraft || !data || busy) return;
    const code = newTemplateDraft.code.trim().toUpperCase();
    if (!newTemplateDraft.name.trim() || !/^[A-Z0-9][A-Z0-9_-]{0,23}$/.test(code)) {
      setCreateError("Enter a template name.");
      return;
    }
    if ((data.reserved_template_codes?.includes(code) || data.templates.some((item) => (item.reference_code ?? item.code) === code))) { setCreateError("That template code is already used."); return; }
    setBusy(true);
    setCreateError("");
    try {
      const saved = await saveTemplate(workspace, { ...newTemplateDraft, code, name: newTemplateDraft.name.trim() });
      setData({ ...data, templates: [...data.templates, saved] });
      setQuery("");
      setTemplateKind(saved.kind);
      setTemplate(saved);
      setPreview(false);
      setSource(false);
      setNewTemplateDraft(undefined);
      setMessage("Template created.");
    } catch (reason) { setCreateError(messageOf(reason)); }
    finally { setBusy(false); }
  };
  const productList = (data?.products ?? []).filter((item) => [item.name, item.model, item.category].some((value) => value.toLowerCase().includes(query.toLowerCase())));
  const templateList = (data?.templates ?? []).filter((item) => item.kind === templateKind && `${item.name} ${item.reference_code ?? item.code}`.toLowerCase().includes(query.toLowerCase()));
  const templateEditable = template && (template.version ? canEdit : canCreate);
  const productEditable = product && (data?.products.some((item) => item.id === product.id) ? canEdit : canCreate);
  const previewPricing = template && (preview || !templateEditable) && usesPricing(template);
  const pricingPreview = () => {
    if (!template || !data || !previewPricing || !data.rate || data.rate.enabled === false) return template?.body ?? "";
    const saved = enabledPricingRate(data.rate);
    const profile = withProfileDefaults(null, "", saved.years[0]?.[0] ?? 1);
    profile.products = [{ id: "example", name: "Sample product", category: "", description: "", model: "",
      q1: "N", q2: "N", skus: 1, formats: 1, active: true }];
    profile.params = template.defaults;
    return renderDoc(makeClient(profile, {}, [], ""), template, { draft: true }, saved, company,
      { label: inventoryLabels(data.columns, data.order_option_titles) }).html;
  };
  const mergeOptions = [
    ...Object.entries(PRICING_FIELDS).map(([key, name]) => ({ token: `{{${key}}}`, label: `Pricing · ${name}` })),
    ...["contacts", "leads", "customers"].flatMap((module) => ["name", "first_name", "last_name", "company", "email", "phone", "address", "city", "tag", "lead_source", "lead_status", "owner", "customer_id"].map((field) => ({ token: `{${module}.${field}}`, label: `${module} · ${field.replaceAll("_", " ")}` }))),
    ...[...new Set([...Object.keys(company), ...columnsFor("company", data?.columns).map(({ key }) => key)])]
      .filter((key) => typeof company[key] !== "boolean")
      .map((key) => ({ token: `{company.details.${key}}`, label: `Company details · ${inventoryColumnLabel(data?.columns, "company", key, key.replace(/([A-Z])/g, " $1").toLowerCase())}` })),
  ];

  return <>
    <PageMeta title={`${title} | Yatzar Operations`} description="Workspace inventory" />
    <PageBreadcrumb pageTitle={title} />
    <div className="space-y-4 text-gray-800 dark:text-gray-200" aria-busy={busy}>
      <InventoryMessage error={error} message={message} />
      {newTemplateDraft && <InventoryDialog title="New template" onClose={() => { if (!busy) setNewTemplateDraft(undefined); }}>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void createTemplate(); }}>
          <h2 className="text-lg font-semibold">New template</h2>
          <p className="text-sm text-gray-500">Start with the editor or upload an HTML file.</p>
          <InventoryMessage error={createError} />
          <TextField label="Name" value={newTemplateDraft.name} onChange={(name) => setNewTemplateDraft({ ...newTemplateDraft, name })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Stage"><select className={inputClass} value={newTemplateDraft.stage} onChange={(event) => setNewTemplateDraft({ ...newTemplateDraft, stage: event.target.value, code: nextTemplateCode(data?.templates ?? [], event.target.value, data?.reserved_template_codes) })}>
              {STAGES.map((stage) => <option key={stage}>{stage}</option>)}
            </select></Field>
            <Field label="Type"><select className={inputClass} value={newTemplateDraft.kind}
              onChange={(event) => setNewTemplateDraft({ ...newTemplateDraft, kind: event.target.value as Template["kind"] })}>
              <option value="doc">Document</option><option value="email">Email</option>
            </select></Field>
          </div>
          <Flag label="Show Products and pricing on this template" checked={showPricingEditor(newTemplateDraft)}
            onChange={(show_pricing) => setNewTemplateDraft({ ...newTemplateDraft, show_pricing })} />
          <Field label="Generated code"><input className={`${inputClass} bg-gray-50 font-mono dark:bg-gray-800`} value={newTemplateDraft.code} readOnly /></Field>
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-brand-300 bg-brand-25 p-4 text-sm text-gray-700 hover:bg-brand-50 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-gray-200">
            <Upload size={20} className="shrink-0 text-brand-500"/><span><strong className="block">Upload HTML template</strong><span className="text-xs text-gray-500">{uploadedHtmlName || "Choose a .html or .htm file, up to 120 KB"}</span></span>
            <input type="file" className="sr-only" accept=".html,.htm,text/html" onChange={(event) => { const file = event.target.files?.[0]; importHtml(file, (body) => { setNewTemplateDraft((current) => current && { ...current, body }); setUploadedHtmlName(file?.name ?? ""); }, setCreateError); event.target.value = ""; }}/>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass} disabled={busy} onClick={() => setNewTemplateDraft(undefined)}>Cancel</button>
            <button type="submit" className={primaryClass} disabled={busy}>Create</button>
          </div>
        </form>
      </InventoryDialog>}
      {confirm && <div role="alertdialog" aria-label="Confirm removal" className="fixed inset-0 z-[100000] grid place-items-center bg-black/45 p-4">
        <section className={`${inventoryCard} w-full max-w-sm`}>
          <h2 className="text-lg font-semibold">Remove {confirm.label}?</h2>
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass} onClick={() => setConfirm(undefined)}>Cancel</button>
            <button type="button" className="rounded-lg bg-error-600 px-4 py-2 text-sm text-white" onClick={() => {
              const work = confirm.run;
              setConfirm(undefined);
              void save(work, "Removed.");
            }}>Remove</button>
          </div>
        </section>
      </div>}
      {!data && !error && <p role="status">Loading inventory…</p>}
      {data && section === "products" && <>
        <div role="tablist" aria-label="Products" className="app-tab-bar flex flex-wrap gap-x-6">
          {PRODUCT_TABS.map((name) => <button key={name} type="button" role="tab"
            aria-selected={tab === name} className="app-tab" onClick={() => { if (name !== tab) { setColumnEditor(undefined); setTab(name); } }}>{name}</button>)}
        </div>
        {columnEditor && canEdit ? <>
          {columnEditor.group === "rate" && <div className="space-y-3">
            <div className="app-tab-bar flex flex-wrap items-center justify-between gap-3">
              <div role="tablist" aria-label="Rate card setup" className="flex flex-wrap gap-x-6">
                {pricingConfigurationTabs.map((name) => <button key={name} type="button" role="tab" className="app-tab"
                  aria-selected={pricingConfigTab === name} onClick={() => setPricingConfigTab(name)}>{name}</button>)}
              </div>
              {pricingConfigTab !== "Columns" && <div className="flex gap-2">
                <button type="button" className={buttonClass} onClick={() => setColumnEditor(undefined)}>Back to order options</button>
                <button type="button" className={primaryClass} disabled={busy}
                  onClick={() => void save(() => saveOption("rate"), "Rate card saved.")}>Save rate card</button>
              </div>}
            </div>
            {pricingConfigTab !== "Columns" && <fieldset disabled={busy} className="min-w-0">
              <PricingConfiguration key={pricingConfigTab} tab={pricingConfigTab} rate={rate} setRate={setRate} columns={data.columns} titles={data.order_option_titles} />
            </fieldset>}
          </div>}
          {(columnEditor.group !== "rate" || pricingConfigTab === "Columns") && <InventoryColumnEditor
          key={columnEditor.group}
          group={columnEditor.group}
          title={columnEditor.title}
          current={columnsFor(columnEditor.group, data.columns)}
          backLabel={`Back to ${tab.toLowerCase()}`}
          editableTitle={tab === "Order options"}
          onSave={(next, title) => saveColumns(columnEditor.group, next, title)}
          onClose={() => setColumnEditor((current) => current === columnEditor ? undefined : current)}
        />}</> : tab === "Products" ? <>
          {!product && <section className={inventoryCard}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input aria-label="Search products" className={`${inputClass} max-w-xs`} placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} />
              <div className="flex flex-wrap gap-2">
                {canEdit && <ManageColumnsButton onClick={() => openColumnEditor("products", "Product")} />}
                {canCreate && <button type="button" className={primaryClass} onClick={() => setProduct(newProduct())}>Add product</button>}
              </div>
            </div>
            <div className="overflow-x-auto"><table className={pricingTableClass} aria-label="Products">
              <thead><tr>
                {productColumns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
                <th scope="col" className="w-1 text-center">Actions</th>
              </tr></thead>
              <tbody>{productList.map((item) => <tr key={item.id}>
                {productColumns.map((column) => <td key={column.key}>
                  {displayColumn(column, columnValue(item, column.key))}
                </td>)}
                <td><div className="flex justify-center gap-1">
                  <button type="button" className={buttonClass} disabled={busy}
                    aria-label={`${canEdit ? "Edit" : "View"} ${item.name}`} onClick={() => setProduct(item)}>
                    {canEdit ? <Pencil size={15} /> : <Eye size={15} />}
                  </button>
                  {canDelete && <button type="button" className={buttonClass} disabled={busy} aria-label={`Remove ${item.name}`} onClick={() => setConfirm({ label: item.name, run: async () => {
                    await deleteProduct(workspace, item.id);
                    setData((current) => current && { ...current, products: current.products.filter((row) => row.id !== item.id) });
                  } })}><Trash2 size={15} /></button>}
                </div></td>
              </tr>)}
              {!productList.length && <tr><td colSpan={productColumns.length + 1} className="text-center text-gray-500">No products match.</td></tr>}</tbody>
            </table></div>
          </section>}
          {product && <form className={inventoryCard} onSubmit={(event) => {
            event.preventDefault();
            void save(async () => {
              const saved = await saveProduct(workspace, product);
              setData({ ...data, products: [...data.products.filter((item) => item.id !== saved.id), saved] });
              setProduct(null);
            }, "Product saved.");
          }}>
            <div className="flex justify-between gap-3"><div><h2 className="font-semibold">{product.name || "New product"}</h2><p className="text-sm text-gray-500">Product catalog details</p></div>
              <button type="button" className={buttonClass} onClick={() => setProduct(null)}>Back to products</button></div>
            <fieldset disabled={!productEditable || busy} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {productColumns.map((column) => <ColumnInput key={column.key} column={column} value={columnValue(product, column.key)}
                  onChange={(value) => updateProduct(column.key.startsWith("custom_")
                    ? { extra: { ...product.extra, [column.key]: value } }
                    : { [column.key]: value })} />)}
              </div>
              {productEditable && <button className={primaryClass} disabled={!product.name.trim()}>Save product</button>}
            </fieldset>
          </form>}
        </> : tab === "Order options" ? <OrderOptions rate={rate} setRate={setRate} columns={data.columns}
          titles={data.order_option_titles} onManageColumns={openColumnEditor} canEdit={canEdit} onSave={saveOption} />
          : tab === "Progress" ? <ProgressWorkflowEditor key={workspace}
            workflow={progressDraft ?? data.progress} templates={data.progress_templates} canEdit={canEdit} busy={busy}
            dirty={Boolean(progressDraft)} onChange={setProgressDraft} onDiscard={() => setProgressDraft(undefined)}
            onSave={() => {
              if (!progressDraft) return;
              void save(async () => {
                const progress = await saveInventoryProgress(workspace, progressDraft);
                setData((current) => current?.progress === data.progress ? { ...current, progress } : current);
                setProgressDraft((current) => current === progressDraft ? undefined : current);
              }, "Progress workflow saved.");
            }} />
          : <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (!canEdit) return;
          void save(async () => {
            const result = await saveInventorySettings(workspace, { company });
            setCompany({ ...DEFAULT_SETTINGS, ...result.company });
          }, "Company details saved.");
        }}>
          <fieldset disabled={!canEdit || busy} className="min-w-0 space-y-4">
            <CompanySettings company={company} setCompany={setCompany} columns={data.columns} onManageColumns={openColumnEditor} canEdit={canEdit} />
            {canEdit && <button type="submit" className={primaryClass}>Save company details</button>}
          </fieldset>
        </form>}
      </>}
      {data && section === "templates" && <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white px-5 py-4 dark:border-gray-800 dark:bg-gray-dark">
          <div><h2 className="text-lg font-semibold">Document and email templates</h2><p className="mt-1 text-sm text-gray-500">Create, edit, and preview the templates used across this workspace.</p></div>
          {canCreate && <button type="button" className={primaryClass} onClick={() => beginTemplate({ ...newTemplate(), kind: templateKind })}><FilePlus2 size={16}/>New template</button>}
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className={inventoryCard}>
          <TemplateTypeSelect value={templateKind} onChange={(kind) => { setTemplateKind(kind); setTemplate(null); setPreview(false); }} />
          <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 dark:border-gray-700">
            <Search size={16} className="shrink-0 text-gray-400"/><input aria-label="Search templates" placeholder="Search templates" className="w-full min-w-0 bg-transparent py-2 text-sm outline-none" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <div className="max-h-72 space-y-4 overflow-y-auto pr-1 lg:max-h-[70vh]">
            {!templateList.length && <p className="text-sm text-gray-500">No matching templates.</p>}
            {STAGES.map((stage) => {
              const items = templateList.filter((item) => item.stage === stage);
              return items.length > 0 && <div key={stage}>
                <h2 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{stage}</h2>
                {items.map((item) => <button type="button" key={item.code} onClick={() => { setTemplate(item); setPreview(false); }}
                  aria-pressed={template?.code === item.code} className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-brand-50 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 dark:hover:bg-white/5 dark:aria-pressed:bg-brand-500/15 dark:aria-pressed:text-brand-300"><FileCode2 size={16} className="mt-0.5 shrink-0"/><span className="min-w-0"><span className="block break-words font-medium">{item.name}</span><span className="text-xs text-gray-500">{item.reference_code ?? item.code}</span></span></button>)}
              </div>;
            })}
          </div>
        </aside>
        {!template ? <p className={inventoryCard}>Select a document or email template.</p> : <section className={inventoryCard}>
          <header className="flex flex-wrap items-start justify-between gap-2">
            <div><h2 className="text-lg font-semibold">{template.name || "New template"}</h2>
              <p className="mt-1 text-xs text-gray-500">{template.stage} · {template.kind === "doc" ? "Document" : "Email"} · {template.reference_code ?? template.code}{template.version > 0 ? ` · Version ${template.version}` : ""}</p></div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={buttonClass} onClick={() => setPreview(!preview)}>{preview ? "Editor" : "Preview"}</button>
              {canCreate && template.version > 0 && <button type="button" className={buttonClass} onClick={() => beginTemplate({
                ...template, code: "", reference_code: undefined, name: `${template.name} copy`, version: 0, builtin: false, history: undefined,
              })}>Duplicate</button>}
              {canDelete && template.version > 0 && <button type="button" className={`${buttonClass} text-error-600 hover:border-error-200 hover:bg-error-50 dark:text-error-400`}
                onClick={() => setConfirm({ label: template.name, run: async () => {
                  await deleteTemplate(workspace, template.code);
                  setData({ ...data, templates: data.templates.filter((item) => item.code !== template.code) });
                  setTemplate(null);
                } })}><Trash2 size={16}/>Delete</button>}
            </div>
          </header>
          {preview || !templateEditable ? <>
            {previewPricing && <p className="text-sm text-gray-500">
              {data.rate && data.rate.enabled !== false
                ? "Sample preview with one Simple product, one SKU and one extra format. Record documents use the saved workspace rates and selected products."
                : "Enable the rate card in Products → Order options to preview pricing."}
            </p>}
            <DocumentPreview html={pricingPreview()} title="Template preview" />
          </> : <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <TextField label="Name" value={template.name} onChange={(name) => updateTemplate({ name })} />
              <Field label="Code"><input className={`${inputClass} bg-gray-50 font-mono dark:bg-gray-800`} value={template.reference_code ?? template.code} readOnly /></Field>
              <Field label="Stage"><select className={inputClass} value={template.stage} onChange={(event) => updateTemplate({ stage: event.target.value })}>
              {STAGES.map((stage) => <option key={stage}>{stage}</option>)}
              </select></Field>
              <Field label="Type"><select className={inputClass} value={template.kind} onChange={(event) => updateTemplate({ kind: event.target.value as Template["kind"] })}>
                <option value="doc">Document</option><option value="email">Email</option>
              </select></Field>
            </div>
            <Flag label="Show Products and pricing on this template" checked={showPricingEditor(template)}
              onChange={(show_pricing) => updateTemplate({ show_pricing })} />
            {template.kind === "email" ? <TextField label="Email subject" value={template.subject} onChange={(subject) => updateTemplate({ subject })} /> :
              <div className="flex flex-wrap gap-4">
                <Flag label="Revision tracking" checked={template.versioned} onChange={(versioned) => updateTemplate({ versioned })} />
                <Flag label="Financial-year references" checked={template.fy} onChange={(fy) => updateTemplate({ fy })} />
                <Flag label="Internal document" checked={template.internal} onChange={(internal) => updateTemplate({ internal })} />
              </div>}
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={buttonClass} onClick={() => setSource(!source)}>{source ? "Visual editor" : "HTML source"}</button>
              <label className={`${buttonClass} cursor-pointer`}><Upload size={16}/>Upload HTML file
                <input className="sr-only" type="file" accept=".html,.htm,text/html" onChange={(event) => {
                  const file = event.target.files?.[0];
                  importHtml(file, (body) => { updateTemplate({ body }); setMessage(`${file?.name ?? "HTML file"} loaded. Save a new version to keep it.`); }, setError);
                  event.target.value = "";
                }} />
              </label>
            </div>
            <section className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
              <h3 className="text-sm font-medium">Insert pricing</h3>
              <p className="text-xs text-gray-500">Add a table at the end of the template. Use merge fields below for individual prices and totals.</p>
              <div className="flex flex-wrap gap-2">
                {["QUOTE_TABLE", "SCHEDULE_TABLE", "PRICING_PLANS", "RATE_CARD", "PAYMENT_TABLE", "OPTIONAL_TABLE"].map((key) =>
                  <button key={key} type="button" className={buttonClass} disabled={template.body.includes(`{{${key}}}`)}
                    onClick={() => updateTemplate({ body: `${template.body}<p>{{${key}}}</p>` })}>
                    <Plus size={14} />{PRICING_FIELDS[key]}
                  </button>)}
              </div>
            </section>
            <details className="rounded-lg border border-gray-200 p-3 dark:border-gray-800">
              <summary className="cursor-pointer text-sm font-medium">Search and insert merge fields</summary>
              <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
                <input aria-label="Search merge fields" placeholder="Search fields" className={inputClass} value={fieldSearch} onChange={(event) => setFieldSearch(event.target.value)} />
                <Field label="Merge field"><select className={inputClass} value={selectedMergeField} onChange={(event) => setSelectedMergeField(event.target.value)}>
                  <option value="">Choose a merge field</option>{mergeOptions.filter((item) => `${item.label} ${item.token}`.toLowerCase().includes(fieldSearch.toLowerCase())).map((item) =>
                    <option key={item.token} value={item.token}>{item.label} · {item.token}</option>)}
                </select></Field>
                <button type="button" className={buttonClass} disabled={!selectedMergeField} onClick={() => { updateTemplate({ body: `${template.body}<p>${selectedMergeField}</p>` }); setSelectedMergeField(""); }}>Insert field</button>
              </div>
            </details>
            <details className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
              <summary className="cursor-pointer text-sm font-medium">Merge fields and defaults</summary>
              {TOKEN_HELP.map(([group, tokens]) => <p key={group} className="break-words text-xs text-gray-500"><b>{group}</b> {tokens}</p>)}
              <div className="grid gap-3 sm:grid-cols-2">
              {templateFields.map((key) =>
                    <TextField key={key} label={key} value={template.defaults[key] ?? ""} onChange={(value) => updateTemplate({
                      defaults: { ...template.defaults, [key]: value },
                    })} />)}
              </div>
            </details>
            {source ? <Field label="Template HTML"><textarea className={`${inputClass} min-h-72 font-mono`} value={template.body}
              onChange={(event) => updateTemplate({ body: event.target.value })} /></Field> :
              <SummernoteEditor key={template.code || "new"} value={safeDocument(template.body)} onChange={(body) => updateTemplate({ body })} />}
          </>}
          {templateEditable && !preview && <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy || !template.name.trim() || !/^[A-Z0-9][A-Z0-9_-]{0,23}$/.test(template.code)} className={primaryClass}
              onClick={() => void save(async () => {
                const response = await saveTemplate(workspace, template);
                const saved = { ...response, reference_code: response.reference_code ?? template.reference_code };
                setData({ ...data, templates: [...data.templates.filter((item) => item.code !== saved.code), saved] });
                setTemplateKind(saved.kind);
                setTemplate(saved);
              }, "Template version saved.")}>Save {template.version ? "new version" : "template"}</button>
            {!!template.history?.length && <Field label="Load an earlier version">
              <select className={inputClass} value="" onChange={(event) => {
                const earlier = template.history?.find((item) => item.version === Number(event.target.value));
                if (earlier) setTemplate({ ...earlier, reference_code: template.reference_code, version: template.version, history: template.history });
              }}><option value="">Choose version</option>{template.history.map((item) => <option key={item.version} value={item.version}>Version {item.version}</option>)}</select>
            </Field>}
          </div>}
        </section>}
        </div>
      </div>}
    </div>
  </>;
}
