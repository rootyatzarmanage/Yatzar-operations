import { usePageView } from "@/hooks/usePageQuery";
import InventoryBulkMail from "@/components/inventory/InventoryBulkMail";
import { mailRecipientIds, mailRecipientSearch } from "@/utils/inventoryMailUrl";
import { listOptions } from "@/api/options";
import { listTags, type Tag } from "@/api/tags";
import {
  createContact,
  deleteContact,
  getContactTimeline,
  formatContactTimelineEvent,
  getContactPhotoUrl,
  listContacts,
  toContactPayload,
  uploadContactPhoto,
  updateContact,
  type ContactFields,
  type Contact,
  type LocalContact,
  bulkDeleteContacts,
} from "@/api/contacts";
import { useWorkspaceMembers } from "@/components/activities/WorkspaceAssigneeField";
import { addContactToCustomers } from "@/api/customers";
import { listWorkspaces, type Workspace } from "@/api/workspaces"
import { useWorkspace } from "@/context/WorkspaceContext";
import { addContactToLeads } from "@/api/leads";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PageMeta from "@/components/common/PageMeta";
import RecordView from "@/components/records/RecordView";
import SpreadsheetBulkImport, {
  SpreadsheetImportSummaryView,
  type SpreadsheetImportField,
  type SpreadsheetImportSummary,
} from "@/components/records/SpreadsheetBulkImport";
import type { EmbedProps } from "@/components/records/embed";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { getVisiblePageNumbers } from "@/utils/pagination";
import { FilterMenu, SortableTableHeader, type FilterField, type FilterOption } from "@/components/common/DataTableControls";
import { getEmployeeWorkspaceIds } from "@/utils/workspaceAccess";
import { validatePhoneCountryCode, validateLinkedInUrl } from "@/utils/linkedin";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import SearchableTagPicker from "@/components/records/SearchableTagPicker";
import TagBadge from "@/components/common/TagBadge";
import RecordChartView, { RecordViewSwitch } from "@/components/records/RecordChartView";
import ManageColumns, { usePersistentVisibleColumns } from "@/components/common/ManageColumns";
import RecordMapView from "@/components/records/RecordMapView";
import AddressMapPicker from "@/components/records/AddressMapPicker";
import { listTasks } from "@/api/task";
import { listMeetings } from "@/api/meetings";
import { getEmailMarketingRecipients, listEmailMarketingCampaigns } from "@/api/emailMarketing";
import { listCampaigns } from "@/api/campaigns";
import { ChevronDown, FileText, Plus, Search, Zap } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";

const emptyForm: ContactFields = {
  contactOwner: "",
  workspace: "",
  secondaryEmail: "",
  homePhone: "",
  homePhoneCountryCode: "",
  mobile: "",
  mobileCountryCode: "",
  dateOfBirth: "",
  emailOptOut: false,
  description: "",
  firstName: "",
  lastName: "",
  company: "",
  email: "",
  linkedinUrl: "",
  website: "",
  phoneCountryCode: "",
  phone: "",
  otherPhone: "",
  otherPhoneCountryCode: "",
  department: "",
  leadSource: "",
  tagId: "",
  tagIds: "[]",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  country: "",
  pincode: "",
  latitude: "",
  longitude: "",
  otherAddressLine1: "",
  otherAddressLine2: "",
  otherCity: "",
  otherState: "",
  otherCountry: "",
  otherPincode: "",
};

type MoveTarget = "leads" | "customers";
type ContactSortKey = "name" | "company" | "email" | "phone" | "workspace" | "leadSource";
type FieldKey = keyof ContactFields;
type StringFieldKey = {
  [Key in keyof ContactFields]-?: ContactFields[Key] extends string
    ? Key
    : never;
}[keyof ContactFields];
type FieldErrors = Partial<Record<FieldKey, string>>;
type ContactGroup = { contact: LocalContact; workspaceIds: string[] };
const contactTagIds = (contact: LocalContact): string[] => {
  try {
    const parsed: unknown = JSON.parse(contact.tagIds || "[]");
    if (Array.isArray(parsed)) return parsed.filter((id): id is string => typeof id === "string");
  } catch {
    // Fall back to the legacy single-tag field below.
  }
  return contact.tagId ? [contact.tagId] : [];
};
function contactSignature(contact: LocalContact): string {
  const {
    workspace: _workspace,
    id: _id,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    photoUrl: _photoUrl,
    ...fields
  } = contact;
  return JSON.stringify(fields);
}
const contactFieldLimits: Partial<Record<StringFieldKey, { maxLength?: number; maxDigits?: number }>> = {
  firstName: { maxLength: 100 },
  lastName: { maxLength: 100 },
  phone: { maxLength: 30 },
  otherPhone: { maxLength: 30 },
  homePhone: { maxLength: 30 },
  mobile: { maxLength: 30 },
  linkedinUrl: { maxLength: 500 },
  phoneCountryCode: { maxLength: 10 },
  otherPhoneCountryCode: { maxLength: 10 },
  homePhoneCountryCode: { maxLength: 10 },
  mobileCountryCode: { maxLength: 10 },
  leadSource: { maxLength: 100 },
  department: { maxLength: 150 },
  latitude: {},
  longitude: {},
};
const maxContactPhotoSize = 5 * 1024 * 1024;
const contactBulkImportFields: SpreadsheetImportField[] = [
  { key: "contactOwner", label: "Contact owner ID" },
  { key: "firstName", label: "First name" },
  { key: "lastName", label: "Last name" },
  { key: "company", label: "Company" },
  { key: "email", label: "Email", type: "email" },
  { key: "linkedinUrl", label: "LinkedIn URL", validate: validateLinkedInUrl },
  { key: "website", label: "Website" },
  { key: "secondaryEmail", label: "Secondary email", type: "email" },
  { key: "phoneCountryCode", label: "Country code", validate: validatePhoneCountryCode },
  { key: "phone", label: "Phone" },
  { key: "otherPhoneCountryCode", label: "Other phone country code", validate: validatePhoneCountryCode },
  { key: "otherPhone", label: "Other phone" },
  { key: "homePhoneCountryCode", label: "Home phone country code", validate: validatePhoneCountryCode },
  { key: "homePhone", label: "Home phone" },
  { key: "mobileCountryCode", label: "Mobile country code", validate: validatePhoneCountryCode },
  { key: "mobile", label: "Mobile" },
  { key: "dateOfBirth", label: "Date of birth", type: "date" },
  { key: "department", label: "Department" },
  { key: "leadSource", label: "Lead source" },
  { key: "tagName", label: "Tag names (comma separated)" },
  { key: "emailOptOut", label: "Email opt out", type: "checkbox" },
  { key: "addressLine1", label: "Mailing building" },
  { key: "addressLine2", label: "Mailing street" },
  { key: "city", label: "Mailing city" },
  { key: "state", label: "Mailing state" },
  { key: "country", label: "Mailing country" },
  { key: "pincode", label: "Mailing postal code" },
  { key: "otherAddressLine1", label: "Other address building" },
  { key: "otherAddressLine2", label: "Other address street" },
  { key: "otherCity", label: "Other city" },
  { key: "otherState", label: "Other state" },
  { key: "otherCountry", label: "Other country" },
  { key: "otherPincode", label: "Other postal code" },
  { key: "description", label: "Description" },
];

function contactFieldError(field: StringFieldKey, value: string) {
  if (field === "latitude" || field === "longitude") {
    if (!value.trim()) return "";
    const coordinate = Number(value);
    if (!Number.isFinite(coordinate)) return `Enter a valid ${field}.`;
    const limit = field === "latitude" ? 90 : 180;
    if (coordinate < -limit || coordinate > limit) return `${field === "latitude" ? "Latitude" : "Longitude"} must be between -${limit} and ${limit}.`;
    return "";
  }
  if (field === "linkedinUrl") {
    const error = validateLinkedInUrl(value);
    if (error) return error;
    if (value.length > 500) return "Use 500 characters or fewer.";
    return "";
  }
  if (field.endsWith("CountryCode")) return validatePhoneCountryCode(value) ?? "";
  const limits = contactFieldLimits[field];
  if (!limits || !value) return "";
  if (limits.maxDigits && /\D/.test(value)) return "Enter digits only.";
  if (limits.maxDigits && value.length > limits.maxDigits) {
    return `Enter no more than ${limits.maxDigits} digits.`;
  }
  if (limits.maxLength && value.length > limits.maxLength) {
    return `Use ${limits.maxLength} characters or fewer.`;
  }
  return "";
}

const inputClass =
  "w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-3 text-sm text-gray-700 transition outline-none focus:border-blue-300 focus:bg-white focus:ring-2 focus:ring-blue-100 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:focus:border-brand-800";
const tableHeaderClass =
  "px-3 py-3 text-start text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400";
const contactColumnOptions = [
  { id: "contactName", label: "Contact Name" },
  { id: "company", label: "Company" },
  { id: "tags", label: "Tags" },
  { id: "email", label: "Email" },
  { id: "phone", label: "Phone" },
  { id: "workspaces", label: "Workspaces" },
  { id: "leadSource", label: "Lead Source" },
  ...contactBulkImportFields
    .filter(({ key }) => !["company", "tagName", "email", "phone", "leadSource", "department"].includes(key))
    .map(({ key, label }) => ({
      id: key,
      label: key === "contactOwner" ? "Contact owner" : key === "phoneCountryCode" ? "Phone country code" : label,
      defaultVisible: false,
    })),
  ...[
    { id: "photoUrl", label: "Contact photo" },
    { id: "latitude", label: "Latitude" },
    { id: "longitude", label: "Longitude" },
  ].map((column) => ({ ...column, defaultVisible: false })),
];
const defaultLeadSources = [
  "Website",
  "Referral",
  "Social media",
  "Cold call",
  "Event",
];

function contactName(contact: LocalContact): string {
  return `${contact.firstName} ${contact.lastName}`.trim();
}

function fromApiContact(contact: Contact): LocalContact {
  return {
    contactOwner: contact.owner_id ?? "",
    workspace: contact.workspace_id ?? "",
    secondaryEmail: contact.secondary_email ?? "",
    homePhone: contact.home_phone ?? "",
    homePhoneCountryCode: contact.home_phone_country_code ?? "",
    mobile: contact.mobile ?? "",
    mobileCountryCode: contact.mobile_country_code ?? "",
    dateOfBirth: contact.date_of_birth ?? "",
    emailOptOut: contact.email_opt_out,
    description: contact.description ?? "",
    firstName: contact.first_name ?? "",
    lastName: contact.last_name ?? "",
    company: contact.company ?? "",
    email: contact.email ?? "",
    linkedinUrl: contact.linkedin_url ?? "",
    website: contact.website ?? "",
    phoneCountryCode: contact.phone_country_code ?? "",
    phone: contact.phone ?? "",
    otherPhone: contact.other_phone ?? "",
    otherPhoneCountryCode: contact.other_phone_country_code ?? "",
    department: contact.department ?? "",
    leadSource: contact.lead_source ?? "",
    tagId: contact.tag_id ?? "",
    tagIds: JSON.stringify(contact.tag_ids?.length ? contact.tag_ids : contact.tag_id ? [contact.tag_id] : []),
    addressLine1: contact.mailing_building ?? "",
    addressLine2: contact.mailing_street ?? "",
    city: contact.mailing_city ?? "",
    state: contact.mailing_state ?? "",
    country: contact.mailing_country ?? "",
    pincode: contact.mailing_zip ?? "",
    latitude: contact.latitude == null ? "" : String(contact.latitude),
    longitude: contact.longitude == null ? "" : String(contact.longitude),
    otherAddressLine1: contact.other_building ?? "",
    otherAddressLine2: contact.other_street ?? "",
    otherCity: contact.other_city ?? "",
    otherState: contact.other_state ?? "",
    otherCountry: contact.other_country ?? "",
    otherPincode: contact.other_zip ?? "",
    id: contact.id,
    createdAt: contact.created_at,
    updatedAt: contact.updated_at ?? contact.created_at,
    photoUrl: getContactPhotoUrl(contact.photo),
  };
}

