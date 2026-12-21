import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Download, Eye, Plus, Receipt, Search, Upload, X } from "lucide-react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import {
  createExpenses,
  downloadExpenseAttachment,
  listExpenses,
  recordExpensePayment,
  reviewExpense,
  uploadExpenseAttachment,
  type Expense,
  type ExpenseCreate,
  type ExpenseStatus,
} from "@/api/expenses";
import { useAuth } from "@/context/AuthContext";

const categories = [
  "Travel",
  "Meals",
  "Office supplies",
  "Equipment",
  "Software",
  "Accommodation",
  "Communication",
  "Other",
];
const receiptTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const maximumReceiptSize = 5 * 1024 * 1024;
const statusNames: Record<ExpenseStatus, string> = {
  pending: "Pending approval",
  approved: "Approved · awaiting payment",
  rejected: "Rejected",
  paid: "Paid",
};

type DraftReceipt = {
  file: File;
  previewUrl: string;
};

type ExpenseDraft = ExpenseCreate & {
  receipts: DraftReceipt[];
};

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function createDraft(): ExpenseDraft {
  return {
    expense_date: localDate(),
    category: "",
    other_category: "",
    amount: 0,
    remarks: "",
    receipts: [],
  };
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function categoryName(expense: Expense) {
  return expense.category === "Other" && expense.other_category
    ? expense.other_category
    : expense.category;
}

function statusStyle(status: ExpenseStatus) {
  if (status === "paid") return "bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300";
  if (status === "approved") return "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300";
  if (status === "rejected") return "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300";
  return "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300";
}

function StatusBadge({ status }: { status: ExpenseStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(status)}`}>
      {statusNames[status]}
    </span>
  );
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function Expenses() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Super Admin";
  const [items, setItems] = useState<Expense[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<ExpenseDraft[]>([createDraft()]);
  const [bulkMode, setBulkMode] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<ExpenseStatus | "all">("all");
  const [reviewNote, setReviewNote] = useState("");
  const [paymentDate, setPaymentDate] = useState(localDate());
  const [paymentReference, setPaymentReference] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useAutoDismissMessage(notice, setNotice);
  const previewUrls = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    listExpenses()
      .then((rows) => {
        if (active) setItems(rows);
      })
      .catch((loadError: unknown) => {
        if (active) setError(errorText(loadError, "Unable to load expense requests."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    for (const url of previewUrls.current) URL.revokeObjectURL(url);
    previewUrls.current.clear();
  }, []);

  const selectedExpense = items.find((item) => item.id === selectedId) ?? null;
  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      const matchesCategory = !categoryFilter || item.category === categoryFilter;
      const matchesSearch = !term || [
        item.request_code,
        item.employee_name,
        item.employee_code,
        item.category,
        item.other_category ?? "",
        item.remarks,
      ].join(" ").toLowerCase().includes(term);
      return matchesStatus && matchesCategory && matchesSearch;
    });
  }, [categoryFilter, items, search, statusFilter]);

  const totals = useMemo(() => ({
    requests: items.length,
    pending: items.filter((item) => item.status === "pending").length,
    toPay: items.filter((item) => item.status === "approved").length,
    paid: items.filter((item) => item.status === "paid")
      .reduce((sum, item) => sum + item.amount, 0),
  }), [items]);

  function updateDraft(index: number, patch: Partial<ExpenseDraft>) {
    setDrafts((current) => current.map((draft, itemIndex) =>
      itemIndex === index ? { ...draft, ...patch } : draft,
    ));
  }

  function releaseReceipt(receipt: DraftReceipt) {
    URL.revokeObjectURL(receipt.previewUrl);
    previewUrls.current.delete(receipt.previewUrl);
  }

  function releaseDraftPreviews(entries: ExpenseDraft[]) {
    entries.forEach((entry) => entry.receipts.forEach(releaseReceipt));
  }

  function closeForm() {
    releaseDraftPreviews(drafts);
    setDrafts([createDraft()]);
    setFormOpen(false);
  }

  function switchToSingleRequest() {
    releaseDraftPreviews(drafts.slice(1));
    setDrafts(drafts.slice(0, 1));
    setBulkMode(false);
  }

  function removeDraftReceipt(index: number, previewUrl: string) {
    const draft = drafts[index];
    const receipt = draft?.receipts.find((item) => item.previewUrl === previewUrl);
    if (!draft || !receipt) return;
    releaseReceipt(receipt);
    updateDraft(index, {
      receipts: draft.receipts.filter((item) => item.previewUrl !== previewUrl),
    });
  }

  function updateExpense(updated: Expense) {
    setItems((current) => current.map((item) =>
      item.id === updated.id ? updated : item,
    ));
  }

  async function submitExpenses(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const payload: ExpenseCreate[] = drafts.map((item) => ({
        expense_date: item.expense_date,
        category: item.category,
        other_category: item.category === "Other" ? item.other_category?.trim() : undefined,
        amount: Number(item.amount),
        remarks: item.remarks,
      }));
      const created = await createExpenses(payload);
      let failedReceipts = 0;
      const withAttachments = await Promise.all(created.map(async (expense, index) => {
        const uploaded = await Promise.allSettled(
          drafts[index].receipts.map(({ file }) => uploadExpenseAttachment(expense.id, file)),
        );
        const attachments = uploaded.flatMap((result) => {
          if (result.status === "fulfilled") return [result.value];
          failedReceipts += 1;
          return [];
        });
        return { ...expense, attachments };
      }));
      releaseDraftPreviews(drafts);
      setItems((current) => [...withAttachments, ...current]);
      setDrafts([createDraft()]);
      setBulkMode(false);
      setFormOpen(false);
      setNotice(failedReceipts
        ? `${created.length} request${created.length === 1 ? "" : "s"} submitted; ${failedReceipts} receipt upload${failedReceipts === 1 ? "" : "s"} failed.`
        : `${created.length} expense request${created.length === 1 ? "" : "s"} submitted for approval.`,
      );
    } catch (submitError) {
      setError(errorText(submitError, "Unable to submit expense requests."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReview(status: "approved" | "rejected") {
    if (!selectedExpense) return;
    if (status === "rejected" && !reviewNote.trim()) {
      setError("Enter a reason before rejecting this request.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      updateExpense(await reviewExpense(selectedExpense.id, status, reviewNote.trim()));
      setNotice(status === "approved" ? "Expense approved." : "Expense rejected.");
      setReviewNote("");
    } catch (reviewError) {
      setError(errorText(reviewError, "Unable to update the expense request."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedExpense) return;
    setSubmitting(true);
    setError(null);
    try {
      updateExpense(await recordExpensePayment(
        selectedExpense.id,
        paymentDate,
        paymentReference.trim(),
      ));
      setNotice("Expense marked as paid.");
      setPaymentReference("");
    } catch (paymentError) {
      setError(errorText(paymentError, "Unable to record the reimbursement."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReceiptSelection(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!selectedExpense || !files.length) return;
    if (selectedExpense.attachments.length + files.length > 10) {
      setError("Up to 10 receipt images can be attached to each request.");
      return;
    }
    const invalid = files.find((file) =>
      !receiptTypes.includes(file.type) || file.size > maximumReceiptSize,
    );
    if (invalid) {
      setError(`${invalid.name}: upload a JPG, PNG, GIF or WEBP image up to 5 MB.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const attachments = await Promise.all(files.map((file) =>
        uploadExpenseAttachment(selectedExpense.id, file),
      ));
      updateExpense({
        ...selectedExpense,
        attachments: [...selectedExpense.attachments, ...attachments],
      });
      setNotice("Receipt images uploaded.");
    } catch (uploadError) {
      setError(errorText(uploadError, "Unable to upload receipt images."));
    } finally {
      setSubmitting(false);
    }
  }

  async function downloadReceipt(expense: Expense, attachmentId: string, name: string) {
    setError(null);
    try {
      const blob = await downloadExpenseAttachment(expense.id, attachmentId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(errorText(downloadError, "Unable to download the receipt."));
    }
  }

  function openForm() {
    releaseDraftPreviews(drafts);
    setError(null);
    setNotice(null);
    setDrafts([createDraft()]);
    setBulkMode(false);
    setFormOpen(true);
  }

  return (
    <div className="space-y-5">
      <PageMeta
        title={`${isAdmin ? "Expense approvals" : "My expenses"} | Yatzar Operations`}
        description="Submit, review, approve and reimburse employee expenses"
      />
      <PageBreadcrumb pageTitle={isAdmin ? "Expense approvals" : "My expenses"} />

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 dark:border-green-900/50 dark:bg-green-950/40 dark:text-green-300">
          {notice}
        </div>
      )}

      {formOpen && !isAdmin ? (
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
            <div>
              <h1 className="font-semibold text-gray-900 dark:text-white">New expense request</h1>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Add expense details and receipt images for Super Admin review.
              </p>
            </div>
            <button type="button" onClick={closeForm} className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5">
              Cancel
            </button>
          </div>
          <div className="flex gap-2 border-b border-gray-200 px-5 py-3 dark:border-gray-800">
            <button type="button" onClick={switchToSingleRequest} className={`rounded-lg px-3 py-2 text-sm font-medium ${!bulkMode ? "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300" : "text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-white/5"}`}>
              Single request
            </button>
            <button type="button" onClick={() => { setBulkMode(true); if (drafts.length < 2) setDrafts((current) => [...current, createDraft()]); }} className={`rounded-lg px-3 py-2 text-sm font-medium ${bulkMode ? "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300" : "text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-white/5"}`}>
              Bulk request
            </button>
          </div>
          <form onSubmit={submitExpenses} className="space-y-5 p-5">
            {drafts.map((draft, index) => (
              <fieldset key={index} className="space-y-4 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
                <legend className="px-2 text-sm font-semibold text-gray-800 dark:text-white">
                  {bulkMode ? `Expense ${index + 1}` : "Expense details"}
                </legend>
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                    Employee name
                    <input readOnly value={user?.employee_name?.trim() || user?.display_name?.trim() || user?.username || ""} className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-600 dark:border-gray-700 dark:bg-white/5 dark:text-gray-300" />
                  </label>
                  <label className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                    Date <span className="text-red-600">*</span>
                    <input type="date" required max={localDate()} value={draft.expense_date} onChange={(event) => updateDraft(index, { expense_date: event.target.value })} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
                  </label>
                  <label className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                    Category <span className="text-red-600">*</span>
                    <select required value={draft.category} onChange={(event) => updateDraft(index, { category: event.target.value, other_category: "" })} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white">
                      <option value="">Select category</option>
                      {categories.map((category) => <option key={category}>{category}</option>)}
                    </select>
                  </label>
                  {draft.category === "Other" && (
                    <label className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                      Specify category <span className="text-red-600">*</span>
                      <input required maxLength={80} value={draft.other_category ?? ""} onChange={(event) => updateDraft(index, { other_category: event.target.value })} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
                    </label>
                  )}
                  <label className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                    Amount (₹) <span className="text-red-600">*</span>
                    <input type="number" required min="0.01" max="9999999999.99" step="0.01" value={draft.amount || ""} onChange={(event) => updateDraft(index, { amount: Number(event.target.value) })} placeholder="0.00" className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
                  </label>
                  <label className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300 md:col-span-2">
                    Remarks <span className="text-red-600">*</span>
                    <textarea required maxLength={500} rows={3} value={draft.remarks} onChange={(event) => updateDraft(index, { remarks: event.target.value })} placeholder="Describe the expense" className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
                  </label>
                  <div className="space-y-3 md:col-span-2">
                    <span className="block text-sm text-gray-700 dark:text-gray-300">Receipt images</span>
                    <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-5 py-6 text-center transition hover:border-sky-400 hover:bg-sky-50/60 dark:border-gray-700 dark:bg-white/[0.02] dark:hover:border-sky-700 dark:hover:bg-sky-500/5">
                      <span className="grid size-10 place-items-center rounded-full bg-white text-sky-600 shadow-sm dark:bg-gray-800 dark:text-sky-300">
                        <Upload size={19} />
                      </span>
                      <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">Choose receipt images</span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">JPG, PNG, GIF or WEBP · max 5 MB each · up to 10 images</span>
                      <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => {
                        const files = Array.from(event.target.files ?? []);
                        if (draft.receipts.length + files.length > 10) {
                          setError("Up to 10 receipt images can be attached to each request.");
                          event.target.value = "";
                          return;
                        }
                        const invalid = files.find((file) => !receiptTypes.includes(file.type) || file.size > maximumReceiptSize);
                        if (invalid) {
                          setError(`${invalid.name}: upload a JPG, PNG, GIF or WEBP image up to 5 MB.`);
                          event.target.value = "";
                          return;
                        }
                        setError(null);
                        const receipts = files.map((file) => {
                          const previewUrl = URL.createObjectURL(file);
                          previewUrls.current.add(previewUrl);
                          return { file, previewUrl };
                        });
                        updateDraft(index, { receipts: [...draft.receipts, ...receipts] });
                        event.target.value = "";
                      }} className="sr-only" />
                    </label>
                    {draft.receipts.length > 0 && (
                      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                        {draft.receipts.map(({ file, previewUrl }) => (
                          <li key={previewUrl} className="group relative overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                            <img src={previewUrl} alt={file.name} className="aspect-square w-full object-cover" />
                            <button type="button" onClick={() => removeDraftReceipt(index, previewUrl)} aria-label={`Remove ${file.name}`} title="Remove image" className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-gray-950/70 text-white opacity-100 transition hover:bg-red-600 sm:opacity-0 sm:group-hover:opacity-100">
                              <X size={15} />
                            </button>
                            <p title={file.name} className="truncate px-2.5 py-2 text-xs text-gray-600 dark:text-gray-300">{file.name}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
                {bulkMode && drafts.length > 1 && (
                  <button type="button" onClick={() => { releaseDraftPreviews([draft]); setDrafts((current) => current.filter((_, itemIndex) => itemIndex !== index)); }} className="text-sm text-red-600 hover:text-red-700">
                    Remove expense
                  </button>
                )}
              </fieldset>
            ))}
            {bulkMode && drafts.length < 20 && (
              <button type="button" onClick={() => setDrafts((current) => [...current, createDraft()])} className="inline-flex items-center gap-2 rounded-lg border border-sky-200 px-3 py-2 text-sm font-medium text-sky-700 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-300 dark:hover:bg-sky-500/10">
                <Plus size={16} /> Add expense
              </button>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4 dark:border-gray-800">
              <p className="text-sm text-gray-600 dark:text-gray-300">
                {drafts.length} {drafts.length === 1 ? "request" : "requests"} · <strong>{formatMoney(drafts.reduce((sum, draft) => sum + Number(draft.amount || 0), 0))}</strong>
              </p>
              <button disabled={submitting} type="submit" className="rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60">
                {submitting ? "Submitting…" : `Submit ${drafts.length === 1 ? "request" : "requests"}`}
              </button>
            </div>
          </form>
        </section>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Total requests", String(totals.requests), "text-sky-700 dark:text-sky-300"],
              ["Pending approval", String(totals.pending), "text-amber-700 dark:text-amber-300"],
              ["Approved · awaiting payment", String(totals.toPay), "text-blue-700 dark:text-blue-300"],
              ["Amount reimbursed", formatMoney(totals.paid), "text-green-700 dark:text-green-300"],
            ].map(([label, value, color]) => (
              <div key={label} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
                <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
                <p className={`mt-2 text-xl font-semibold ${color}`}>{value}</p>
              </div>
            ))}
          </div>

          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
              <div>
                <h1 className="font-semibold text-gray-900 dark:text-white">
                  {isAdmin ? "Expense approvals" : "My expense requests"}
                </h1>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  {isAdmin ? "Review employee claims and record reimbursements." : "Track your expense submissions and reimbursement status."}
                </p>
              </div>
              {!isAdmin && (
                <button type="button" onClick={openForm} className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700">
                  <Plus size={17} /> New request
                </button>
              )}
            </div>
            <div className="grid gap-3 border-b border-gray-200 p-4 md:grid-cols-[minmax(220px,1fr)_200px_210px] dark:border-gray-800">
              <label className="relative block">
                <Search size={17} className="absolute top-1/2 left-3 -translate-y-1/2 text-gray-400" />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isAdmin ? "Search ID, employee or category" : "Search ID or category"} className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pr-3 pl-9 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
              </label>
              <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white">
                <option value="">All categories</option>
                {categories.map((category) => <option key={category}>{category}</option>)}
              </select>
              <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as ExpenseStatus | "all")} className="rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white">
                <option value="all">All statuses</option>
                <option value="pending">Pending approval</option>
                <option value="approved">Approved · awaiting payment</option>
                <option value="rejected">Rejected</option>
                <option value="paid">Paid</option>
              </select>
            </div>

            {loading ? (
              <p className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">Loading expense requests…</p>
            ) : filteredItems.length === 0 ? (
              <div className="p-10 text-center">
                <Receipt size={30} className="mx-auto text-gray-400" />
                <p className="mt-3 font-medium text-gray-800 dark:text-gray-200">No expense requests found</p>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  {items.length ? "Try changing the search or filters." : isAdmin ? "Employee submissions will appear here." : "Submit an expense to get started."}
                </p>
              </div>
            ) : (
              <div className="custom-scrollbar max-w-full overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">Request</th>
                      {isAdmin && <th className="px-5 py-3 font-medium">Employee</th>}
                      <th className="px-5 py-3 font-medium">Category</th>
                      <th className="px-5 py-3 font-medium">Amount</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium">Receipts</th>
                      <th className="px-5 py-3 text-right font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {filteredItems.map((item) => (
                      <tr key={item.id} className="text-gray-700 dark:text-gray-300">
                        <td className="px-5 py-4">
                          <span className="font-semibold text-gray-900 dark:text-white">{item.request_code}</span>
                          <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{formatDate(item.expense_date)}</span>
                        </td>
                        {isAdmin && (
                          <td className="px-5 py-4">
                            <span className="font-medium text-gray-900 dark:text-white">{item.employee_name}</span>
                            <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{item.employee_code}</span>
                          </td>
                        )}
                        <td className="px-5 py-4">
                          <span className="font-medium">{categoryName(item)}</span>
                          <span className="mt-1 block max-w-xs truncate text-xs text-gray-500 dark:text-gray-400">{item.remarks}</span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 font-semibold text-gray-900 dark:text-white">{formatMoney(item.amount)}</td>
                        <td className="px-5 py-4"><StatusBadge status={item.status} /></td>
                        <td className="px-5 py-4">{item.attachments.length || "—"}</td>
                        <td className="px-5 py-4 text-right">
                          <button type="button" onClick={() => { setSelectedId(item.id); setReviewNote(""); setError(null); }} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5">
                            <Eye size={15} /> Review
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!loading && (
              <div className="border-t border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
                Showing {filteredItems.length} of {items.length} requests
              </div>
            )}
          </section>
        </>
      )}

      {selectedExpense && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-gray-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="expense-detail-title" className="custom-scrollbar max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-800 dark:bg-gray-900">
            <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-gray-200 bg-white px-5 py-4 dark:border-gray-800 dark:bg-gray-900">
              <div>
                <h2 id="expense-detail-title" className="font-semibold text-gray-900 dark:text-white">{selectedExpense.request_code}</h2>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Expense request details</p>
              </div>
              <button type="button" aria-label="Close expense details" onClick={() => setSelectedId(null)} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/5"><X size={18} /></button>
            </div>
            <div className="space-y-5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <StatusBadge status={selectedExpense.status} />
                <span className="text-xl font-semibold text-gray-900 dark:text-white">{formatMoney(selectedExpense.amount)}</span>
              </div>
              <dl className="grid gap-4 sm:grid-cols-2">
                {[
                  ...(isAdmin ? [["Employee", `${selectedExpense.employee_name} · ${selectedExpense.employee_code}`]] : []),
                  ["Date", formatDate(selectedExpense.expense_date)],
                  ["Category", categoryName(selectedExpense)],
                  ["Remarks", selectedExpense.remarks],
                  ...(selectedExpense.status === "paid" ? [["Payment date", selectedExpense.payment_date ? formatDate(selectedExpense.payment_date) : "—"], ["Payment reference", selectedExpense.payment_reference || "—"]] : []),
                  ...(selectedExpense.review_note ? [["Review note", selectedExpense.review_note]] : []),
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs font-medium uppercase text-gray-500 dark:text-gray-400">{label}</dt>
                    <dd className="mt-1 break-words text-sm text-gray-900 dark:text-gray-100">{value}</dd>
                  </div>
                ))}
              </dl>
              <div>
                <h3 className="mb-2 text-sm font-semibold text-gray-900 dark:text-white">Receipt images</h3>
                {selectedExpense.attachments.length ? (
                  <ul className="space-y-2">
                    {selectedExpense.attachments.map((attachment) => (
                      <li key={attachment.id} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800">
                        <span className="truncate text-sm text-gray-700 dark:text-gray-300">{attachment.name}</span>
                        <button type="button" onClick={() => void downloadReceipt(selectedExpense, attachment.id, attachment.name)} className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-800 dark:text-sky-300">
                          <Download size={15} /> Download
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-gray-500 dark:text-gray-400">No receipt images attached.</p>}
                {!isAdmin && selectedExpense.status === "pending" && (
                  <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5">
                    <Plus size={15} /> Add receipt images
                    <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => void handleReceiptSelection(event)} className="sr-only" />
                  </label>
                )}
              </div>

              {isAdmin && selectedExpense.status === "pending" && (
                <div className="space-y-3 border-t border-gray-200 pt-4 dark:border-gray-800">
                  <label className="block space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                    Review note
                    <textarea rows={2} maxLength={500} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Required when rejecting" className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button type="button" disabled={submitting} onClick={() => void handleReview("rejected")} className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-500/10">Reject</button>
                    <button type="button" disabled={submitting} onClick={() => void handleReview("approved")} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60">Approve</button>
                  </div>
                </div>
              )}

              {isAdmin && selectedExpense.status === "approved" && (
                <form onSubmit={handlePayment} className="space-y-3 border-t border-gray-200 pt-4 dark:border-gray-800">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Record reimbursement</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                      Payment date
                      <input type="date" required min={selectedExpense.expense_date} max={localDate()} value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
                    </label>
                    <label className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                      Payment reference
                      <input maxLength={150} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Optional" className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
                    </label>
                  </div>
                  <div className="flex justify-end">
                    <button disabled={submitting} type="submit" className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60">
                      {submitting ? "Saving…" : "Mark as paid"}
                    </button>
                  </div>
                </form>
              )}
              {submitting && <p role="status" className="text-sm text-gray-500 dark:text-gray-400">Saving changes…</p>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
