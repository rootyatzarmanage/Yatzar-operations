import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import {
  createOption,
  deleteOption,
  getOptionUsage,
  listOptions,
  updateOption,
  type DropdownOption,
} from "@/api/options";
import { EditIcon, TrashIcon } from "@/icons";
import { Building2, Plus, Trash2, UserRoundCog, Wallet, Wrench } from "lucide-react";
import type { PayrollLineItem } from "@/api/payroll";
import {
  formatMoney,
  parseSalaryTemplateItems,
  round2,
  validatePayrollLines,
} from "@/components/payroll/payrollMath";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { getVisiblePageNumbers } from "@/utils/pagination";

export default function Others() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canUpdate = hasPermission(user, "Teams", "update");
  const isAdmin = user?.role === "Super Admin" || user?.role === "Admin";
  const [departments, setDepartments] = useState<DropdownOption[]>([]);
  const [reportingManagers, setReportingManagers] = useState<DropdownOption[]>(
    [],
  );
  const [skills, setSkills] = useState<DropdownOption[]>([]);
  const [salaryTemplates, setSalaryTemplates] = useState<DropdownOption[]>([]);
  const [activeType, setActiveType] = useState<
    "departments" | "reportingManagers" | "skills" | "salaryTemplates"
  >("departments");
  const [value, setValue] = useState("");
  const [templateItems, setTemplateItems] = useState<PayrollLineItem[]>([
    { name: "Basic", amount: 0 },
    { name: "House rent allowance (HRA)", amount: 0 },
    { name: "Other allowance", amount: 0 },
  ]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [apiError, setApiError] = useState("");
  useAutoDismissMessage(apiError, setApiError, 6000);
  const [deleteReport, setDeleteReport] = useState<Awaited<ReturnType<typeof getOptionUsage>> | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [page, setPage] = useState(1);
  const [entriesPerPage, setEntriesPerPage] = useState(5);

  const refreshOptions = async () => {
    try {
      const [departmentOptions, managerOptions, skillOptions, templateOptions] =
        await Promise.all([
          listOptions("department"),
          listOptions("reporting_manager"),
          listOptions("skill"),
          listOptions("salary_template"),
        ]);
      setDepartments(departmentOptions);
      setReportingManagers(managerOptions);
      setSkills(skillOptions);
      setSalaryTemplates(templateOptions);
      setApiError("");
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : "Unable to load options.",
      );
    }
  };

  useEffect(() => {
    void refreshOptions();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const optionId = params.get("option_id");
    if (params.get("option_action") !== "edit" || !optionId) return;
    const option = [
      ...departments,
      ...reportingManagers,
      ...skills,
      ...salaryTemplates,
    ].find((item) => item.id === optionId);
    if (!option) return;
    const isTpl = salaryTemplates.some((item) => item.id === optionId);
    setActiveType(
      departments.some((item) => item.id === optionId)
        ? "departments"
        : skills.some((item) => item.id === optionId)
          ? "skills"
          : isTpl
            ? "salaryTemplates"
            : "reportingManagers",
    );
    setValue(option.value);
    if (isTpl) {
      const parsed = parseSalaryTemplateItems(option.description);
      setTemplateItems(
        parsed.length > 0
          ? parsed
          : [
              { name: "Basic", amount: 0 },
              { name: "House rent allowance (HRA)", amount: 0 },
              { name: "Other allowance", amount: 0 },
            ],
      );
    }
    setEditingId(option.id);
  }, [departments, reportingManagers, skills, salaryTemplates, location.search]);

  const clearActionUrl = () => {
    const params = new URLSearchParams(location.search);
    params.delete("option_id");
    params.delete("option_action");
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : "" }, { replace: true });
  };

  const defaultTemplateRows = (): PayrollLineItem[] => [
    { name: "Basic", amount: 0 },
    { name: "House rent allowance (HRA)", amount: 0 },
    { name: "Other allowance", amount: 0 },
  ];

  const typeLabel =
    activeType === "departments"
      ? "department"
      : activeType === "skills"
        ? "skill"
        : activeType === "salaryTemplates"
          ? "salary template"
          : "reporting manager";
  const values =
    activeType === "departments"
      ? departments
      : activeType === "skills"
        ? skills
        : activeType === "salaryTemplates"
          ? salaryTemplates
          : reportingManagers;
  const canDeleteActiveType = activeType === "skills" ? canUpdate && isAdmin : canUpdate;
  const totalPages = Math.max(1, Math.ceil(values.length / entriesPerPage));
  const currentPage = Math.min(page, totalPages);
  const visibleValues = values.slice((currentPage - 1) * entriesPerPage, currentPage * entriesPerPage);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const saveValue = async () => {
    if (!canUpdate) return;
    const trimmed = value.trim();
    if (!trimmed) return;
    try {
      if (activeType === "salaryTemplates") {
        const lineErr = validatePayrollLines(templateItems, true);
        if (lineErr) {
          setApiError(lineErr);
          return;
        }
        const cleaned = templateItems.map((row) => ({
          name: row.name.trim().replace(/\s+/g, " "),
          amount: round2(row.amount),
        }));
        const descriptionJson = JSON.stringify(cleaned);
        if (editingId) {
          await updateOption(editingId, trimmed, descriptionJson);
        } else {
          await createOption("salary_template", trimmed, descriptionJson);
        }
        setTemplateItems(defaultTemplateRows());
      } else if (editingId) {
        await updateOption(editingId, trimmed);
      } else {
        await createOption(
          activeType === "departments"
            ? "department"
            : activeType === "skills"
              ? "skill"
              : "reporting_manager",
          trimmed,
        );
      }
      await refreshOptions();
      setValue("");
      setEditingId(null);
      clearActionUrl();
      setPage(1);
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : "Unable to save option.",
      );
    }
  };

  const confirmDelete = async () => {
    if (!deleteReport || !canUpdate || (deleteReport.kind === "skill" && !isAdmin)) return;
    setDeleting(true);
    try {
      await deleteOption(deleteReport.option_id);
      setDeleteReport(null);
      await refreshOptions();
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Unable to delete option.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageMeta
        title="Others | Yatzar Operations"
        description="Manage team dropdown values"
      />
      <PageBreadcrumb pageTitle="Others" />
      {apiError && (
        <p className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600">
          {apiError}
        </p>
      )}
      <section className="w-full rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
        <div className="border-b border-gray-200 p-5 dark:border-gray-800">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Dropdown Values
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Manage the values available in the team form.
          </p>
        </div>
        <div className="flex flex-wrap gap-6 border-b border-gray-200 px-5 dark:border-gray-800" role="tablist" aria-label="Dropdown value type">
          {(["departments", "reportingManagers", "skills", "salaryTemplates"] as const).map((type) => (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={activeType === type}
              onClick={() => {
                setActiveType(type);
                setValue("");
                setTemplateItems(defaultTemplateRows());
                setEditingId(null);
                setPage(1);
                clearActionUrl();
              }}
              className="app-tab"
            >
              {type === "departments" ? (
                <Building2 size={16} aria-hidden="true" />
              ) : type === "skills" ? (
                <Wrench size={16} aria-hidden="true" />
              ) : type === "salaryTemplates" ? (
                <Wallet size={16} aria-hidden="true" />
              ) : (
                <UserRoundCog size={16} aria-hidden="true" />
              )}
              {type === "departments"
                ? "Department"
                : type === "skills"
                  ? "Skills"
                  : type === "salaryTemplates"
                    ? "Salary Templates"
                    : "Reporting Manager"}
              <span className="app-tab-count">
                {type === "departments"
                  ? departments.length
                  : type === "skills"
                    ? skills.length
                    : type === "salaryTemplates"
                      ? salaryTemplates.length
                      : reportingManagers.length}
              </span>
            </button>
          ))}
        </div>
        <div className="p-5">
          {canUpdate && activeType === "salaryTemplates" ? (
            <div className="space-y-4 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  className="h-11 min-w-0 flex-1 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 shadow-theme-xs dark:border-gray-800 dark:text-white/90"
                  placeholder="Enter template name (e.g. Engineering)"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setTemplateItems((prev) => [...prev, { name: "", amount: 0 }])
                    }
                    className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#00a6f4] px-3 text-xs font-medium text-[#0877ad] hover:bg-[#eff9ff] dark:border-[#00a6f4]/50 dark:text-[#66ceff] dark:hover:bg-[#00a6f4]/10"
                  >
                    <Plus className="size-3.5" /> Add earning
                  </button>
                  {editingId !== null ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setValue("");
                        setTemplateItems(defaultTemplateRows());
                        clearActionUrl();
                      }}
                      className="h-11 rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      Cancel
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void saveValue()}
                    className="h-11 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600"
                  >
                    {editingId === null ? "Add template" : "Update template"}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800/60 dark:text-gray-400">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Earning name</th>
                      <th className="w-44 px-3 py-2 text-right font-medium">Amount (₹)</th>
                      <th className="w-12 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {templateItems.map((row, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={row.name}
                            maxLength={64}
                            placeholder="Component name"
                            onChange={(e) =>
                              setTemplateItems((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, name: e.target.value } : it,
                                ),
                              )
                            }
                            className="h-9 w-full rounded-md border border-gray-200 bg-transparent px-2.5 text-sm dark:border-gray-700 dark:text-white"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={row.amount}
                            onChange={(e) =>
                              setTemplateItems((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? { ...it, amount: Math.max(0, Number(e.target.value) || 0) }
                                    : it,
                                ),
                              )
                            }
                            className="h-9 w-full rounded-md border border-gray-200 bg-transparent px-2.5 text-right text-sm tabular-nums dark:border-gray-700 dark:text-white"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setTemplateItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Remove earning"
                            className="rounded p-1 text-gray-400 hover:text-red-600"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-gray-50/80 font-semibold dark:bg-gray-800/40">
                      <td className="px-3 py-2.5">Monthly gross</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatMoney(
                          templateItems.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
                        )}
                      </td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : canUpdate ? (
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                value={value}
                onChange={(event) => setValue(event.target.value)}
                className="h-14 min-w-0 flex-1 rounded-lg border border-gray-200 bg-transparent px-3 text-base text-gray-800 shadow-theme-xs sm:h-11 sm:text-sm dark:border-gray-800 dark:text-white/90"
                placeholder={`Enter ${typeLabel}`}
              />
              <button
                type="button"
                onClick={saveValue}
                className="h-11 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600"
              >
                {editingId === null ? "Add" : "Update"}
              </button>
            </div>
          ) : null}
          <div className="mt-5 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
            <table className="w-full min-w-[480px] text-start">
              <thead><tr>
                <th className="text-start">
                  {typeLabel === "department"
                    ? "Department"
                    : typeLabel === "skill"
                      ? "Skill"
                      : typeLabel === "salary template"
                        ? "Template"
                        : "Reporting manager"}
                </th>
                {activeType === "salaryTemplates" ? (
                  <>
                    <th className="text-start">Components</th>
                    <th className="text-end">Monthly Gross</th>
                  </>
                ) : null}
                <th className="text-end">Actions</th>
              </tr></thead>
              <tbody>
                {visibleValues.map((item) => {
                  const parsedItems =
                    activeType === "salaryTemplates"
                      ? parseSalaryTemplateItems(item.description)
                      : [];
                  const gross = parsedItems.reduce((s, r) => s + r.amount, 0);
                  return (
                  <tr key={item.id}>
                    <td className="font-medium">{item.value}</td>
                    {activeType === "salaryTemplates" ? (
                      <>
                        <td className="text-xs text-gray-500 dark:text-gray-400">
                          {parsedItems.length
                            ? parsedItems
                                .map((c) => `${c.name}: ${formatMoney(c.amount)}`)
                                .join(" · ")
                            : "—"}
                        </td>
                        <td className="text-end font-semibold tabular-nums">
                          {formatMoney(gross)}
                        </td>
                      </>
                    ) : null}
                    <td className="text-end">
                      <div className="flex items-center justify-end gap-1">
                {canUpdate && <Link
                    to={{ pathname: location.pathname, search: `?option_id=${encodeURIComponent(item.id)}&option_action=edit` }}
                    className="action-icon rounded-md p-1.5"
                    aria-label={`Edit ${item.value}`}
                    title="Edit"
                  >
                    <EditIcon className="size-4" />
                  </Link>}
                  {canDeleteActiveType && <button
                    type="button"
                    onClick={() =>
                      void getOptionUsage(item.id)
                        .then(setDeleteReport)
                        .catch((error: unknown) =>
                          setApiError(error instanceof Error ? error.message : "Unable to load option usage."),
                        )
                    }
                    className="rounded-md p-1.5 text-error-500 hover:bg-error-50 dark:text-error-400 dark:hover:bg-error-500/10"
                    aria-label={`Delete ${item.value}`}
                    title="Delete"
                  >
                    <TrashIcon className="size-4" />
                  </button>}
                </div>
                    </td>
                  </tr>
                  );
                })}
                {!visibleValues.length && (
                  <tr>
                    <td
                      colSpan={activeType === "salaryTemplates" ? 4 : 2}
                      className="text-center text-gray-500"
                    >
                      No values found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {values.length > 0 && (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm text-gray-500 dark:text-gray-400">
                Total Records <b className="text-gray-800 dark:text-white/90">{values.length}</b>
              </span>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <label className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  Show
                  <select
                    value={entriesPerPage}
                    onChange={(event) => {
                      setEntriesPerPage(Number(event.target.value));
                      setPage(1);
                    }}
                    className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
                  >
                    {[5, 10, 25].map((size) => <option key={size} value={size}>{size}</option>)}
                  </select>
                  entries
                </label>
                <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Previous</button>
                {pageNumbers.map((pageNumber) => (
                  <button key={pageNumber} type="button" onClick={() => setPage(pageNumber)} aria-current={currentPage === pageNumber ? "page" : undefined} className={`size-9 rounded-lg border text-sm ${currentPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-300"}`}>
                    {pageNumber}
                  </button>
                ))}
                <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:opacity-40 dark:border-gray-800 dark:text-gray-300">Next</button>
              </div>
            </div>
          )}
        </div>
      </section>
      {deleteReport && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4">
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-option-title" aria-describedby="delete-option-description" className="w-full max-w-lg rounded-xl border border-gray-200 bg-white p-5 shadow-xl dark:border-gray-700 dark:bg-gray-900">
            <h2 id="delete-option-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">Delete {deleteReport.value}?</h2>
            <p id="delete-option-description" className="mt-2 text-sm text-gray-500 dark:text-gray-400">
              {(() => {
                const kindLabel =
                  deleteReport.kind === "department"
                    ? "department"
                    : deleteReport.kind === "skill"
                      ? "skill"
                      : deleteReport.kind === "salary_template"
                        ? "salary template"
                        : "reporting manager";
                return deleteReport.employees.length
                  ? `This ${kindLabel} is currently used by ${deleteReport.employees.length} employee${deleteReport.employees.length === 1 ? "" : "s"}. Their saved records will remain unchanged.`
                  : `No current employee records use this ${kindLabel}.`;
              })()}
            </p>
            {deleteReport.employees.length > 0 && (
              <div className="mt-4 max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                {deleteReport.employees.map((employee) => (
                  <div key={employee.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                    <span className="font-medium text-gray-800 dark:text-white/90">{employee.name}</span>
                    <span className="text-gray-500 dark:text-gray-400">{employee.employee_code}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={deleting} onClick={() => setDeleteReport(null)} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">Cancel</button>
              <button type="button" disabled={deleting} onClick={() => void confirmDelete()} className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-wait disabled:opacity-60">{deleting ? "Deleting..." : "Delete"}</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