export default function Contacts({ embed }: EmbedProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { recordId, recordAction } = useParams<{ recordId?: string; recordAction?: string }>();
  const { user } = useAuth();
  const canCreate = hasPermission(user, "Contacts", "create");
  const canUpdate = hasPermission(user, "Contacts", "update");
  const canDelete = hasPermission(user, "Contacts", "delete");
  const { t } = useTranslation();
  const { currentWorkspace } = useWorkspace();
  const canSendInventoryMail = Boolean(currentWorkspace && canUpdate && hasPermission(user, "Inventory") && hasPermission(user, "Inventory", "create"));
  const canSelectRows = canDelete || canUpdate || canSendInventoryMail;
  const [contactsLoading, setContactsLoading] = useState(true);
  const contactColumnsStorageKey = `yatzar:visible-columns:contacts:${currentWorkspace?.id ?? "all"}`;
  const { layout, saveLayout } = usePersistentVisibleColumns(contactColumnsStorageKey, contactColumnOptions);
  const columnOptionsById = new Map(contactColumnOptions.map((column) => [column.id, column]));
  const [contacts, setContacts] = useState<LocalContact[]>([]);
  const [contactImportSummary, setContactImportSummary] = useState<SpreadsheetImportSummary | null>(null);
  const [leadSources, setLeadSources] = useState<string[]>(defaultLeadSources);
  const [tags, setTags] = useState<Tag[]>([]);
  const [, setLeadSourcesLoading] = useState(true);
  const [, setLeadSourcesError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [displayMode, setDisplayMode] = usePageView("view", ["list", "chart", "map"], "list");
  const [filterValues, setFilterValues] = useState<{ leadSource: string; department: string; workspace: string; owner: string; tag: string[] }>({ leadSource: "", department: "", workspace: "", owner: "", tag: [] });
  const [sortState, setSortState] = useState<{ key: ContactSortKey; direction: "asc" | "desc" } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkTagId, setBulkTagId] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [showQuickForm, setShowQuickForm] = useState(false);
  const [quickText, setQuickText] = useState("");
  const [quickTagId, setQuickTagId] = useState("");
  const [quickTagSearch, setQuickTagSearch] = useState("");
  const [quickTagMenuOpen, setQuickTagMenuOpen] = useState(false);
  const [quickError, setQuickError] = useState("");
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);
  const [contactRelated, setContactRelated] = useState<{ title: string; items: { title: string; detail?: string }[] }[]>([]);
  const [contactTimeline, setContactTimeline] = useState<{ title: string; detail?: string; date?: string }[]>([]);
  const [formValues, setFormValues] = useState<ContactFields>(emptyForm);
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [pageError, setPageError] = useState("");
  useAutoDismissMessage(pageError, setPageError, 6000);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    if (!viewing || !editingId) { setContactRelated([]); setContactTimeline([]); return; }
    const contact = contacts.find((item) => item.id === editingId);
    if (!contact) return;
    const loadCampaignModule = async () => {
      const all: Array<{ id: string; campaign_name: string; status: string | null }> = [];
      let page = 1;
      let total = 0;
      do {
        const workspaceId = currentWorkspace?.id ?? contact.workspace;
        const result = await listCampaigns({ workspaceId: workspaceId || undefined, page, perPage: 100 });
        if (!result.campaigns || !("items" in result.campaigns)) break;
        all.push(...result.campaigns.items.map((campaign) => ({ id: campaign.id, campaign_name: campaign.campaign_name, status: campaign.status })));
        total = result.campaigns.total;
        page += 1;
      } while (all.length < total);
      return all;
    };
    const recordWorkspaceId = currentWorkspace?.id ?? contact.workspace;
    void Promise.allSettled([listTasks(), listMeetings({ page: 1, perPage: 100 }), listEmailMarketingCampaigns(), loadCampaignModule(), getContactTimeline(editingId, recordWorkspaceId || undefined)]).then(async ([taskResult, meetingResult, emailCampaignResult, campaignModuleResult, auditResult]) => {
      if (!active) return;
      const tasks = taskResult.status === "fulfilled" ? taskResult.value.filter((task) => task.contact_selection?.contact_ids?.includes(editingId)) : [];
      const meetings = meetingResult.status === "fulfilled" ? meetingResult.value.items.filter((meeting) => meeting.participants.some((person) => person.id === editingId && person.type === "contact")) : [];
      const tagIds = contactTagIds(contact);
      const emailCampaigns = emailCampaignResult.status === "fulfilled" ? emailCampaignResult.value : [];
      const campaigns = campaignModuleResult.status === "fulfilled" ? campaignModuleResult.value : [];
      const taskRows = (rows: typeof tasks) => rows.map((task) => ({ title: task.subject, detail: `${task.status}${task.due_date ? ` · Due ${task.due_date}` : ""}` }));
      setContactRelated([
        { title: "Open Tasks", items: taskRows(tasks.filter((task) => task.status.toLowerCase() !== "completed")) },
        { title: "Closed Tasks", items: taskRows(tasks.filter((task) => task.status.toLowerCase() === "completed")) },
        { title: "Invited Meetings", items: meetings.map((meeting) => ({ title: meeting.title, detail: new Date(meeting.starts_at).toLocaleString() })) },
        { title: "Products", items: [] },
        { title: "Emails", items: (await Promise.allSettled(emailCampaigns.map(async (campaign) => {
          const status = (campaign.status ?? "").toLowerCase();
          const isTagged = campaign.tag_ids?.some((id) => tagIds.includes(id)) ?? false;
          const isDraftOrScheduled = isTagged && (status.includes("draft") || status.includes("scheduled"));
          const recipients = status.includes("sent") ? await getEmailMarketingRecipients(campaign.id) : [];
          const wasSent = Boolean(contact.email) && recipients.some((recipient) => recipient.sent && recipient.email.trim().toLowerCase() === contact.email.trim().toLowerCase());
          if (!isDraftOrScheduled && !wasSent) return null;
          const workspaceId = currentWorkspace?.id ?? contact.workspace;
          return { title: campaign.subject, detail: campaign.status, href: `${workspaceId ? `/workspace/${workspaceId}` : ""}/email-marketing#view-${campaign.id}` };
        }))).flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []) },
        { title: "Campaigns", items: campaigns.map((campaign) => { const workspaceId = currentWorkspace?.id ?? contact.workspace; return { title: campaign.campaign_name, detail: campaign.status ?? "", href: `${workspaceId ? `/workspace/${workspaceId}` : ""}/campaigns#view-${campaign.id}` }; }) },
      ]);
      const auditEvents = auditResult.status === "fulfilled" ? auditResult.value.map(formatContactTimelineEvent) : [];
      setContactTimeline([...(auditEvents.length ? auditEvents : [{ title: "Contact created", date: contact.createdAt }]), ...tasks.map((task) => ({ title: `Task: ${task.subject}`, detail: task.status, date: task.updated_at || task.created_at })), ...meetings.map((meeting) => ({ title: `Meeting: ${meeting.title}`, date: meeting.starts_at }))].sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? ""))));
    });
    return () => { active = false; };
  }, [viewing, editingId, contacts, currentWorkspace?.id]);
  useAutoDismissMessage(notice, setNotice);
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [bulkDeleteIds, setBulkDeleteIds] = useState<string[] | null>(null);
  const [moveRequest, setMoveRequest] = useState<{
    id: string;
    to: MoveTarget;
    workspaceIds: string[];
    leadPriority?: "Cold" | "Warm" | "Hot";
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [entriesPerPage, setEntriesPerPage] = useState(5);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const contactOwner = user?.display_name || user?.employee_name || user?.username || "";
  const workspaceMembers = useWorkspaceMembers();
  const contactOwnerName = (id: string) =>
    workspaceMembers.find((member) => member.id === id)?.name ??
    (id === user?.id ? contactOwner : id ? "Unknown user" : contactOwner || "—");
  const workspaceNames = useMemo(
  () => new Map(workspaces.map((workspace) => [workspace.id, workspace.name])),
  [workspaces],
);
const [workspaceIds, setWorkspaceIds] = useState<string[]>([])
const assignedWorkspaceIds = getEmployeeWorkspaceIds(user?.email ?? "");
const availableWorkspaces = assignedWorkspaceIds
  ? workspaces.filter((workspace) => assignedWorkspaceIds.includes(workspace.id))
  : workspaces;
const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setShowQuickForm(false);
    setContacts([]);
    setContactsLoading(true);
    void listContacts()
      .then((items) => {
        if (!active) return;
        const all = items.map(fromApiContact);
        // Inside a workspace, show only that workspace's contacts.
        setContacts(
          currentWorkspace
            ? all.filter((contact) => contact.workspace === currentWorkspace.id)
            : all,
        );
      })
      .catch((error: unknown) => {
        if (active) {
          setPageError(
            error instanceof Error ? error.message : "Unable to load contacts.",
          );
        }
      })
      .finally(() => { if (active) setContactsLoading(false); });
    return () => {
      active = false;
    };
  }, [currentWorkspace?.id]);

  useEffect(() => {
    if (!currentWorkspace?.id) {
      setTags([]);
      return;
    }
    void listTags()
      .then(setTags)
      .catch(() => setTags([]));
  }, [currentWorkspace?.id]);

  useEffect(() => {
    let active = true;
    void listOptions("lead_source")
      .then((options) => {
        if (active) {
          setLeadSources([
            ...new Set([
              ...defaultLeadSources,
              ...options.map((option) => option.value.trim()),
            ]),
          ].filter(Boolean));
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLeadSourcesError(
            error instanceof Error
              ? error.message
              : "Unable to load configured lead sources.",
          );
        }
      })
      .finally(() => {
        if (active) setLeadSourcesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
  let active = true;

  void listWorkspaces()
    .then((workspaces) => {
      if (active) {
        setWorkspaces(workspaces);
      }
    })
    .catch((error: unknown) => {
      if (active) {
        console.error(error);
      }
    });

  return () => {
    active = false;
  };
}, []);

  // A contact copied to several workspaces is stored as one row per workspace
  // by the API. In the global view, combine exact copies for display.
  const groupedContacts = useMemo<ContactGroup[]>(() => {
    const groups = new Map<string, ContactGroup>();
    for (const contact of contacts) {
      const signature = contactSignature(contact);
      const existing = groups.get(signature);
      if (existing && !existing.workspaceIds.includes(contact.workspace)) {
        existing.workspaceIds.push(contact.workspace);
      } else if (!existing) {
        groups.set(signature, {
          contact,
          workspaceIds: contact.workspace ? [contact.workspace] : [],
        });
      } else {
        // Identical records in the same workspace are separate contacts.
        groups.set(`${signature}:${contact.id}`, {
          contact,
          workspaceIds: contact.workspace ? [contact.workspace] : [],
        });
      }
    }
    return [...groups.values()];
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const matches = groupedContacts.filter(({ contact, workspaceIds }) =>
      (!query || [
        contactName(contact),
        contact.company,
        contact.email,
        contact.phone,
        contact.otherPhone,
        workspaceIds.map((id) => workspaceNames.get(id) ?? "").join(" "),
        contact.leadSource,
      ].some((value) => value.toLowerCase().includes(query))) &&
      (!filterValues.leadSource || contact.leadSource === filterValues.leadSource) &&
      (!filterValues.department || contact.department === filterValues.department) &&
      (!filterValues.workspace || workspaceIds.includes(filterValues.workspace)) &&
      (!filterValues.owner || contact.contactOwner === filterValues.owner) &&
      (!filterValues.tag.length || contactTagIds(contact).some((id) => filterValues.tag.includes(id))),
    );
    if (!sortState) return matches;
    const direction = sortState.direction === "asc" ? 1 : -1;
    const getValue = (entry: ContactGroup) => {
      switch (sortState.key) {
        case "name": return contactName(entry.contact);
        case "company": return entry.contact.company;
        case "email": return entry.contact.email;
        case "phone": return [entry.contact.phoneCountryCode, entry.contact.phone].filter(Boolean).join(" ");
        case "workspace": return entry.workspaceIds.map((id) => workspaceNames.get(id) ?? id).join(", ");
        case "leadSource": return entry.contact.leadSource;
      }
    };
    return [...matches].sort((a, b) => getValue(a).localeCompare(getValue(b), undefined, { numeric: true, sensitivity: "base" }) * direction);
  }, [filterValues, groupedContacts, searchTerm, sortState, workspaceNames]);

  const filterOptions = (values: string[]): FilterOption[] =>
    [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((value) => ({ value, label: value }));
  const contactFilterFields: FilterField[] = [
    { id: "leadSource", label: "Lead source", value: filterValues.leadSource, options: filterOptions(leadSources) },
    { id: "department", label: "Department", value: filterValues.department, options: filterOptions(contacts.map((contact) => contact.department)) },
    { id: "workspace", label: "Workspace", value: filterValues.workspace, options: availableWorkspaces.map((workspace) => ({ value: workspace.id, label: workspace.name })) },
    { id: "owner", label: "Contact owner", value: filterValues.owner, options: workspaceMembers.map((member) => ({ value: member.id, label: member.name })) },
    { id: "tag", label: "Tag", type: "tags", value: filterValues.tag, options: tags.filter((tag) => tag.status === 1).map((tag) => ({ value: tag.id, label: tag.name, color: tag.color })) },
  ];
  const toggleContactSort = (key: ContactSortKey) => {
    setSortState((current) => ({ key, direction: current?.key === key && current.direction === "asc" ? "desc" : "asc" }));
    setPage(1);
  };

  const totalPages = Math.max(
    1,
    Math.ceil(filteredContacts.length / entriesPerPage),
  );
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * entriesPerPage;
  const paginatedContacts = filteredContacts.slice(
    startIndex,
    startIndex + entriesPerPage,
  );
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);
  const allPageSelected =
    paginatedContacts.length > 0 &&
    paginatedContacts.every(({ contact }) => selectedIds.includes(contact.id));
  const selectedCount = selectedIds.filter((id) =>
    contacts.some((contact) => contact.id === id),
  ).length;
  const contactToDelete =
    contacts.find((contact) => contact.id === deleteId) ?? null;

  const clearMessages = () => {
    setPageError("");
    setNotice("");
  };

  const openAddForm = () => {
    if (!canCreate) return;
    clearMessages();
    setShowQuickForm(false);
    setAddMenuOpen(false);
    setEditingId(null);
    setViewing(false);
    setFormValues({ ...emptyForm, workspace: currentWorkspace?.id ?? "" });
    setSelectedPhoto(null);
    setPhotoPreview("");
    setFormErrors({});
    setFormError("");
    setShowForm(true);
    setWorkspaceIds(currentWorkspace ? [currentWorkspace.id] : []);
  };

  const openQuickForm = () => {
    if (!canCreate || !currentWorkspace?.id) return;
    clearMessages();
    setShowForm(false);
    setShowQuickForm(true);
    setAddMenuOpen(false);
    setQuickText("");
    setQuickTagId("");
    setQuickError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const closeQuickForm = () => {
    setShowQuickForm(false);
    setQuickError("");
  };

  const reviewQuickRows = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const populated = quickText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
      const [email = "", firstName = ""] = line.split(",", 2).map((part) => part.trim());
      return { email, firstName, tagId: quickTagId };
    });
    if (!populated.length) {
      setQuickError("Enter at least one email address.");
      return;
    }
    const invalid = populated.find((row) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email));
    if (invalid) {
      setQuickError(`“${invalid.email}” is not a valid email address.`);
      return;
    }
    setQuickError("");
    void submitQuickRows(populated);
  };

  const submitQuickRows = async (rows: Array<{ email: string; firstName: string; tagId: string }>) => {
    if (!currentWorkspace?.id || !rows.length) return;
    setIsSaving(true);
    setQuickError("");
    const createdContacts: LocalContact[] = [];
    const failures: string[] = [];
    for (const row of rows) {
      try {
        const created = await createContact(toContactPayload({
          ...emptyForm,
          firstName: row.firstName,
          email: row.email,
          tagId: row.tagId,
          tagIds: JSON.stringify(row.tagId ? [row.tagId] : []),
          workspace: currentWorkspace.id,
        }));
        createdContacts.push(fromApiContact(created));
      } catch (error) {
        failures.push(`${row.email}: ${error instanceof Error ? error.message : "Could not add contact."}`);
      }
    }
    if (createdContacts.length) {
      setContacts((current) => [...createdContacts, ...current]);
      setPage(1);
    }
    setIsSaving(false);
    if (failures.length) {
      setQuickError(`${createdContacts.length} contact${createdContacts.length === 1 ? "" : "s"} added. ${failures.join(" ")}`);
      return;
    }
    setNotice(`${createdContacts.length} contact${createdContacts.length === 1 ? "" : "s"} added to ${currentWorkspace.name}.`);
    closeQuickForm();
  };

  const openEditForm = useCallback((contact: LocalContact) => {
    if (!canUpdate) return;
    setPageError("");
    setNotice("");
    setEditingId(contact.id);
    setViewing(false);
    setFormValues({
      contactOwner: contact.contactOwner,
      workspace: contact.workspace,
      secondaryEmail: contact.secondaryEmail,
      homePhone: contact.homePhone,
      homePhoneCountryCode: contact.homePhoneCountryCode,
      mobile: contact.mobile,
      mobileCountryCode: contact.mobileCountryCode,
      dateOfBirth: contact.dateOfBirth,
      emailOptOut: contact.emailOptOut,
      description: contact.description,
      firstName: contact.firstName,
      lastName: contact.lastName,
      company: contact.company ?? "",
      email: contact.email,
      linkedinUrl: contact.linkedinUrl,
      website: contact.website,
      phoneCountryCode: contact.phoneCountryCode,
      phone: contact.phone,
      otherPhone: contact.otherPhone,
      otherPhoneCountryCode: contact.otherPhoneCountryCode,
      department: contact.department,
      leadSource: contact.leadSource,
      tagId: contact.tagId,
      tagIds: contact.tagIds,
      addressLine1: contact.addressLine1,
      addressLine2: contact.addressLine2,
      city: contact.city,
      state: contact.state,
      country: contact.country,
      pincode: contact.pincode,
      latitude: contact.latitude,
      longitude: contact.longitude,
      otherAddressLine1: contact.otherAddressLine1,
      otherAddressLine2: contact.otherAddressLine2,
      otherCity: contact.otherCity,
      otherState: contact.otherState,
      otherCountry: contact.otherCountry,
      otherPincode: contact.otherPincode,
    });
    setSelectedPhoto(null);
    setPhotoPreview(contact.photoUrl);
    setFormErrors({});
    setFormError("");
    setShowForm(true);
    setWorkspaceIds(contact.workspace ? [contact.workspace] : []);
  }, [canUpdate]);

  const handledTagMemberEditId = useRef<string | null>(null);
  const returnToPreviousAfterTagEdit = useRef(false);
  const returnTagIdAfterTagEdit = useRef<string | null>(null);
  useEffect(() => {
    const requestedId = (location.state as { tagMemberEditId?: unknown } | null)?.tagMemberEditId;
    if (typeof requestedId !== "string" || handledTagMemberEditId.current === requestedId) return;
    const contact = contacts.find((item) => item.id === requestedId);
    if (!contact) return;
    handledTagMemberEditId.current = requestedId;
    returnToPreviousAfterTagEdit.current = true;
    const requestedReturnTagId = (location.state as { returnTagId?: unknown } | null)?.returnTagId;
    returnTagIdAfterTagEdit.current = typeof requestedReturnTagId === "string" ? requestedReturnTagId : null;
    openEditForm(contact);
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true, state: null });
  }, [contacts, location.pathname, location.search, location.hash, location.state, navigate, openEditForm]);

  const openViewForm = (contact: LocalContact) => {
    clearMessages();
    setEditingId(contact.id);
    setFormValues({
      contactOwner: contact.contactOwner,
      workspace: contact.workspace,
      secondaryEmail: contact.secondaryEmail,
      homePhone: contact.homePhone,
      homePhoneCountryCode: contact.homePhoneCountryCode,
      mobile: contact.mobile,
      mobileCountryCode: contact.mobileCountryCode,
      dateOfBirth: contact.dateOfBirth,
      emailOptOut: contact.emailOptOut,
      description: contact.description,
      firstName: contact.firstName,
      lastName: contact.lastName,
      company: contact.company ?? "",
      email: contact.email,
      linkedinUrl: contact.linkedinUrl,
      website: contact.website,
      phoneCountryCode: contact.phoneCountryCode,
      phone: contact.phone,
      otherPhone: contact.otherPhone,
      otherPhoneCountryCode: contact.otherPhoneCountryCode,
      department: contact.department,
      leadSource: contact.leadSource,
      tagId: contact.tagId,
      tagIds: contact.tagIds,
      addressLine1: contact.addressLine1,
      addressLine2: contact.addressLine2,
      city: contact.city,
      state: contact.state,
      country: contact.country,
      pincode: contact.pincode,
      latitude: contact.latitude,
      longitude: contact.longitude,
      otherAddressLine1: contact.otherAddressLine1,
      otherAddressLine2: contact.otherAddressLine2,
      otherCity: contact.otherCity,
      otherState: contact.otherState,
      otherCountry: contact.otherCountry,
      otherPincode: contact.otherPincode,
    });
    setSelectedPhoto(null);
    setPhotoPreview(contact.photoUrl);
    setFormErrors({});
    setFormError("");
    setShowForm(true);
    setWorkspaceIds(contact.workspace ? [contact.workspace] : []);
    setViewing(true);
  };

  const handledRouteContact = useRef<string | null>(null);
  useEffect(() => {
    if (!recordId) {
      handledRouteContact.current = null;
      return;
    }
    const routeKey = `${recordId}:${recordAction ?? "view"}`;
    if (handledRouteContact.current === routeKey) return;
    const contact = contacts.find((item) => item.id === recordId);
    if (!contact) return;
    handledRouteContact.current = routeKey;
    if (recordAction === "edit") openEditForm(contact);
    else openViewForm(contact);
  }, [contacts, openEditForm, recordAction, recordId]);

  const handledOpenContactId = useRef<string | null>(null);
  useEffect(() => {
    const requestedId = (location.state as { openContactId?: unknown } | null)?.openContactId;
    if (typeof requestedId !== "string" || handledOpenContactId.current === requestedId) return;
    const contact = contacts.find((item) => item.id === requestedId);
    if (!contact) return;
    handledOpenContactId.current = requestedId;
    openViewForm(contact);
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true, state: null });
  }, [contacts, location.pathname, location.search, location.hash, location.state, navigate]);

  const closeForm = () => {
    if (returnToPreviousAfterTagEdit.current) {
      returnToPreviousAfterTagEdit.current = false;
      const tagId = returnTagIdAfterTagEdit.current;
      returnTagIdAfterTagEdit.current = null;
      if (currentWorkspace?.id && tagId) {
        navigate(`/workspace/${currentWorkspace.id}/tags`, { state: { openTagId: tagId } });
      } else {
        navigate(-1);
      }
      return;
    }
    if (recordId) {
      const basePath = location.pathname.replace(/\/[^/]+(?:\/edit)?\/?$/, "");
      navigate(basePath);
    }
    embed?.onClose();
    setShowForm(false);
    setEditingId(null);
    setViewing(false);
    setFormValues({ ...emptyForm, workspace: currentWorkspace?.id ?? "" });
    setSelectedPhoto(null);
    setPhotoPreview("");
    setFormErrors({});
    setFormError("");
    setWorkspaceIds([]);
    setWorkspaceMenuOpen(false);
  };

  const updateField = (field: FieldKey, value: string | boolean) => {
    setFormValues((current) => ({ ...current, [field]: value }));
    setFormErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFormError("Please select an image file.");
      return;
    }
    if (file.size > maxContactPhotoSize) {
      setFormError("Contact photos must be 5 MB or smaller.");
      return;
    }
    setSelectedPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
    setFormError("");
  };

  const readContactFormValues = (): ContactFields => {
    const form = document.getElementById("contact-form");
    if (!(form instanceof HTMLFormElement)) return formValues;

    const submittedValues = { ...formValues };
    for (const key of Object.keys(emptyForm) as FieldKey[]) {
      const control = form.elements.namedItem(key);
      if (control instanceof HTMLInputElement && key === "emailOptOut") {
        submittedValues.emailOptOut = control.checked;
      } else if (
        control instanceof HTMLInputElement ||
        control instanceof HTMLSelectElement ||
        control instanceof HTMLTextAreaElement
      ) {
        Object.assign(submittedValues, { [key]: control.value });
      }
    }
    return submittedValues;
  };

  const saveContact = async (
    values: ContactFields = readContactFormValues(),
  ): Promise<LocalContact | null> => {
    setFormValues(values);
    const lengthErrors: FieldErrors = {};
    for (const field of Object.keys(contactFieldLimits) as StringFieldKey[]) {
      const error = contactFieldError(field, values[field]);
      if (error) lengthErrors[field] = error;
    }
    setFormErrors(lengthErrors);
    if (Object.values(lengthErrors).some(Boolean)) return null;

    try {
      let savedAll: LocalContact[] = [];
      let saved: LocalContact | undefined;
      if (editingId) {
  const targets = currentWorkspace ? [currentWorkspace.id] : workspaceIds;
  // keep the contact's own workspace if still selected, else use the first selected
  const primary = targets.includes(values.workspace)
    ? values.workspace
    : (targets[0] ?? "");

  const response = await updateContact(
    editingId,
    toContactPayload({ ...values, workspace: primary }),
  );
  const updated = fromApiContact(response);
  saved = updated;

  // any other ticked workspace gets its own copy
  const extras: LocalContact[] = [];
  for (const wsId of targets.filter((id) => id !== primary)) {
    const copy = await createContact(
      toContactPayload({ ...values, workspace: wsId }),
    );
    extras.push(fromApiContact(copy));
  }

  savedAll = [updated, ...extras];
  setContacts((current) => [
    ...extras,
    ...current.map((contact) => (contact.id === updated.id ? updated : contact)),
  ]);
  setNotice(
    extras.length
      ? `Contact updated and copied to ${extras.length} more workspace(s).`
      : "Contact updated.",
  );
      } else {
        const targets = currentWorkspace ? [currentWorkspace.id] : workspaceIds;
        const primary = targets.includes(values.workspace)
          ? values.workspace
          : (targets[0] ?? "");
        const created = fromApiContact(
          await createContact(
            toContactPayload({ ...values, workspace: primary }),
          ),
        );
        saved = created;

        const extras: LocalContact[] = [];
        for (const workspaceId of targets.filter((id) => id !== primary)) {
          const copy = await createContact(
            toContactPayload({ ...values, workspace: workspaceId }),
          );
          extras.push(fromApiContact(copy));
        }

        savedAll = [created, ...extras];
        setContacts((current) => [created, ...extras, ...current]);
        setNotice(
          extras.length
            ? `Contact created and copied to ${extras.length} more workspace(s).`
            : "Contact created.",
        );
      }
      if (selectedPhoto) {
        for (const c of savedAll) {
          const uploaded = fromApiContact(await uploadContactPhoto(c.id, selectedPhoto));
          setContacts((current) =>
            current.map((x) => (x.id === uploaded.id ? uploaded : x)),
          );
          if (c.id === saved.id) saved = uploaded;
        }
      }
      setPageError("");
      return saved ?? null;
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save this contact.",
      );
      return null;
    }
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editingId ? !canUpdate : !canCreate) return;
    setIsSaving(true);
    try {
      if (await saveContact()) closeForm();
    } finally {
      setIsSaving(false);
    }
  };

  /** Form buttons: save the contact and also add it to Leads / Customers. */
  const handleSaveAndAdd = async (to: MoveTarget) => {
    if (!canUpdate || (editingId ? !canUpdate : !canCreate)) return;
    setIsSaving(true);
    try {
      const saved = await saveContact();
      if (!saved) return;
      try {
        if (to === "leads") await addContactToLeads(saved.id, saved.workspace);
        else await addContactToCustomers(saved.id, saved.workspace);
        setContacts((current) =>
          current.filter((contact) => contact.id !== saved.id),
        );
        setSelectedIds((current) =>
          current.filter((contactId) => contactId !== saved.id),
        );
      } catch (error) {
        setFormError(
          error instanceof Error
            ? error.message
            : `Unable to add this contact to ${to}.`,
        );
        return;
      }
      setNotice(
        `${contactName(saved)} saved and added to ${to === "leads" ? "Leads" : "Customers"}.`,
      );
      closeForm();
    } finally {
      setIsSaving(false);
    }
  };

  /** Row action: move the contact to Leads / Customers (removed from Contacts). */
  const confirmMove = async () => {
    if (!canUpdate) return;
    if (!moveRequest) return;
    const contact = contacts.find((item) => item.id === moveRequest.id);
    if (!contact) {
      setMoveRequest(null);
      return;
    }
    setIsSaving(true);
    const movedIds: string[] = [];
    try {
      if (moveRequest.to === "leads" && !currentWorkspace) {
        const targets = [...new Set(moveRequest.workspaceIds)];
        if (!targets.length) throw new Error("Select at least one workspace.");
        const signature = contactSignature(contact);
        for (const workspaceId of targets) {
          const existing = contacts.find(
            (item) => item.workspace === workspaceId && contactSignature(item) === signature,
          );
          if (existing) {
            await addContactToLeads(existing.id, workspaceId);
            await updateContact(existing.id, { lead_priority: moveRequest.leadPriority ?? "Cold" });
            movedIds.push(existing.id);
          } else {
            const copy = await createContact(
              toContactPayload({ ...contact, workspace: workspaceId }),
            );
            try {
              await addContactToLeads(copy.id, workspaceId);
              await updateContact(copy.id, { lead_priority: moveRequest.leadPriority ?? "Cold" });
            } catch (error) {
              await deleteContact(copy.id).catch(() => undefined);
              throw error;
            }
          }
        }
      } else if (moveRequest.to === "leads") {
        const workspaceId = currentWorkspace?.id;
        if (!workspaceId) throw new Error("Select a workspace before moving this contact to Leads.");
        await addContactToLeads(contact.id, workspaceId);
        await updateContact(contact.id, { lead_priority: moveRequest.leadPriority ?? "Cold" });
        movedIds.push(contact.id);
      } else {
        await addContactToCustomers(contact.id, contact.workspace);
        movedIds.push(contact.id);
      }
      setContacts((current) => current.filter((item) => !movedIds.includes(item.id)));
      setSelectedIds((current) => current.filter((id) => !movedIds.includes(id)));
      setPageError("");
      setNotice(
        `${contactName(contact)} moved to ${moveRequest.to === "leads" ? "Leads" : "Customers"}${moveRequest.to === "leads" && !currentWorkspace ? ` in ${moveRequest.workspaceIds.length} workspace(s)` : ""}.`,
      );
    } catch (error) {
      if (movedIds.length) {
        setContacts((current) => current.filter((item) => !movedIds.includes(item.id)));
        setSelectedIds((current) => current.filter((id) => !movedIds.includes(id)));
      }
      setPageError(
        error instanceof Error ? error.message : "Unable to move this contact.",
      );
    } finally {
      setIsSaving(false);
      setMoveRequest(null);
    }
  };

  const toggleSelected = (contactId: string) => {
    setSelectedIds((current) =>
      current.includes(contactId)
        ? current.filter((id) => id !== contactId)
        : [...current, contactId],
    );
  };

  const toggleSelectAll = () => {
    if (allPageSelected) {
      setSelectedIds((current) =>
        current.filter(
          (selectedId) =>
            !paginatedContacts.some(({ contact }) => contact.id === selectedId),
        ),
      );
      return;
    }
    setSelectedIds((current) => [
      ...new Set([
        ...current,
        ...paginatedContacts.map(({ contact }) => contact.id),
      ]),
    ]);
  };

  const confirmDelete = async () => {
    if (!canDelete) return;
    if (!deleteId) return;
    setIsSaving(true);
    try {
      await deleteContact(deleteId);
      setContacts((current) =>
        current.filter((contact) => contact.id !== deleteId),
      );
      setSelectedIds((current) => current.filter((id) => id !== deleteId));
      setDeleteId(null);
      setPageError("");
      setNotice("Contact deleted.");
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Unable to delete this contact.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const renderInput = (
    field: StringFieldKey,
    label: string,
    options: {
      type?: string;
      inputMode?: "text" | "email" | "tel" | "decimal";
      fullWidth?: boolean;
      placeholder?: string;
      min?: number;
      max?: number;
      step?: number | "any";
    } = {},
  ) => {
    const error = formErrors[field] || contactFieldError(field, formValues[field]);
    return (
    <div className={options.fullWidth ? "md:col-span-2" : undefined}>
      <label
        htmlFor={`contact-${field}`}
        className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300"
      >
        {label}
      </label>
      <input
        id={`contact-${field}`}
        name={field}
        type={options.type ?? "text"}
        inputMode={options.inputMode}
        min={options.min}
        max={options.max}
        step={options.step}
        placeholder={options.placeholder}
        value={formValues[field]}
        onChange={(event) => updateField(field, event.target.value)}
        onBlur={() => {
          const fieldError = contactFieldError(field, formValues[field]);
          setFormErrors((current) => ({ ...current, [field]: fieldError || undefined }));
        }}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `error-${field}` : undefined}
        className={`${inputClass}${error ? " border-red-500 focus:border-red-500 focus:ring-red-100" : ""}`}
      />
      {error && (
        <p id={`error-${field}`} className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
    );
  };

  const renderSectionTitle = (title: string) => (
    <div className="border-b border-gray-100 pb-3 dark:border-gray-800">
      <h4 className="text-base font-semibold text-gray-800 dark:text-white/90">
        {title}
      </h4>
    </div>
  );

  const renderAddressFields = (otherAddress = false) => {
    const prefix = otherAddress ? "other" : "";
    const field = (name: string) =>
      `${prefix}${prefix ? name : name[0].toLowerCase() + name.slice(1)}` as StringFieldKey;
    return (
      <div className="grid gap-5 md:grid-cols-2">
        {renderInput(field("AddressLine1"), "Flat / House no. / Building", {
          placeholder: "Enter flat, house number or building",
        })}
        {renderInput(field("AddressLine2"), "Street address", {
          placeholder: "Enter street address",
        })}
        {renderInput(field("City"), "City", {
          placeholder: "Enter city",
        })}
        {renderInput(field("State"), "State", {
          placeholder: "Enter state",
        })}
        {renderInput(field("Country"), "Country", {
          placeholder: "Enter country",
        })}
        {renderInput(field("Pincode"), "Pincode", {
          placeholder: "Enter pincode",
        })}
        {!otherAddress && renderInput("latitude", "Latitude", { type: "number", inputMode: "decimal", min: -90, max: 90, step: "any", placeholder: "Enter latitude (-90 to 90)" })}
        {!otherAddress && renderInput("longitude", "Longitude", { type: "number", inputMode: "decimal", min: -180, max: 180, step: "any", placeholder: "Enter longitude (-180 to 180)" })}
      </div>
    );
  };

  

const clearSelection = () => {
  setSelectedIds([]);
};

const requestBulkDelete = () => {
  if (!canDelete) return;
  const idsToDelete = selectedIds.filter((id) =>
    contacts.some((contact) => contact.id === id)
  );

  if (idsToDelete.length === 0 || isSaving) return;
  setBulkDeleteIds(idsToDelete);
};

const confirmBulkDelete = async () => {
  if (!canDelete || !bulkDeleteIds?.length || isSaving) return;
  const idsToDelete = bulkDeleteIds;

  setIsSaving(true);
  setPageError("");
  setNotice("");

  try {
    const result = await bulkDeleteContacts(idsToDelete);

    setContacts((current) =>
      current.filter((contact) => !idsToDelete.includes(contact.id))
    );

    setSelectedIds((current) =>
      current.filter((id) => !idsToDelete.includes(id))
    );

    setNotice(`${result.deleted} contact(s) deleted successfully.`);
    setBulkDeleteIds(null);
  } catch (error) {
    setBulkDeleteIds(null);
    setPageError(
      error instanceof Error
        ? error.message
        : "Unable to delete selected contacts."
    );
  } finally {
    setIsSaving(false);
  }
};

const handleBulkTag = async () => {
  if (!canUpdate || !bulkTagId || isSaving) return;
  const ids = selectedIds.filter((id) => contacts.some((contact) => contact.id === id));
  if (!ids.length) return;
  setIsSaving(true);
  setPageError("");
  try {
    await Promise.all(ids.map((id) => {
      const contact = contacts.find((item) => item.id === id);
      let tagIds: string[] = [];
      try { const parsed: unknown = JSON.parse(contact?.tagIds || "[]"); if (Array.isArray(parsed)) tagIds = parsed.filter((tagId): tagId is string => typeof tagId === "string"); } catch { if (contact?.tagId) tagIds = [contact.tagId]; }
      return updateContact(id, { tag_ids: [...new Set([...tagIds, bulkTagId])], tag_id: tagIds[0] ?? bulkTagId });
    }));
    const refreshed = (await listContacts()).map(fromApiContact).filter((contact) => !currentWorkspace || contact.workspace === currentWorkspace.id);
    setContacts(refreshed);
    setSelectedIds([]);
    setBulkTagId("");
    setNotice(`Tag assigned to ${ids.length} contact${ids.length === 1 ? "" : "s"}.`);
  } catch (error) {
    setPageError(error instanceof Error ? error.message : "Unable to assign tag.");
  } finally { setIsSaving(false); }
};

  const embedInit = useRef(false);
  useEffect(() => {
    if (!embed || embedInit.current) return;
    embedInit.current = true;
    if (canCreate) openAddForm();
  }, [embed, canCreate]);

  const assignedTag = tags.find((tag) => tag.id === formValues.tagId);

  const mailIds = mailRecipientIds(location.search);
  const closeMail = () => navigate({ pathname: location.pathname, search: mailRecipientSearch(location.search, []) }, { replace: true });
  if (mailIds.length && canSendInventoryMail && currentWorkspace && contactsLoading) return <p className="p-6 text-sm text-gray-500" role="status">Loading recipients…</p>;
  if (mailIds.length && canSendInventoryMail && currentWorkspace && mailIds.some((id) => !contacts.some((contact) => contact.id === id))) return <div className="space-y-3 p-6"><p role="alert">One or more selected contacts could not be loaded.</p><button type="button" className="h-10 rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium" onClick={closeMail}>Back to contacts</button></div>;
  return mailIds.length && canSendInventoryMail && currentWorkspace ? <InventoryBulkMail workspace={currentWorkspace.id}
    targets={contacts.map((contact) => ({
      id: contact.id, name: [contact.firstName, contact.lastName].filter(Boolean).join(" ") || contact.email || "Contact", email: contact.email, module: "contacts", fields: contact as unknown as Record<string, unknown>,
    }))} initialSelectedIds={mailIds} tagOptions={tags.map(({ id, name }) => ({ id, name }))}
    onClose={closeMail} onSaved={(message) => {
      closeMail(); setSelectedIds([]); setNotice(message);
    }} /> : (
    <>
      {!embed && (
        <PageMeta
          title="Contacts | Yatzar Operations"
          description="Yatzar Operations contacts"
        />
      )}
      {!embed && (
        <PageBreadcrumb
          pageTitle={t("sidebar.items.contacts")}
          parent={currentWorkspace ? { label: "Engagement" } : undefined}
        />
      )}
      {pageError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400"
        >
          {pageError}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-400"
        >
          {notice}
        </div>
      )}

      {!showForm && !showQuickForm && !embed && !recordId && (
        <section className="max-w-full min-w-0 overflow-visible rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
        <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Contact Information
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Manage contact records and their information in one place.
            </p>
          </div>
          <div className={`flex flex-wrap gap-2 ${currentWorkspace ? "items-start" : "items-center"}`}>
            {canCreate && <SpreadsheetBulkImport
              label="Contact"
              fileName="contacts"
              fields={contactBulkImportFields}
              showSummary={false}
              onSummaryChange={setContactImportSummary}
              onImportRow={async (row) => {
                const values = { ...emptyForm, ...row, workspace: currentWorkspace?.id ?? "" } as ContactFields;
                await createContact({
                  ...toContactPayload(values),
                  tag_name: String(row.tagName ?? "").trim() || null,
                });
              }}
              onImportComplete={async () => {
                const items = (await listContacts()).map(fromApiContact);
                setContacts(currentWorkspace
                  ? items.filter((contact) => contact.workspace === currentWorkspace.id)
                  : items);
                setPage(1);
              }}
            />}
            {canCreate && currentWorkspace?.id && <div className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={addMenuOpen}
                onClick={() => setAddMenuOpen((open) => !open)}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs transition hover:bg-brand-600"
              >
                <Plus size={17} /> Add Contact <ChevronDown size={15} />
              </button>
              {addMenuOpen && <div role="menu" className="absolute right-0 z-20 mt-2 w-48 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg dark:border-gray-700 dark:bg-gray-dark">
                <button type="button" role="menuitem" onClick={openQuickForm} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-white/5">
                  <Zap size={16} className="text-brand-500" /> Quick form
                </button>
                <button type="button" role="menuitem" onClick={openAddForm} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-white/5">
                  <FileText size={16} className="text-brand-500" /> Form
                </button>
              </div>}
            </div>}
            {canCreate && !currentWorkspace?.id && <button
              type="button"
              onClick={openAddForm}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs transition hover:bg-brand-600"
            >
              <span className="text-lg leading-none">+</span>Add Contact
            </button>}
          </div>
        </div>

        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          {displayMode === "list" && <label className="flex items-center justify-start gap-2 text-sm text-gray-500 dark:text-gray-400">
              Show
              <select
                value={entriesPerPage}
                onChange={(event) => {
                  setEntriesPerPage(Number(event.target.value));
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-gray-200 bg-transparent px-2 text-gray-700 dark:border-[#303030] dark:bg-[#1f1f1f] dark:text-gray-300"
              >
                {[5, 10, 25, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              entries
            </label>}
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-nowrap sm:items-center">
            <RecordViewSwitch value={displayMode} onChange={(mode) => setDisplayMode(mode === "chart" || mode === "map" ? mode : "list")} withMap />
            <div className="hidden w-3 shrink-0 sm:block" aria-hidden="true" />
            <div className="relative w-full sm:w-64 sm:shrink-0">
              <span className="pointer-events-none absolute inset-s-3 top-1/2 -translate-y-1/2 text-gray-400">
                ⌕
              </span>
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  setPage(1);
                }}
                placeholder="Search contacts"
                className="h-11 w-full min-w-0 rounded-lg border border-gray-200 bg-transparent px-3 ps-9 text-base text-gray-800 shadow-theme-xs transition outline-none focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 sm:text-sm dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:focus:border-brand-800"
              />
            </div>
            <FilterMenu
              fields={contactFilterFields}
              onChange={(id, value) => {
                setFilterValues((current) => ({ ...current, [id]: value }));
                setPage(1);
              }}
              onClear={() => {
                setFilterValues({ leadSource: "", department: "", workspace: "", owner: "", tag: [] });
                setPage(1);
              }}
            />
            <ManageColumns columns={contactColumnOptions} layout={layout} onSave={saveLayout} />
          </div>
        </div>
        
{canSelectRows && selectedCount > 0 && (
  <div className="flex flex-col gap-3 border-y border-gray-200 bg-blue-50/80 px-5 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800 dark:bg-white/5">
    <span className="text-sm text-gray-700 dark:text-gray-300">
      <strong>{selectedCount}</strong> selected
    </span>

    <div className="flex flex-wrap items-center gap-2">
      {canSendInventoryMail && <Link to={{ pathname: location.pathname, search: mailRecipientSearch(location.search, selectedIds) }} className="inline-flex h-10 items-center rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium dark:border-gray-700 dark:bg-gray-900">Send mail</Link>}
      {canUpdate && <><div className="w-48"><SearchableTagPicker options={tags.filter((tag) => tag.status === 1).map((tag) => ({ id: tag.id, name: tag.name }))} value={bulkTagId ? [bulkTagId] : []} onChange={(ids) => setBulkTagId(ids[0] ?? "")} /></div><button type="button" disabled={isSaving || !bulkTagId} onClick={() => void handleBulkTag()} className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white disabled:opacity-50">Assign tag</button></>}
      <button
        type="button"
        onClick={clearSelection}
        disabled={isSaving}
        className="h-10 rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
      >
        Clear selection
      </button>

      {canDelete && <button
        type="button"
        onClick={requestBulkDelete}
        disabled={isSaving}
        className="h-10 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
      >
        {isSaving ? "Deleting..." : `Delete ${selectedCount}`}
      </button>}
    </div>
  </div>
)}

        {displayMode === "map" && <div className="p-4"><RecordMapView onRecordClick={(pin) => {
          const record = filteredContacts.find(({ contact }) => contact.id === pin.id)?.contact;
          if (record) navigate(`${location.pathname.replace(/\/$/, "")}/${record.id}`);
        }} records={filteredContacts.map(({ contact }) => {
          const address = [contact.addressLine1, contact.addressLine2, contact.city, contact.state, contact.country, contact.pincode].filter(Boolean).join(", ");
          const firstTag = contactTagIds(contact).map((id) => tags.find((tag) => tag.id === id)).find(Boolean);
          const label = contactName(contact).trim() || contact.company.trim() || contact.email.trim() || "Unnamed contact";
          return { id: contact.id, name: label, address, color: firstTag?.color ?? "#64748b", latitude: contact.latitude ? Number(contact.latitude) : undefined, longitude: contact.longitude ? Number(contact.longitude) : undefined };
        })} /></div>}
        {displayMode === "chart" && <RecordChartView rows={filteredContacts} title="Contacts chart" fields={[
          { label: "Contact Name", get: ({ contact }) => contactName(contact) },
          { label: "Company", get: ({ contact }) => contact.company },
          { label: "Tags", get: ({ contact }) => contactTagIds(contact).map((id) => tags.find((tag) => tag.id === id)?.name).filter(Boolean).join(", ") },
          { label: "Email", get: ({ contact }) => contact.email },
          { label: "Phone", get: ({ contact }) => [contact.phoneCountryCode, contact.phone].filter(Boolean).join(" ") },
          { label: "Workspaces", get: ({ workspaceIds }) => workspaceIds.map((id) => workspaceNames.get(id) ?? id).join(", ") },
          { label: "Lead Source", get: ({ contact }) => contact.leadSource },
        ]} />}
        <div className={`custom-scrollbar max-w-full overflow-x-auto ${displayMode !== "list" ? "hidden" : ""}`}>
          <table className="w-full min-w-[900px] text-start">
              <thead className="border-y border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/2">
                <tr>
                  {canSelectRows && <th className="w-12 px-5 py-3">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      onChange={toggleSelectAll}
                      className="size-4 rounded accent-brand-500"
                      aria-label="Select all contacts on this page"
                    />
                  </th>}
                  {layout.visible.map((id) => {
                    const label = columnOptionsById.get(id)?.label;
                    const sortKeys: Partial<Record<string, ContactSortKey>> = {
                      contactName: "name", company: "company", email: "email", phone: "phone",
                      workspaces: "workspace", leadSource: "leadSource",
                    };
                    const sortKey = sortKeys[id];
                    return sortKey
                      ? <SortableTableHeader key={id} className={tableHeaderClass}
                          direction={sortState?.key === sortKey ? sortState.direction : undefined}
                          onSort={() => toggleContactSort(sortKey)}>{label}</SortableTableHeader>
                      : <th key={id} className={tableHeaderClass}>{label}</th>;
                  })}
                  <th className="px-3 py-3 text-center text-xs font-medium tracking-wide whitespace-nowrap text-gray-500 uppercase sm:px-5 dark:text-gray-400">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {paginatedContacts.map(({ contact, workspaceIds }) => {
                  return (
                  <tr key={contact.id} className="transition hover:bg-gray-50 dark:hover:bg-white/2">
                    {canSelectRows && <td className="px-5 py-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(contact.id)}
                        onChange={() => toggleSelected(contact.id)}
                        className="size-4 rounded accent-brand-500"
                        aria-label={`Select ${contactName(contact)}`}
                      />
                    </td>}
                    {layout.visible.map((id) => {
                      let value: ReactNode;
                      switch (id) {
                        case "contactName":
                          value = <span className="font-medium text-gray-800 dark:text-white/90">{contactName(contact)}</span>;
                          break;
                        case "tags": {
                          const assigned = contactTagIds(contact).flatMap((tagId) => {
                            const tag = tags.find((item) => item.id === tagId);
                            return tag ? [tag] : [];
                          });
                          value = assigned.length ? (
                            <div className="flex max-w-64 flex-wrap gap-1.5">
                              {assigned.map((tag) => <TagBadge key={tag.id} name={tag.name} color={tag.color} size="sm" />)}
                            </div>
                          ) : null;
                          break;
                        }
                        case "phone":
                          value = [contact.phoneCountryCode, contact.phone].filter(Boolean).join(" ");
                          break;
                        case "workspaces":
                          value = workspaceIds.map((workspaceId) => workspaceNames.get(workspaceId) ?? workspaceId).join(", ");
                          break;
                        case "contactOwner":
                          value = contact.contactOwner ? contactOwnerName(contact.contactOwner) : null;
                          break;
                        case "photoUrl":
                          value = contact.photoUrl ? (
                            <img src={contact.photoUrl} alt="" className="size-8 rounded-full object-cover" loading="lazy" />
                          ) : null;
                          break;
                        default: {
                          const fieldValue = contact[id as keyof LocalContact];
                          value = typeof fieldValue === "boolean" ? (fieldValue ? "Yes" : "No") : String(fieldValue ?? "");
                        }
                      }
                      return <td key={id} className="max-w-64 break-words px-3 py-4 text-sm text-gray-600 sm:px-5 dark:text-gray-300">
                        {value || "—"}
                      </td>;
                    })}
                    <td className="px-3 py-4 sm:px-5">
                      <div className="flex items-center justify-center gap-1 text-sm font-medium sm:gap-3">
                        {canUpdate && <button
                          type="button"
                          onClick={() => {
                            clearMessages();
                            setMoveRequest({ id: contact.id, to: "leads", workspaceIds: workspaceIds.filter((id) => availableWorkspaces.some((workspace) => workspace.id === id)) });
                          }}
                          className="rounded-md p-1.5 text-amber-500 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-500/10"
                          aria-label={`Move ${contactName(contact)} to leads`}
                          title="Move to lead"
                        >
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                            <circle cx="9" cy="7" r="4" />
                            <path d="M19 8v6M22 11h-6" />
                          </svg>
                        </button>}
                        {canUpdate && <button
                          type="button"
                          onClick={() => {
                            clearMessages();
                            setMoveRequest({ id: contact.id, to: "customers", workspaceIds: [] });
                          }}
                          className="rounded-md p-1.5 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-500/10"
                          aria-label={`Move ${contactName(contact)} to customers`}
                          title="Move to customer"
                        >
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                            <circle cx="9" cy="7" r="4" />
                            <path d="m16 11 2 2 4-4" />
                          </svg>
                        </button>}
                        <Link
                          to={`${location.pathname.replace(/\/$/, "")}/${contact.id}`}
                          className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200"
                          aria-label={`View ${contactName(contact)}`}
                          title="View"
                        >
                          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
                            <circle cx="12" cy="12" r="2.5" />
                          </svg>
                        </Link>
                        {canUpdate && <Link
                          to={`${location.pathname.replace(/\/$/, "")}/${contact.id}/edit`}
                          className="action-icon rounded-md p-1.5"
                          aria-label={`Edit ${contactName(contact)}`}
                          title="Edit"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="size-4"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                          >
                            <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17l-1 3Z" />
                            <path d="m13.5 6.5 4 4" />
                          </svg>
                        </Link>}
                        {canDelete && <button
                          type="button"
                          onClick={() => {
                            clearMessages();
                            setDeleteId(contact.id);
                          }}
                          className="rounded-md p-1.5 text-error-500 hover:bg-error-50 hover:text-error-600 dark:text-error-400 dark:hover:bg-error-500/10"
                          aria-label={`Delete ${contactName(contact)}`}
                          title="Delete"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="size-4"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                          >
                            <path d="M4 7h16" />
                            <path d="M9 7V4h6v3" />
                            <path d="M7 7l1 12h8l1-12" />
                            <path d="M10 11v5M14 11v5" />
                          </svg>
                        </button>}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-gray-800">
          <div className="flex flex-col gap-1 text-sm text-gray-500 sm:flex-row sm:items-center sm:gap-3 dark:text-gray-400">
            <span>
              {filteredContacts.length === 0
                ? "Showing 0 contacts"
                : `Showing ${startIndex + 1} to ${Math.min(
                    startIndex + entriesPerPage,
                    filteredContacts.length,
                  )} of ${filteredContacts.length} contacts`}
            </span>
            {canDelete && <span>{selectedCount} selected</span>}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="h-9 rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:bg-gray-dark dark:text-gray-300 dark:hover:bg-white/5 dark:disabled:bg-gray-dark"
            >
              Previous
            </button>
            {pageNumbers.map((pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                onClick={() => setPage(pageNumber)}
                className={`size-9 rounded-lg border text-sm font-medium ${currentPage === pageNumber ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 dark:border-gray-800 dark:bg-gray-dark dark:text-gray-300 dark:hover:bg-white/5"}`}
                aria-current={currentPage === pageNumber ? "page" : undefined}
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              disabled={currentPage === totalPages}
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
              className="h-9 rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:bg-gray-dark dark:text-gray-300 dark:hover:bg-white/5 dark:disabled:bg-gray-dark"
            >
              Next
            </button>
          </div>
        </div>

        {filteredContacts.length === 0 && (
          <div className="mx-5 mb-5 rounded-xl border border-dashed border-gray-200 bg-gray-50 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-white/2 dark:text-gray-400">
            {contacts.length === 0
              ? "No contacts yet. Select Add Contact to create one."
              : "No contacts match your search."}
          </div>
        )}
        {contactImportSummary && (
          <div className="border-t border-gray-200 p-4 sm:p-5 dark:border-gray-800">
            <SpreadsheetImportSummaryView summary={contactImportSummary} label="Contact" />
          </div>
        )}
        </section>
      )}

      {showQuickForm && currentWorkspace?.id && !embed && (
        <section className="mx-auto w-full max-w-4xl overflow-visible rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark">
          <div className="flex flex-col gap-4 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
            <div>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Quick form</h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Add one or more contacts with an email and optional tag.</p>
            </div>
            <button type="button" onClick={closeQuickForm} className="inline-flex h-9 items-center rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">
              ← Back to table
            </button>
          </div>

          <form onSubmit={reviewQuickRows}>
            <div className="space-y-4 p-5 sm:p-6">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300" htmlFor="quick-contact-lines">Email <span className="font-normal text-gray-500">(one contact per line; first name is optional after a comma)</span></label>
              <textarea id="quick-contact-lines" value={quickText} onChange={(event) => setQuickText(event.target.value)} rows={8} className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-3 font-mono text-sm text-gray-700 outline-none transition focus:border-blue-300 focus:bg-white focus:ring-2 focus:ring-blue-100 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90" placeholder={"johndoe@gmail.com\npeterparker@gmail.com, Peter"}/>
              <div className="relative z-30 max-w-sm"><label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300" htmlFor="quick-contact-tag-search">Tag</label><button id="quick-contact-tag-search" type="button" aria-haspopup="listbox" aria-expanded={quickTagMenuOpen} onClick={() => setQuickTagMenuOpen((open) => !open)} className="flex h-11 w-full items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3.5 text-left text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90"><span>{tags.find((tag) => tag.id === quickTagId)?.name ?? "No tag"}</span><ChevronDown size={16} className="text-gray-500" /></button>{quickTagMenuOpen && <div role="listbox" aria-label="Choose a tag" className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-dark"><div className="border-b border-gray-200 p-2 dark:border-gray-700"><div className="flex items-center gap-2 rounded-md border border-gray-200 px-2.5 dark:border-gray-700"><Search size={15} className="shrink-0 text-gray-400" /><input autoFocus value={quickTagSearch} onChange={(event) => setQuickTagSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setQuickTagMenuOpen(false); }} placeholder="Search tags..." className="h-9 min-w-0 flex-1 bg-transparent text-sm text-gray-700 outline-none placeholder:text-gray-400 dark:text-gray-200" /></div></div><div className="max-h-48 overflow-y-auto p-1"><button type="button" role="option" aria-selected={!quickTagId} onClick={() => { setQuickTagId(""); setQuickTagMenuOpen(false); setQuickTagSearch(""); }} className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-brand-50 dark:text-gray-200 dark:hover:bg-white/5">No tag</button>{tags.filter((tag) => tag.name.toLowerCase().includes(quickTagSearch.trim().toLowerCase())).map((tag) => <button key={tag.id} type="button" role="option" aria-selected={quickTagId === tag.id} onClick={() => { setQuickTagId(tag.id); setQuickTagMenuOpen(false); setQuickTagSearch(""); }} className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-brand-50 dark:text-gray-200 dark:hover:bg-white/5">{tag.name}</button>)}{tags.filter((tag) => tag.name.toLowerCase().includes(quickTagSearch.trim().toLowerCase())).length === 0 && <p className="px-3 py-2 text-sm text-gray-500">No matching tags.</p>}</div></div>}</div>
              {quickError && <p role="alert" className="text-sm text-error-600">{quickError}</p>}
            </div>
            <div className="flex justify-end gap-3 border-t border-gray-200 px-5 py-4 sm:px-6 dark:border-gray-800">
              <button type="button" onClick={closeQuickForm} className="h-11 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 dark:border-gray-700 dark:text-gray-300">Cancel</button>
              <button type="submit" disabled={isSaving} className="inline-flex h-11 items-center rounded-lg bg-brand-500 px-5 text-sm font-normal text-white shadow-theme-xs hover:bg-brand-600 disabled:cursor-wait disabled:opacity-60">
                Add contacts
              </button>
            </div>
          </form>
        </section>
      )}

      {showForm && viewing && (
        <RecordView
          singular="Contact"
          plural="contacts"
          name={`${formValues.firstName} ${formValues.lastName}`.trim()}
          subtitle={`${formValues.email || "—"}  |  ${[formValues.phoneCountryCode, formValues.phone].filter(Boolean).join(" ") || "—"}`}
          badge={workspaceNames.get(formValues.workspace) ?? ""}
          tagBadge={assignedTag ? { name: assignedTag.name, color: assignedTag.color } : undefined}
          imageUrl={photoPreview || undefined}
          onBack={closeForm}
          onEdit={canUpdate && editingId ? () => {
            const contactsPath = location.pathname.replace(/\/[^/]+\/?$/, "");
            navigate(`${contactsPath}/${editingId}/edit`);
          } : undefined}
          actions={
            editingId && canUpdate ? (
              <>
                <button type="button" onClick={() => setMoveRequest({ id: editingId, to: "leads", workspaceIds: currentWorkspace ? [currentWorkspace.id] : (workspaceIds.length ? workspaceIds : (formValues.workspace ? [formValues.workspace] : [])) })} className="inline-flex h-10 items-center rounded-lg border border-amber-200 bg-amber-50 px-4 text-sm font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">Move to lead</button>
                <button type="button" onClick={() => setMoveRequest({ id: editingId, to: "customers", workspaceIds: [] })} className="inline-flex h-10 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-sm font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">Move to customer</button>
              </>
            ) : null
          }
          blocks={[
            { title: "Profile", subtitle: "Your basic contact information.", items: [
              { label: "Contact owner", value: contactOwnerName(formValues.contactOwner) },
              { label: "Workspace", value: workspaceNames.get(formValues.workspace) ?? "" },
              { label: "Company name", value: formValues.company },
              { label: "Lead source", value: formValues.leadSource },
              { label: "Tag", value: tags.find((tag) => tag.id === formValues.tagId)?.name ?? "" },
              { label: "Date of birth", value: formValues.dateOfBirth },
              { label: "First name", value: formValues.firstName },
              { label: "Last name", value: formValues.lastName },
              { label: "Email", value: formValues.email },
              ...(formValues.linkedinUrl ? [{ label: "LinkedIn", value: formValues.linkedinUrl, link: true }] : []),
              { label: "Website", value: formValues.website, link: true },
              { label: "Secondary email", value: formValues.secondaryEmail },
              { label: "Phone", value: [formValues.phoneCountryCode, formValues.phone].filter(Boolean).join(" ") },
              { label: "Other phone", value: [formValues.otherPhoneCountryCode, formValues.otherPhone].filter(Boolean).join(" ") },
              { label: "Home phone", value: [formValues.homePhoneCountryCode, formValues.homePhone].filter(Boolean).join(" ") },
              { label: "Mobile", value: [formValues.mobileCountryCode, formValues.mobile].filter(Boolean).join(" ") },
              { label: "Email opt out", value: formValues.emailOptOut ? "Yes" : "No" },
            ] },
            { title: "Mailing address", items: [
              { label: "Country", value: formValues.country },
              { label: "State", value: formValues.state },
              { label: "City", value: formValues.city },
              { label: "Pincode", value: formValues.pincode },
              { label: "Flat / House no. / Building", value: formValues.addressLine1 },
              { label: "Street address", value: formValues.addressLine2 },
            ] },
            { title: "Other address", items: [
              { label: "Country", value: formValues.otherCountry },
              { label: "State", value: formValues.otherState },
              { label: "City", value: formValues.otherCity },
              { label: "Pincode", value: formValues.otherPincode },
              { label: "Flat / House no. / Building", value: formValues.otherAddressLine1 },
              { label: "Street address", value: formValues.otherAddressLine2 },
            ] },
            { title: "Description", subtitle: "Notes about this contact.", items: [
              { label: "Description", value: formValues.description },
            ] },
          ]}
          related={contactRelated}
          inventory={currentWorkspace && editingId && hasPermission(user, "Inventory") ? {
            workspace: currentWorkspace.id, record: editingId, stage: "contact",
            canUpdate: canUpdate && hasPermission(user, "Inventory", "update"),
            canIssue: canUpdate && hasPermission(user, "Inventory", "create"),
          } : undefined}
          timeline={contactTimeline}
        />
      )}

      {showForm && !viewing && (
        <div className="w-full">
          <div
            aria-labelledby="contact-form-title"
            className="flex w-full flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-gray-dark"
          >
            <div className="flex flex-col gap-4 border-b border-gray-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-gray-800 dark:bg-gray-dark">
              <div>
                <h3
                  id="contact-form-title"
                  className="text-lg font-semibold text-gray-800 dark:text-white/90"
                >
                  {viewing ? "View Contact" : editingId ? "Edit Contact" : "Add Contact"}
                </h3>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  Contact details are managed by the backend.
                </p>
                {formError && <p role="alert" className="mt-2 text-sm text-red-600">{formError}</p>}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={closeForm} disabled={isSaving} className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">
                  ← Back to table
                </button>
                {!viewing && canUpdate && (editingId || canCreate) && <button type="button" onClick={() => handleSaveAndAdd("leads")} disabled={isSaving} className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-medium text-white hover:bg-amber-600 disabled:opacity-50">
                  Move to lead
                </button>}
                {!viewing && canUpdate && (editingId || canCreate) && <button type="button" onClick={() => handleSaveAndAdd("customers")} disabled={isSaving} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
                  Move to customer
                </button>}
                {!viewing && (editingId ? canUpdate : canCreate) && <button type="submit" form="contact-form" disabled={isSaving} className="rounded-lg bg-brand-500 px-3 py-2 text-xs font-medium text-white hover:bg-brand-600">
                  {isSaving ? "Saving..." : "Save contact"}
                </button>}
              </div>
            </div>

            <form
              id="contact-form"
              onSubmit={handleSave}
              noValidate
              className="flex min-h-0 flex-1 flex-col"
            >
              <fieldset disabled={viewing} className="min-h-0 flex-1">
              <div className="grid min-h-0 flex-1 grid-cols-1 items-start gap-4 overflow-y-auto bg-gray-50/60 p-4 sm:p-6 dark:bg-gray-950/20 min-[900px]:grid-cols-2">
                <div className="flex flex-col gap-4">
                <section className="rounded-xl border border-[#d8edf8] bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-gray-dark">
                  <div className="mb-5 flex items-center justify-between">
                    <div>
                      {renderSectionTitle("Contact image")}
                      <label className={`mt-3 inline-flex items-center gap-3 ${viewing ? "" : "cursor-pointer"}`}>
                        {photoPreview ? (
                          <img
                            src={photoPreview}
                            alt="Contact preview"
                            className="size-12 rounded-full object-cover"
                          />
                        ) : (
                          <span className="flex size-12 items-center justify-center rounded-full bg-gray-100 text-xl text-gray-400 dark:bg-white/5">
                            ♙
                          </span>
                        )}
                        <span className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5">
                          {photoPreview ? "Change photo" : "Upload photo"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handlePhotoChange}
                          disabled={isSaving}
                        />
                      </label>
                      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                        PNG, JPG, GIF, or WebP up to 5 MB.
                      </p>
                    </div>
                  </div>
                  {renderSectionTitle("Profile")}
                  <p className="mb-4 text-xs text-gray-500 dark:text-gray-400">Your basic contact information.</p>
                  <div className="grid gap-4 min-[560px]:grid-cols-2">
                    <label htmlFor="contact-owner" className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">Contact Owner
                    <input value={contactOwnerName(formValues.contactOwner)} readOnly className={`${inputClass} cursor-not-allowed`} />
                    </label>
                    <div>
                        <label className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                          Workspace
                        </label>

                        {currentWorkspace ? (
                          // Inside a workspace: default value, locked
                          <input
                            value={currentWorkspace.name}
                            readOnly
                            className={`${inputClass} cursor-not-allowed`}
                          />
                        ) : (
                          // Global contacts (add AND edit): dropdown with checkboxes
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setWorkspaceMenuOpen((open) => !open)}
                              className={`${inputClass} flex items-center justify-between text-left`}
                              aria-haspopup="listbox"
                              aria-expanded={workspaceMenuOpen}
                            >
                              <span className={workspaceIds.length ? "" : "text-gray-400"}>
                                {workspaceIds.length
                                  ? workspaceIds
                                      .map((id) => workspaceNames.get(id))
                                      .filter(Boolean)
                                      .join(", ")
                                  : "Select workspaces"}
                              </span>
                              <span className="ms-2 text-xs text-gray-400">▾</span>
                            </button>

                            {workspaceMenuOpen && (
                              <div className="absolute z-20 mt-1 max-h-48 w-full space-y-1 overflow-y-auto rounded-xl border border-gray-200 bg-white p-2 shadow-lg dark:border-gray-800 dark:bg-gray-dark">
                                {workspaces.map((w) => (
                                  <label
                                    key={w.id}
                                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
                                  >
                                    <input
                                      type="checkbox"
                                      className="size-4 rounded accent-brand-500"
                                      checked={workspaceIds.includes(w.id)}
                                      onChange={() =>
                                        setWorkspaceIds((cur) =>
                                          cur.includes(w.id)
                                            ? cur.filter((id) => id !== w.id)
                                            : [...cur, w.id],
                                        )
                                      }
                                    />
                                    {w.name}
                                  </label>
                                ))}
                                {workspaces.length === 0 && (
                                  <p className="px-2 py-1.5 text-sm text-gray-400">No workspaces</p>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    <div>
                      <label htmlFor="contact-leadSource" className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Lead source
                      </label>
                      <select id="contact-leadSource" name="leadSource" value={formValues.leadSource} onChange={(event) => updateField("leadSource", event.target.value)} className={inputClass}>
                        <option value="">-None-</option>
                        {[...new Set([...leadSources, formValues.leadSource])].filter(Boolean).map((source) => <option key={source} value={source}>{source}</option>)}
                      </select>
                      {formErrors.leadSource && <p className="mt-1 text-xs text-red-600">{formErrors.leadSource}</p>}
                    </div>
                    <div>
                      <label htmlFor="contact-tag" className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Tag
                      </label>
                      <SearchableTagPicker options={tags.filter((tag) => tag.status === 1).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color }))} value={(() => { try { const parsed: unknown = JSON.parse(formValues.tagIds || "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []; } catch { return formValues.tagId ? [formValues.tagId] : []; } })()} multiple onChange={(ids) => { updateField("tagIds", JSON.stringify(ids)); updateField("tagId", ids[0] ?? ""); }} />
                    </div>
                    {renderInput("firstName", "First Name", {
                      placeholder: "Enter first name",
                    })}
                    {renderInput("lastName", "Last Name", {
                      placeholder: "Enter last name",
                    })}
                    {renderInput("company", "Company name", {
                      placeholder: "Enter company name (optional)",
                    })}
                    {renderInput("email", "Email", {
                      type: "email",
                      inputMode: "email",
                      placeholder: "name@example.com",
                    })}
                    {renderInput("linkedinUrl", "LinkedIn URL", { placeholder: "https://www.linkedin.com/in/username" })}
                    {renderInput("website", "Website", { placeholder: "https://" })}
                    {renderInput("secondaryEmail", "Secondary email", { type: "email", inputMode: "email", placeholder: "secondary@example.com" })}
                    {renderInput("dateOfBirth", "Date of birth", { type: "date" })}
                    <label className="flex items-center gap-2 self-end pb-2 text-xs text-gray-600 dark:text-gray-300">
                      <input type="checkbox" name="emailOptOut" checked={formValues.emailOptOut} onChange={(event) => updateField("emailOptOut", event.target.checked)} className="size-4 rounded accent-brand-500" />
                      Email opt out
                    </label>
                  </div>
                </section>

                <section className="rounded-xl border border-[#d8edf8] bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-gray-dark">
                  {renderSectionTitle("Phone Numbers")}
                  <p className="mb-4 text-xs text-gray-500 dark:text-gray-400">Country codes are kept with each contact number.</p>
                  <div className="grid gap-4 min-[560px]:grid-cols-2">
                    {renderInput("phoneCountryCode", "Country code", { type: "tel", inputMode: "tel", placeholder: "+91" })}
                    {renderInput("phone", "Phone", { type: "tel", inputMode: "tel", placeholder: "Enter phone number" })}
                    {renderInput("otherPhoneCountryCode", "Other phone country code", { type: "tel", inputMode: "tel", placeholder: "+91" })}
                    {renderInput("otherPhone", "Other phone", { type: "tel", inputMode: "tel", placeholder: "Enter alternate number" })}
                    {renderInput("homePhoneCountryCode", "Home phone country code", { type: "tel", inputMode: "tel", placeholder: "+91" })}
                    {renderInput("homePhone", "Home phone", { type: "tel", inputMode: "tel", placeholder: "Enter home phone" })}
                    {renderInput("mobileCountryCode", "Mobile country code", { type: "tel", inputMode: "tel", placeholder: "+91" })}
                    {renderInput("mobile", "Mobile", { type: "tel", inputMode: "tel", placeholder: "Enter mobile number" })}
                  </div>
                </section>
                </div>
                <div className="flex flex-col gap-4">
                <section className="space-y-5 rounded-xl border border-[#d8edf8] bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-gray-dark">
                  <div className="flex items-center justify-between">
                    <div>
                      {renderSectionTitle("Address")}
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Mailing and other address of this contact.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setFormValues((current) => ({
                          ...current,
                          otherAddressLine1: current.addressLine1,
                          otherAddressLine2: current.addressLine2,
                          otherCity: current.city,
                          otherState: current.state,
                          otherCountry: current.country,
                          otherPincode: current.pincode,
                        }))
                      }
                      className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                    >
                      Copy address
                    </button>
                  </div>
                  <p className="text-xs font-medium text-gray-700 dark:text-gray-300">Mailing address</p>
                  <AddressMapPicker
                    address={[formValues.addressLine1, formValues.addressLine2, formValues.city, formValues.state, formValues.country, formValues.pincode].filter(Boolean).join(", ")}
                    point={formValues.latitude && formValues.longitude ? { lat: Number(formValues.latitude), lon: Number(formValues.longitude) } : null}
                    onPointChange={(point) => setFormValues((current) => ({ ...current, latitude: String(point.lat), longitude: String(point.lon) }))}
                  />
                  {renderAddressFields()}
                  <div className="border-t border-gray-100 pt-4 dark:border-gray-800">
                    <p className="mb-4 text-xs font-medium text-gray-700 dark:text-gray-300">Other address</p>
                    {renderAddressFields(true)}
                  </div>
                </section>
                <section className="rounded-xl border border-[#d8edf8] bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-gray-dark">
                  {renderSectionTitle("Description")}
                  <p className="mb-4 text-xs text-gray-500 dark:text-gray-400">Notes about this contact.</p>
                  <label htmlFor="contact-description" className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">Description</label>
                  <textarea id="contact-description" name="description" value={formValues.description} onChange={(event) => updateField("description", event.target.value)} placeholder="Add notes about this contact" rows={4} className={inputClass} />
                </section>
                </div>

              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-gray-200 bg-white p-4 sm:flex-row sm:justify-end sm:p-5 dark:border-gray-800 dark:bg-gray-dark">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={isSaving}
                  className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
                >
                  Cancel
                </button>
                {!viewing && <button
                  type="submit"
                  disabled={isSaving}
                  className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600 disabled:opacity-50"
                >
                  {isSaving
                    ? "Saving…"
                    : editingId
                      ? "Save Contact"
                      : "Save Contact"}
                </button>}
              </div>
              </fieldset>
            </form>
          </div>
        </div>
      )}

      {moveRequest && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="move-contact-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-dark"
          >
            <h3
              id="move-contact-title"
              className="text-xl font-semibold text-gray-800 dark:text-white/90"
            >
              Move to {moveRequest.to === "leads" ? "Leads" : "Customers"}
            </h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
              {(() => {
                const contact = contacts.find((item) => item.id === moveRequest.id);
                const name = contact ? contactName(contact) : "This contact";
                if (moveRequest.to === "leads" && !currentWorkspace) {
                  return `${name} will be moved to Leads in ${moveRequest.workspaceIds.length} selected workspace(s).`;
                }
                return `${name} will be added to ${moveRequest.to === "leads" ? "Leads" : "Customers"} and removed from Contacts.`;
              })()}
            </p>
            {moveRequest.to === "leads" && !currentWorkspace && (
              <fieldset className="mt-5 max-h-56 overflow-y-auto rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <legend className="px-1 text-sm font-medium text-gray-700 dark:text-gray-200">Workspaces</legend>
                <div className="space-y-2">
                  {availableWorkspaces.map((workspace) => (
                    <label key={workspace.id} className="flex cursor-pointer items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                      <input
                        type="checkbox"
                        checked={moveRequest.workspaceIds.includes(workspace.id)}
                        onChange={(event) => setMoveRequest((current) => current ? {
                          ...current,
                          workspaceIds: event.target.checked
                            ? [...new Set([...current.workspaceIds, workspace.id])]
                            : current.workspaceIds.filter((id) => id !== workspace.id),
                        } : current)}
                        className="size-4 rounded accent-brand-500"
                      />
                      {workspace.name}
                    </label>
                  ))}
                  {!availableWorkspaces.length && <p className="text-sm text-gray-500">No workspaces are available to assign.</p>}
                </div>
              </fieldset>
            )}
            {moveRequest.to === "leads" && <div className="mt-5"><label htmlFor="move-lead-priority" className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-200">Lead priority</label><select id="move-lead-priority" value={moveRequest.leadPriority ?? "Cold"} onChange={(event) => setMoveRequest((current) => current ? { ...current, leadPriority: event.target.value as "Cold" | "Warm" | "Hot" } : current)} className="h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-dark dark:text-white/90"><option value="Cold">Cold</option><option value="Warm">Warm</option><option value="Hot">Hot</option></select><div className="mt-2 flex gap-2">{([["Cold", "bg-[#E0FBF5] text-[#6A928B] dark:bg-[#21423B] dark:text-[#B1F4E7]"], ["Warm", "bg-[#FFDB99] text-[#996300] dark:bg-[#4A3510] dark:text-[#FFDB99]"], ["Hot", "bg-[#FF9999] text-[#990000] dark:bg-[#4A2020] dark:text-[#FF9999]"]] as const).map(([label, colors]) => <span key={label} className={`rounded px-2 py-1 text-xs ${colors}`}>{label}</span>)}</div></div>}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setMoveRequest(null)}
                disabled={isSaving}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmMove}
                disabled={isSaving || (moveRequest.to === "leads" && !currentWorkspace && moveRequest.workspaceIds.length === 0)}
                className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600 disabled:opacity-50"
              >
                {isSaving ? "Moving…" : "Move"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-contact-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-dark"
          >
            <h3
              id="delete-contact-title"
              className="text-xl font-semibold text-gray-800 dark:text-white/90"
            >
              Confirm delete
            </h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
              {contactToDelete
                ? `This will permanently remove ${contactName(contactToDelete)} from this browser.`
                : "This will permanently remove this contact from this browser."}
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteId(null)}
                disabled={isSaving}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={isSaving}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                {isSaving ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {bulkDeleteIds !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-contacts-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-dark"
          >
            <h3
              id="bulk-delete-contacts-title"
              className="text-xl font-semibold text-gray-800 dark:text-white/90"
            >
              Confirm delete
            </h3>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
              Are you sure you want to delete {bulkDeleteIds.length} selected contact{bulkDeleteIds.length === 1 ? "" : "s"}?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setBulkDeleteIds(null)}
                disabled={isSaving}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-800 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmBulkDelete()}
                disabled={isSaving}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                {isSaving ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
