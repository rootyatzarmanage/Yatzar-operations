import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import {
  submitEmployeeRecord,
  deleteEmployee,
  getEmployee,
  listEmployees,
  uploadEmployeeFile,
  type EmployeeRecord,
} from "@/api/employees";
import { listRoleOptions } from "@/api/roles";
import { createOrGetOption, deleteOption, listOptions, type DropdownOption } from "@/api/options";
import { listWorkspaces } from "@/api/workspaces";
import {
  getEmployeeWorkspaceIds,
  setEmployeeWorkspaceIds,
} from "@/utils/workspaceAccess";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { useClickOutside } from "@/hooks/useClickOutside";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { usePageView } from "@/hooks/usePageQuery";
import { listCountries, listDistricts, listStates } from "@/api/locations";
import {
  saveEmployeeDraft,
  listEmployeeDrafts,
  deleteEmployeeDraft,
  type EmployeeDraft,
} from "@/api/employeeDrafts";
import { FieldControl } from "@/components/teams/EmployeeFormControls";
import EmployeeTimeline from "@/components/teams/EmployeeTimeline";
import { EmployeeDocumentDownload } from "@/components/teams/EmployeeDocumentDownload";
import {
  employeeDocumentsFields,
  employeeDocumentTypes,
  employeeFileTypes,
  showEmployeeField,
  statutoryFields,
  type Field,
} from "@/components/teams/employeeFormConfig";
import { EditIcon, TrashIcon, UsersIcon, ContactsIcon, GridIcon, WorkspaceIcon, ShieldIcon } from "@/icons";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { ApiValidationError } from "@/api/client";
import { getStorageFileUrl } from "@/api/storage";
import {
  getPayrollProfile,
  savePayrollProfile,
  type PayrollLineItem,
  type PayrollProfile,
  type PayrollSalaryHistoryItem,
} from "@/api/payroll";
import {
  SALARY_TEMPLATES,
  type SalaryTemplateOption,
  buildSalaryTemplateOptions,
  defaultEarningsFromProfile,
  formatMoney,
  formatMonthLabel,
  matchSalaryTemplateName,
  round2,
  validatePayrollLines,
} from "@/components/payroll/payrollMath";
import { Eye, Filter, Mail as MailIcon, Plus, Trash2, Wallet } from "lucide-react";

type Team = {
  id: string;
  code: string;
  name: string;
  type: string;
  department: string;
  location: string;
  status: string;
  email: string;
};
type TeamFormValues = Record<string, string>;

function getEmployeeFileUrl(path: string) {
  return getStorageFileUrl(path);
}

const fieldGroups: {
  label: string;
  icon: React.FC<React.SVGProps<SVGSVGElement>>;
  fields: Field[];
}[] = [
  {
    label: "Identity & Registration",
    icon: UsersIcon,
    fields: [
      {
        name: "employee_code",
        label: "Employee code",
        required: true,
        description: "Auto-generated unique code",
      },
      {
        name: "employee_name",
        label: "Employee name",
        required: true,
      },
      {
        name: "display_name",
        label: "Display name",
      },
      {
        name: "employee_type",
        label: "Employee type",
        required: true,
        options: ["Full-time", "Part-time", "Contract", "Intern"],
        searchable: false,
      },
      {
        name: "date_of_birth",
        label: "Date of birth",
        type: "date",
        required: true,
      },
      {
        name: "gender",
        label: "Gender",
        type: "radio",
        required: true,
        options: ["Male", "Female", "Other"],
      },
      {
        name: "blood_group",
        label: "Blood group",
        options: ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"],
        searchable: false,
      },
      {
        name: "marital_status",
        label: "Marital status",
        options: ["Unmarried", "Single", "Married", "Divorced", "Widowed"],
        searchable: false,
      },
      {
        name: "photo",
        label: "Profile photo",
        type: "file",
        description: "Use a clear photo for the employee’s profile and selfie check-in.",
      },
    ],
  },
  {
    label: "Contact Details",
    icon: ContactsIcon,
    fields: [
      {
        name: "mobile_number",
        label: "Mobile number",
        type: "number",
        required: true,
        description: "Primary contact number",
      },
      {
        name: "alternate_phone",
        label: "Alternate phone",
        type: "number",
      },
      {
        name: "email",
        label: "Email",
        type: "email",
        required: true,
        description: "Personal email, validated format",
      },
      {
        name: "emergency_contact_name",
        label: "Emergency contact name",
      },
      {
        name: "emergency_contact_number",
        label: "Emergency contact number",
        type: "number",
      },
    ],
  },
  {
    label: "Address",
    icon: GridIcon,
    fields: [
      {
        name: "address_line1",
        label: "Address line 1",
        required: true,
      },
      { name: "address_line2", label: "Address line 2" },
      { name: "country", label: "Country", required: true, options: [] },
      {
        name: "state",
        label: "State",
        required: true,
        options: [],
      },
      {
        name: "district",
        label: "District",
        required: true,
        options: [],
      },
      {
        name: "pincode",
        label: "Pincode",
        type: "number",
        required: true,
      },
      {
        name: "permanent_address",
        label: "Permanent address",
        type: "conditional-address",
      },
    ],
  },
  {
    label: "Employment Details",
    icon: WorkspaceIcon,
    fields: [
      {
        name: "date_of_joining",
        label: "Date of joining",
        type: "date",
        required: true,
      },
      {
        name: "department",
        label: "Department",
        required: true,
        options: [],
        searchable: false,
      },
      {
        name: "designation",
        label: "Designation",
        required: true,
      },
      {
        name: "reporting_manager",
        label: "Reporting manager",
        options: [],
        searchable: false,
      },
      {
        name: "work_location",
        label: "Work location",
        required: true,
        options: ["Coimbatore"],
        searchable: false,
      },
      {
        name: "employment_status",
        label: "Employment status",
        required: true,
        options: ["Active", "Inactive"],
        searchable: false,
      },
    ],
  },
  {
    label: "Statutory / Compliance",
    icon: ShieldIcon,
    fields: statutoryFields,
  },
  {
    label: "Payment Structure",
    icon: Wallet,
    fields: [
      {
        name: "salary_company",
        label: "Company name",
        required: true,
      },
      {
        name: "salary_cin",
        label: "CIN",
      },
      {
        name: "salary_signatory",
        label: "Prepared by",
        required: true,
      },
      {
        name: "salary_epf",
        label: "Employee PF (₹)",
        type: "number",
      },
      {
        name: "salary_esi",
        label: "ESI (₹)",
        type: "number",
      },
      {
        name: "salary_pt",
        label: "Professional tax (₹)",
        type: "number",
      },
      {
        name: "salary_tds",
        label: "Income tax / TDS (₹)",
        type: "number",
      },
    ],
  },
  {
    label: "Mails",
    icon: MailIcon,
    fields: [
      { name: "smtp_mailer", label: "Mailer", options: ["smtp"], searchable: false },
      { name: "smtp_host", label: "Host" },
      { name: "smtp_port", label: "Port", type: "number" },
      { name: "smtp_username", label: "Username" },
      { name: "smtp_password", label: "Password", type: "password-toggle", placeholder: "SMTP password", description: "Password is encrypted and never shown after saving. Leave blank to keep the current password." },
      { name: "smtp_encryption", label: "Encryption", options: ["TLS", "SSL", "none"], searchable: false },
      { name: "smtp_from_address", label: "From Address", type: "email" },
      { name: "smtp_from_name", label: "From Name" },
      { name: "smtp_status", label: "Status", options: ["Enabled", "Disabled"], searchable: false },
    ],
  },
  {
    label: "Documents / Other",
    icon: GridIcon,
    fields: employeeDocumentsFields,
  },
  {
    label: "Login & Access",
    icon: ShieldIcon,
    fields: [
      {
        name: "login_email",
        label: "Login email",
        type: "email",
        required: true,
      },
      {
        name: "username",
        label: "Username",
        required: true,
      },
      {
        name: "password",
        label: "Password",
        type: "password-toggle",
        required: true,
      },
      {
        name: "role",
        label: "Role",
        required: true,
        options: [
          "Super Admin",
          "Admin",
          "Manager",
          "Team Leader",
          "Accountant",
          "Employee",
          "Viewer",
        ],
        searchable: false,
      },
      {
        name: "workspace_ids",
        label: "Workspace",
        searchable: false,
        type: "multi-select",
      },
      {
        name: "is_active",
        label: "Active account",
        type: "checkbox",
        required: true,
      },
    ],
  },
];

function currentPayrollMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function defaultSalaryLines(): PayrollLineItem[] {
  return [
    { name: "Basic", amount: 0 },
    { name: "House rent allowance (HRA)", amount: 0 },
    { name: "Other allowance", amount: 0 },
  ];
}

const DEFAULT_SALARY_VALUES: Record<string, string> = {
  salary_company: "Yatzar Creations Pvt. Ltd.",
  salary_cin: "",
  salary_signatory: "Payroll Administrator",
  salary_epf: "0",
  salary_esi: "0",
  salary_pt: "0",
  salary_tds: "0",
};

function salaryProfileToFormValues(profile: PayrollProfile | null): Record<string, string> {
  if (!profile) return { ...DEFAULT_SALARY_VALUES };
  return {
    salary_company: profile.company || DEFAULT_SALARY_VALUES.salary_company,
    salary_cin: profile.cin || "",
    salary_signatory: profile.signatory || DEFAULT_SALARY_VALUES.salary_signatory,
    salary_epf: String(profile.epf ?? 0),
    salary_esi: String(profile.esi ?? 0),
    salary_pt: String(profile.pt ?? 0),
    salary_tds: String(profile.tds ?? 0),
  };
}

function toMoneyNumber(value: string | undefined): number {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100) / 100;
}

