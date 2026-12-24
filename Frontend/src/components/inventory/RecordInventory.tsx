import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { useEffect, useMemo, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useBlocker } from "react-router";
import {
  createInventoryFolder, deleteInventoryFile, discardInventoryDraft, downloadInventoryFile, findTemplateVersion, getDocument, getInventory, getInventoryMail, getInventoryRecord, issueDocument, moveInventoryFile, renameInventoryFile, saveInventoryProfile, setInventoryFileFavourite, subscribeToInventoryUpdates, uploadInventoryFile,
  withProfileDefaults, type Company, type InventoryRecord, type IssuedDocument, type Mail, type Profile, type Template,
} from "@/api/inventory";
import { showPricingEditor, DEFAULT_SETTINGS, CLIENT_FIELD_MAP, SETTINGS_FIELD_MAP, PARAM_DEFS, STAGES, calc, documentFieldKeys, pageHTML, renderDoc } from "./documentEngine";
import { DocumentPreview, downloadWord, printDocument, safeDocument } from "./DocumentPreview";
import { Field, InventoryMessage, TextField, TemplateTypeSelect, buttonClass, inputClass, inventoryCard, primaryClass, tableClass } from "./InventoryFields";
import { enabledPricingRate, makeClient, RecordPricing } from "./RecordPricing";
import RecordProgress from "./RecordProgress";
import InventoryComposer, { draftFromMail, type MailDraft } from "./InventoryComposer";
import InventoryDialog from "./InventoryDialog";
import RecordRegister from "./RecordRegister";
import { inventoryLabels } from "./InventoryColumns";

