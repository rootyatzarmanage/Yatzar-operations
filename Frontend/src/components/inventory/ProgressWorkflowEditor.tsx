import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from "lucide-react";
import type { ProgressItem, ProgressStage, ProgressTemplate, ProgressWorkflow } from "@/api/inventory";
import { Field, Flag, buttonClass, inputClass, inventoryCard, primaryClass } from "./InventoryFields";

function move<T>(items: T[], index: number, offset: number) {
  const next = [...items];
  [next[index], next[index + offset]] = [next[index + offset], next[index]];
  return next;
}

function RowActions({ label, index, count, onMove, onRemove }: {
  label: string; index: number; count: number; onMove: (offset: number) => void; onRemove: () => void;
}) {
  return <div className="flex shrink-0 gap-1.5">
    <button type="button" className={buttonClass} aria-label={`Move ${label} up`} title="Move up"
      disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp size={16} /></button>
    <button type="button" className={buttonClass} aria-label={`Move ${label} down`} title="Move down"
      disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown size={16} /></button>
    <button type="button" className={`${buttonClass} hover:text-error-600`} aria-label={`Remove ${label}`} title="Remove"
      onClick={onRemove}><Trash2 size={16} /></button>
  </div>;
}

function LabelInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <input className={inputClass} aria-label={label} placeholder={label} value={value} maxLength={100} title={value} required
    onChange={(event) => onChange(event.target.value)} />;
}

function TemplateSelect({ label, templates, value, onChange }: {
  label: string; templates: ProgressTemplate[]; value: string | null; onChange: (code: string | null) => void;
}) {
  return <Field label={label}>
    <select aria-label={label} className={inputClass} value={value ?? ""} onChange={(event) => onChange(event.target.value || null)}>
      <option value="">None</option>
      {value && !templates.some(({ code }) => code === value) && <option value={value}>{value} (unavailable)</option>}
      {templates.map(({ code, name, reference_code }) => <option key={code} value={code}>{name} · {reference_code ?? code}</option>)}
    </select>
  </Field>;
}

const labels = [
  ["note_label", "Note field label"],
  ["optional_label", "Optional checkbox label"],
  ["delivered_label", "Delivered batches label"],
  ["approved_label", "Approved batches label"],
  ["outcome_label", "Outcome field label"],
] as const;

