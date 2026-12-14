import { useState } from "react";
import { createPortal } from "react-dom";
import { GraduationCap, Plus, X } from "lucide-react";

import { EditIcon, TrashIcon } from "@/icons";

export type EducationEntry = {
  id: string;
  school: string;
  degree: string;
  fieldOfStudy: string;
  startMonth: string;
  startYear: string;
  endMonth: string;
  endYear: string;
};

type EducationDraft = Omit<EducationEntry, "id">;

const MONTHS = [
  { value: "1", label: "January", short: "Jan" },
  { value: "2", label: "February", short: "Feb" },
  { value: "3", label: "March", short: "Mar" },
  { value: "4", label: "April", short: "Apr" },
  { value: "5", label: "May", short: "May" },
  { value: "6", label: "June", short: "Jun" },
  { value: "7", label: "July", short: "Jul" },
  { value: "8", label: "August", short: "Aug" },
  { value: "9", label: "September", short: "Sep" },
  { value: "10", label: "October", short: "Oct" },
  { value: "11", label: "November", short: "Nov" },
  { value: "12", label: "December", short: "Dec" },
];

const EMPTY_DRAFT: EducationDraft = {
  school: "",
  degree: "",
  fieldOfStudy: "",
  startMonth: "",
  startYear: "",
  endMonth: "",
  endYear: "",
};

const modalInputClass =
  "h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-500/10 dark:border-[#292929] dark:bg-[#111] dark:text-white/90";
const modalLabelClass =
  "mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300";

function buildYearOptions(includeFuture = false) {
  const currentYear = new Date().getFullYear();
  const maxYear = includeFuture ? currentYear + 10 : currentYear;
  const years: string[] = [];
  for (let year = maxYear; year >= 1950; year -= 1) {
    years.push(String(year));
  }
  return years;
}

function formatMonthYear(month: string, year: string) {
  if (!year) return "";
  const monthObj = MONTHS.find((item) => item.value === month);
  return monthObj ? `${monthObj.short} ${year}` : year;
}

function formatDateRange(entry: EducationEntry) {
  const start = formatMonthYear(entry.startMonth, entry.startYear);
  const end = formatMonthYear(entry.endMonth, entry.endYear);
  if (start && end) return `${start} – ${end}`;
  if (start) return `${start} – Present`;
  if (end) return end;
  return "";
}