function formValuesToSalaryProfile(
  values: TeamFormValues,
  earnings: PayrollLineItem[],
  effectiveMonth: string,
  salaryHistory: PayrollSalaryHistoryItem[],
  salaryTemplate: string,
): PayrollProfile {
  const cleanEarnings = earnings.map((row) => ({
    name: row.name.trim().replace(/\s+/g, " ") || "Component",
    amount: round2(row.amount),
  }));
  let basic = 0;
  let hra = 0;
  let allowance = 0;
  for (const row of cleanEarnings) {
    const lower = row.name.toLowerCase();
    if (lower === "basic") basic += row.amount;
    else if (
      lower === "hra" ||
      lower === "house rent allowance (hra)" ||
      lower === "house rent allowance"
    ) {
      hra += row.amount;
    } else {
      allowance += row.amount;
    }
  }
  return {
    company: (values.salary_company ?? "").trim() || DEFAULT_SALARY_VALUES.salary_company,
    cin: (values.salary_cin ?? "").trim(),
    signatory: (values.salary_signatory ?? "").trim() || DEFAULT_SALARY_VALUES.salary_signatory,
    signature: null,
    basic: round2(basic),
    hra: round2(hra),
    allowance: round2(allowance),
    epf: toMoneyNumber(values.salary_epf),
    esi: toMoneyNumber(values.salary_esi),
    pt: toMoneyNumber(values.salary_pt),
    tds: toMoneyNumber(values.salary_tds),
    effective_month: effectiveMonth || currentPayrollMonth(),
    salary_template: salaryTemplate.trim() || null,
    earnings: cleanEarnings,
    salary_history: salaryHistory,
  };
}

function employeeToFormValues(employee: EmployeeRecord): TeamFormValues {
  const values = Object.fromEntries(
    fieldGroups
      .flatMap((group) => group.fields)
      .map((field) => [field.name, String(employee[field.name] ?? "")]),
  );
  values.smtp_mailer ||= "smtp";
  values.smtp_port ||= "587";
  values.smtp_encryption ||= "TLS";
  values.smtp_status ||= "Disabled";
  if (values.employment_status) {
    values.is_active = values.employment_status.trim().toLowerCase() === "active" ? "true" : "false";
  }
  Object.entries(DEFAULT_SALARY_VALUES).forEach(([key, defVal]) => {
    values[key] ||= defVal;
  });
  const workspaceIds = getEmployeeWorkspaceIds(String(employee.login_email ?? ""));
  if (workspaceIds) values.workspace_ids = workspaceIds.join(",");
  return values;
}

const inputClass =
  "h-11 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-base text-gray-800 shadow-theme-xs outline-none transition focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 sm:text-sm dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:focus:border-brand-800";