export default function ProgressWorkflowEditor({ workflow, templates, canEdit, busy, dirty, onChange, onSave, onDiscard }: {
  workflow: ProgressWorkflow; templates: ProgressTemplate[]; canEdit: boolean; busy: boolean; dirty: boolean;
  onChange: (workflow: ProgressWorkflow) => void; onSave: () => void; onDiscard: () => void;
}) {
  const [expanded, setExpanded] = useState<string[]>(() => workflow.stages.slice(0, 1).map(({ id }) => id));
  const { stages, outcomes } = workflow;
  const count = stages.reduce((sum, stage) => sum + stage.steps.length, 0);
  const setStages = (next: ProgressStage[]) => {
    const keys = new Set(next.flatMap(({ steps }) => steps.map(({ id }) => id)));
    onChange({
      ...workflow, stages: next,
      batch_step: workflow.batch_step && keys.has(workflow.batch_step) ? workflow.batch_step : null,
      go_live_step: workflow.go_live_step && keys.has(workflow.go_live_step) ? workflow.go_live_step : null,
    });
  };
  const patchStage = (id: string, patch: Partial<ProgressStage>) =>
    setStages(stages.map((stage) => stage.id === id ? { ...stage, ...patch } : stage));
  const addStage = () => {
    const id = crypto.randomUUID();
    setExpanded([...expanded, id]);
    setStages([...stages, { id, label: "", steps: [] }]);
  };
  const addStep = (stage: ProgressStage) => patchStage(stage.id, {
    steps: [...stage.steps, {
      id: crypto.randomUUID(), label: "", template: null, completion_template: null,
      invoice_milestone: null, optional: false, initially_complete: false, show_note: true,
    }],
  });
  const moveStep = (source: string, destination: string, step: ProgressItem) => {
    if (source === destination) return;
    setExpanded((open) => open.includes(destination) ? open : [...open, destination]);
    setStages(stages.map((stage) => {
      if (stage.id === source) return { ...stage, steps: stage.steps.filter(({ id }) => id !== step.id) };
      if (stage.id === destination) return { ...stage, steps: [...stage.steps, step] };
      return stage;
    }));
  };
  const canSave = [
    ...stages.flatMap((stage) => [stage.label, ...stage.steps.map(({ label }) => label)]),
    ...outcomes.map(({ label }) => label), ...labels.map(([key]) => workflow[key]),
  ].every((label) => label.trim());
  const itemOptions = (label: string, value: string | null, onSelect: (value: string | null) => void) =>
    <select aria-label={label} className={inputClass} value={value ?? ""} onChange={(event) => onSelect(event.target.value || null)}>
      <option value="">None</option>
      {stages.filter(({ steps }) => steps.length > 0).map((stage) => <optgroup key={stage.id} label={stage.label || "Untitled stage"}>
        {stage.steps.map(({ id, label }) => <option key={id} value={id}>{label || "Untitled item"}</option>)}
      </optgroup>)}
    </select>;

  return <form className="space-y-4" onSubmit={(event) => {
    event.preventDefault();
    if (canEdit && !busy && dirty && canSave) onSave();
  }}>
    <section className={inventoryCard}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Customer progress workflow</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Changes apply to customer records in this workspace.</p>
        </div>
        {canEdit && <div className="flex flex-wrap gap-2">
          {dirty && <button type="button" className={buttonClass} disabled={busy} onClick={onDiscard}>Discard changes</button>}
          <button type="submit" className={primaryClass} disabled={busy || !dirty || !canSave}>{busy ? "Saving…" : "Save progress"}</button>
        </div>}
      </div>
      {dirty && !canSave && <p className="text-sm text-gray-500 dark:text-gray-400">Fill in the blank names and field labels to save.</p>}
    </section>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
      <section className={inventoryCard}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Stages and checklist items</h3>
          {canEdit && <button type="button" className={buttonClass} disabled={busy || stages.length >= 30} onClick={addStage}>
            <Plus size={16} /> Add stage
          </button>}
        </div>
        {!stages.length && <p className="text-sm text-gray-500">No stages configured.</p>}
        {stages.map((stage, stageIndex) => {
          const open = expanded.includes(stage.id);
          return <section key={stage.id} className="min-w-0 rounded-lg border border-gray-200 dark:border-gray-800">
            <div className="flex flex-wrap items-center gap-2 p-3">
              <button type="button" className={buttonClass} aria-expanded={open}
                aria-label={`${open ? "Collapse" : "Expand"} ${stage.label || "stage"}`}
                onClick={() => setExpanded(open ? expanded.filter((id) => id !== stage.id) : [...expanded, stage.id])}>
                <ChevronDown size={16} className={open ? "rotate-180" : ""} />
              </button>
              <fieldset className="min-w-40 flex-1" disabled={!canEdit || busy}>
                <LabelInput label="Stage name" value={stage.label} onChange={(label) => patchStage(stage.id, { label })} />
              </fieldset>
              {canEdit && <fieldset disabled={busy}>
                <RowActions label={stage.label || "stage"} index={stageIndex} count={stages.length}
                  onMove={(offset) => setStages(move(stages, stageIndex, offset))}
                  onRemove={() => setStages(stages.filter(({ id }) => id !== stage.id))} />
              </fieldset>}
            </div>
            {open && <fieldset disabled={!canEdit || busy} className="min-w-0 space-y-3 border-t border-gray-200 p-3 dark:border-gray-800">
              {stage.steps.map((step, index) => {
                const patchStep = (patch: Partial<ProgressItem>) => patchStage(stage.id, {
                  steps: stage.steps.map((item) => item.id === step.id ? { ...item, ...patch } : item),
                });
                const completion = templates.find(({ code }) => code === step.completion_template);
                return <div key={step.id} className="space-y-2 rounded-lg bg-gray-50 p-3 dark:bg-white/5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-40 flex-1">
                      <LabelInput label="Checklist item name" value={step.label} onChange={(label) => patchStep({ label })} />
                    </div>
                    {canEdit && <RowActions label={step.label || "checklist item"} index={index} count={stage.steps.length}
                      onMove={(offset) => patchStage(stage.id, { steps: move(stage.steps, index, offset) })}
                      onRemove={() => patchStage(stage.id, { steps: stage.steps.filter(({ id }) => id !== step.id) })} />}
                  </div>
                  <details className="text-sm">
                    <summary className="w-fit cursor-pointer text-brand-600 dark:text-brand-400">Item settings<span className="sr-only"> for {step.label}</span></summary>
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <Field label="Stage">
                        <select aria-label="Stage" className={inputClass} value={stage.id} onChange={(event) => moveStep(stage.id, event.target.value, step)}>
                          {stages.map(({ id, label }) => <option key={id} value={id}>{label || "Untitled stage"}</option>)}
                        </select>
                      </Field>
                      <TemplateSelect label="Linked template" templates={templates} value={step.template} onChange={(template) => patchStep({ template })} />
                      <TemplateSelect label="Complete when template is issued or sent" templates={templates} value={step.completion_template}
                        onChange={(completion_template) => patchStep({ completion_template, invoice_milestone: null })} />
                      {(completion?.params.includes("MILESTONE") || step.invoice_milestone) && <Field label="Invoice milestone">
                        <select aria-label="Invoice milestone" className={inputClass} value={step.invoice_milestone ?? ""}
                          onChange={(event) => patchStep({ invoice_milestone: (event.target.value || null) as ProgressItem["invoice_milestone"] })}>
                          <option value="">Any milestone</option>
                          <option value="M1">Milestone 1</option>
                          <option value="M2">Milestone 2</option>
                          <option value="M3">Milestone 3</option>
                        </select>
                      </Field>}
                      <div className="flex flex-wrap gap-3 md:col-span-2">
                        <Flag label="Allow not applicable" checked={step.optional} onChange={(optional) => patchStep({ optional })} />
                        <Flag label="Show note" checked={step.show_note} onChange={(show_note) => patchStep({ show_note })} />
                        <Flag label="Complete by default for new records" checked={step.initially_complete}
                          onChange={(initially_complete) => patchStep({ initially_complete })} />
                      </div>
                    </div>
                  </details>
                </div>;
              })}
              {!stage.steps.length && <p className="text-sm text-gray-500">No checklist items in this stage.</p>}
              {canEdit && <button type="button" className={buttonClass} disabled={count >= 100} onClick={() => addStep(stage)}>
                <Plus size={16} /> Add checklist item
              </button>}
            </fieldset>}
          </section>;
        })}
      </section>
      <div className="space-y-4">
        <fieldset className={inventoryCard} disabled={!canEdit || busy}>
          <h3 className="font-semibold">Outcomes</h3>
          {outcomes.map((outcome, index) => <div className="flex flex-wrap items-center gap-2" key={outcome.id}>
            <div className="min-w-44 flex-1">
              <LabelInput label="Outcome name" value={outcome.label} onChange={(label) => onChange({
                ...workflow, outcomes: outcomes.map((item) => item.id === outcome.id ? { ...item, label } : item),
              })} />
            </div>
            {canEdit && <RowActions label={outcome.label || "outcome"} index={index} count={outcomes.length}
              onMove={(offset) => onChange({ ...workflow, outcomes: move(outcomes, index, offset) })}
              onRemove={() => onChange({ ...workflow, outcomes: outcomes.filter(({ id }) => id !== outcome.id) })} />}
          </div>)}
          {!outcomes.length && <p className="text-sm text-gray-500">No outcomes configured.</p>}
          {canEdit && <button type="button" className={buttonClass} disabled={outcomes.length >= 50}
            onClick={() => onChange({ ...workflow, outcomes: [...outcomes, { id: crypto.randomUUID(), label: "" }] })}>
            <Plus size={16} /> Add outcome
          </button>}
        </fieldset>
        <fieldset className={inventoryCard} disabled={!canEdit || busy}>
          <h3 className="font-semibold">Progress fields</h3>
          <Field label="Track batches on">{itemOptions("Track batches on", workflow.batch_step, (batch_step) => onChange({ ...workflow, batch_step }))}</Field>
          <Field label="Use completion date as go-live date">{itemOptions("Use completion date as go-live date", workflow.go_live_step, (go_live_step) => onChange({ ...workflow, go_live_step }))}</Field>
          {labels.map(([key, label]) => <Field key={key} label={label}>
            <LabelInput label={label} value={workflow[key]} onChange={(value) => onChange({ ...workflow, [key]: value })} />
          </Field>)}
        </fieldset>
      </div>
    </div>
  </form>;
}
