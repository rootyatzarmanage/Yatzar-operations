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
import { Building2, UserRoundCog, Wrench } from "lucide-react";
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
  const [activeType, setActiveType] = useState<
    "departments" | "reportingManagers" | "skills"
  >("departments");
  const [value, setValue] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [apiError, setApiError] = useState("");
  const [deleteReport, setDeleteReport] = useState<Awaited<ReturnType<typeof getOptionUsage>> | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [page, setPage] = useState(1);
  const [entriesPerPage, setEntriesPerPage] = useState(5);

  const refreshOptions = async () => {
    try {
      const [departmentOptions, managerOptions, skillOptions] = await Promise.all([
        listOptions("department"),
        listOptions("reporting_manager"),
        listOptions("skill"),
      ]);
      setDepartments(departmentOptions);
      setReportingManagers(managerOptions);
      setSkills(skillOptions);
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
    const option = [...departments, ...reportingManagers, ...skills].find((item) => item.id === optionId);
    if (!option) return;
    setActiveType(
      departments.some((item) => item.id === optionId)
        ? "departments"
        : skills.some((item) => item.id === optionId)
          ? "skills"
          : "reportingManagers",
    );
    setValue(option.value);
    setEditingId(option.id);
  }, [departments, reportingManagers, skills, location.search]);

  const clearActionUrl = () => {
    const params = new URLSearchParams(location.search);
    params.delete("option_id");
    params.delete("option_action");
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : "" }, { replace: true });
  };

  const typeLabel =
    activeType === "departments"
      ? "department"
      : activeType === "skills"
        ? "skill"
        : "reporting manager";
  const values =
    activeType === "departments"
      ? departments
      : activeType === "skills"
        ? skills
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
      if (editingId) await updateOption(editingId, trimmed);
      else
        await createOption(
          activeType === "departments"
            ? "department"
            : activeType === "skills"
              ? "skill"
              : "reporting_manager",
          trimmed,
        );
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
        <div className="flex gap-6 border-b border-gray-200 px-5 dark:border-gray-800" role="tablist" aria-label="Dropdown value type">
          {(["departments", "reportingManagers", "skills"] as const).map((type) => (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={activeType === type}
              onClick={() => {
                setActiveType(type);
                setValue("");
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
              ) : (
                <UserRoundCog size={16} aria-hidden="true" />
              )}
              {type === "departments"
                ? "Department"
                : type === "skills"
                  ? "Skills"
                  : "Reporting Manager"}
              <span className="app-tab-count">
                {type === "departments"
                  ? departments.length
                  : type === "skills"
                    ? skills.length
                    : reportingManagers.length}
              </span>
            </button>
          ))}
        </div>
        <div className="p-5">
          {canUpdate && <div className="flex flex-col gap-3 sm:flex-row">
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
          </div>}
          <div className="mt-5 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
            <table className="w-full min-w-[480px] text-start">
              <thead><tr>
                <th className="text-start">
                  {typeLabel === "department"
                    ? "Department"
                    : typeLabel === "skill"
                      ? "Skill"
                      : "Reporting manager"}
                </th>
                <th className="text-end">Actions</th>
              </tr></thead>
              <tbody>
                {visibleValues.map((item) => (
                  <tr key={item.id}>
                    <td>{item.value}</td>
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
                ))}
                {!visibleValues.length && <tr><td colSpan={2} className="text-center text-gray-500">No values found.</td></tr>}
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
