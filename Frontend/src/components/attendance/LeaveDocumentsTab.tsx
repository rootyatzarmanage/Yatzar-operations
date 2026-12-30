import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Download, Eye, FileText, RotateCcw, Upload, X } from "lucide-react";
import {
  getAttendanceLeaveAttachment,
  listAttendanceEmployees,
  listAttendanceLeaveDocuments,
  saveAttendanceLeaveDocuments,
  type AttendanceEmployeeOption,
  type AttendanceLeaveDocument,
  type AttendanceLeaveType,
} from "@/api/attendance";

import SearchableSelect from "@/components/common/SearchableSelect";
import { leaveLabels } from "@/components/attendance/leaveTypes";

const pageSize = 10;
const controlClass = "h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-dark dark:text-gray-200";
const iconClass = "inline-grid size-8 shrink-0 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-600 disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/10";
const errorClass = "rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300";
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

function formatDate(value: string) {
  return dateFormat.format(new Date(`${value}T00:00:00Z`));
}

function errorMessage(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback;
}

type DialogProps = {
  row: AttendanceLeaveDocument;
  employeeId?: string;
  mode: "edit" | "view";
  onClose: () => void;
  onSaved: (row: AttendanceLeaveDocument) => void;
};

function LeaveDocumentDialog({ row, employeeId, mode, onClose, onSaved }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState(row.note ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [attachment, setAttachment] = useState(mode === "view" ? row.attachments[0] : undefined);
  const [preview, setPreview] = useState<{ id: string; url: string }>();
  const [previewError, setPreviewError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (!attachment) return;
    const controller = new AbortController();
    let url: string | undefined;
    getAttendanceLeaveAttachment(row.id, attachment.id, employeeId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPreview({ id: attachment.id, url });
        setPreviewError("");
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setPreviewError(errorMessage(reason, "Unable to open the document."));
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [attachment, employeeId, row.id]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaveError("");
    if (row.attachments.length + files.length > 10 || files.some((file) => file.size > 5 * 1024 * 1024)) {
      setSaveError("Each leave entry can have up to 10 documents, with a maximum of 5 MB per file.");
      return;
    }
    setSaving(true);
    try {
      onSaved(await saveAttendanceLeaveDocuments(row.id, note, files));
    } catch (reason) {
      setSaveError(errorMessage(reason, "Unable to save the leave documents."));
      setSaving(false);
    }
  }

  const previewUrl = preview?.id === attachment?.id ? preview?.url : undefined;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="leave-document-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      className={`fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 text-gray-800 shadow-xl backdrop:bg-gray-900/55 dark:border-gray-800 dark:bg-gray-dark dark:text-gray-100 sm:p-6 ${mode === "edit" ? "max-w-lg" : "max-w-3xl"}`}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 id="leave-document-title" className="font-semibold">
            {mode === "edit" ? "Add documents and note" : "Leave documents"}
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {leaveLabels[row.leave_type]} · {formatDate(row.request_date)}
          </p>
          {row.document_due_date && (
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Medical Leave proof due {formatDate(row.document_due_date)}.
              {(row.casual_days_charged > 0 || row.loss_of_pay_days > 0) && " Late uploads are kept for reference."}
            </p>
          )}
        </div>
        <button type="button" title="Close" aria-label="Close" className={iconClass} onClick={onClose} disabled={saving}>
          <X size={16} />
        </button>
      </div>

      {mode === "edit" ? (
        <form onSubmit={(event) => void save(event)} className="space-y-4">
          {saveError && <p role="alert" className={errorClass}>{saveError}</p>}
          <label className="block text-sm font-medium">
            Note
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
              rows={4}
              className="mt-1 block w-full rounded-lg border border-gray-200 bg-transparent px-3 py-2 dark:border-gray-700"
            />
          </label>
          <label className="block text-sm font-medium">
            Documents
            <input
              type="file"
              multiple
              disabled={row.attachments.length >= 10}
              accept=".pdf,.jpg,.jpeg,.png,.gif,.webp"
              onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
              className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-2 file:py-1 file:text-brand-600 dark:border-gray-700"
            />
            <span className="mt-1 block text-xs font-normal text-gray-500 dark:text-gray-400">
              PDF or image, up to 5 MB per file. {row.attachments.length} of 10 documents uploaded.
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={controlClass} onClick={onClose} disabled={saving}>Cancel</button>
            <button
              type="submit"
              disabled={saving || (files.length === 0 && note.trim() === (row.note ?? ""))}
              className="h-9 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {row.note && (
            <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-800">
              <p className="font-semibold">Note</p>
              <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{row.note}</p>
            </div>
          )}
          {attachment && (
            <>
              <div className="flex items-end gap-2">
                <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-gray-600 dark:text-gray-300">
                  Document
                  <select
                    className={controlClass}
                    value={attachment.id}
                    onChange={(event) => {
                      setPreview(undefined);
                      setPreviewError("");
                      setAttachment(row.attachments.find((file) => file.id === event.target.value));
                    }}
                  >
                    {row.attachments.map((file) => <option key={file.id} value={file.id}>{file.name}</option>)}
                  </select>
                </label>
                {previewUrl && (
                  <a href={previewUrl} download={attachment.name} className={iconClass} title="Download document" aria-label="Download document">
                    <Download size={16} />
                  </a>
                )}
              </div>
              {previewError ? (
                <p className={errorClass} role="alert">{previewError}</p>
              ) : !previewUrl ? (
                <p role="status" className="py-5 text-sm text-gray-500">Loading document…</p>
              ) : attachment.content_type === "application/pdf" ? (
                <iframe title={attachment.name} src={previewUrl} className="h-[54dvh] w-full rounded-lg border border-gray-200 dark:border-gray-800" />
              ) : (
                <img src={previewUrl} alt={attachment.name} className="mx-auto max-h-[54dvh] max-w-full rounded-lg object-contain" />
              )}
            </>
          )}
        </div>
      )}
    </dialog>
  );
}

