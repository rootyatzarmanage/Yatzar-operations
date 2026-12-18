import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import {
  createEmployee,
  saveEmployeeDraftAsEmployee,
  deleteEmployee,
  getEmployee,
  listEmployees,
  updateEmployee,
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
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { listCountries, listDistricts, listStates } from "@/api/locations";
import {
  saveEmployeeDraft,
  listEmployeeDrafts,
  deleteEmployeeDraft,
  type EmployeeDraft,
} from "@/api/employeeDrafts";
import { FieldControl } from "@/components/teams/EmployeeFormControls";
import {
  employeeFieldGroups as fieldGroups,
  getEmployeeFileUrl,
  teamInputClass as inputClass,
  type TeamFormValues,
} from "@/components/teams/employeeFormConfig";
import { EditIcon, TrashIcon } from "@/icons";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { ApiValidationError } from "@/api/client";
import { getStorageFileUrl } from "@/api/storage";
import { Eye, EyeOff, Filter, Image as ImageIcon, Mail as MailIcon } from "lucide-react";

type Field = {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  options?: string[];
  description?: string;
  placeholder?: string;
  searchable?: boolean;
};
type WorkspaceOption = Pick<Workspace, "id" | "name">;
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
        label: "Profile",
        type: "file",
        description: "Upload a profile photo in any file format.",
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
    fields: [
      {
        name: "aadhar_number",
        label: "Aadhar number",
        required: false,
      },
      {
        name: "pan_number",
        label: "PAN number",
        required: false,
      },
      {
        name: "uan_number",
        label: "UAN number",
      },
      { name: "bank_name", label: "Bank name" },
      {
        name: "account_number",
        label: "Account number",
      },
      { name: "ifsc_code", label: "IFSC code" },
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
    fields: [
      {
        name: "resume_file",
        label: "Resume file",
        type: "file",
        description: "Upload a resume in any file format.",
      },
      {
        name: "id_proof_file",
        label: "ID proof file",
        type: "file",
        description: "Upload an ID proof in any file format.",
      },
      {
        name: "offer_letter_file",
        label: "Offer letter",
        type: "file",
        description: "Upload an offer letter in any file format.",
      },
      {
        name: "experience",
        label: "Experience",
      },
      {
        name: "skills",
        label: "Skills",
      },
      {
        name: "qualifications",
        label: "Qualifications",
      },
      {
        name: "remarks",
        label: "Remarks",
        type: "textarea",
      },
    ],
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
  const workspaceIds = getEmployeeWorkspaceIds(String(employee.login_email ?? ""));
  if (workspaceIds) values.workspace_ids = workspaceIds.join(",");
  return values;
}

const inputClass =
  "h-11 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-base text-gray-800 shadow-theme-xs outline-none transition focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 sm:text-sm dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:focus:border-brand-800";

function ImageUploadPreview({
  src,
  fileName,
  alt,
  onError,
}: {
  src: string;
  fileName: string;
  alt: string;
  onError: () => void;
}) {
  return (
    <div className="w-full max-w-lg">
      <div className="flex h-64 items-center justify-center">
        <img src={src} alt={alt} onError={onError} className="max-h-full max-w-full object-contain" />
      </div>
      <div className="mt-3 flex items-center gap-3">
        <ImageIcon className="size-5 shrink-0 text-brand-500 dark:text-brand-300" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-gray-800 dark:text-white/90" title={fileName}>
            {fileName}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Image preview</p>
        </div>
      </div>
    </div>
  );
}

function SearchableSelect({
  label,
  options,
  value,
  onChange,
  hasError,
  searchable = true,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  hasError: boolean;
  searchable?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const wrapperRef = useRef<HTMLDivElement>(null);
  const safeOptions = options.filter(
    (option): option is string =>
      typeof option === "string" && option.trim().length > 0,
  );
  const filteredOptions = searchable
    ? safeOptions.filter((option) =>
        option.toLowerCase().includes(query.toLowerCase()),
      )
    : safeOptions;
  useEffect(() => {
    if (!isOpen) return;
    const updatePlacement = () => {
      if (!wrapperRef.current) return;
      const rect = wrapperRef.current.getBoundingClientRect();
      const viewportPadding = 8;
      const gap = 4;
      const spaceBelow = window.innerHeight - rect.bottom - viewportPadding;
      const spaceAbove = rect.top - viewportPadding;
      const opensAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
      const availableHeight = Math.max(
        120,
        Math.min(320, opensAbove ? spaceAbove - gap : spaceBelow - gap),
      );
      setMenuStyle({
        left: rect.left,
        width: rect.width,
        maxHeight: availableHeight,
        ...(opensAbove
          ? { bottom: window.innerHeight - rect.top + gap }
          : { top: rect.bottom + gap }),
      });
    };
    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [isOpen]);
  return (
    <div
      ref={wrapperRef}
      className={`relative min-w-0 ${isOpen ? "z-30" : ""}`}
    >
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className={`${inputClass} ${hasError ? "border-error-500" : ""} flex items-center justify-between text-start`}
      >
        <span
          className={
            value ? "text-gray-800 dark:text-white/90" : "text-gray-400"
          }
        >
          {value || `Select ${label.toLowerCase()}`}
        </span>
        <ChevronDownIcon className="size-4 text-gray-400" />
      </button>
      {isOpen &&
        createPortal(
          <div
            style={menuStyle}
            className="fixed z-9999 flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white p-2 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
          >
            {searchable && (
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className={`${inputClass} h-9 shrink-0`}
                placeholder={`Search ${label.toLowerCase()}`}
              />
            )}
            <div className="mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {filteredOptions.length ? (
                filteredOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      onChange(option);
                      setQuery("");
                      setIsOpen(false);
                    }}
                    className="w-full rounded-md px-3 py-2 text-start text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
                  >
                    {option}
                  </button>
                ))
              ) : (
                <p className="px-3 py-2 text-sm text-gray-400">
                  No results found
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function FieldControl({
  field,
  value = "",
  onValueChange,
  selectedFile,
  selectedFilePreviewUrl,
  onFileChange,
  isDifferentAddress = false,
  onDifferentAddressChange,
  hasError = false,
  optionsOverride,
  optionsOverrides,
  addressValues = {},
  onAddressValueChange,
  workspaceOptions = [],
}: {
  field: Field;
  value?: string;
  onValueChange: (value: string) => void;
  selectedFile?: File | null;
  selectedFilePreviewUrl?: string;
  onFileChange?: (file: File | null) => void;
  isDifferentAddress?: boolean;
  onDifferentAddressChange?: (value: boolean) => void;
  hasError?: boolean;
  optionsOverride?: string[];
  optionsOverrides?: Record<string, string[]>;
  addressValues?: TeamFormValues;
  onAddressValueChange?: (name: string, value: string) => void;
  workspaceOptions?: WorkspaceOption[];
}) {
  const [isDragging, setIsDragging] = useState(false);
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [photoPreviewError, setPhotoPreviewError] = useState(false);
  const workspaceWrapperRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoPreviewUrl = selectedFile?.type.startsWith("image/")
    ? selectedFilePreviewUrl ?? ""
    : field.name === "photo" && value
        ? getEmployeeFileUrl(value)
        : "";
  const readProfilePhoto = (file: File | undefined) => {
    if (!file) return;
    setPhotoPreviewError(false);
    onFileChange?.(file);
    onValueChange(file.name);
  };
  const fieldClass = hasError
    ? "border-error-500 focus:border-error-500 focus:ring-error-500/10"
    : "";

  if (field.type === "multi-select") {
    const selectedIds = new Set(value.split(",").filter(Boolean));
    const selectedNames = workspaceOptions
      .filter((workspace) => selectedIds.has(workspace.id))
      .map((workspace) => workspace.name);

    return (
      <div ref={workspaceWrapperRef} className="relative">
        <button
          type="button"
          onClick={() => setIsWorkspaceMenuOpen((current) => !current)}
          className={`${inputClass} ${fieldClass} flex items-center justify-between text-start`}
        >
          <span className={selectedNames.length ? "text-gray-800 dark:text-white/90" : "text-gray-400"}>
            {selectedNames.length
              ? selectedNames.length === 1
                ? selectedNames[0]
                : `${selectedNames.length} workspaces selected`
              : "Select workspaces"}
          </span>
          <ChevronDownIcon
            className={`size-4 text-gray-400 transition-transform ${isWorkspaceMenuOpen ? "rotate-180" : ""}`}
          />
        </button>
        {isWorkspaceMenuOpen &&
          createPortal(
            <div
              className="fixed z-9999 w-[min(32rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-gray-200 bg-white p-2 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
              style={(() => {
                const rect = workspaceWrapperRef.current?.getBoundingClientRect();
                return rect
                  ? { left: rect.left, top: rect.bottom + 4, width: rect.width }
                  : undefined;
              })()}
            >
              <div className="max-h-52 overflow-y-auto">
                {workspaceOptions.length ? (
                  workspaceOptions.map((workspace) => (
                    <label
                      key={workspace.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(workspace.id)}
                        onChange={(event) => {
                          const next = new Set(selectedIds);
                          if (event.target.checked) next.add(workspace.id);
                          else next.delete(workspace.id);
                          onValueChange([...next].join(","));
                        }}
                        className="size-4 rounded accent-brand-500"
                      />
                      {workspace.name}
                    </label>
                  ))
                ) : (
                  <p className="px-3 py-2 text-sm text-gray-400">
                    No workspaces found
                  </p>
                )}
              </div>
            </div>,
            document.body,
          )}
      </div>
    );
  }

  if (field.type === "radio")
    return (
      <div className="flex flex-wrap gap-4 pt-2">
        {field.options?.map((option) => (
          <label
            key={option}
            className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"
          >
            <input
              type="radio"
              name={field.name}
              value={option}
              checked={value === option}
              onChange={(event) => onValueChange(event.target.value)}
              className="size-4 accent-brand-500"
            />
            {option}
          </label>
        ))}
      </div>
    );
  if (field.type === "checkbox")
    return (
      <label className="flex h-11 items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
        <input
          type="checkbox"
          checked={value === "true"}
          onChange={(event) => onValueChange(String(event.target.checked))}
          className="size-4 rounded accent-brand-500"
        />
        {field.label}
      </label>
    );
  if (field.type === "file" && field.name === "photo")
    return (
      <div
        className={`flex min-h-52 w-full min-w-0 flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-6 text-center transition ${isDragging ? "border-brand-500 bg-brand-50 shadow-focus-ring dark:bg-brand-500/10" : "border-gray-300 bg-gray-50/40 hover:border-brand-400 dark:border-gray-700 dark:bg-white/[0.02] dark:hover:border-brand-500"}`}
        onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => { event.preventDefault(); setIsDragging(false); setPhotoPreviewError(false); readProfilePhoto(event.dataTransfer.files?.[0]); }}
      >
        {photoPreviewUrl && !photoPreviewError ? (
          <ImageUploadPreview
            src={photoPreviewUrl}
            fileName={selectedFile?.name || "Current profile photo"}
            alt="Employee profile preview"
            onError={() => setPhotoPreviewError(true)}
          />
        ) : (
          <>
            <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-gray-200/80 text-gray-700 dark:bg-white/10 dark:text-gray-200"><UploadIcon className="size-5" /></div>
            <p className="text-base font-semibold text-gray-900 dark:text-white">Upload a profile photo</p>
            <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">Choose an image or drag it here.</p>
          </>
        )}
        {photoPreviewError && <p role="status" className="mt-3 text-xs text-error-600">Image preview could not be loaded.</p>}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={() => fileInputRef.current?.click()} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600">
            {photoPreviewUrl ? "Change photo" : "Browse image"}
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={(event) => { setPhotoPreviewError(false); readProfilePhoto(event.target.files?.[0]); }} className="hidden" />
          {(selectedFile || value) && <button type="button" onClick={() => { onFileChange?.(null); onValueChange(""); setPhotoPreviewError(false); if (fileInputRef.current) fileInputRef.current.value = ""; }} className="text-sm font-medium text-error-600 hover:text-error-700 dark:text-error-400">Remove photo</button>}
        </div>
      </div>
    );
  if (field.type === "file")
    return (
      <div
        className={`flex min-h-52 w-full min-w-0 flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-6 text-center transition ${isDragging ? "border-brand-500 bg-brand-50 shadow-focus-ring dark:bg-brand-500/10" : "border-gray-300 bg-gray-50/40 hover:border-brand-400 dark:border-gray-700 dark:bg-white/[0.02] dark:hover:border-brand-500"}`}
          onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          setPhotoPreviewError(false);
          readProfilePhoto(event.dataTransfer.files?.[0]);
        }}
      >
        {selectedFile?.type.startsWith("image/") && photoPreviewUrl && !photoPreviewError ? (
          <ImageUploadPreview
            src={photoPreviewUrl}
            fileName={selectedFile.name}
            alt={`${field.label} preview`}
            onError={() => setPhotoPreviewError(true)}
          />
        ) : (
          <>
            <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-gray-200/80 text-gray-700 dark:bg-white/10 dark:text-gray-200">
              <UploadIcon className="size-6" />
            </div>
            <p className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">
              Drag &amp; Drop Files Here
            </p>
            <p className="mt-2 max-w-sm text-sm leading-5 text-gray-600 dark:text-gray-400">
              Drag and drop a file here or browse. Any file format is supported.
            </p>
          </>
        )}
        {selectedFile && !selectedFile.type.startsWith("image/") && (
          <p className="mt-4 max-w-full truncate text-xs text-gray-500 dark:text-gray-400">
            Selected: {selectedFile.name}
          </p>
        )}
        {!selectedFile && value && (
          <p className="mt-4 max-w-full truncate text-xs text-gray-500 dark:text-gray-400">
            Current file: {value.split("/").pop()}
          </p>
        )}
        {selectedFile?.type.startsWith("image/") && photoPreviewError && (
          <p role="status" className="mt-3 text-xs text-error-600">Image preview could not be loaded.</p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600"
          >
            {selectedFile ? "Change file" : "Browse file"}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="*/*"
            onChange={(event) => { setPhotoPreviewError(false); readProfilePhoto(event.target.files?.[0]); }}
            className="hidden"
          />
          {selectedFile && (
            <button
              type="button"
              onClick={() => {
                onFileChange?.(null);
                onValueChange("");
                setPhotoPreviewError(false);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="text-sm font-medium text-error-600 hover:text-error-700 dark:text-error-400"
            >
              Remove file
            </button>
          )}
        </div>
      </div>
    );
  if (field.type === "conditional-address") {
    const permanentFields: Field[] = [
      {
        name: "permanent_address_line1",
        label: "Address line 1",
        required: true,
      },
      { name: "permanent_address_line2", label: "Address line 2" },
      {
        name: "permanent_country",
        label: "Country",
        required: true,
        options: [],
      },
      { name: "permanent_state", label: "State", required: true, options: [] },
      {
        name: "permanent_district",
        label: "District",
        required: true,
        options: [],
      },
      {
        name: "permanent_pincode",
        label: "Pincode",
        type: "number",
        required: true,
      },
    ];
    return (
      <div className="space-y-4 md:col-span-2">
        <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
          <input
            type="checkbox"
            checked={isDifferentAddress}
            onChange={(event) =>
              onDifferentAddressChange?.(event.target.checked)
            }
            className="size-4 rounded accent-brand-500"
          />
          Permanent address is different from current address
        </label>
        {isDifferentAddress && (
          <div className="grid grid-cols-1 gap-5 rounded-xl border border-gray-200 p-4 md:grid-cols-2 dark:border-gray-800">
            <h4 className="text-sm font-semibold text-gray-800 md:col-span-2 dark:text-white/90">
              Permanent address
            </h4>
            {permanentFields.map((addressField) => (
              <label key={addressField.name}>
                <span className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                  {addressField.label}
                  {addressField.required && (
                    <span className="ms-1 text-error-500">*</span>
                  )}
                </span>
                <FieldControl
                  field={addressField}
                  value={addressValues[addressField.name]}
                  onValueChange={(nextValue) =>
                    onAddressValueChange?.(addressField.name, nextValue)
                  }
                  optionsOverride={optionsOverrides?.[addressField.name]}
                />
              </label>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (field.options || optionsOverride)
    return (
      <SearchableSelect
        label={field.label}
        options={optionsOverride ?? field.options ?? []}
        value={value}
        onChange={onValueChange}
        hasError={hasError}
        searchable={field.searchable}
      />
    );
  if (field.type === "date")
    return (
      <input
        type="date"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        placeholder={`Select ${field.label.toLowerCase()}`}
        className={`${inputClass} ${fieldClass}`}
      />
    );
  if (field.type === "textarea")
    return (
      <textarea
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        placeholder={`Enter ${field.label.toLowerCase()}`}
        className={`${inputClass} ${fieldClass} h-24 py-3`}
      />
    );
  return field.type === "password-toggle" ? (
    <div className="relative">
      <input type={showPassword ? "text" : "password"} autoComplete="new-password" value={value} onChange={(event) => onValueChange(event.target.value)} placeholder={field.placeholder ?? `Enter ${field.label.toLowerCase()}`} className={`${inputClass} ${fieldClass} pe-11`} />
      <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute inset-y-0 end-0 flex items-center px-3 text-gray-500">
        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  ) : (
    <input
      type={field.type || "text"}
      readOnly={field.name === "employee_code"}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      placeholder={field.name === "employee_code" ? "Generated employee ID" : `Enter ${field.label.toLowerCase()}`}
      className={`${inputClass} ${fieldClass} ${field.name === "employee_code" ? "bg-gray-50 text-gray-500 dark:bg-white/5" : ""}`}
    />
  );
}

export default function Teams() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();
  const canManageMail = user?.role === "Super Admin" || user?.role === "Admin";
  const visibleFieldGroups = canManageMail ? fieldGroups : fieldGroups.filter((group) => group.label !== "Mails");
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
  const [teams, setTeams] = useState<Team[]>([]);
  const [apiError, setApiError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  useAutoDismissMessage(successMessage, setSuccessMessage);
  const [, setIsLoading] = useState(true);
  const [formValues, setFormValues] = useState<TeamFormValues>({});
  const [editingCode, setEditingCode] = useState<string | null>(null);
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
  const [previewEmployee, setPreviewEmployee] = useState<EmployeeRecord | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"create" | "update" | "draft" | null>(null);
  const [departments, setDepartments] = useState<string[]>([]);
  const [reportingManagers, setReportingManagers] = useState<string[]>([]);
  const [skillOptionItems, setSkillOptionItems] = useState<DropdownOption[]>([]);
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
  const clearEmployeeActionUrl = () => {
    const params = new URLSearchParams(location.search);
    params.delete("employee_id");
    params.delete("employee_action");
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : "" }, { replace: true });
  };
  const handledEmployeeAction = useRef<string | null>(null);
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
      setIsLoadingPreview(true);
      void getEmployee(employeeId)
        .then(setPreviewEmployee)
        .catch((error) => setApiError(error instanceof Error ? error.message : "Unable to load employee details."))
        .finally(() => setIsLoadingPreview(false));
      return;
    }
    setSuccessMessage("");
    setDraftId(null);
    setIsLoadingEmployee(true);
    setIsCreating(true);
    setValidationErrors({});
    setActiveTab(0);
    void getEmployee(employeeId)
      .then((employee) => {
        setFormValues(employeeToFormValues(employee));
        setEditingCode(employee.employee_code);
        setIsDifferentAddress(Boolean(employee.permanent_address_line1));
      })
      .catch((error) => {
        setIsCreating(false);
        setEditingCode(null);
        setApiError(error instanceof Error ? error.message : "Unable to load employee details.");
      })
      .finally(() => setIsLoadingEmployee(false));
  }, [location.search]);
  useEffect(() => () => {
    Object.values(selectedFilePreviewUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    selectedFilePreviewUrlsRef.current = {};
  }, []);

  const updateFile = (name: string, file: File | null) => {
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
    ])
      .then(([departmentOptions, managerOptions, skills]) => {
        setDepartments(departmentOptions.map((option) => option.value));
        setReportingManagers(managerOptions.map((option) => option.value));
        setSkillOptionItems(skills);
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
      setEditingCode(null);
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
    if (saveLock.current) return;
    if (editingCode ? !canUpdate : !canCreate) return;
    const requiredErrors: Record<string, string> = {};
    visibleFieldGroups.forEach((group) => {
      group.fields.forEach((field) => {
        if (!field.required || field.name === "employee_code") return;
        if (editingCode && field.name === "password") return;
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
        if (!formValues[field.name]?.trim() && field.name !== "is_active")
          requiredErrors[field.name] = "This field is required.";
      });
    });
    setValidationErrors(requiredErrors);
    const firstInvalidTab = visibleFieldGroups.findIndex((group) =>
      group.fields.some((field) => requiredErrors[field.name]),
    );
    if (firstInvalidTab >= 0) {
      setActiveTab(firstInvalidTab);
      return;
    }
    if (!confirmed) {
      setConfirmAction(editingCode ? "update" : "create");
      return;
    }
    setConfirmAction(null);
    saveLock.current = true;
    setIsSaving(true);
    try {
      const allowedFields = new Set(visibleFieldGroups.flatMap((group) => group.fields.map((field) => field.name)).filter((name) => name !== "employee_code" && name !== "permanent_address"));
      const payload: Record<string, unknown> = {
        ...Object.fromEntries(Object.entries(formValues).filter(([name]) => allowedFields.has(name))),
        is_active: formValues.is_active === "true",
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
      let savedEmployee: EmployeeRecord;
      if (pendingEmployeeId) {
        savedEmployee = await updateEmployee(pendingEmployeeId, payload);
      } else if (editingCode) {
        const employee = teams.find((team) => team.code === editingCode);
        if (!employee?.id) throw new Error("Employee id is missing.");
        if (!payload.password) delete payload.password;
        delete payload.employee_code;
        savedEmployee = await updateEmployee(employee.id, payload);
      } else {
        delete payload.employee_code;
        savedEmployee = draftId
          ? await saveEmployeeDraftAsEmployee(draftId, payload)
          : await createEmployee(payload);
      }
      const employee = editingCode
        ? teams.find((team) => team.code === editingCode)
        : savedEmployee;
      const employeeId = editingCode ? employee?.id : savedEmployee.id;
      if (!employeeId) throw new Error("Employee id is missing.");
      setPendingEmployeeId(employeeId);
      for (const [fieldName, file] of Object.entries(selectedFiles)) {
        const fileType = fieldName === "photo" ? "profile-photo" : fieldName === "resume_file" ? "resume" : fieldName === "offer_letter_file" ? "offerletter" : "id-proof";
        await uploadEmployeeFile(employeeId, fileType, file);
      }
      if (draftId && !editingCode) await refreshDrafts();
      if (!savedEmployee.employee_code) {
        throw new Error("The server did not return an employee code.");
      }
      await refreshEmployees();
      setEditingCode(null);
      setDraftId(null);
      setPendingEmployeeId(null);
      setFormValues({});
      clearSelectedFiles();
      setIsDifferentAddress(false);
      setValidationErrors({});
      setIsCreating(false);
      setApiError("");
      setSuccessMessage(
        editingCode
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
    if (!canCreate || saveLock.current) return;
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
      const { employee_code, password, smtp_password, ...safeValues } = formValues;
      if (!canManageMail) fieldGroups.find((group) => group.label === "Mails")?.fields.forEach((field) => { delete safeValues[field.name]; });
      Object.keys(selectedFiles).forEach((name) => delete safeValues[name]);
      const savedDraft = await saveEmployeeDraft(safeValues, draftId ?? undefined);
      setDraftId(savedDraft.id);
      for (const [fieldName, file] of Object.entries(selectedFiles)) {
        const fileType = fieldName === "photo" ? "profile-photo" : fieldName === "resume_file" ? "resume" : fieldName === "offer_letter_file" ? "offerletter" : "id-proof";
        await uploadEmployeeFile(savedDraft.id, fileType, file);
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
    setEditingCode(null);
    setDraftId(draft.id);
    setFormValues({
      smtp_mailer: "smtp",
      smtp_port: "587",
      smtp_encryption: "TLS",
      smtp_status: "Disabled",
      ...draft.data,
      employee_code: nextEmployeeCode(),
    });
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
      {!isCreating ? (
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
                setEditingCode(null);
                setDraftId(null);
                setFormValues({ smtp_mailer: "smtp", smtp_port: "587", smtp_encryption: "TLS", smtp_status: "Disabled", employee_code: nextEmployeeCode() });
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
              <div className="relative">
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
                {editingCode ? "Update employee" : "Add employee"}
              </h3>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsCreating(false);
                  setDraftId(null);
                  setPendingEmployeeId(null);
                  setEditingCode(null);
                  setFormValues({});
                  clearSelectedFiles();
                  setIsDifferentAddress(false);
                  setValidationErrors({});
                }}
                className="h-10 flex-1 rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 sm:flex-none sm:px-4 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
              >
                ← Back to table
              </button>
              {!editingCode && canCreate && !pendingEmployeeId && (
                <button
                  type="button"
                  onClick={() => void handleSaveDraft()}
                  disabled={isSaving}
                  className="h-10 flex-1 rounded-lg border border-[#00a6f4] px-3 text-sm font-medium text-[#00a6f4] hover:bg-brand-50 sm:flex-none sm:px-4 dark:border-brand-500/30 dark:text-brand-400 dark:hover:bg-brand-500/10"
                >
                  {isSaving ? "Saving..." : "Save as draft"}
                </button>
              )}
              {(editingCode ? canUpdate : canCreate) && <button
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
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {activeTab === 2 && (
                <h4 className="text-sm font-semibold text-gray-800 md:col-span-2 dark:text-white/90">
                  Current address
                </h4>
              )}
              {visibleFieldGroups[activeTab].fields.map((field) => (
                <div
                  key={field.name}
                  className={
                    field.type === "textarea" ||
                    field.type === "conditional-address"
                      ? "md:col-span-2"
                      : ""
                  }
                >
                  <span
                    className={`mb-2 block text-sm font-medium ${validationErrors[field.name] ? "text-error-500" : "text-gray-700 dark:text-gray-300"}`}
                  >
                    {field.label}
                    {field.required && (
                      <span className="ms-1 text-error-500">*</span>
                    )}
                  </span>
                  <FieldControl
                    field={field}
                    value={formValues[field.name]}
                    selectedFile={selectedFiles[field.name]}
                    selectedFilePreviewUrl={selectedFilePreviewUrls[field.name]}
                    onFileChange={(file) => updateFile(field.name, file)}
                    onValueChange={(value) =>
                      updateFormValue(field.name, value)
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
      {(isLoadingPreview || previewEmployee) && (
        <div className="fixed inset-0 z-9999 flex items-center justify-center bg-gray-950/45 p-4 backdrop-blur-[2px]">
          <section role="dialog" aria-modal="true" aria-labelledby="employee-preview-title" className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-gray-200 bg-white shadow-theme-xl dark:border-gray-800 dark:bg-gray-dark">
            <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-gray-200 bg-white px-6 py-5 dark:border-gray-800 dark:bg-gray-dark">
              <div><h2 id="employee-preview-title" className="text-lg font-semibold text-gray-900 dark:text-white">{isLoadingPreview ? "Loading employee…" : previewEmployee?.employee_name || "Employee details"}</h2>{previewEmployee?.employee_code && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{previewEmployee.employee_code}</p>}</div>
              <button type="button" onClick={() => { setPreviewEmployee(null); clearEmployeeActionUrl(); }} disabled={isLoadingPreview} aria-label="Close employee preview" className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-500/15 dark:hover:text-red-300">×</button>
            </header>
            {previewEmployee && <div className="space-y-6 p-6">
              {typeof previewEmployee.photo === "string" && previewEmployee.photo && <img src={getEmployeeFileUrl(previewEmployee.photo)} alt={`${previewEmployee.employee_name || "Employee"} profile`} className="size-24 rounded-xl border border-gray-200 object-cover dark:border-gray-700" />}
              {visibleFieldGroups.map((group) => <section key={group.label}><h3 className="mb-3 border-b border-gray-200 pb-2 text-sm font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">{group.label}</h3><div className="grid gap-3 sm:grid-cols-2">{group.fields.filter((field) => field.type !== "password-toggle" && field.type !== "file").map((field) => { const rawValue = (previewEmployee as unknown as Record<string, unknown>)[field.name]; const value = typeof rawValue === "boolean" ? (rawValue ? "Yes" : "No") : typeof rawValue === "string" || typeof rawValue === "number" ? String(rawValue) : "—"; return <div key={field.name}><span className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">{field.label}</span><div className="min-h-10 break-words rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800 dark:border-gray-700 dark:bg-white/[0.02] dark:text-gray-200">{value || "—"}</div></div>; })}</div></section>)}
              <div className="flex justify-end"><button type="button" onClick={() => { setPreviewEmployee(null); clearEmployeeActionUrl(); }} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">Close</button></div>
            </div>}
          </section>
        </div>
      )}
      {confirmAction && (
        <div
          className="fixed inset-0 z-9999 flex items-center justify-center bg-gray-950/45 p-4 backdrop-blur-[2px]"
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
        </div>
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
