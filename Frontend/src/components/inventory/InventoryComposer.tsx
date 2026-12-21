import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { useState } from "react";
import SummernoteEditor from "@/components/activities/SummernoteEditor";
import {
  saveInventoryMail, type IssuedDocument, type Mail, type Sender,
} from "@/api/inventory";
import { DocumentPreview } from "./DocumentPreview";
import { Field, Flag, InventoryMessage, TextField, buttonClass, inputClass, inventoryCard, primaryClass } from "./InventoryFields";

export type MailDraft = {
  id: string;
  sender: Sender;
  templateCode?: string;
  from: string;
  to: string;
  cc: string;
  bcc?: string;
  subject: string;
  html: string;
  attachments: string[];
  scheduledAt: string;
  locked?: boolean;
};

export const draftFromMail = (mail: Mail & { html: string }): MailDraft => ({
  id: mail.id, templateCode: mail.template_code ?? undefined, sender: mail.sender, from: mail.from_address, to: mail.to_emails.join(", "), cc: mail.cc_emails.join(", "), bcc: mail.bcc_emails?.join(", "),
  subject: mail.subject, html: mail.html, attachments: mail.attachment_ids, scheduledAt: "",
  locked: mail.status !== "Draft",
});

const addresses = (value: string) => value.split(/[,;\s]+/).map((address) => address.trim()).filter(Boolean);

export default function InventoryComposer({ initial, documents, workspace, record, workspaceFrom, userFrom, userSmtpFrom, userSmtpConfigured, onClose, onSaved }: {
  initial: MailDraft; documents: IssuedDocument[]; workspace: string; record: string;
  workspaceFrom: string | null; userFrom: string; userSmtpFrom: string | null; userSmtpConfigured: boolean;
  onClose: () => void; onSaved: (mail: Mail) => void;
}) {
  const [draft, setDraft] = useState(() => initial.locked ? initial : {
    ...initial, sender: initial.sender === "manual" ? "workspace" as Sender : initial.sender,
    attachments: initial.attachments.filter((id) => documents.some((doc) => doc.id === id && doc.can_attach)),
  });
  const removedUnavailableAttachments = !initial.locked && initial.attachments.some((id) =>
    !documents.some((doc) => doc.id === id && doc.can_attach));
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [error, setError] = useState("");
  useAutoDismissMessage(error, setError, 6000);
  const [showBcc, setShowBcc] = useState(Boolean(initial.bcc));
  const patch = (values: Partial<MailDraft>) => setDraft((current) => ({ ...current, ...values }));
  const from = draft.locked ? draft.from : draft.sender === "workspace" ? workspaceFrom : userSmtpFrom;
  const submit = async (mode: "send" | "schedule" | "draft") => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (mode !== "draft" && (!from || !addresses(draft.to).length || !draft.subject.trim() || !draft.html.trim())) {
        throw new Error("Complete From, To, subject, and message.");
      }
      if (mode === "schedule" && (!draft.scheduledAt || new Date(draft.scheduledAt).getTime() <= Date.now())) {
        throw new Error("Choose a future delivery time.");
      }
      const mail = await saveInventoryMail(workspace, record, {
        id: draft.id, mode, template_code: draft.templateCode, sender: draft.sender, manual_from: null,
        to_emails: addresses(draft.to), cc_emails: addresses(draft.cc), bcc_emails: addresses(draft.bcc ?? ""), subject: draft.subject,
        html: draft.html, attachment_ids: draft.attachments,
        scheduled_at: mode === "schedule" ? new Date(draft.scheduledAt).toISOString() : null,
      });
      onSaved(mail);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save the email."); }
    finally { setBusy(false); }
  };
  return <section className={inventoryCard} aria-label="Inventory email composer">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{draft.locked ? "Email details" : "Compose email"}</h2>
      <div className="flex gap-2">
        {!draft.locked && <button type="button" className={buttonClass} onClick={() => setPreview(!preview)}>{preview ? "Edit message" : "Preview"}</button>}
        <button type="button" className={buttonClass} disabled={busy} onClick={onClose}>Close</button>
      </div>
    </div>
    <InventoryMessage error={error} />
    {removedUnavailableAttachments && <p className="text-sm text-gray-600 dark:text-gray-400">Unavailable attachments were removed from this draft.</p>}
    <fieldset disabled={draft.locked || busy} className="grid gap-3 md:grid-cols-2">
      {!draft.locked && <Field label="From address"><select className={inputClass} value={draft.sender}
        onChange={(event) => patch({ sender: event.target.value as Sender })}>
        <option value="workspace">Workspace{workspaceFrom ? ` · ${workspaceFrom}` : " · address required"}</option>
        <option value="user" disabled={!userSmtpConfigured}>Signed-in user · {userFrom}{!userSmtpConfigured ? " · SMTP not configured" : ""}</option>
      </select></Field>}
      <TextField label={draft.locked ? "From" : "Selected sender"} value={from ?? ""} onChange={() => {}} disabled />
      <TextField label="To" value={draft.to} onChange={(to) => patch({ to })} />
      <TextField label="Cc" value={draft.cc} onChange={(cc) => patch({ cc })} />
      {showBcc ? <TextField label="Bcc" value={draft.bcc ?? ""} onChange={(bcc) => patch({ bcc })} /> : !draft.locked && <div><button type="button" className={buttonClass} onClick={() => setShowBcc(true)}>Add Bcc</button></div>}
      <div className="md:col-span-2"><TextField label="Subject" value={draft.subject} onChange={(subject) => patch({ subject })} /></div>
    </fieldset>
    {draft.locked || preview ? <DocumentPreview html={draft.html} title="Email preview" /> :
      <SummernoteEditor value={draft.html} onChange={(html) => patch({ html })} />}
    <fieldset disabled={draft.locked || busy} className="space-y-2">
      <legend className="mb-2 text-sm font-medium">Issued document attachments (PDF)</legend>
      {documents.filter((doc) => draft.locked ? draft.attachments.includes(doc.id) : doc.can_attach).map((doc) => <Flag key={doc.id}
        label={`${doc.name} · ${doc.reference}${doc.versioned ? ` · Rev ${doc.revision}` : ""}`} checked={draft.attachments.includes(doc.id)}
        onChange={(checked) => patch({ attachments: checked ? [...draft.attachments, doc.id] : draft.attachments.filter((id) => id !== doc.id) })} />)}
      {!draft.locked && !documents.some((doc) => doc.can_attach) && <p className="text-sm text-gray-500">No issued documents are available to attach.</p>}
    </fieldset>
    {!draft.locked && <>
      {scheduling && <div className="max-w-sm"><TextField label="Send on" type="datetime-local" value={draft.scheduledAt} onChange={(scheduledAt) => patch({ scheduledAt })} /></div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryClass} disabled={busy} onClick={() => void submit(scheduling ? "schedule" : "send")}>{scheduling ? "Schedule email" : "Send email"}</button>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => setScheduling(!scheduling)}>{scheduling ? "Send now instead" : "Send later"}</button>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => void submit("draft")}>Save draft</button>
      </div>
    </>}
  </section>;
}