export default function LeaveDocumentsTab({ admin = false }: { admin?: boolean }) {
  const [employees, setEmployees] = useState<AttendanceEmployeeOption[]>([]);
  const [employeeError, setEmployeeError] = useState("");
  const [employeesLoading, setEmployeesLoading] = useState(admin);
  const [selectedEmployee, setSelectedEmployee] = useState("");
  const [leaveType, setLeaveType] = useState<AttendanceLeaveType | "">("");
  const [month, setMonth] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ key: string; items: AttendanceLeaveDocument[]; total: number; eligible_leave_types?: AttendanceLeaveType[] | null }>();
  const [problem, setProblem] = useState<{ key: string; message: string }>();
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<{ row: AttendanceLeaveDocument; mode: "edit" | "view" }>();

  const employeeId = admin ? selectedEmployee || employees[0]?.id : undefined;
  const queryKey = JSON.stringify([employeeId, leaveType, month, page, retry]);
  const data = result?.key === queryKey ? result : undefined;
  const error = problem?.key === queryKey ? problem.message : "";
  const loading = employeesLoading || ((!admin || Boolean(employeeId)) && !data && !error);

  useEffect(() => {
    if (!admin) return;
    let active = true;
    listAttendanceEmployees()
      .then((options) => { if (active) setEmployees(options); })
      .catch((reason: unknown) => {
        if (active) setEmployeeError(errorMessage(reason, "Unable to load employees."));
      })
      .finally(() => { if (active) setEmployeesLoading(false); });
    return () => { active = false; };
  }, [admin]);

  useEffect(() => {
    if (admin && !employeeId) return;
    const controller = new AbortController();
    listAttendanceLeaveDocuments(
      { employeeId, leaveType: leaveType || undefined, month: month || undefined, page, perPage: pageSize },
      controller.signal,
    ).then((response) => {
      if (!controller.signal.aborted) setResult({ key: queryKey, ...response });
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setProblem({ key: queryKey, message: errorMessage(reason, "Unable to load leave documents.") });
    });
    return () => controller.abort();
  }, [admin, employeeId, leaveType, month, page, queryKey]);

  function resetPage() {
    setPage(1);
    setNotice("");
  }

  function onSaved(row: AttendanceLeaveDocument) {
    setResult((current) => current && {
      ...current,
      items: current.items.map((item) => item.id === row.id ? row : item),
    });
    setNotice("Leave documents saved.");
    setDialog(undefined);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {admin && (
          <div className="w-80 max-w-full space-y-1">
            <label htmlFor="attendance-documents-employee" className="block text-xs font-medium text-gray-600 dark:text-gray-300">
              Employee
            </label>
            <SearchableSelect
              id="attendance-documents-employee"
              accent="primary"
              aria-label="Employee"
              size="sm"
              value={employeeId ?? ""}
              disabled={employees.length === 0}
              placeholder={employeesLoading ? "Loading employees…" : "No employees available"}
              searchPlaceholder="Search by name or employee code"
              options={employees.map((employee) => ({
                value: employee.id,
                label: `${employee.employee_name} (${employee.employee_code})`,
              }))}
              onChange={(id) => { setSelectedEmployee(id); resetPage(); }}
            />
          </div>
        )}
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-600 dark:text-gray-300">
          Leave type
          <select
            className={controlClass}
            value={leaveType}
            onChange={(event) => { setLeaveType(event.target.value as AttendanceLeaveType | ""); resetPage(); }}
          >
            <option value="">All leave types</option>
            {(Object.keys(leaveLabels) as AttendanceLeaveType[])
              .filter((key) => admin || (result?.eligible_leave_types?.includes(key) ?? (key === "casual" || key === "lwp" || key === "duty")))
              .map((key) => <option key={key} value={key}>{leaveLabels[key]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-600 dark:text-gray-300">
          Month
          <input
            type="month"
            className={controlClass}
            min="1900-01"
            max="2199-12"
            value={month}
            onChange={(event) => { setMonth(event.target.value); resetPage(); }}
          />
        </label>
        {(leaveType || month) && (
          <button
            type="button"
            className={`${iconClass} mb-0.5`}
            title="Clear leave type and month filters"
            aria-label="Clear leave type and month filters"
            onClick={() => { setLeaveType(""); setMonth(""); resetPage(); }}
          >
            <RotateCcw size={15} />
          </button>
        )}
      </div>

      {notice && <p role="status" className="text-sm text-success-700 dark:text-success-300">{notice}</p>}
      {(employeeError || error) && (
        <div className={errorClass} role="alert">
          {employeeError || error}
          {error && <button className="ml-2 underline" type="button" onClick={() => setRetry(retry + 1)}>Retry</button>}
        </div>
      )}

      <div className="custom-scrollbar overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
        <table className="w-full min-w-[570px] text-left" aria-label={admin ? "Employee leave documents" : "My leave documents"}>
          <thead className="bg-gray-50 text-xs font-semibold text-gray-700 dark:bg-white/[0.02] dark:text-gray-200">
            <tr>
              {["Date", "Leave type", "Slot", "Documents", "Actions"].map((label) => <th key={label} scope="col">{label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {loading ? (
              <tr><td colSpan={5}><span role="status">Loading leave documents…</span></td></tr>
            ) : data?.items.length ? data.items.map((row) => (
              <tr key={row.id}>
                <td className="whitespace-nowrap">{formatDate(row.request_date)}</td>
                <td>
                  <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${row.leave_type === "duty" ? "bg-[#ebe7fd] text-[#6b4de0] dark:bg-[#271f4d] dark:text-[#a78bfa]" : "bg-[#fdeed2] text-[#b86a00] dark:bg-[#38290b] dark:text-[#fbbf24]"}`}>
                    {leaveLabels[row.leave_type]}
                  </span>
                  {row.request_status === "pending" && (
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Pending approval</p>
                  )}
                </td>
                <td className="whitespace-nowrap">{row.slot_display}</td>
                <td>
                  <div className="flex items-center gap-1.5">
                    {row.attachments.length ? (
                      <><FileText size={14} /> {row.attachments.length} {row.attachments.length === 1 ? "file" : "files"}{row.note && " · Note"}</>
                    ) : row.note ? "Note" : "—"}
                  </div>
                  {row.document_due_date && (
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {row.proof_received_by_deadline
                        ? "Proof received"
                        : `Proof due ${formatDate(row.document_due_date)}`}
                    </p>
                  )}
                  {row.casual_days_charged > 0 && (
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Casual leave charged: {row.casual_days_charged} day(s)</p>
                  )}
                  {row.loss_of_pay_days > 0 && (
                    <p className="mt-1 text-xs text-error-700 dark:text-error-300">Loss of pay: {row.loss_of_pay_days} day(s)</p>
                  )}
                </td>
                <td>
                  <div className="flex items-center gap-1.5">
                    {!admin && row.can_upload && (
                      <button
                        type="button"
                        title="Add documents or edit note"
                        aria-label={`Add documents or edit note for ${leaveLabels[row.leave_type]} on ${formatDate(row.request_date)}`}
                        className={iconClass}
                        onClick={() => setDialog({ row, mode: "edit" })}
                      >
                        <Upload size={15} />
                      </button>
                    )}
                    {(row.attachments.length > 0 || row.note) && (
                      <button
                        type="button"
                        title="View documents and note"
                        aria-label={`View documents and note for ${leaveLabels[row.leave_type]} on ${formatDate(row.request_date)}`}
                        className={iconClass}
                        onClick={() => setDialog({ row, mode: "view" })}
                      >
                        <Eye size={15} />
                      </button>
                    )}
                    {(admin || !row.can_upload) && row.attachments.length === 0 && !row.note && "—"}
                  </div>
                </td>
              </tr>
            )) : (
              <tr><td colSpan={5}>{employeeError || error ? "Leave documents unavailable." : "No leave matches these filters."}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {data && data.total > pageSize && (
        <div className="flex items-center justify-between gap-3 text-sm text-gray-600 dark:text-gray-400">
          <span>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, data.total)} of {data.total}</span>
          <div className="flex gap-1.5">
            <button type="button" className={iconClass} title="Previous page" aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft size={16} />
            </button>
            <button type="button" className={iconClass} title="Next page" aria-label="Next page" disabled={page * pageSize >= data.total} onClick={() => setPage(page + 1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {dialog && (
        <LeaveDocumentDialog row={dialog.row} employeeId={employeeId} mode={dialog.mode} onSaved={onSaved} onClose={() => setDialog(undefined)} />
      )}
    </div>
  );
}
