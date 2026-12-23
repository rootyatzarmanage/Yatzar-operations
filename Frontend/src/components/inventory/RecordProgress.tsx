import { ChevronDown, FileText, ListChecks, StickyNote } from "lucide-react";
import type { Profile, ProgressWorkflow } from "@/api/inventory";
import { Field, Flag, InventoryMessage, NumberField, TextField, buttonClass, inputClass, primaryClass } from "./InventoryFields";

const cardClass = "min-w-0 rounded-xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-gray-dark";
const disclosureClass = "inline-flex max-w-full cursor-pointer list-none items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10";

export default function RecordProgress({ workflow, profile, setProfile, readOnly, openDocument, documentCodes, batchTotal, save, message, error }: {
  workflow: ProgressWorkflow; profile: Profile; setProfile: (profile: Profile) => void; readOnly: boolean;
  openDocument: (code: string) => void; documentCodes: string[]; batchTotal: number;
  save?: { dirty: boolean; busy: boolean; run: () => void };
  message: string; error: string;
}) {
  const stages = workflow.stages.map((stage) => {
    const applicable = stage.steps.filter((step) => !(step.optional && profile.steps[step.id]?.na));
    return {
      ...stage,
      total: applicable.length,
      done: applicable.filter((step) => profile.steps[step.id]?.done).length,
      next: applicable.find((step) => !profile.steps[step.id]?.done),
    };
  });
  const total = stages.reduce((count, stage) => count + stage.total, 0);
  const done = stages.reduce((count, stage) => count + stage.done, 0);
  const percent = total ? Math.round(done / total * 100) : 0;
  const next = stages.find((stage) => stage.next);
  const retiredOutcome = profile.outcome && !workflow.outcomes.some(({ id }) => id === profile.outcome);
  const change = (key: string, patch: Profile["steps"][string]) => setProfile({
    ...profile, steps: { ...profile.steps, [key]: { ...profile.steps[key], ...patch } },
  });

  return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] xl:gap-5 dark:scheme-dark">
    <aside aria-label="Progress summary" className={`${cardClass} sticky top-[4.5rem] z-20 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 p-3 sm:p-4 lg:col-start-2 lg:row-start-1 lg:grid-cols-1 lg:gap-y-3 lg:p-5 xl:top-[5.5rem]`}>
      <div>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Workflow progress</h2>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <strong className="text-2xl leading-none font-semibold tabular-nums text-sky-700 dark:text-sky-300">{percent}%</strong>
          <span className="text-xs text-gray-600 dark:text-gray-400">{done} of {total} complete</span>
        </p>
      </div>
      <progress aria-label="Workflow completion" max={100} value={percent}
        className="col-span-full row-start-2 block h-2 w-full appearance-none overflow-hidden rounded-full bg-gray-100 [&::-moz-progress-bar]:bg-brand-500 [&::-webkit-progress-bar]:bg-gray-100 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-brand-500 dark:bg-gray-800 dark:[&::-webkit-progress-bar]:bg-gray-800" />
      <div className="col-span-full row-start-3 grid gap-2 sm:grid-cols-2 sm:items-center lg:grid-cols-1 lg:gap-4">
        {next?.next && <div className="hidden min-w-0 rounded-lg bg-sky-50 px-3 py-2.5 sm:block dark:bg-sky-500/10">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-300">Next in {next.label}</p>
          <p className="mt-0.5 text-sm font-medium text-gray-800 dark:text-gray-100">{next.next.label}</p>
        </div>}
        <Field label={workflow.outcome_label}>
          <select className={inputClass} value={profile.outcome} disabled={readOnly} onChange={(event) => {
            const outcome = workflow.outcomes.find(({ id }) => id === event.target.value);
            setProfile({ ...profile, outcome: outcome?.id ?? "", outcome_label: outcome?.label ?? "" });
          }}>
            <option value="">Choose an outcome</option>
            {retiredOutcome && <option value={profile.outcome} disabled>{profile.outcome_label || profile.outcome} (removed)</option>}
            {workflow.outcomes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
      </div>
      {save && <>
        {save.dirty && <p role="status" className="col-span-full row-start-4 text-xs font-medium text-warning-700 dark:text-warning-300">Unsaved changes</p>}
        <button type="button" className={`${primaryClass} col-start-2 row-start-1 lg:col-start-1 lg:row-start-5`} disabled={save.busy || !save.dirty} onClick={save.run}>
          {save.busy ? "Saving…" : "Save details"}
        </button>
      </>}
      {(message || error) && <div className="col-span-full row-start-6">
        <InventoryMessage message={message} error={error} />
      </div>}
    </aside>

    <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
      {!stages.length && <p className={`${cardClass} p-4 text-sm`}>No progress stages have been configured.</p>}
      {stages.map((stage) => <section className={cardClass} key={stage.id}>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-gray-100 bg-gray-50/80 px-4 py-3.5 sm:px-5 dark:border-gray-800 dark:bg-white/5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
            <ListChecks aria-hidden="true" size={17} className="shrink-0 text-sky-700 dark:text-sky-300" />
            {stage.label}
          </h2>
          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium tabular-nums text-gray-600 ring-1 ring-gray-200 dark:bg-gray-900 dark:text-gray-300 dark:ring-gray-700">
            {stage.done} of {stage.total} complete
          </span>
        </div>
        <ul className="space-y-2 p-3 sm:p-4">
          {stage.steps.map((step) => {
            const value = profile.steps[step.id] ?? {};
            const na = step.optional && Boolean(value.na);
            const complete = Boolean(value.done) && !na;
            const isNext = step.id === next?.next?.id;
            const template = step.template;
            return <li key={step.id} className={`rounded-lg border px-3 py-2.5 sm:px-4 ${isNext
              ? "border-sky-200 bg-sky-50/60 dark:border-sky-500/30 dark:bg-sky-500/10"
              : "border-gray-100 dark:border-gray-800"}`}>
              <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <label className="flex min-w-0 flex-1 basis-48 cursor-pointer items-center gap-2.5 text-sm font-medium has-disabled:cursor-default">
                  <input type="checkbox" className="size-4 shrink-0 accent-brand-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
                    checked={Boolean(value.done)} disabled={readOnly || na}
                    onChange={({ target }) => change(step.id, {
                      done: target.checked, na: false, date: target.checked ? new Date().toLocaleDateString("sv-SE") : "",
                    })} />
                  <span className={na ? "text-gray-500 dark:text-gray-400" : "text-gray-900 dark:text-gray-100"}>{step.label}</span>
                </label>
                {isNext && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-500/20 dark:text-sky-200">Up next</span>}
                {step.optional && <Flag label={workflow.optional_label} checked={na} disabled={readOnly}
                  onChange={(checked) => change(step.id, { na: checked, ...(checked ? { done: false, date: "" } : {}) })} />}
                {template && documentCodes.includes(template) && <button type="button" className={`${buttonClass} min-h-8 bg-white py-1 text-xs dark:bg-gray-900`} onClick={() => openDocument(template)}>
                  <FileText aria-hidden="true" size={14} /> Open template
                </button>}
              </div>
              <div className="ms-4 empty:hidden sm:ms-5">
                {complete && (readOnly ? value.date && <p className="px-2 py-1 text-xs text-gray-600 dark:text-gray-400">Completed {value.date}</p> :
                  <details className="group/date">
                    <summary className={disclosureClass}><ChevronDown aria-hidden="true" size={14} className="-rotate-90 group-open/date:rotate-0" />
                      {value.date ? `Completed ${value.date}` : "Set completion date"}
                    </summary>
                    <div className="max-w-48 px-2 py-1">
                      <TextField label="Completion date" type="date" value={value.date ?? ""} onChange={(date) => change(step.id, { date })} />
                    </div>
                  </details>
                )}
                {step.show_note && (!readOnly || value.note) && <details className="group/note">
                  <summary className={disclosureClass}>
                    {value.note ? <ChevronDown aria-hidden="true" size={14} className="shrink-0 -rotate-90 group-open/note:rotate-0" /> : <StickyNote aria-hidden="true" size={14} />}
                    <span className="truncate">{value.note || `Add ${workflow.note_label.toLowerCase()}`}</span>
                  </summary>
                  <div className="px-2 py-1">
                    <Field label={workflow.note_label}>
                      <input aria-label={`${workflow.note_label} for ${step.label}`} className={inputClass} value={value.note ?? ""} maxLength={3000} readOnly={readOnly}
                        onChange={(event) => change(step.id, { note: event.target.value })} />
                    </Field>
                  </div>
                </details>}
                {step.id === workflow.batch_step && <fieldset disabled={readOnly} className="grid gap-2 px-2 py-1 sm:grid-cols-2">
                  <NumberField label={`${workflow.delivered_label} (${batchTotal} planned)`} value={profile.batches.delivered}
                    onChange={(delivered) => setProfile({ ...profile, batches: { ...profile.batches, delivered: Math.max(0, delivered) } })} />
                  <NumberField label={workflow.approved_label} value={profile.batches.approved}
                    onChange={(approved) => setProfile({ ...profile, batches: { ...profile.batches, approved: Math.max(0, approved) } })} />
                </fieldset>}
              </div>
            </li>;
          })}
        </ul>
      </section>)}
    </div>
  </div>;
}
