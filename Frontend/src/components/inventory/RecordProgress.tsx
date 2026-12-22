import type { Profile, ProgressWorkflow } from "@/api/inventory";
import { Field, Flag, NumberField, TextField, buttonClass, inputClass, inventoryCard } from "./InventoryFields";

export default function RecordProgress({ workflow, profile, setProfile, readOnly, openDocument, documentCodes, batchTotal }: {
  workflow: ProgressWorkflow; profile: Profile; setProfile: (profile: Profile) => void; readOnly: boolean;
  openDocument: (code: string) => void; documentCodes: string[]; batchTotal: number;
}) {
  const applicable = workflow.stages.flatMap(({ steps }) => steps)
    .filter((step) => !(step.optional && profile.steps[step.id]?.na));
  const done = applicable.filter((step) => profile.steps[step.id]?.done).length;
  const percent = Math.round((done / (applicable.length || 1)) * 100);
  const next = applicable.find((step) => !profile.steps[step.id]?.done);
  const retiredOutcome = profile.outcome && !workflow.outcomes.some(({ id }) => id === profile.outcome);
  const change = (key: string, patch: Profile["steps"][string]) => setProfile({
    ...profile, steps: { ...profile.steps, [key]: { ...profile.steps[key], ...patch } },
  });

  return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
    <div className="space-y-4">
      {!workflow.stages.length && <p className={inventoryCard}>No progress stages have been configured.</p>}
      {workflow.stages.map((stage) => <section className={inventoryCard} key={stage.id}>
        <h2 className="font-semibold">{stage.label}</h2>
        {stage.steps.map((step) => {
          const value = profile.steps[step.id] ?? {};
          const na = step.optional && Boolean(value.na);
          const template = step.template;
          return <div key={step.id} className="space-y-2 border-t border-gray-100 pt-3 dark:border-gray-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Flag label={step.label} checked={Boolean(value.done)} disabled={readOnly || na}
                onChange={(active) => change(step.id, { done: active, na: false, date: active ? new Date().toISOString().slice(0, 10) : "" })} />
              {step.optional && <Flag label={workflow.optional_label} checked={na} disabled={readOnly}
                onChange={(checked) => change(step.id, { na: checked, ...(checked ? { done: false, date: "" } : {}) })} />}
              {template && documentCodes.includes(template) && <button type="button" className={buttonClass} onClick={() => openDocument(template)}>Open template</button>}
            </div>
            {value.done && (readOnly ? value.date && <p className="text-xs text-gray-500">Completed {value.date}</p> :
              <details className="max-w-48 text-xs text-gray-500">
                <summary className="cursor-pointer">{value.date ? `Completed ${value.date}` : "Set completion date"}</summary>
                <TextField label="Completion date" type="date" value={value.date ?? ""} onChange={(date) => change(step.id, { date })} />
              </details>
            )}
            {step.show_note && <Field label={workflow.note_label}>
              <input className={inputClass} value={value.note ?? ""} maxLength={3000} disabled={readOnly}
                onChange={(event) => change(step.id, { note: event.target.value })} />
            </Field>}
            {step.id === workflow.batch_step && <fieldset disabled={readOnly} className="grid gap-2 sm:grid-cols-2">
              <NumberField label={`${workflow.delivered_label} (${batchTotal} planned)`} value={profile.batches.delivered}
                onChange={(delivered) => setProfile({ ...profile, batches: { ...profile.batches, delivered: Math.max(0, delivered) } })} />
              <NumberField label={workflow.approved_label} value={profile.batches.approved}
                onChange={(approved) => setProfile({ ...profile, batches: { ...profile.batches, approved: Math.max(0, approved) } })} />
            </fieldset>}
          </div>;
        })}
      </section>)}
    </div>
    <section className={inventoryCard}>
      <h2 className="font-semibold">{percent}% complete</h2>
      <progress className="w-full accent-brand-500" max={100} value={percent} aria-label="Workflow completion" />
      {next && <p className="text-sm text-gray-500">Next · {next.label}</p>}
      <Field label={workflow.outcome_label}>
        <select aria-label={workflow.outcome_label} className={inputClass} value={profile.outcome} disabled={readOnly} onChange={(event) => {
          const outcome = workflow.outcomes.find(({ id }) => id === event.target.value);
          setProfile({ ...profile, outcome: outcome?.id ?? "", outcome_label: outcome?.label ?? "" });
        }}>
          <option value="">Choose an outcome</option>
          {retiredOutcome && <option value={profile.outcome} disabled>{profile.outcome_label || profile.outcome} (removed)</option>}
          {workflow.outcomes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </Field>
    </section>
  </div>;
}
