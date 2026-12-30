import { type Workspace } from "@/api/workspaces";
import { getStorageFileUrl } from "@/api/storage";
import {
  ContactsIcon,
  GridIcon,
  ShieldIcon,
  UsersIcon,
  WorkspaceIcon,
} from "@/icons";

export type Field = {
  placeholder?: string;
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  inputMode?: "numeric" | "text";
  inputFormat?: "digits" | "alphanumeric";
  options?: string[];
  description?: string;
  searchable?: boolean;
};

export type FieldGroup = {
  label: string;
  icon: React.FC<React.SVGProps<SVGSVGElement>>;
  fields: Field[];
};

export type WorkspaceOption = Pick<Workspace, "id" | "name">;
export type TeamFormValues = Record<string, string>;

export function getEmployeeFileUrl(path: string) {
  return getStorageFileUrl(path);
}

export const teamInputClass =
  "h-11 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 text-base text-gray-800 shadow-theme-xs outline-none transition focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 sm:text-sm dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:focus:border-brand-800";

export const employeeDocumentTypes: Readonly<Record<string, string>> = {
  aadhar_card_file: "aadhar-card",
  pan_card_file: "pan-card",
  highest_qualification_file: "highest-qualification",
  other_document_file: "other-document",
  experience_file: "experience",
};

export const employeeFileTypes: Readonly<Record<string, string>> = {
  ...employeeDocumentTypes,
  photo: "profile-photo",
  offer_letter_file: "offerletter",
};

export function showEmployeeField(name: string, hasExperience: boolean) {
  return hasExperience || (name !== "experience" && name !== "experience_file");
}

export const statutoryFields: Field[] = [
  {
    name: "aadhar_number",
    label: "Aadhaar number",
    required: true,
    minLength: 12,
    maxLength: 12,
    pattern: "[0-9]{12}",
    inputMode: "numeric",
    inputFormat: "digits",
  },
  {
    name: "pan_number",
    label: "PAN number",
    required: true,
    minLength: 10,
    maxLength: 10,
    pattern: "[A-Za-z0-9]{10}",
    inputFormat: "alphanumeric",
  },
  {
    name: "uan_number",
    label: "UAN number",
    minLength: 12,
    maxLength: 12,
    pattern: "[0-9]{12}",
    inputMode: "numeric",
    inputFormat: "digits",
  },
  { name: "esi_number", label: "ESI number", maxLength: 30 },
  { name: "bank_name", label: "Bank name", required: true, maxLength: 150 },
  { name: "bank_branch", label: "Bank branch", required: true, maxLength: 150 },
  {
    name: "account_number",
    label: "Account number",
    maxLength: 50,
    required: true,
  },
  {
    name: "confirm_account_number",
    label: "Re-enter account number",
    placeholder: "Re-enter account number",
    maxLength: 50,
    required: true,
  },
  {
    name: "ifsc_code",
    label: "IFSC code",
    required: true,
    minLength: 11,
    maxLength: 11,
    pattern: "[A-Za-z0-9]{11}",
    inputFormat: "alphanumeric",
  },
];

export const employeeDocumentsFields: Field[] = [
  { name: "aadhar_card_file", label: "Aadhaar Card", type: "file", required: true },
  { name: "pan_card_file", label: "PAN Card", type: "file", required: true },
  {
    name: "highest_qualification_file",
    label: "Highest Educational Qualification",
    type: "file",
    required: true,
  },
  { name: "other_document_file", label: "Others", type: "file" },
  {
    name: "offer_letter_file",
    label: "Offer letter",
    type: "file",
    description: "Upload an offer letter in any file format.",
  },
  { name: "has_experience", label: "Has experience", type: "checkbox" },
  { name: "experience", label: "Experience details", placeholder: "For example, 2 years", maxLength: 100 },
  { name: "experience_file", label: "Experience document", type: "file" },
  {
    name: "skills",
    label: "Skills",
    type: "skills-select",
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
];

export const employeeFieldGroups: FieldGroup[] = [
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
    fields: statutoryFields,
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