export default function Teams() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user, refreshUser } = useAuth();
  const canManageMail = user?.role === "Super Admin" || user?.role === "Admin";
  const canManageSalary = user?.role === "Super Admin";
  const visibleFieldGroups = fieldGroups.filter((group) => {
    if (group.label === "Mails" && !canManageMail) return false;
    if (group.label === "Payment Structure" && !canManageSalary) return false;
    return true;
  });
  const canView = hasPermission(user, "Teams", "view");
  const canCreate = hasPermission(user, "Teams", "create");
  const canUpdate = hasPermission(user, "Teams", "update");
  const canDelete = hasPermission(user, "Teams", "delete");
  const isAdmin = user?.role === "Super Admin" || user?.role === "Admin";
  const canLoadRoleOptions = isAdmin;
  const [isCreating, setIsCreating] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  useClickOutside(filterRef, () => setIsFilterOpen(false), isFilterOpen);
  const [teams, setTeams] = useState<Team[]>([]);
  const [apiError, setApiError] = useState("");
  useAutoDismissMessage(apiError, setApiError, 6000);
  const [successMessage, setSuccessMessage] = useState("");
  useAutoDismissMessage(successMessage, setSuccessMessage);
  const [, setIsLoading] = useState(true);
  const [formValues, setFormValues] = useState<TeamFormValues>({});
  const accountNumber = formValues.account_number?.trim();
  const accountNumbersMatch = Boolean(accountNumber && accountNumber === formValues.confirm_account_number?.trim());
  const [editingEmployeeId, setEditingEmployeeId] = useState<string | null>(null);
  const savedPhotoOnLoad = useRef<string | null>(null);
  const [isLoadingEmployee, setIsLoadingEmployee] = useState(false);
  const [nextEmployeeCodeNumber, setNextEmployeeCodeNumber] = useState<
    number | null
  >(null);
  const [isDifferentAddress, setIsDifferentAddress] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<Record<string, File>>({});
  const [selectedFilePreviewUrls, setSelectedFilePreviewUrls] = useState<Record<string, string>>({});
  const selectedFilePreviewUrlsRef = useRef<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const saveLock = useRef(false);
  const [validationErrors, setValidationErrors] = useState<
    Record<string, string>
  >({});
  const [sortKey, setSortKey] = useState<keyof Team>("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Team | null>(null);
  const [previewTab, setPreviewTab] = usePageView("employee_tab", ["overview", "timeline"], "overview");
  const [previewEmployee, setPreviewEmployee] = useState<EmployeeRecord | null>(null);
  const [previewSalaryProfile, setPreviewSalaryProfile] = useState<PayrollProfile | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [salaryEarnings, setSalaryEarnings] = useState<PayrollLineItem[]>(defaultSalaryLines);
  const [salaryTemplate, setSalaryTemplate] = useState("");
  const [salaryEffectiveMonth, setSalaryEffectiveMonth] = useState(currentPayrollMonth);
  const [salaryHistory, setSalaryHistory] = useState<PayrollSalaryHistoryItem[]>([]);
  const [salaryComponentError, setSalaryComponentError] = useState("");
  const [confirmAction, setConfirmAction] = useState<"create" | "update" | "draft" | null>(null);
  const [departments, setDepartments] = useState<string[]>([]);
  const [reportingManagers, setReportingManagers] = useState<string[]>([]);
  const [skillOptionItems, setSkillOptionItems] = useState<DropdownOption[]>([]);
  const [salaryTemplateOptions, setSalaryTemplateOptions] = useState<
    SalaryTemplateOption[]
  >(() =>
    SALARY_TEMPLATES.map((t) => ({
      id: t.id,
      name: t.label.split(" · ")[0],
      label: t.label,
      items: t.items,
      monthlyGross: t.items.reduce((s, r) => s + r.amount, 0),
    })),
  );
  const [roleOptions, setRoleOptions] = useState<string[]>([]);
  const [workspaceOptions, setWorkspaceOptions] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [countries, setCountries] = useState<string[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [districts, setDistricts] = useState<string[]>([]);
  const [permStates, setPermStates] = useState<string[]>([]);
  const [permDistricts, setPermDistricts] = useState<string[]>([]);
  // Draft support
  const [drafts, setDrafts] = useState<EmployeeDraft[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [pendingEmployeeId, setPendingEmployeeId] = useState<string | null>(null);
  const formEmployeeId = editingEmployeeId ?? pendingEmployeeId ?? draftId;
  const handledEmployeeAction = useRef<string | null>(null);
  const clearEmployeeActionUrl = () => {
    const params = new URLSearchParams(location.search);
    handledEmployeeAction.current = null;
    setConfirmAction(null);
    setIsLoadingEmployee(false);
    setIsLoadingPreview(false);
    if (!params.has("employee_id") && !params.has("employee_action")) return;
    params.delete("employee_id");
    params.delete("employee_action");
    params.delete("employee_tab");
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : "" }, { replace: true });
  };
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const employeeId = params.get("employee_id");
    const action = params.get("employee_action");
    if (!employeeId || (action !== "view" && action !== "edit")) {
      handledEmployeeAction.current = null;
      return;
    }
    const actionKey = `${employeeId}:${action}`;
    if (handledEmployeeAction.current === actionKey) return;
    handledEmployeeAction.current = actionKey;
    setApiError("");
    if (action === "view") {
      setIsCreating(false);
      setIsLoadingPreview(true);
      void Promise.all([
        getEmployee(employeeId),
        canManageSalary ? getPayrollProfile(employeeId).catch(() => null) : Promise.resolve(null),
      ])
        .then(([employee, salaryProfile]) => {
          if (handledEmployeeAction.current !== actionKey) return;
          setPreviewSalaryProfile(salaryProfile);
          setPreviewEmployee({
            ...employee,
            ...salaryProfileToFormValues(salaryProfile),
          });
        })
        .catch((error) => {
          if (handledEmployeeAction.current === actionKey) {
            setApiError(error instanceof Error ? error.message : "Unable to load employee details.");
          }
        })
        .finally(() => {
          if (handledEmployeeAction.current === actionKey) setIsLoadingPreview(false);
        });
      return;
    }
    setPreviewEmployee(null);
    setPreviewSalaryProfile(null);
    setSuccessMessage("");
    setDraftId(null);
    setPendingEmployeeId(null);
    setEditingEmployeeId(employeeId);
    savedPhotoOnLoad.current = null;
    setConfirmAction(null);
    setIsLoadingEmployee(true);
    setIsCreating(true);
    setValidationErrors({});
    setSalaryComponentError("");
    setActiveTab(0);
    void Promise.all([
      getEmployee(employeeId),
      canManageSalary ? getPayrollProfile(employeeId).catch(() => null) : Promise.resolve(null),
      canManageSalary ? listOptions("salary_template").catch(() => []) : Promise.resolve([]),
    ])
      .then(([employee, salaryProfile, templateRows]) => {
        if (handledEmployeeAction.current !== actionKey) return;
        const loadedTemplates =
          templateRows.length > 0
            ? buildSalaryTemplateOptions(templateRows)
            : salaryTemplateOptions;
        if (templateRows.length > 0) {
          setSalaryTemplateOptions(loadedTemplates);
        }
        const loadedEarnings = salaryProfile
          ? defaultEarningsFromProfile(salaryProfile)
          : defaultSalaryLines();
        const savedTemplate =
          salaryProfile?.salary_template?.trim() ||
          matchSalaryTemplateName(loadedEarnings, loadedTemplates);
        setFormValues({
          ...employeeToFormValues(employee),
          ...salaryProfileToFormValues(salaryProfile),
          // Passwords are never returned by the API. Keep this input empty on
          // edit so stale/local values cannot be displayed as a saved password.
          password: "",
        });
        setSalaryEarnings(loadedEarnings);
        setSalaryEffectiveMonth(
          salaryProfile?.effective_month || currentPayrollMonth(),
        );
        setSalaryHistory(salaryProfile?.salary_history ?? []);
        setSalaryTemplate(savedTemplate);
        savedPhotoOnLoad.current = employee.photo ?? null;
        setIsDifferentAddress(Boolean(employee.permanent_address_line1));
      })
      .catch((error) => {
        if (handledEmployeeAction.current !== actionKey) return;
        setIsCreating(false);
        setEditingEmployeeId(null);
        setApiError(error instanceof Error ? error.message : "Unable to load employee details.");
      })
      .finally(() => {
        if (handledEmployeeAction.current === actionKey) setIsLoadingEmployee(false);
      });
  }, [location.search, canManageSalary]);
  useEffect(() => () => {
    Object.values(selectedFilePreviewUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    selectedFilePreviewUrlsRef.current = {};
  }, []);

  const updateFile = (name: string, file: File | null) => {
    setValidationErrors((current) => {
      const next = { ...current };
      delete next[name];
      return next;
    });
    const nextPreviewUrls = { ...selectedFilePreviewUrlsRef.current };
    const previousPreviewUrl = nextPreviewUrls[name];
    if (previousPreviewUrl) URL.revokeObjectURL(previousPreviewUrl);
    if (file) {
      nextPreviewUrls[name] = URL.createObjectURL(file);
    } else {
      delete nextPreviewUrls[name];
    }
    selectedFilePreviewUrlsRef.current = nextPreviewUrls;
    setSelectedFilePreviewUrls(nextPreviewUrls);

    setSelectedFiles((current) => {
      const next = { ...current };
      if (file) next[name] = file;
      else delete next[name];
      return next;
    });
  };

  const clearSelectedFiles = () => {
    Object.values(selectedFilePreviewUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    selectedFilePreviewUrlsRef.current = {};
    setSelectedFilePreviewUrls({});
    setSelectedFiles({});
  };

  const typeOptions = [...new Set(teams.map((team) => team.type).filter(Boolean))]
    .sort((first, second) => first.localeCompare(second));
  const departmentOptions = [...new Set(teams.map((team) => team.department).filter(Boolean))]
    .sort((first, second) => first.localeCompare(second));
  const filteredTeams = teams.filter((team) =>
    Object.values(team).some((value) =>
      value.toLowerCase().includes(search.toLowerCase()),
    ) &&
    (!typeFilter || team.type === typeFilter) &&
    (!departmentFilter || team.department === departmentFilter),
  );
  const activeFilterCount = [typeFilter, departmentFilter].filter(Boolean).length;
  const sortedTeams = [...filteredTeams].sort((first, second) => {
    const firstIsActive = first.status.trim().toLowerCase() === "active";
    const secondIsActive = second.status.trim().toLowerCase() === "active";
    if (firstIsActive !== secondIsActive) return firstIsActive ? -1 : 1;
    const comparison = first[sortKey].localeCompare(second[sortKey]);
    return sortDirection === "asc" ? comparison : -comparison;
  });
  const totalPages = Math.max(1, Math.ceil(sortedTeams.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const pagedTeams = sortedTeams.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const allVisibleSelected =
    pagedTeams.length > 0 &&
    pagedTeams.every((team) => selectedCodes.includes(team.code));
  const selectedCount = selectedCodes.filter((code) =>
    teams.some((team) => team.code === code),
  ).length;

  const applyEmployeeRecords = (records: EmployeeRecord[]) => {
    const currentYear = new Date().getFullYear();
    const nextNumber = records.reduce((highest, employee) => {
      const match = employee.employee_code.match(
        new RegExp(`^EMP-${currentYear}-(\\d+)$`),
      );
      return match
        ? Math.max(highest, Number.parseInt(match[1], 10))
        : highest;
    }, 0);
    setNextEmployeeCodeNumber((current) =>
      current === null ? nextNumber + 1 : Math.max(current, nextNumber + 1),
    );
    setTeams(
      records
        .filter((employee) => employee.status === 1)
        .map((employee) => ({
          id: employee.id,
          code: employee.employee_code,
          name: employee.employee_name || employee.display_name || employee.username || "",
          type: employee.employee_type || "",
          department: employee.department || "",
          location: employee.work_location || "",
          status: employee.employment_status || "",
          email: employee.login_email || employee.email || "",
        })),
    );
  };

  const refreshEmployees = async () => {
    setIsLoading(true);
    try {
      applyEmployeeRecords(await listEmployees());
      setApiError("");
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : "Unable to load employees.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const refreshDrafts = async () => {
    try {
      setDrafts(await listEmployeeDrafts());
    } catch {
      setDrafts([]);
    }
  };

  useEffect(() => {
    void refreshEmployees();
  }, []);

  useEffect(() => {
    void listWorkspaces()
      .then((workspaces) => setWorkspaceOptions(workspaces))
      .catch(() => setWorkspaceOptions([]));
  }, []);

  useEffect(() => {
    void refreshDrafts();
  }, []);

  useEffect(() => {
    if (!canLoadRoleOptions) return;
    void listRoleOptions()
      .then((roles) => setRoleOptions(roles.map((role) => role.name)))
      .catch(() => setRoleOptions([]));
  }, [canLoadRoleOptions]);

  useEffect(() => {
    void listCountries()
      .then(setCountries)
      .catch(() => setCountries([]));
  }, []);

  useEffect(() => {
    const country = formValues.country;
    if (!country) return setStates([]);
    void listStates(country)
      .then(setStates)
      .catch(() => setStates([]));
  }, [formValues.country]);

  useEffect(() => {
    const country = formValues.country;
    const state = formValues.state;
    if (!country || !state) return setDistricts([]);
    void listDistricts(country, state)
      .then(setDistricts)
      .catch(() => setDistricts([]));
  }, [formValues.country, formValues.state]);

  useEffect(() => {
    void Promise.all([
      listOptions("department"),
      listOptions("reporting_manager"),
      listOptions("skill"),
      listOptions("salary_template"),
    ])
      .then(([departmentOptions, managerOptions, skills, templates]) => {
        setDepartments(departmentOptions.map((option) => option.value));
        setReportingManagers(managerOptions.map((option) => option.value));
        setSkillOptionItems(skills);
        if (templates.length > 0) {
          setSalaryTemplateOptions(buildSalaryTemplateOptions(templates));
        }
      })
      .catch(() => {
        setDepartments([]);
        setReportingManagers([]);
        setSkillOptionItems([]);
      });
  }, [isCreating]);

  const handleCreateSkill = async (rawValue: string) => {
    const result = await createOrGetOption("skill", rawValue);
    if (result.options) {
      setSkillOptionItems(result.options);
    } else {
      setSkillOptionItems((current) =>
        current.some(
          (item) => item.value.toLowerCase() === result.value.toLowerCase(),
        )
          ? current
          : [
              ...current,
              { id: result.id ?? result.value, value: result.value },
            ].sort((a, b) => a.value.localeCompare(b.value)),
      );
    }
    return result.value;
  };

  const handleDeleteSkill = async (optionValue: string) => {
    let target = skillOptionItems.find(
      (item) => item.value.toLowerCase() === optionValue.toLowerCase(),
    );
    if (!target || target.id === target.value) {
      const latest = await listOptions("skill");
      setSkillOptionItems(latest);
      target = latest.find(
        (item) => item.value.toLowerCase() === optionValue.toLowerCase(),
      );
    }
    if (!target) return;
    await deleteOption(target.id);
    setSkillOptionItems((current) =>
      current.filter((item) => item.id !== target.id),
    );
  };

  useEffect(() => {
    const showList = () => {
      setIsCreating(false);
      setPreviewEmployee(null);
      setPreviewSalaryProfile(null);
      setEditingEmployeeId(null);
      clearEmployeeActionUrl();
    };
    window.addEventListener("teams:navigate-list", showList);
    return () => window.removeEventListener("teams:navigate-list", showList);
  }, [location.pathname, location.search, navigate]);

  useEffect(() => {
    const c = formValues.permanent_country;
    if (!c) return setPermStates([]);
    void listStates(c).then(setPermStates).catch(() => setPermStates([]));
  }, [formValues.permanent_country]);

  useEffect(() => {
    const c = formValues.permanent_country, s = formValues.permanent_state;
    if (!c || !s) return setPermDistricts([]);
    void listDistricts(c, s).then(setPermDistricts).catch(() => setPermDistricts([]));
  }, [formValues.permanent_country, formValues.permanent_state]);

  const updateFormValue = (name: string, value: string) => {
    setFormValues((current) => ({
      ...current,
      [name]: value,
      ...(name === "employment_status" ? { is_active: value.trim().toLowerCase() === "active" ? "true" : "false" } : {}),
      ...(name === "is_active" ? { employment_status: value === "true" ? "Active" : "Inactive" } : {}),
      ...(name === "country" ? { state: "", district: "" } : {}),
      ...(name === "state" ? { district: "" } : {}),
      ...(name === "permanent_country"
        ? { permanent_state: "", permanent_district: "" }
        : {}),
      ...(name === "permanent_state" ? { permanent_district: "" } : {}),
    }));
    setValidationErrors((current) => {
      const next = { ...current };
      delete next[name];
      if (name === "account_number") delete next.confirm_account_number;
      return next;
    });
  };
  const handleSort = (key: keyof Team) => {
    setPage(1);
    if (sortKey === key) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  };

  const nextEmployeeCode = () =>
    `EMP-${new Date().getFullYear()}-${String(nextEmployeeCodeNumber ?? 1).padStart(4, "0")}`;

  const handleCreate = async (confirmed = false) => {
    if (saveLock.current || isLoadingEmployee) return;
    if (editingEmployeeId ? !canUpdate : !canCreate) return;
    const requiredErrors: Record<string, string> = {};
    visibleFieldGroups.forEach((group) => {
      group.fields.forEach((field) => {
        const value = formValues[field.name]?.trim();
        const file = selectedFiles[field.name];
        if (file && showEmployeeField(field.name, formValues.has_experience === "true") &&
          (!file.size || file.size > 20 * 1024 * 1024)) {
          requiredErrors[field.name] = "Choose a non-empty file up to 20 MB.";
          return;
        }
        if (value && field.pattern && !new RegExp(`^(?:${field.pattern})$`).test(value)) {
          requiredErrors[field.name] = `Enter a valid ${field.label}.`;
          return;
        }
        if (!field.required || field.name === "employee_code") return;
        if (editingEmployeeId && field.name === "password") return;
        if (field.name === "permanent_address") {
          if (isDifferentAddress) {
            let hasPermanentAddressError = false;
            [
              "permanent_address_line1",
              "permanent_country",
              "permanent_state",
              "permanent_district",
              "permanent_pincode",
            ].forEach((name) => {
              if (!formValues[name]?.trim()) {
                requiredErrors[name] = "This field is required.";
                hasPermanentAddressError = true;
              }
            });
            if (hasPermanentAddressError) requiredErrors[field.name] = "Complete the permanent address.";
          }
          return;
        }
        if (!value && !file && field.name !== "is_active")
          requiredErrors[field.name] = "This field is required.";
      });
    });
    if (!requiredErrors.confirm_account_number &&
      formValues.account_number?.trim() !== formValues.confirm_account_number?.trim()) {
      requiredErrors.confirm_account_number = "Account numbers must match.";
    }
    setValidationErrors(requiredErrors);
    const firstInvalidTab = visibleFieldGroups.findIndex((group) =>
      group.fields.some((field) => requiredErrors[field.name]),
    );
    if (firstInvalidTab >= 0) {
      setActiveTab(firstInvalidTab);
      return;
    }
    if (canManageSalary) {
      const lineErr = validatePayrollLines(salaryEarnings, false);
      if (lineErr) {
        setSalaryComponentError(lineErr);
        const paymentTabIdx = visibleFieldGroups.findIndex(
          (group) => group.label === "Payment Structure",
        );
        if (paymentTabIdx >= 0) setActiveTab(paymentTabIdx);
        return;
      }
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(salaryEffectiveMonth)) {
        setSalaryComponentError("Choose a valid effective month (YYYY-MM).");
        const paymentTabIdx = visibleFieldGroups.findIndex(
          (group) => group.label === "Payment Structure",
        );
        if (paymentTabIdx >= 0) setActiveTab(paymentTabIdx);
        return;
      }
      setSalaryComponentError("");
    }
    if (!confirmed) {
      setConfirmAction(editingEmployeeId ? "update" : "create");
      return;
    }
    setConfirmAction(null);
    saveLock.current = true;
    setIsSaving(true);
    try {
      const allowedFields = new Set(
        visibleFieldGroups
          .flatMap((group) => group.fields.map((field) => field.name))
          .filter(
            (name) =>
              name !== "employee_code" &&
              name !== "permanent_address" &&
              !employeeDocumentTypes[name] &&
              showEmployeeField(name, formValues.has_experience === "true") &&
              !name.startsWith("salary_"),
          ),
      );
      const payload: Record<string, unknown> = {
        ...Object.fromEntries(Object.entries(formValues).filter(([name]) => allowedFields.has(name))),
        is_active: formValues.is_active === "true",
        has_experience: formValues.has_experience === "true",
      };
      const workspaceIds = (formValues.workspace_ids ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean);
      const loginEmail = String(formValues.login_email ?? "");
      setEmployeeWorkspaceIds(loginEmail, workspaceIds);
      // These are UI-only fields. The backend accepts workspace_ids as UUIDs,
      // while permanent_address is represented by the individual address fields.
      payload.workspace_ids = workspaceIds;
      delete payload.permanent_address;
      Object.keys(selectedFiles).forEach((name) => delete payload[name]);
      if (editingEmployeeId) {
        if (savedPhotoOnLoad.current && formValues.photo === "" && !selectedFiles.photo) {
          payload.photo = null;
        } else {
          // Unrelated edits must not overwrite a photo changed from Profile.
          delete payload.photo;
        }
      }
      if (editingEmployeeId && !canManageMail) {
        for (const name of ["username", "login_email", "password", "role", "is_active", "workspace_ids"]) {
          delete payload[name];
        }
      }
      delete payload.employee_code;
      if (editingEmployeeId && !payload.password) delete payload.password;
      const documents: Record<string, File> = {};
      for (const [fieldName, file] of Object.entries(selectedFiles)) {
        const fileType = employeeDocumentTypes[fieldName];
        if (fileType && showEmployeeField(fieldName, formValues.has_experience === "true")) {
          documents[fileType] = file;
        }
      }
      const savedEmployee = await submitEmployeeRecord(
        payload, documents, pendingEmployeeId ?? editingEmployeeId ?? draftId ?? undefined,
      );
      for (const fieldName of Object.keys(employeeDocumentTypes)) {
        const path = savedEmployee[fieldName];
        if (typeof path !== "string") continue;
        setFormValues((current) => ({ ...current, [fieldName]: path }));
        if (documents[employeeDocumentTypes[fieldName]]) updateFile(fieldName, null);
      }
      const employeeId = savedEmployee.id;
      setPendingEmployeeId(employeeId);
      for (const fieldName of ["photo", "offer_letter_file"]) {
        const file = selectedFiles[fieldName];
        if (file) await uploadEmployeeFile(employeeId, employeeFileTypes[fieldName], file);
      }
      if (savedEmployee.user_id === user?.id && (selectedFiles.photo || payload.photo === null)) {
        await refreshUser();
      }
      if (canManageSalary) {
        await savePayrollProfile(
          employeeId,
          formValuesToSalaryProfile(
            formValues,
            salaryEarnings,
            salaryEffectiveMonth,
            salaryHistory,
            salaryTemplate,
          ),
        );
      }
      if (!editingEmployeeId) await refreshDrafts();
      if (!savedEmployee.employee_code) {
        throw new Error("The server did not return an employee code.");
      }
      await refreshEmployees();
      clearEmployeeActionUrl();
      setEditingEmployeeId(null);
      setDraftId(null);
      setPendingEmployeeId(null);
      setFormValues({});
      clearSelectedFiles();
      setIsDifferentAddress(false);
      setValidationErrors({});
      setIsCreating(false);
      setApiError("");
      setSuccessMessage(
        editingEmployeeId
          ? ""
          : `Employee created with code ${savedEmployee.employee_code}.`,
      );
    } catch (error) {
      setSuccessMessage("");
      if (error instanceof ApiValidationError) {
        const fields: Record<string, string> = {};
        const tabs = new Set<number>();
        for (const [name, message] of Object.entries(error.fields)) {
          if (visibleFieldGroups.some((group) => group.fields.some((field) => field.name === name))) {
            fields[name] = message;
            tabs.add(visibleFieldGroups.findIndex((group) => group.fields.some((field) => field.name === name)));
          } else {
            setApiError(`The server rejected “${name}”. Please check the form value and try again.`);
          }
        }
        setValidationErrors(fields);
        if (tabs.size) setActiveTab(Math.min(...tabs));
        if (Object.keys(fields).length) setApiError(error.message);
        return;
      }
      setApiError(
        error instanceof Error ? error.message : "Unable to save employee.",
      );
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  const handleSaveDraft = async (confirmed = false) => {
    if (!canCreate || saveLock.current || isLoadingEmployee || editingEmployeeId) return;
    if (!confirmed) {
      setConfirmAction("draft");
      return;
    }
    setConfirmAction(null);
    saveLock.current = true;
    setIsSaving(true);
    try {
      // Keep secrets and the preview employee code out of the draft
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { employee_code, password, smtp_password, confirm_account_number, ...safeValues } = formValues;
      if (safeValues.has_experience !== "true") delete safeValues.experience;
      if (!canManageMail) fieldGroups.find((group) => group.label === "Mails")?.fields.forEach((field) => { delete safeValues[field.name]; });
      if (!canManageSalary) {
        fieldGroups.find((group) => group.label === "Payment Structure")?.fields.forEach((field) => { delete safeValues[field.name]; });
      } else {
        safeValues.salary_earnings_json = JSON.stringify(salaryEarnings);
        safeValues.salary_effective_month = salaryEffectiveMonth;
        safeValues.salary_template = salaryTemplate;
      }
      Object.keys(selectedFiles).forEach((name) => delete safeValues[name]);
      const savedDraft = await saveEmployeeDraft(safeValues, draftId ?? undefined);
      setDraftId(savedDraft.id);
      for (const [fieldName, file] of Object.entries(selectedFiles)) {
        const fileType = employeeFileTypes[fieldName];
        if (!fileType || !showEmployeeField(fieldName, formValues.has_experience === "true")) continue;
        const { path } = await uploadEmployeeFile(savedDraft.id, fileType, file);
        setFormValues((current) => ({ ...current, [fieldName]: path }));
        updateFile(fieldName, null);
      }
      await refreshDrafts();
      setFormValues({});
      clearSelectedFiles();
      setDraftId(null);
      setIsDifferentAddress(false);
      setValidationErrors({});
      setIsCreating(false);
      setApiError("");
      setSuccessMessage("Draft saved.");
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : "Unable to save draft.",
      );
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  const handleResumeDraft = (draft: EmployeeDraft) => {
    clearEmployeeActionUrl();
    setEditingEmployeeId(null);
    setPendingEmployeeId(null);
    setDraftId(draft.id);
    setFormValues({
      smtp_mailer: "smtp",
      smtp_port: "587",
      smtp_encryption: "TLS",
      smtp_status: "Disabled",
      ...DEFAULT_SALARY_VALUES,
      ...draft.data,
      employee_code: nextEmployeeCode(),
    });
    try {
      const parsed = draft.data.salary_earnings_json
        ? JSON.parse(draft.data.salary_earnings_json)
        : null;
      setSalaryEarnings(
        Array.isArray(parsed) && parsed.length > 0 ? parsed : defaultSalaryLines(),
      );
    } catch {
      setSalaryEarnings(defaultSalaryLines());
    }
    setSalaryEffectiveMonth(
      draft.data.salary_effective_month || currentPayrollMonth(),
    );
    setSalaryHistory([]);
    setSalaryTemplate(draft.data.salary_template || "");
    setSalaryComponentError("");
    setIsDifferentAddress(Boolean(draft.data.permanent_address_line1));
    setValidationErrors({});
    setApiError("");
    setSuccessMessage("");
    setActiveTab(0);
    setIsCreating(true);
  };

  const handleDeleteDraft = async (id: string) => {
    if (!canDelete) return;
    try {
      await deleteEmployeeDraft(id);
      await refreshDrafts();
      if (draftId === id) {
        setDraftId(null);
        setFormValues({});
        setIsDifferentAddress(false);
        setValidationErrors({});
        setIsCreating(false);
      }
      setApiError("");
    } catch (error) {
      setApiError(
        error instanceof Error ? error.message : "Unable to delete draft.",
      );
    }
  };

  const handleBulkDelete = async () => {
    if (!canDelete) return;
    const teamsToDelete = teams.filter((team) =>
      selectedCodes.includes(team.code),
    );

    if (teamsToDelete.length === 0 || isDeleting) return;

    const confirmed = window.confirm(
      `Are you sure you want to delete ${teamsToDelete.length} selected employee(s)?`,
    );
    if (!confirmed) return;

    setIsDeleting(true);
    setApiError("");
    try {
      await Promise.all(
        teamsToDelete.map((team) => {
          if (!team.id) throw new Error("Employee id is missing.");
          return deleteEmployee(team.id);
        }),
      );
      setSelectedCodes([]);
      await refreshEmployees();
      setSuccessMessage(
        `${teamsToDelete.length} employee(s) deleted successfully.`,
      );
    } catch (error) {
      setApiError(
        error instanceof Error
          ? error.message
          : "Unable to delete selected employees.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <PageMeta
        title="Yatzar Team | Yatzar Operations"
        description="Yatzar Operations team members"
      />
      <PageBreadcrumb pageTitle={t("ecommerce.title") || "Yatzar Team"} />
      {apiError && (
        <p className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600">
          {apiError}
        </p>
      )}
      {successMessage && (
        <p className="mb-4 rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700">
          {successMessage}
        </p>
      )}
      {!isCreating && (isLoadingPreview || previewEmployee) ? (
        <section className="max-w-full min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
          <div className="flex flex-col gap-4 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-gray-800">
            <div>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                {isLoadingPreview
                  ? "Loading employee…"
                  : previewEmployee?.employee_name || "Employee details"}
              </h3>
              {previewEmployee?.employee_code && (
                <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                  {previewEmployee.employee_code}
                  {previewEmployee.department ? ` · ${previewEmployee.department}` : ""}
                  {previewEmployee.designation ? ` · ${previewEmployee.designation}` : ""}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreviewEmployee(null);
                  setPreviewSalaryProfile(null);
                  clearEmployeeActionUrl();
                }}
                disabled={isLoadingPreview}
                className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
              >
                ← Back to table
              </button>
              {canUpdate && previewEmployee?.id && (
                <Link
                  to={{
                    pathname: location.pathname,
                    search: `?employee_id=${encodeURIComponent(previewEmployee.id)}&employee_action=edit`,
                  }}
                  className="inline-flex h-10 items-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600"
                >
                  Edit employee
                </Link>
              )}
            </div>
          </div>
          {!isLoadingPreview && previewEmployee && (
            <div role="tablist" aria-label="Employee details" className="flex px-5 md:px-7">
              {(["overview", "timeline"] as const).map((tab) => (
                <button
                  key={tab}
                  id={`employee-tab-${tab}`}
                  type="button"
                  role="tab"
                  aria-selected={previewTab === tab}
                  aria-controls="employee-preview-panel"
                  onClick={() => setPreviewTab(tab)}
                  className="app-tab"
                >
                  {tab === "overview" ? "Overview" : "Timeline"}
                </button>
              ))}
            </div>
          )}
          {isLoadingPreview ? (
            <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
              Loading employee details…
            </div>
          ) : previewEmployee && previewTab === "timeline" ? (
            <div id="employee-preview-panel" role="tabpanel" aria-labelledby="employee-tab-timeline" className="p-5 md:p-7">
              <EmployeeTimeline key={previewEmployee.id} employeeId={previewEmployee.id} />
            </div>
          ) : previewEmployee ? (
            <div id="employee-preview-panel" role="tabpanel" aria-labelledby="employee-tab-overview" className="space-y-6 p-5 md:p-7">
              {previewEmployee.photo && (
                <img
                  src={getEmployeeFileUrl(previewEmployee.photo)}
                  alt="Employee profile photo"
                  className="size-24 rounded-xl border border-gray-200 object-cover dark:border-gray-700"
                />
              )}
              {visibleFieldGroups.map((group) => {
                if (group.label === "Payment Structure") {
                  const previewEarnings = previewSalaryProfile
                    ? defaultEarningsFromProfile(previewSalaryProfile)
                    : defaultSalaryLines();
                  const previewGross = previewEarnings.reduce(
                    (sum, item) => sum + Number(item.amount || 0),
                    0,
                  );
                  const previewDeds =
                    Number(previewSalaryProfile?.epf ?? 0) +
                    Number(previewSalaryProfile?.esi ?? 0) +
                    Number(previewSalaryProfile?.pt ?? 0) +
                    Number(previewSalaryProfile?.tds ?? 0);
                  const previewHistory = previewSalaryProfile?.salary_history ?? [];

                  return (
                    <section key={group.label} className="space-y-4">
                      <h3 className="border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">
                        Payment Structure
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                          <span className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">
                            Effective month
                          </span>
                          <div className="min-h-10 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800 dark:border-gray-700 dark:bg-white/[0.02] dark:text-gray-200">
                            {previewSalaryProfile?.effective_month
                              ? formatMonthLabel(previewSalaryProfile.effective_month)
                              : "—"}
                          </div>
                        </div>
                        <div>
                          <span className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">
                            Monthly gross
                          </span>
                          <div className="min-h-10 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-900 dark:border-gray-700 dark:bg-white/[0.02] dark:text-white">
                            {formatMoney(previewGross)}
                          </div>
                        </div>
                        <div>
                          <span className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">
                            Est. base net
                          </span>
                          <div className="min-h-10 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-emerald-700 dark:border-gray-700 dark:bg-white/[0.02] dark:text-emerald-400">
                            {formatMoney(previewGross - previewDeds)}
                          </div>
                        </div>
                      </div>

                      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800/60 dark:text-gray-400">
                            <tr>
                              <th className="px-4 py-2.5 text-left font-medium">
                                Earning component
                              </th>
                              <th className="px-4 py-2.5 text-right font-medium">
                                Amount (₹)
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                            {previewEarnings.map((item, idx) => (
                              <tr key={`${item.name}-${idx}`}>
                                <td className="px-4 py-2.5">{item.name}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums">
                                  {formatMoney(item.amount)}
                                </td>
                              </tr>
                            ))}
                            <tr className="bg-gray-50/70 font-semibold dark:bg-gray-800/40">
                              <td className="px-4 py-2.5">Monthly gross</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">
                                {formatMoney(previewGross)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {previewHistory.length > 0 && (
                        <details className="rounded-xl border border-gray-200 p-3.5 dark:border-gray-800">
                          <summary className="cursor-pointer text-sm font-medium text-[#0877ad] dark:text-[#66ceff]">
                            Salary history ({previewHistory.length})
                          </summary>
                          <div className="mt-3 overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead className="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800/60 dark:text-gray-400">
                                <tr>
                                  <th className="px-3 py-2 text-left font-medium">
                                    Effective from
                                  </th>
                                  <th className="px-3 py-2 text-right font-medium">
                                    Monthly gross
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                {previewHistory.map((entry) => (
                                  <tr key={entry.effective_month}>
                                    <td className="px-3 py-2">
                                      {formatMonthLabel(entry.effective_month)}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums font-medium">
                                      {formatMoney(entry.monthly_gross)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </details>
                      )}

                      <div className="grid gap-3 sm:grid-cols-2">
                        {group.fields.map((field) => {
                          const rawValue = (previewEmployee as unknown as Record<string, unknown>)[field.name];
                          const value =
                            typeof rawValue === "string" || typeof rawValue === "number"
                              ? String(rawValue)
                              : "—";
                          return (
                            <div key={field.name}>
                              <span className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">
                                {field.label}
                              </span>
                              <div className="min-h-10 break-words rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800 dark:border-gray-700 dark:bg-white/[0.02] dark:text-gray-200">
                                {value || "—"}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                }

                return (
                  <section key={group.label}>
                    <h3 className="mb-3 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">
                      {group.label}
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {group.fields
                        .filter((field) =>
                          field.type !== "password-toggle" &&
                          field.name !== "confirm_account_number" &&
                          (field.type !== "file" || employeeDocumentTypes[field.name]) &&
                          showEmployeeField(field.name, Boolean(previewEmployee.has_experience)),
                        )
                        .map((field) => {
                          const rawValue = (previewEmployee as unknown as Record<string, unknown>)[field.name];
                          const value =
                            typeof rawValue === "boolean"
                              ? rawValue
                                ? "Yes"
                                : "No"
                              : typeof rawValue === "string" || typeof rawValue === "number"
                                ? String(rawValue)
                                : "—";
                          return (
                            <div key={field.name}>
                              <span className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">
                                {field.label}
                              </span>
                              <div className="min-h-10 break-words rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800 dark:border-gray-700 dark:bg-white/[0.02] dark:text-gray-200">
                                {employeeDocumentTypes[field.name] && typeof rawValue === "string" && rawValue ? (
                                  <EmployeeDocumentDownload
                                    employeeId={previewEmployee.id}
                                    documentType={employeeDocumentTypes[field.name]}
                                    storedPath={rawValue}
                                  />
                                ) : value || "—"}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : !isCreating ? (
        <section className="max-w-full min-w-0 overflow-visible rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
          <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
            <div>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                Employee information
              </h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Manage employee records and access in one place.
              </p>
            </div>
            {canCreate && <button
              type="button"
              onClick={() => {
                clearEmployeeActionUrl();
                setEditingEmployeeId(null);
                setPendingEmployeeId(null);
                setDraftId(null);
                setFormValues({
                  smtp_mailer: "smtp",
                  smtp_port: "587",
                  smtp_encryption: "TLS",
                  smtp_status: "Disabled",
                  ...DEFAULT_SALARY_VALUES,
                  employee_code: nextEmployeeCode(),
                });
                setSalaryEarnings(defaultSalaryLines());
                setSalaryEffectiveMonth(currentPayrollMonth());
                setSalaryHistory([]);
                setSalaryTemplate("");
                setSalaryComponentError("");
                setIsDifferentAddress(false);
                setValidationErrors({});
                setSuccessMessage("");
                setActiveTab(0);
                setIsCreating(true);
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs transition hover:bg-brand-600"
            >
              <span className="text-lg leading-none">+</span>Add employee
            </button>}
          </div>

          {canCreate && drafts.length > 0 && (
            <div className="border-b border-gray-200 p-4 sm:p-5 dark:border-gray-800">
              {/* <h4 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white/90">
                Drafts ({drafts.length})
              </h4> */}
              <div className="flex flex-wrap gap-2">
                {drafts.map((draft) => (
                  <div
                    key={draft.id}
                    className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800"
                  >
                    <button
                      type="button"
                      onClick={() => handleResumeDraft(draft)}
                      className="font-medium text-brand-500 hover:text-brand-600"
                    >
                      {draft.data.employee_name || "Untitled draft"}
                    </button>
                    <span className="text-xs text-gray-400">
                      {new Date(draft.updated_at).toLocaleDateString()}
                    </span>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteDraft(draft.id)}
                        className="inline-flex size-6 items-center justify-center rounded-full text-error-500 transition hover:bg-error-50 hover:text-error-700 dark:hover:bg-error-500/10"
                        aria-label={`Delete ${draft.data.employee_name || "untitled"} draft`}
                        title="Delete draft"
                      >
                        <span aria-hidden="true" className="text-lg leading-none">×</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <label className="flex shrink-0 items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              Show
              <select
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
              >
                {[5, 10, 25].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
              entries
            </label>
            <div className="flex w-full flex-col gap-3 sm:flex-1 sm:flex-row sm:items-center sm:justify-end">
              <div className="relative w-full sm:max-w-xs">
                <span className="pointer-events-none absolute inset-s-3 top-1/2 -translate-y-1/2 text-gray-400">
                  <svg
                    className="size-5"
                    viewBox="0 0 20 20"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                  >
                    <path
                      d="M9.375 17.208a7.833 7.833 0 1 0 0-15.667 7.833 7.833 0 0 0 0 15.667ZM15.418 14.357l2.82 2.821"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                <input
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  className={`${inputClass} ps-9`}
                  placeholder="Search team members"
                />
              </div>
            <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
              {/* <span className="text-sm text-gray-500 dark:text-gray-400">
                {isLoading
                  ? "Loading employees..."
                  : `${filteredTeams.length} of ${teams.length} members`}
              </span> */}
              <div ref={filterRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsFilterOpen((open) => !open)}
                  aria-haspopup="dialog"
                  aria-expanded={isFilterOpen}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
                >
                  <Filter size={15} aria-hidden="true" />
                  Filter{activeFilterCount ? ` (${activeFilterCount})` : ""}
                </button>
                {isFilterOpen && (
                  <div
                    role="dialog"
                    aria-label="Team filters"
                    className="absolute end-0 top-12 z-20 w-64 space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
                  >
                    <div>
                      <label htmlFor="team-type-filter" className="mb-1 block text-xs text-gray-500 dark:text-gray-400">
                        Employee type
                      </label>
                      <select
                        id="team-type-filter"
                        value={typeFilter}
                        onChange={(event) => {
                          setTypeFilter(event.target.value);
                          setPage(1);
                        }}
                        className="h-9 w-full rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-gray-800 dark:text-gray-300 dark:bg-[#1f1f1f]"
                      >
                        <option value="">All</option>
                        {typeOptions.map((type) => <option key={type} value={type}>{type}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="team-department-filter" className="mb-1 block text-xs text-gray-500 dark:text-gray-400">
                        Department
                      </label>
                      <select
                        id="team-department-filter"
                        value={departmentFilter}
                        onChange={(event) => {
                          setDepartmentFilter(event.target.value);
                          setPage(1);
                        }}
                        className="h-9 w-full rounded-lg border border-gray-200 bg-transparent px-2 text-sm text-gray-700 dark:border-gray-800 dark:text-gray-300 dark:bg-[#1f1f1f]"
                      >
                        <option value="">All</option>
                        {departmentOptions.map((department) => <option key={department} value={department}>{department}</option>)}
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTypeFilter("");
                          setDepartmentFilter("");
                          setPage(1);
                        }}
                        className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
                      >
                        Clear filter
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFilterOpen(false)}
                        className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            </div>
          </div>
          {canDelete && selectedCount > 0 && (
            <div className="flex flex-col gap-3 border-y border-gray-200 bg-blue-50/80 px-5 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800 dark:bg-white/5">
              <span className="text-sm text-gray-700 dark:text-gray-300">
                <strong>{selectedCount}</strong> selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCodes([])}
                  disabled={isDeleting}
                  className="h-10 rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                >
                  Clear selection
                </button>
                <button
                  type="button"
                  onClick={() => void handleBulkDelete()}
                  disabled={isDeleting}
                  className="h-10 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {isDeleting ? "Deleting..." : `Delete ${selectedCount}`}
                </button>
              </div>
            </div>
          )}
          <div className="custom-scrollbar max-w-full overflow-x-auto">
            <table className="w-full min-w-full text-start sm:min-w-165 lg:min-w-full">
              <thead className="border-y border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/2">
                <tr>
                  {canDelete && <th className="w-12 px-5 py-3">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={() =>
                        setSelectedCodes(
                          allVisibleSelected
                            ? selectedCodes.filter(
                                (code) =>
                                  !pagedTeams.some(
                                    (team) => team.code === code,
                                  ),
                              )
                            : [
                                ...new Set([
                                  ...selectedCodes,
                                  ...pagedTeams.map((team) => team.code),
                                ]),
                              ],
                        )
                      }
                      className="size-4 rounded accent-brand-500"
                      aria-label="Select all visible team members"
                    />
                  </th>}
                  {[
                    ["Employee", "name", ""],
                    ["Employee code", "code", "hidden sm:table-cell"],
                    ["Type", "type", "hidden md:table-cell"],
                    ["Department", "department", "hidden md:table-cell"],
                    ["Location", "location", "hidden lg:table-cell"],
                    ["Status", "status", ""],
                    ["Login email", "email", "hidden lg:table-cell"],
                  ]
                    .map((heading) =>
                      typeof heading === "string" ? (
                        <th
                          key={heading}
                          className={`px-3 py-3 text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400 ${heading[2]}`}
                        >
                          {heading}
                        </th>
                      ) : (
                        <th
                          key={heading[1]}
                          className={`px-3 py-3 text-start text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400 ${heading[2]}`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSort(heading[1] as keyof Team)}
                            className="inline-flex items-center gap-1 hover:text-gray-800 dark:hover:text-white"
                          >
                            {heading[0]}
                            <span className="text-[10px]">
                              {sortKey === heading[1]
                                ? sortDirection === "asc"
                                  ? "↑"
                                  : "↓"
                                : "↕"}
                            </span>
                          </button>
                        </th>
                      ),
                    )
                    .filter(Boolean)
                    .map((heading) => heading)}
                  {(canView || canUpdate || canDelete) && <th className="px-3 py-3 text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400">
                    Actions
                  </th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {pagedTeams.map((team) => (
                  <tr
                    key={team.code}
                    className="transition hover:bg-gray-50 dark:hover:bg-white/2"
                  >
                    {canDelete && <td className="px-5 py-4">
                      <input
                        type="checkbox"
                        checked={selectedCodes.includes(team.code)}
                        onChange={() =>
                          setSelectedCodes((current) =>
                            current.includes(team.code)
                              ? current.filter((code) => code !== team.code)
                              : [...current, team.code],
                          )
                        }
                        className="size-4 rounded accent-brand-500"
                        aria-label={`Select ${team.name}`}
                      />
                    </td>}
                    <td className="px-3 py-4 text-sm font-medium text-gray-800 sm:px-5 dark:text-white/90">
                      {team.name}
                    </td>
                    <td className="hidden px-3 py-4 text-sm text-gray-500 sm:table-cell sm:px-5 dark:text-gray-400">
                      {team.code}
                    </td>
                    <td className="hidden px-3 py-4 text-sm text-gray-600 sm:px-5 md:table-cell dark:text-gray-300">
                      {team.type}
                    </td>
                    <td className="hidden px-3 py-4 text-sm text-gray-600 sm:px-5 md:table-cell dark:text-gray-300">
                      {team.department}
                    </td>
                    <td className="hidden px-3 py-4 text-sm text-gray-600 sm:px-5 lg:table-cell dark:text-gray-300">
                      {team.location}
                    </td>
                    <td className="px-3 py-4 sm:px-5">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${team.status === "Active" ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400" : "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400"}`}
                      >
                        {team.status}
                      </span>
                    </td>
                    <td className="hidden px-3 py-4 text-sm text-gray-500 sm:px-5 lg:table-cell dark:text-gray-400">
                      {team.email}
                    </td>
                    {(canView || canUpdate || canDelete) && <td className="px-3 py-4 sm:px-5">
                      <div className="flex items-center gap-1 text-sm font-medium sm:gap-3">
                        {canView && <Link to={{ pathname: location.pathname, search: `?employee_id=${encodeURIComponent(team.id)}&employee_action=view` }} className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200" aria-label={`Preview ${team.name}`} title="Preview details"><Eye className="size-4" /></Link>}
                        {canUpdate && <Link
                          to={{ pathname: location.pathname, search: `?employee_id=${encodeURIComponent(team.id)}&employee_action=edit` }}
                          className="action-icon rounded-md p-1.5"
                          aria-label={`Edit ${team.name}`}
                          title="Edit"
                        >
                          <EditIcon className="size-4" />
                        </Link>}
                        {canDelete && <button
                          type="button"
                          onClick={() => setDeleteTarget(team)}
                          className="rounded-md p-1.5 text-error-500 hover:bg-error-50 hover:text-error-600 dark:text-error-400 dark:hover:bg-error-500/10"
                          aria-label={`Delete ${team.name}`}
                          title="Delete"
                        >
                          <TrashIcon className="size-4" />
                        </button>}
                      </div>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-3 border-t border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-gray-800">
            <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400">
              <span>{selectedCount} selected</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:text-gray-300"
              >
                Previous
              </button>
              {pageNumbers.map((pageNumber) => (
                <button
                  key={pageNumber}
                  type="button"
                  onClick={() => setPage(pageNumber)}
                  className={`size-9 rounded-lg border text-sm font-medium ${currentPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"}`}
                  aria-current={currentPage === pageNumber ? "page" : undefined}
                >
                  {pageNumber}
                </button>
              ))}
              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:text-gray-300"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="max-w-full min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
          <div className="flex flex-col gap-4 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-gray-800">
            <div>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                {editingEmployeeId ? "Update employee" : "Add employee"}
              </h3>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
              <button
                type="button"
                onClick={() => {
                  clearEmployeeActionUrl();
                  setIsCreating(false);
                  setDraftId(null);
                  setPendingEmployeeId(null);
                  setEditingEmployeeId(null);
                  setFormValues({});
                  clearSelectedFiles();
                  setIsDifferentAddress(false);
                  setValidationErrors({});
                }}
                className="h-10 flex-1 rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 sm:flex-none sm:px-4 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
              >
                ← Back to table
              </button>
              {!editingEmployeeId && canCreate && !pendingEmployeeId && (
                <button
                  type="button"
                  onClick={() => void handleSaveDraft()}
                  disabled={isSaving}
                  className="h-10 flex-1 rounded-lg border border-[#00a6f4] px-3 text-sm font-medium text-[#00a6f4] hover:bg-brand-50 sm:flex-none sm:px-4 dark:border-brand-500/30 dark:text-brand-400 dark:hover:bg-brand-500/10"
                >
                  {isSaving ? "Saving..." : "Save as draft"}
                </button>
              )}
              {(editingEmployeeId ? canUpdate : canCreate) && <button
                type="button"
                onClick={() => void handleCreate()}
                disabled={isLoadingEmployee || isSaving}
                className="h-10 flex-1 rounded-lg bg-brand-500 px-3 text-sm font-medium text-white hover:bg-brand-600 sm:flex-none sm:px-4"
              >
                {isLoadingEmployee ? "Loading..." : isSaving ? "Saving..." : "Submit"}
              </button>}
            </div>
          </div>
          <div className="max-w-full overflow-x-auto border-b border-gray-200 px-4 sm:px-5 dark:border-gray-800" role="tablist" aria-label="Employee form sections">
            <div className="flex min-w-max gap-6">
              {visibleFieldGroups.map((group, index) => {
                const Icon = group.icon;
                return (
                  <button
                    key={group.label}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === index}
                    onClick={() => setActiveTab(index)}
                    className="app-tab"
                  >
                    <Icon className="size-4" />
                    {group.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="p-5 md:p-7">
            {visibleFieldGroups[activeTab].label === "Payment Structure" ? (() => {
              const monthlyGross = salaryEarnings.reduce(
                (sum, row) => sum + (Number.isFinite(row.amount) ? Math.max(0, row.amount) : 0),
                0,
              );
              const monthlyDeds =
                toMoneyNumber(formValues.salary_epf) +
                toMoneyNumber(formValues.salary_esi) +
                toMoneyNumber(formValues.salary_pt) +
                toMoneyNumber(formValues.salary_tds);
              const issuerFields = visibleFieldGroups[activeTab].fields.filter((f) =>
                ["salary_company", "salary_cin", "salary_signatory"].includes(f.name),
              );
              const deductionFields = visibleFieldGroups[activeTab].fields.filter((f) =>
                ["salary_epf", "salary_esi", "salary_pt", "salary_tds"].includes(f.name),
              );

              return (
                <div className="space-y-6">
                  {salaryComponentError ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-sm text-error-600 dark:border-error-800/60 dark:bg-error-500/10 dark:text-error-400"
                    >
                      {salaryComponentError}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <div>
                      <label
                        htmlFor="payment-structure-template"
                        className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300"
                      >
                        Salary template
                      </label>
                      <select
                        id="payment-structure-template"
                        value={salaryTemplate}
                        onChange={(e) => {
                          const selectedName = e.target.value;
                          setSalaryTemplate(selectedName);
                          const tpl = salaryTemplateOptions.find(
                            (t) => t.name === selectedName || t.id === selectedName,
                          );
                          if (tpl) {
                            setSalaryEarnings(tpl.items.map((item) => ({ ...item })));
                            setSalaryComponentError("");
                          }
                        }}
                        className={inputClass}
                      >
                        <option value="">Custom</option>
                        {salaryTemplate &&
                        !salaryTemplateOptions.some(
                          (tpl) =>
                            tpl.name === salaryTemplate || tpl.id === salaryTemplate,
                        ) ? (
                          <option value={salaryTemplate}>{salaryTemplate}</option>
                        ) : null}
                        {salaryTemplateOptions.map((tpl) => (
                          <option key={tpl.name} value={tpl.name}>
                            {tpl.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="payment-structure-effective-month"
                        className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300"
                      >
                        Effective month <span className="text-error-500">*</span>
                      </label>
                      <input
                        id="payment-structure-effective-month"
                        type="month"
                        min="1900-01"
                        max="2040-12"
                        value={salaryEffectiveMonth}
                        onChange={(e) => {
                          setSalaryEffectiveMonth(e.target.value);
                          setSalaryComponentError("");
                        }}
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                        Salary components
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          setSalaryEarnings((prev) => [...prev, { name: "", amount: 0 }]);
                          setSalaryTemplate("");
                          setSalaryComponentError("");
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#00a6f4] px-3 text-xs font-medium text-[#0877ad] hover:bg-[#eff9ff] dark:border-[#00a6f4]/50 dark:text-[#66ceff] dark:hover:bg-[#00a6f4]/10"
                      >
                        <Plus className="size-3.5" /> Add earning
                      </button>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
                      <table className="w-full text-sm" aria-label="Salary components">
                        <thead className="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800/60 dark:text-gray-400">
                          <tr>
                            <th className="px-3.5 py-2.5 text-left font-medium">
                              Earning name
                            </th>
                            <th className="w-44 px-3.5 py-2.5 text-right font-medium">
                              Amount (₹)
                            </th>
                            <th className="w-14 px-2 py-2.5 text-center font-medium">
                              <span className="sr-only">Actions</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                          {salaryEarnings.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="px-4 py-6 text-center text-sm text-gray-400"
                              >
                                No earnings
                              </td>
                            </tr>
                          ) : (
                            salaryEarnings.map((row, idx) => (
                              <tr key={idx}>
                                <td className="px-3.5 py-2.5">
                                  <input
                                    type="text"
                                    aria-label={`earning ${idx + 1} name`}
                                    maxLength={64}
                                    placeholder="Component name"
                                    value={row.name}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setSalaryEarnings((prev) =>
                                        prev.map((item, i) =>
                                          i === idx ? { ...item, name: val } : item,
                                        ),
                                      );
                                      setSalaryTemplate("");
                                      setSalaryComponentError("");
                                    }}
                                    className="h-10 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-300 dark:border-gray-700 dark:text-white"
                                  />
                                </td>
                                <td className="px-3.5 py-2.5">
                                  <input
                                    type="number"
                                    aria-label={`earning ${idx + 1} amount`}
                                    min={0}
                                    max={9999999}
                                    step="0.01"
                                    placeholder="0.00"
                                    value={row.amount}
                                    onChange={(e) => {
                                      const num = Math.max(0, Number(e.target.value) || 0);
                                      setSalaryEarnings((prev) =>
                                        prev.map((item, i) =>
                                          i === idx ? { ...item, amount: num } : item,
                                        ),
                                      );
                                      setSalaryTemplate("");
                                      setSalaryComponentError("");
                                    }}
                                    className="h-10 w-full rounded-lg border border-gray-200 bg-transparent px-3 text-right text-sm tabular-nums text-gray-800 outline-none focus:border-brand-300 dark:border-gray-700 dark:text-white"
                                  />
                                </td>
                                <td className="px-2 py-2.5 text-center">
                                  <button
                                    type="button"
                                    aria-label={`Remove earning ${idx + 1}`}
                                    onClick={() => {
                                      setSalaryEarnings((prev) =>
                                        prev.filter((_, i) => i !== idx),
                                      );
                                      setSalaryTemplate("");
                                      setSalaryComponentError("");
                                    }}
                                    className="inline-flex size-8 items-center justify-center rounded-md text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                                  >
                                    <Trash2 className="size-4" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-gray-200 bg-gray-50 font-semibold dark:border-gray-800 dark:bg-gray-800/40">
                            <td className="px-3.5 py-3 text-gray-800 dark:text-white">
                              Monthly gross
                            </td>
                            <td className="px-3.5 py-3 text-right tabular-nums text-gray-900 dark:text-white">
                              {formatMoney(monthlyGross)}
                            </td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </section>

                  {salaryHistory.length > 0 ? (
                    <details className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
                      <summary className="cursor-pointer text-sm font-medium text-[#0877ad] dark:text-[#66ceff]">
                        Salary history ({salaryHistory.length})
                      </summary>
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800/60 dark:text-gray-400">
                            <tr>
                              <th className="px-3 py-2 text-left font-medium">
                                Effective from
                              </th>
                              <th className="px-3 py-2 text-right font-medium">
                                Monthly gross
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                            {salaryHistory.map((entry) => (
                              <tr key={entry.effective_month}>
                                <td className="px-3 py-2">
                                  {formatMonthLabel(entry.effective_month)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums font-medium">
                                  {formatMoney(entry.monthly_gross)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  ) : null}

                  <div className="space-y-3 border-t border-gray-200 pt-5 dark:border-gray-800">
                    <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                      Monthly Default Deductions (₹)
                    </h4>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      {deductionFields.map((field) => (
                        <div key={field.name}>
                          <span className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                            {field.label}
                          </span>
                          <FieldControl
                            field={field}
                            value={formValues[field.name]}
                            onFileChange={() => undefined}
                            onValueChange={(value) => updateFormValue(field.name, value)}
                            isDifferentAddress={false}
                            onDifferentAddressChange={() => undefined}
                            addressValues={formValues}
                            onAddressValueChange={updateFormValue}
                            hasError={Boolean(validationErrors[field.name])}
                            workspaceOptions={workspaceOptions}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-gray-200 pt-5 dark:border-gray-800">
                    <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                      Issuer &amp; Signatory
                    </h4>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      {issuerFields.map((field) => (
                        <div key={field.name}>
                          <span
                            className={`mb-2 block text-sm font-medium ${validationErrors[field.name] ? "text-error-500" : "text-gray-700 dark:text-gray-300"}`}
                          >
                            {field.label}
                            {field.required && <span className="ms-1 text-error-500">*</span>}
                          </span>
                          <FieldControl
                            field={field}
                            value={formValues[field.name]}
                            onFileChange={() => undefined}
                            onValueChange={(value) => updateFormValue(field.name, value)}
                            isDifferentAddress={false}
                            onDifferentAddressChange={() => undefined}
                            addressValues={formValues}
                            onAddressValueChange={updateFormValue}
                            hasError={Boolean(validationErrors[field.name])}
                            workspaceOptions={workspaceOptions}
                          />
                          {validationErrors[field.name] && (
                            <span className="mt-1.5 block text-xs text-error-500">
                              {validationErrors[field.name]}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm dark:border-gray-800 dark:bg-white/[0.03]">
                    <div>
                      <span className="text-gray-500 dark:text-gray-400">Monthly gross: </span>
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {formatMoney(monthlyGross)}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-500 dark:text-gray-400">Std. deductions: </span>
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {formatMoney(monthlyDeds)}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-500 dark:text-gray-400">Est. base net: </span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(monthlyGross - monthlyDeds)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })() : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {activeTab === 2 && (
                  <h4 className="text-sm font-semibold text-gray-800 md:col-span-2 dark:text-white/90">
                    Current address
                  </h4>
                )}
                {visibleFieldGroups[activeTab].fields
                  .filter((field) => showEmployeeField(field.name, formValues.has_experience === "true"))
                  .map((field) => (
                  <div
                    key={field.name}
                    className={
                      field.type === "textarea" ||
                      field.type === "conditional-address" ||
                      field.name === "has_experience"
                        ? "md:col-span-2"
                        : ""
                    }
                  >
                    <span
                      className={`mb-2 block text-sm font-medium ${validationErrors[field.name] ? "text-error-500" : "text-gray-700 dark:text-gray-300"}`}
                    >
                      {field.name !== "has_experience" && field.label}
                      {field.required && !(editingEmployeeId && field.name === "password") && (
                        <span className="ms-1 text-error-500">*</span>
                      )}
                    </span>
                    <FieldControl
                      field={editingEmployeeId && field.name === "password"
                        ? { ...field, placeholder: "Leave blank to keep the current password" }
                        : field}
                      value={formValues[field.name]}
                      verified={field.name === "account_number" && accountNumbersMatch}
                      selectedFile={selectedFiles[field.name]}
                      selectedFilePreviewUrl={selectedFilePreviewUrls[field.name]}
                      onFileChange={(file) => updateFile(field.name, file)}
                      onValueChange={(value) =>
                        !employeeDocumentTypes[field.name] && updateFormValue(field.name, value)
                      }
                      isDifferentAddress={isDifferentAddress}
                      onDifferentAddressChange={(value) => {
                        setIsDifferentAddress(value);
                        if (!value) {
                          [
                            "permanent_address_line1",
                            "permanent_address_line2",
                            "permanent_country",
                            "permanent_state",
                            "permanent_district",
                            "permanent_pincode",
                          ].forEach((name) => updateFormValue(name, ""));
                        }
                      }}
                      addressValues={formValues}
                      onAddressValueChange={updateFormValue}
                      hasError={Boolean(validationErrors[field.name])}
                      workspaceOptions={workspaceOptions}
                      optionsOverride={
                        field.name === "country"
                          ? countries
                          : field.name === "state"
                            ? states
                            : field.name === "district"
                              ? districts
                              : field.name === "department"
                                ? departments
                                : field.name === "reporting_manager"
                                  ? reportingManagers
                                  : field.name === "skills"
                                    ? skillOptionItems.map((item) => item.value)
                                    : field.name === "role"
                                      ? canLoadRoleOptions
                                        ? roleOptions
                                        : []
                                      : undefined
                      }
                      onCreateOption={
                        field.name === "skills" ? handleCreateSkill : undefined
                      }
                      onDeleteOption={
                        field.name === "skills" && isAdmin
                          ? handleDeleteSkill
                          : undefined
                      }
                      optionsOverrides={{
                        permanent_country: countries,
                        permanent_state: permStates,
                        permanent_district: permDistricts,
                      }}
                    />
                    {formEmployeeId && employeeDocumentTypes[field.name] && formValues[field.name] && (
                      <div className="mt-2">
                        <EmployeeDocumentDownload
                          employeeId={formEmployeeId}
                          documentType={employeeDocumentTypes[field.name]}
                          storedPath={formValues[field.name]}
                        />
                      </div>
                    )}
                    {validationErrors[field.name] && (
                      <span className="mt-1.5 block text-xs text-error-500">
                        {validationErrors[field.name]}
                      </span>
                    )}
                    {field.description && (
                      <span className="mt-1.5 block text-xs text-gray-400">
                        {field.description}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {activeTab < visibleFieldGroups.length - 1 && (
              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    setActiveTab((current) =>
                      Math.min(visibleFieldGroups.length - 1, current + 1),
                    )
                  }
                  className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </section>
      )}
      {confirmAction && createPortal(
        <div
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-950/45 p-4 backdrop-blur-[2px]"
          role="presentation"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-theme-xl dark:border-gray-800 dark:bg-gray-dark"
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-confirm-title"
            aria-describedby="team-confirm-description"
          >
            <h3 id="team-confirm-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">
              {confirmAction === "draft" ? "Save as draft?" : confirmAction === "update" ? "Update employee?" : "Create employee?"}
            </h3>
            <p id="team-confirm-description" className="mt-2 text-sm leading-6 text-gray-500 dark:text-gray-400">
              {confirmAction === "draft"
                ? "Save your current details as a draft so you can continue later."
                : confirmAction === "update"
                  ? "Save the changes made to this employee?"
                  : "Create this employee and their login account with the details you entered?"}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmAction;
                  setConfirmAction(null);
                  if (action === "draft") void handleSaveDraft(true);
                  else void handleCreate(true);
                }}
                className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600"
              >
                {confirmAction === "draft" ? "Save draft" : confirmAction === "update" ? "Save changes" : "Create employee"}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-9999 flex items-center justify-center bg-gray-950/40 p-4"
          role="presentation"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-theme-xl dark:border-gray-800 dark:bg-gray-dark"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-team-title"
          >
            <h3
              id="delete-team-title"
              className="text-lg font-semibold text-gray-800 dark:text-white/90"
            >
              Delete team member?
            </h3>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
              This will deactivate {deleteTarget.name} and remove them from the
              active directory.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isDeleting) return;
                  void (async () => {
                    setIsDeleting(true);
                    setApiError("");
                    setSuccessMessage("");
                    try {
                      if (!deleteTarget.id)
                        throw new Error("Employee id is missing.");
                      await deleteEmployee(deleteTarget.id);
                      setSelectedCodes((current) =>
                        current.filter((code) => code !== deleteTarget.code),
                      );
                      setTeams((current) =>
                        current.filter((team) => team.id !== deleteTarget.id),
                      );
                      setDeleteTarget(null);
                      setSuccessMessage(`${deleteTarget.name} was deactivated.`);
                    } catch (error) {
                      setApiError(
                        error instanceof Error
                          ? error.message
                          : "Unable to delete employee.",
                      );
                    } finally {
                      setIsDeleting(false);
                    }
                  })();
                }}
                disabled={isDeleting}
                className="h-10 rounded-lg bg-error-500 px-4 text-sm font-medium text-white hover:bg-error-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