function createEntryId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `edu-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function EducationField({
  entries,
  onChange,
}: {
  entries: EducationEntry[];
  onChange: (nextEntries: EducationEntry[]) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EducationDraft>(EMPTY_DRAFT);
  const [error, setError] = useState("");

  const startYears = buildYearOptions(false);
  const endYears = buildYearOptions(true);

  const openAddModal = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setError("");
    setModalOpen(true);
  };

  const openEditModal = (entry: EducationEntry) => {
    setEditingId(entry.id);
    setDraft({
      school: entry.school,
      degree: entry.degree,
      fieldOfStudy: entry.fieldOfStudy,
      startMonth: entry.startMonth,
      startYear: entry.startYear,
      endMonth: entry.endMonth,
      endYear: entry.endYear,
    });
    setError("");
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setError("");
  };

  const saveEntry = () => {
    const school = draft.school.trim();
    if (!school) {
      setError("School / College is required.");
      return;
    }
    if (draft.startMonth && !draft.startYear) {
      setError("Select a start year for the chosen start month.");
      return;
    }
    if (draft.endMonth && !draft.endYear) {
      setError("Select an end year for the chosen end month.");
      return;
    }
    if (draft.startYear && draft.endYear) {
      const startNum =
        Number(draft.startYear) * 100 + Number(draft.startMonth || 0);
      const endNum =
        Number(draft.endYear) * 100 + Number(draft.endMonth || 12);
      if (endNum < startNum) {
        setError("End date cannot be earlier than start date.");
        return;
      }
    }

    const normalized: EducationEntry = {
      id: editingId ?? createEntryId(),
      school,
      degree: draft.degree.trim(),
      fieldOfStudy: draft.fieldOfStudy.trim(),
      startMonth: draft.startMonth,
      startYear: draft.startYear,
      endMonth: draft.endMonth,
      endYear: draft.endYear,
    };

    if (editingId) {
      onChange(
        entries.map((item) => (item.id === editingId ? normalized : item)),
      );
    } else {
      onChange([...entries, normalized]);
    }
    closeModal();
  };

  const deleteEntry = (id: string) => {
    onChange(entries.filter((item) => item.id !== id));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="block text-sm font-medium text-gray-700 dark:text-gray-300">
          Education
        </span>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#00a6f4] px-3 py-1.5 text-xs font-medium text-[#00a6f4] transition hover:bg-brand-50 dark:border-brand-500/40 dark:text-brand-400 dark:hover:bg-brand-500/10"
        >
          <Plus className="size-3.5" />
          Add education
        </button>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50/40 px-4 py-5 text-center dark:border-gray-700 dark:bg-white/[0.02]">
          <p className="text-xs font-medium text-gray-600 dark:text-gray-300">
            No education entries added yet.
          </p>
          <p className="mt-1 text-xs text-gray-400">
            Click &ldquo;Add education&rdquo; to add your school or college details.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-[#111]">
          {entries.map((entry) => {
            const subtitle = [entry.degree, entry.fieldOfStudy]
              .filter(Boolean)
              .join(", ");
            const dateRange = formatDateRange(entry);
            return (
              <li
                key={entry.id}
                className="flex items-start justify-between gap-3 px-4 py-3.5"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300">
                    <GraduationCap className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 dark:text-white">
                      {entry.school}
                    </p>
                    {subtitle && (
                      <p className="mt-0.5 text-xs text-gray-700 dark:text-gray-300">
                        {subtitle}
                      </p>
                    )}
                    {dateRange && (
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                        {dateRange}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(entry)}
                    aria-label={`Edit ${entry.school}`}
                    title="Edit"
                    className="rounded-md p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200"
                  >
                    <EditIcon className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteEntry(entry.id)}
                    aria-label={`Delete ${entry.school}`}
                    title="Delete"
                    className="rounded-md p-1.5 text-error-500 transition hover:bg-error-50 hover:text-error-600 dark:text-error-400 dark:hover:bg-error-500/10"
                  >
                    <TrashIcon className="size-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4"
            role="presentation"
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="education-dialog-title"
              className="w-full max-w-lg rounded-xl border border-gray-200 bg-white p-5 shadow-xl dark:border-[#292929] dark:bg-[#000]"
            >
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-gray-100 pb-3 dark:border-gray-800">
                <h3
                  id="education-dialog-title"
                  className="text-base font-semibold text-gray-900 dark:text-white"
                >
                  {editingId ? "Edit education" : "Add education"}
                </h3>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Close education dialog"
                  className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="space-y-3.5">
                <label className="block">
                  <span className={modalLabelClass}>
                    School / College <span className="text-error-500">*</span>
                  </span>
                  <input
                    type="text"
                    value={draft.school}
                    onChange={(event) => {
                      setDraft((current) => ({
                        ...current,
                        school: event.target.value,
                      }));
                      setError("");
                    }}
                    placeholder="Ex: Anna University"
                    className={modalInputClass}
                  />
                </label>

                <label className="block">
                  <span className={modalLabelClass}>Degree</span>
                  <input
                    type="text"
                    value={draft.degree}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        degree: event.target.value,
                      }))
                    }
                    placeholder="Ex: Bachelor's"
                    className={modalInputClass}
                  />
                </label>

                <label className="block">
                  <span className={modalLabelClass}>Field of study</span>
                  <input
                    type="text"
                    value={draft.fieldOfStudy}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        fieldOfStudy: event.target.value,
                      }))
                    }
                    placeholder="Ex: Computer Science"
                    className={modalInputClass}
                  />
                </label>

                <div>
                  <span className={modalLabelClass}>Start date</span>
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      aria-label="Start month"
                      value={draft.startMonth}
                      onChange={(event) => {
                        setDraft((current) => ({
                          ...current,
                          startMonth: event.target.value,
                        }));
                        setError("");
                      }}
                      className={modalInputClass}
                    >
                      <option value="">Month</option>
                      {MONTHS.map((month) => (
                        <option key={month.value} value={month.value}>
                          {month.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Start year"
                      value={draft.startYear}
                      onChange={(event) => {
                        setDraft((current) => ({
                          ...current,
                          startYear: event.target.value,
                        }));
                        setError("");
                      }}
                      className={modalInputClass}
                    >
                      <option value="">Year</option>
                      {startYears.map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <span className={modalLabelClass}>End date (or expected)</span>
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      aria-label="End month"
                      value={draft.endMonth}
                      onChange={(event) => {
                        setDraft((current) => ({
                          ...current,
                          endMonth: event.target.value,
                        }));
                        setError("");
                      }}
                      className={modalInputClass}
                    >
                      <option value="">Month</option>
                      {MONTHS.map((month) => (
                        <option key={month.value} value={month.value}>
                          {month.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="End year"
                      value={draft.endYear}
                      onChange={(event) => {
                        setDraft((current) => ({
                          ...current,
                          endYear: event.target.value,
                        }));
                        setError("");
                      }}
                      className={modalInputClass}
                    >
                      <option value="">Year</option>
                      {endYears.map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {error && (
                  <p role="alert" className="text-xs text-red-600">
                    {error}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveEntry}
                    className="rounded-lg bg-[#00a6f4] px-3 py-2 text-xs font-medium text-white hover:bg-brand-600"
                  >
                    {editingId ? "Update" : "Save"}
                  </button>
                </div>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </div>
  );
}