export type RecordInventoryTab = "Documents" | "Register" | "Pricing" | "Progress" | "Mail";
export type RecordInventoryProps = {
  workspace: string; record: string; stage: string; customerNumber?: string; canUpdate: boolean; canIssue: boolean;
  onOpenMail?: (flow: InventoryMailFlow) => void;
  onMailsChange?: (record: string, mails: Mail[], documents: IssuedDocument[]) => void;
};
export type InventoryMailFlow = {
  templateCode?: string;
  documentCodes: string[];
  issuedDocument?: IssuedDocument;
  templateVersion?: { code: string; version: number };
  target: { id: string; name: string; email: string; module: string; fields: Record<string, unknown> };
};
const errorText = (error: unknown) => error instanceof Error ? error.message : "Unable to complete the inventory action.";
const labelFor = (key: string) => key.toLowerCase().replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
export default function RecordInventory({ workspace, record, stage, customerNumber, canUpdate, canIssue, onOpenMail, onMailsChange, tab, setTab }: RecordInventoryProps & {
  tab: RecordInventoryTab; setTab: (tab: RecordInventoryTab) => void;
}) {
  const [config, setConfig] = useState<Awaited<ReturnType<typeof getInventory>>>();
  const [entry, setEntry] = useState<InventoryRecord>();
  const [profile, setProfile] = useState<Profile>();
  const [draft, setDraft] = useState<Profile>();
  const [editingDraft, setEditingDraft] = useState(false);
  const [savedProfile, setSavedProfile] = useState<Profile>();
  const [templateKind, setTemplateKind] = useState<Template["kind"]>("doc");
  const [code, setCode] = useState("");
  const [versionSelection, setVersionSelection] = useState<{ code: string; value: string }>();
  const [issuedPreview, setIssuedPreview] = useState<{ id: string; html?: string; error?: string }>();
  const [fieldsExpanded, setFieldsExpanded] = useState(true);
  const [pendingFieldAction, setPendingFieldAction] = useState<{ run: () => void; prompt: string; label: string }>();
  const [composer, setComposer] = useState<MailDraft>();
  const [mailFilter, setMailFilter] = useState("All");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [leaveError, setLeaveError] = useState("");
  useAutoDismissMessage(message, setMessage);
  const dirty = profile !== savedProfile;
  const guardProgress = tab === "Progress" && canUpdate && dirty;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => guardProgress && (
    currentLocation.pathname !== nextLocation.pathname ||
    new URLSearchParams(currentLocation.search).get("recordTab") !== new URLSearchParams(nextLocation.search).get("recordTab")
  ));
  useEffect(() => {
    if (!guardProgress) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [guardProgress]);
  const recordTemplates = config?.templates.filter((item) => !item.internal) ?? [];
  const availableTemplates = recordTemplates.filter((item) => item.kind === templateKind);
  const currentTemplate = availableTemplates.find((item) => item.code === code) ?? availableTemplates[0];
  const versionValue = versionSelection?.code === currentTemplate?.code ? versionSelection?.value : undefined;
  const selectedTemplate = currentTemplate && versionValue?.startsWith("template:")
    ? findTemplateVersion(currentTemplate, Number(versionValue.slice("template:".length))) : undefined;
  const template = selectedTemplate && !selectedTemplate.internal ? selectedTemplate : currentTemplate;
  const templateFields = useMemo(() => template ? documentFieldKeys(template) : [], [template]);
  const historicalTemplates = currentTemplate?.history?.filter((item) => item.kind === currentTemplate.kind && !item.internal).slice().reverse() ?? [];
  const issuedVersions = entry?.documents.filter((doc) => doc.code === currentTemplate?.code && doc.status !== "Void").slice().reverse() ?? [];
  const selectedVersion = issuedVersions.find((doc) => doc.id === versionValue);
  const selectedVersionId = selectedVersion?.id;
  useEffect(() => {
    if (!selectedVersionId) return;
    let active = true;
    setIssuedPreview({ id: selectedVersionId });
    void getDocument(workspace, record, selectedVersionId).then(({ html }) => {
      if (active) setIssuedPreview({ id: selectedVersionId, html });
    }).catch((reason: unknown) => {
      if (active) setIssuedPreview({ id: selectedVersionId, error: errorText(reason) });
    });
    return () => { active = false; };
  }, [workspace, record, selectedVersionId]);

  useEffect(() => {
    let current = true;
    Promise.all([getInventory(workspace), getInventoryRecord(workspace, record)]).then(([settings, details]) => {
      if (!current) return;
      setConfig(settings);
      setEntry(details);
      const rate = enabledPricingRate(settings.rate);
      const initial = withProfileDefaults(
        details.profile,
        rate.plans[0]?.name ?? "",
        rate.years[0]?.[0] ?? 1,
        settings.progress,
      );
      setProfile(initial);
      setSavedProfile(initial);
      setDraft(details.draft ?? undefined);
      setCode((value) => value || settings.templates.find((template) => template.kind === "doc" && !template.internal)?.code || settings.templates.find((template) => !template.internal)?.code || "");
    }).catch((reason: unknown) => { if (current) setError(errorText(reason)); });
    return () => { current = false; };
  }, [workspace, record]);

  useEffect(() => {
    let requestId = 0;
    const refresh = () => {
      const id = ++requestId;
      void getInventory(workspace).then((latest) => {
        if (id !== requestId) return;
        setConfig(latest);
        setCode((selected) => latest.templates.some((item) => item.code === selected && !item.internal)
          ? selected : latest.templates.find((item) => item.kind === "doc" && !item.internal)?.code ?? latest.templates.find((item) => !item.internal)?.code ?? "");
      }).catch(() => {});
    };
    const unsubscribe = subscribeToInventoryUpdates(workspace, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      requestId++;
      unsubscribe();
      window.removeEventListener("focus", refresh);
    };
  }, [workspace]);

  useEffect(() => {
    if (entry) onMailsChange?.(record, entry.mails, entry.documents);
  }, [record, entry?.mails, entry?.documents, onMailsChange]);

  useEffect(() => {
    if ((!onMailsChange && tab !== "Mail") || !entry?.mails.some((mail) => ["Queued", "Sending", "Scheduled"].includes(mail.status) || ["Pending", "Sending"].includes(mail.summary_status))) return;
    let current = true;
    const timer = window.setInterval(() => {
      void getInventoryRecord(workspace, record).then((latest) => {
        if (current) setEntry((existing) => existing && { ...existing, mails: latest.mails, documents: latest.documents });
      }).catch(() => {});
    }, 6000);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, [workspace, record, tab, entry?.mails, onMailsChange]);

  const perform = async (action: () => Promise<void>, success = "") => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try { await action(); setMessage(success); }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  };
  useAutoDismissMessage(entry && config && profile ? error : "", setError, 6000);

  if (!entry || !config || !profile) return <div className={inventoryCard}>
    <InventoryMessage error={error} />{!error && <p role="status">Loading record inventory…</p>}
  </div>;

  const rate = enabledPricingRate(config.rate);
  const pricingEnabled = Boolean(config.rate) && rate.enabled !== false;
  const label = inventoryLabels(config.columns, config.order_option_titles);
  const documentLabel = (key: string) => {
    const companyKey = SETTINGS_FIELD_MAP[key] ?? (key.startsWith("company.details.")
      ? key.slice("company.details.".length).replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()) : "");
    const fallback = labelFor(key.replaceAll(".", " "));
    return companyKey ? label("company", companyKey, fallback) : fallback;
  };
  const company: Company = { ...DEFAULT_SETTINGS, email: config.workspace_from ?? "", ...config.company };
  for (const [key, setting] of Object.entries(SETTINGS_FIELD_MAP)) {
    const editedValue = profile.fields[key];
    if (editedValue !== undefined) company[setting] = editedValue;
  }
  const client = makeClient(profile, entry.defaults, entry.documents, customerNumber || record);
  if (!rate.plans.some((plan) => plan.name === client.opt.plan)) client.opt = { ...client.opt, autoPlan: true, plan: rate.plans[0]?.name ?? "" };
  if (!rate.years.some(([years]) => years === client.opt.years)) client.opt = { ...client.opt, years: rate.years[0]?.[0] ?? 1 };
  const getRender = (item: Template, pending = false) => {
    const values = { ...client };
    const settings = { ...company };
    const params = { ...item.defaults, ...profile.params };
    Object.entries(item.defaults).forEach(([key, value]) => {
      const field = CLIENT_FIELD_MAP[key];
      const setting = SETTINGS_FIELD_MAP[key];
      if (field && !values[field] && !Object.hasOwn(profile.fields, field)) values[field] = value;
      if (setting && !settings[setting]) settings[setting] = value;
      if ((field || setting) && !Object.hasOwn(profile.params, key)) delete params[key];
    });
    for (const [key, setting] of Object.entries(SETTINGS_FIELD_MAP)) {
      if (profile.fields[key] !== undefined) settings[setting] = profile.fields[key];
    }
    return renderDoc({ ...values, params, goLiveStep: config.progress.go_live_step }, item,
      { draft: !pending, pending }, rate, settings, { strip: pending && !item.internal, label });
  };
  const render = template ? getRender(template) : undefined;
  const documentFields = template ? Array.from(new Set([
    ...templateFields,
    ...(template.params.includes("MILESTONE") && profile.params.MILESTONE === "CUSTOM" ? ["INV_CUSTOM_AMOUNT", "INV_CUSTOM_DESC"] : []),
  ])) : [];
  const valueForDocumentField = (key: string, sourceProfile: Profile = profile) => {
    const sourceClient = makeClient(sourceProfile, entry.defaults, entry.documents, customerNumber || record);
    const setting = SETTINGS_FIELD_MAP[key];
    const field = CLIENT_FIELD_MAP[key];
    const companyKey = key.match(/^company\.details\.(.+)$/)?.[1]?.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
    const moduleField = key.match(/^(?:contacts|leads|customers)\.([a-z_]+)$/)?.[1];
    const moduleClientKeys: Record<string, string> = { name: "contactName", email: "contactEmail", phone: "contactPhone", company: "legalName", address: "addr1", first_name: "firstName", last_name: "lastName", lead_source: "source", lead_status: "leadStatus", customer_id: "custNo", owner: "owner" };
    const configuredCompany: Company = { ...DEFAULT_SETTINGS, email: config.workspace_from ?? "", ...config.company };
    for (const [mappedKey, settingKey] of Object.entries(SETTINGS_FIELD_MAP)) {
      if (sourceProfile.fields[mappedKey] !== undefined) configuredCompany[settingKey] = sourceProfile.fields[mappedKey];
    }
    const plain = field ? sourceProfile.fields[field] ?? (sourceClient[field] || template?.defaults[key]) :
      setting ? sourceProfile.fields[key] ?? (configuredCompany[setting] || template?.defaults[key]) :
      companyKey ? sourceProfile.params[key] ?? template?.defaults[key] ?? configuredCompany[companyKey] :
      moduleField ? sourceProfile.params[key] ?? template?.defaults[key] ?? sourceClient[moduleClientKeys[moduleField] ?? moduleField] :
      sourceProfile.params[key] ?? template?.defaults[key];
    if (plain != null) return String(plain);
    const rendered = render?.values[key];
    return rendered == null ? "" : new DOMParser().parseFromString(String(rendered), "text/html").body.textContent ?? "";
  };
  const editableBlankCount = documentFields.filter((key) => !valueForDocumentField(key).trim()).length;
  const saveDetails = async () => {
    if (!dirty) return;
    const saved = await saveInventoryProfile(workspace, record, profile, editingDraft ? "finish" : "save");
    if (editingDraft) {
      setDraft(undefined);
      setEditingDraft(false);
    }
    setProfile(saved);
    setSavedProfile(saved);
  };
  const changedPrefilledFields = documentFields.filter((key) => {
    const original = valueForDocumentField(key, savedProfile ?? profile).trim();
    return original !== "" && original !== valueForDocumentField(key).trim();
  });
  const confirmFieldAction = (run: () => void, prompt: string, label: string) => {
    if (changedPrefilledFields.length) setPendingFieldAction({ run, prompt, label });
    else run();
  };
  const saveDocumentFields = () => confirmFieldAction(
    () => void perform(saveDetails, "Document fields saved."),
    "Save these overrides for this record?", "Confirm and save",
  );
  const openMail = (documentCodes: string[], templateCode?: string, issuedDocument?: IssuedDocument, chosenTemplate?: Template) => {
    const targetName = String(client.contactName || client.firstName || "Contact");
    const module = stage === "lead" ? "leads" : stage === "customer" ? "customers" : "contacts";
    onOpenMail?.({ documentCodes, templateCode, issuedDocument,
      templateVersion: chosenTemplate ? { code: chosenTemplate.code, version: chosenTemplate.version } : undefined, target: {
      id: record, name: targetName, email: String(client.contactEmail ?? ""), module,
      fields: { name: targetName, email: String(client.contactEmail ?? ""), firstName: client.firstName, lastName: client.lastName, company: client.legalName, phone: client.contactPhone },
    } });
  };
  const openIssueFlow = (documentCodes: string[], templateCode?: string, chosenTemplate?: Template) => confirmFieldAction(
    () => void perform(async () => { await saveDetails(); openMail(documentCodes, templateCode, undefined, chosenTemplate); }),
    "Save these overrides and continue to the send mail page?", "Save and continue",
  );
  const issueForRecord = (item: Template, newReference: boolean) => confirmFieldAction(
    () => void perform(async () => {
      const snapshot = getRender(item, true);
      if (snapshot.missing.length) throw new Error(`Complete the document fields before issuing: ${snapshot.missing.join(", ")}.`);
      await saveDetails();
      const { invoice } = snapshot;
      const issued = await issueDocument(workspace, record, crypto.randomUUID(), item, pageHTML(snapshot.html, company, label),
        invoice ? { milestone: invoice.milestone, totalText: invoice.fmt(invoice.total) } : {}, newReference);
      setVersionSelection({ code: item.code, value: issued.id });
      const latest = await getInventoryRecord(workspace, record);
      setEntry(latest);
      if (latest.profile) {
        const updated = { ...profile, ...latest.profile };
        setProfile(updated);
        setSavedProfile(updated);
      }
      if (!item.internal && issued.can_attach) openMail([], undefined, issued);
    }, newReference ? "Document issued with a new reference." : "Document issued."),
    "Save these overrides and issue this document?", "Save and issue",
  );
  const openTemplate = (next: string) => {
    const item = recordTemplates.find((entry) => entry.code === next);
    if (!item) return;
    setTemplateKind(item.kind);
    setCode(next);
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
    }
    setComposer({
      id: crypto.randomUUID(), templateCode: item?.kind === "email" ? item.code : undefined, sender: "workspace", from: "", to: String(client.contactEmail ?? ""), cc: "",
      subject, html: body, attachments: [...selected], scheduledAt: "",
    });
    setTab("Mail");
  };
  const updateToken = (key: string, value: string) => {
    const field = CLIENT_FIELD_MAP[key];
    const setting = SETTINGS_FIELD_MAP[key];
    setProfile((current) => {
      if (!current) return current;
      return field ? { ...current, fields: { ...current.fields, [field]: value } } : setting ?
      { ...current, fields: { ...current.fields, [key]: value } } :
      { ...current, params: { ...current.params, [key]: value } };
    });
  };
  const pricingPanel = <RecordPricing profile={{ ...profile, options: pricingEnabled ? client.opt : profile.options }} setProfile={setProfile}
      defaults={entry.defaults} rate={rate} company={company} products={config.products} columns={config.columns}
      titles={config.order_option_titles} readOnly={!canUpdate || busy} pricingEnabled={pricingEnabled} />;
  const showDocumentPricing = template && showPricingEditor(template);
  const saveDraft = async () => {
    const saved = await saveInventoryProfile(workspace, record, profile, "draft");
    setDraft(saved);
    setEditingDraft(false);
    setProfile(savedProfile);
  };
  const detailActions = canUpdate && <div className="flex flex-wrap items-center justify-end gap-2">
    {draft && !editingDraft && <div className="mr-auto flex flex-wrap items-center gap-2 text-xs text-gray-500">
      <span>{draft.version === savedProfile?.version ? "Private draft saved" : "The record changed since this draft was saved."}</span>
      <button type="button" className={buttonClass} disabled={busy || dirty} onClick={() => {
        // Resume record fields and pricing without rolling back newer progress or version information.
        setProfile({ ...profile, products: draft.products, options: draft.options, params: draft.params, fields: draft.fields });
        setEditingDraft(true);
      }}>Resume draft</button>
      <button type="button" className={buttonClass} disabled={busy} onClick={() => void perform(async () => {
        await discardInventoryDraft(workspace, record);
        setDraft(undefined);
      }, "Draft discarded.")}>Discard draft</button>
    </div>}
    {editingDraft && <span className="mr-auto text-xs text-gray-500">Editing your draft · Save details to apply it to this record.</span>}
    {dirty && !editingDraft && <span className="text-xs text-gray-500">Unsaved changes</span>}
    <button type="button" className={buttonClass} disabled={busy || !dirty || (!!draft && !editingDraft)}
      title="Keep a private copy and return to the saved record"
      onClick={() => void perform(saveDraft, "Private draft saved. Showing saved record details.")}>Save draft</button>
    <button type="button" className={primaryClass} disabled={busy || !dirty}
      onClick={tab === "Documents" ? saveDocumentFields : () => void perform(saveDetails, "Record details saved.")}>Save details</button>
  </div>;
  const visibleIssuedPreview = issuedPreview?.id === selectedVersion?.id ? issuedPreview : undefined;
  return <div className="space-y-4 text-gray-800 dark:text-gray-200" aria-busy={busy}>
    {tab !== "Progress" && <InventoryMessage error={error} message={message} />}
    {tab === "Pricing" && detailActions}
    {tab === "Pricing" && pricingPanel}
    {tab === "Progress" && <RecordProgress workflow={config.progress} profile={profile} setProfile={setProfile} readOnly={!canUpdate || busy}
      openDocument={openTemplate} documentCodes={recordTemplates.map((item) => item.code)} batchTotal={calc(client, rate, company).batches}
      save={canUpdate ? { dirty, busy, run: () => void perform(saveDetails, "Progress saved.") } : undefined} message={message} error={error} />}
    {blocker.state === "blocked" && <InventoryDialog title="Unsaved progress" onClose={() => {
      if (busy) return;
      setLeaveError("");
      blocker.reset();
    }}>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="shrink-0 rounded-lg bg-warning-50 p-2 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300">
            <TriangleAlert aria-hidden="true" size={20} />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900 dark:text-white">Unsaved progress</h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">Save your changes before leaving this page, or discard them to continue.</p>
          </div>
        </div>
        <InventoryMessage error={leaveError} />
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={buttonClass} disabled={busy} onClick={() => {
            setLeaveError("");
            blocker.reset();
          }}>Keep editing</button>
          <button type="button" className={`${buttonClass} text-error-700 dark:text-error-300`} disabled={busy} onClick={() => {
            setLeaveError("");
            setProfile(savedProfile);
            setEditingDraft(false);
            blocker.proceed();
          }}>Discard</button>
          <button type="button" className={primaryClass} disabled={busy} onClick={() => void perform(async () => {
            setLeaveError("");
            try {
              await saveDetails();
              blocker.proceed();
            } catch (reason) {
              setLeaveError(errorText(reason));
            }
          })}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </InventoryDialog>}
    {tab === "Documents" && <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className={`${inventoryCard} max-h-[75vh] overflow-y-auto`}>
        <TemplateTypeSelect value={templateKind} onChange={setTemplateKind} />
        {!availableTemplates.length && <p className="text-sm text-gray-500">No templates of this type.</p>}
        {STAGES.map((stage) => {
          const templates = availableTemplates.filter((item) => item.stage === stage);
          return templates.length > 0 && <div key={stage}>
            <h2 className="mb-1 text-xs font-semibold uppercase text-gray-500">{stage}</h2>
            {templates.map((item) => <button type="button" key={item.code} aria-pressed={template?.code === item.code}
              className="block w-full rounded-lg p-2 text-left text-sm hover:bg-brand-50 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 dark:hover:bg-white/5 dark:aria-pressed:bg-brand-500/15 dark:aria-pressed:text-brand-300"
              onClick={() => openTemplate(item.code)}>{item.name}</button>)}
          </div>;
        })}
      </aside>
      {template && render && <section className={`${inventoryCard} min-w-0`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold">{template.name}</h2><p className="text-xs text-gray-500">{template.reference_code ?? template.code} · Version {template.version}</p></div>
          {template.kind === "doc" ? <div className="flex flex-wrap gap-2">
            {canIssue && (selectedVersion
              ? !template.internal && selectedVersion.can_attach && <button type="button" className={primaryClass} disabled={busy}
                onClick={() => openMail([], undefined, selectedVersion)}>Send selected version</button>
              : <button type="button" className={primaryClass} disabled={busy} onClick={() => {
                if (template.internal || versionValue === "new-reference" || template.version !== currentTemplate?.version) {
                  issueForRecord(template, versionValue === "new-reference");
                } else openIssueFlow([template.code]);
              }}>Issue document</button>)}
            {!selectedVersion && <>
              <button type="button" className={buttonClass} onClick={() => downloadWord(pageHTML(render.html, company, label), `${template.code}-draft`)}>Word draft</button>
              <button type="button" className={buttonClass} onClick={() => {
                try { printDocument(pageHTML(render.html, company, label)); } catch (reason) { setError(errorText(reason)); }
              }}>Print draft</button>
            </>}
          </div> : canIssue && <button type="button" className={primaryClass} disabled={busy}
            onClick={() => openIssueFlow([], template.code, template)}>Compose email</button>}
        </div>
        {currentTemplate && <div className="max-w-md"><Field label={template.kind === "doc" ? "Document version" : "Template version"}>
          <select className={inputClass}
            value={selectedVersion?.id ?? (versionValue === "new-reference" ? "new-reference" : `template:${template.version}`)}
            onChange={(event) => setVersionSelection({ code: currentTemplate.code, value: event.target.value })}>
            <optgroup label="Template versions">
              <option value={`template:${currentTemplate.version}`}>Version {currentTemplate.version} · Current</option>
              {historicalTemplates.map((item) => <option key={item.version} value={`template:${item.version}`}>Version {item.version}</option>)}
              {template.kind === "doc" && canIssue && currentTemplate.versioned && issuedVersions.length > 0 &&
                <option value="new-reference">Version {currentTemplate.version} · New reference</option>}
            </optgroup>
            {issuedVersions.length > 0 && <optgroup label="Issued revisions">
              {issuedVersions.map((doc) => <option key={doc.id} value={doc.id}>
                {doc.reference}{doc.versioned ? ` · Rev ${doc.revision}` : ""} · {doc.status}
              </option>)}
            </optgroup>}
          </select>
        </Field></div>}
        {selectedVersion ? <>
          <InventoryMessage error={visibleIssuedPreview?.error ?? ""} />
          {visibleIssuedPreview?.html !== undefined ? <DocumentPreview html={visibleIssuedPreview.html} title={`${template.name} issued preview`} />
            : !visibleIssuedPreview?.error && <p role="status" className="text-sm text-gray-500">Loading document version…</p>}
        </> : <>
        {detailActions}
        {showDocumentPricing && <details className="min-w-0 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
          <summary className="cursor-pointer text-sm font-medium">
            Products and pricing · {profile.products.length} {profile.products.length === 1 ? "product" : "products"}
            {pricingEnabled && ` · ${render.values.NO_SKUS} ${label("products", "skus", render.values.NO_SKUS === 1 ? "SKU" : "SKUs")} · ${render.values.TOTAL}`}
          </summary>
          <div className="mt-3 space-y-3">
            <p className="text-sm text-gray-500">Changes update the quotation and product schedule for this record.</p>
            {pricingPanel}
          </div>
        </details>}
        <fieldset disabled={!canUpdate || busy} className="space-y-3">
          {template.params.map((param) => PARAM_DEFS[param] && <Field key={param} label={PARAM_DEFS[param].label}>
            <select className={inputClass} value={profile.params[param] || PARAM_DEFS[param].options[0][0]}
              onChange={(event) => updateToken(param, event.target.value)}>
              {PARAM_DEFS[param].options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>)}
          <details open={fieldsExpanded} onToggle={(event) => setFieldsExpanded(event.currentTarget.open)} className="relative rounded-lg border border-gray-200 p-3 dark:border-gray-800">
            <summary className="cursor-pointer text-sm font-medium">Document fields{editableBlankCount ? ` · ${editableBlankCount} blank` : ""}</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {documentFields.map((key) => {
                return <TextField label={documentLabel(key)} key={key}
                  value={valueForDocumentField(key)}
                  onChange={(value) => updateToken(key, value)} />;
              })}
            </div>
          </details>
        </fieldset>
        <DocumentPreview html={pageHTML(render.html, company, label)} title={`${template.name} preview`} />
        </>}
      </section>}
    </div>}
    {tab === "Register" && <RecordRegister
      key={`${workspace}/${record}`}
      workspace={workspace}
      record={record}
      files={entry.files}
      folders={entry.folders ?? []}
      busy={busy}
      canUpload={canIssue}
      canDelete={canUpdate}
      onCreateFolder={(name, parentId) => void perform(async () => {
        const folder = await createInventoryFolder(workspace, record, name, parentId);
        setEntry((current) => current && { ...current, folders: [...(current.folders ?? []), folder] });
      }, "Folder created.")}
      onMove={(file, folderId) => void perform(async () => {
        const moved = await moveInventoryFile(workspace, record, file.id, folderId);
        setEntry((current) => current && {
          ...current, files: current.files.map((item) => item.id === moved.id ? { ...item, folder_id: moved.folder_id } : item),
        });
      }, "File moved.")}
      onRename={(file, name) => void perform(async () => {
        const renamed = await renameInventoryFile(workspace, record, file.id, name);
        setEntry((current) => current && {
          ...current, files: current.files.map((item) => item.id === renamed.id ? { ...item, name: renamed.name } : item),
        });
      }, "File renamed.")}
      onFavourite={(file) => void perform(async () => {
        const favourite = await setInventoryFileFavourite(workspace, record, file.id, !file.favourite);
        setEntry((current) => current && {
          ...current, files: current.files.map((item) => item.id === file.id ? { ...item, favourite } : item),
        });
      })}
      onUpload={(file, folderId) => void perform(async () => {
        const saved = await uploadInventoryFile(workspace, record, file, folderId);
        setEntry((current) => current && { ...current, files: [saved, ...current.files] });
      }, "File uploaded.")}
      onDownload={(file) => void perform(() => downloadInventoryFile(workspace, record, file))}
      onDelete={(file) => void perform(async () => {
        await deleteInventoryFile(workspace, record, file.id);
        setEntry((current) => current && { ...current, files: current.files.filter((item) => item.id !== file.id) });
      }, "File deleted.")}
    />}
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
        workspaceFrom={config.workspace_from} userFrom={config.user_from} userSmtpFrom={config.user_smtp_from}
        userSmtpConfigured={config.user_smtp_configured} onClose={() => setComposer(undefined)} onSaved={(mail) => {
          setEntry({ ...entry, mails: [mail, ...entry.mails.filter((item) => item.id !== mail.id)] });
          setComposer(undefined);
          setMessage(mail.status === "Draft" ? "Draft saved." : mail.status === "Scheduled" ? "Email scheduled." : "Email queued for delivery.");
        }} />}
    </>}
    {pendingFieldAction && <InventoryDialog title="Confirm prefilled field changes" onClose={() => setPendingFieldAction(undefined)}>
      <h2 className="text-lg font-semibold">Confirm prefilled field changes</h2>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">You changed values that were filled from this record or workspace. {pendingFieldAction.prompt}</p>
      <ul className="mt-3 max-h-40 list-inside list-disc overflow-y-auto text-sm">
        {changedPrefilledFields.map((key) => <li key={key}>{documentLabel(key)}</li>)}
      </ul>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className={buttonClass} onClick={() => setPendingFieldAction(undefined)}>Cancel</button>
        <button type="button" className={primaryClass} disabled={busy} onClick={() => {
          setPendingFieldAction(undefined);
          pendingFieldAction.run();
        }}>{pendingFieldAction.label}</button>
      </div>
    </InventoryDialog>}
  </div>;
}
