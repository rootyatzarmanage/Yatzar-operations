import { listOptions } from "@/api/options";
import { listTags, type Tag } from "@/api/tags";
import TagBadge from "@/components/common/TagBadge";
import { updateContact } from "@/api/contacts";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useAuth } from "../context/AuthContext";

import {
  addLeadToCustomers,
  createLead,
  deleteLead,
  listLeads,
  updateLead,
  type LeadRecord,
} from "@/api/leads";
import RecordPage, {
  validateCoordinate,
  type Column,
  type FormSection,
} from "@/components/records/RecordPage";
import { useEffect, useMemo, useState } from "react";
import type { EmbedProps } from "@/components/records/embed";
import { useWorkspaceMembers } from "@/components/activities/WorkspaceAssigneeField";
import { validateLinkedInUrl, validatePhoneCountryCode } from "@/utils/linkedin";

const fallbackSources = ["Website", "Referral", "Social media", "Cold call", "Event"];
const text = (value: string | boolean | undefined) => String(value ?? "");
const leadName = (lead: LeadRecord) =>
  `${text(lead.firstName)} ${text(lead.lastName)}`.trim() || text(lead.company);
const leadTagIds = (lead: LeadRecord): string[] => { try { const parsed: unknown = JSON.parse(lead.tagIds || "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []; } catch { return lead.tagId ? [lead.tagId] : []; } };
const leadPriorityStyles = {
  Cold: "bg-[#E0FBF5] text-[#6A928B] dark:bg-[#21423B] dark:text-[#B1F4E7]",
  Warm: "bg-[#FFDB99] text-[#996300] dark:bg-[#4A3510] dark:text-[#FFDB99]",
  Hot: "bg-[#FF9999] text-[#990000] dark:bg-[#4A2020] dark:text-[#FF9999]",
} as const;

const leadColumns = (tags: Tag[]): Column<LeadRecord>[] => [
  { header: "Lead Name", get: leadName, render: (r) => {
    return <span className="flex flex-col items-start gap-1 font-medium text-gray-800 dark:text-white/90">
      {r.leadPriority && <span className={`rounded px-2 py-0.5 text-[10px] font-normal ${leadPriorityStyles[r.leadPriority]}`}>{r.leadPriority}</span>}
      <span>{leadName(r)}</span>
    </span>;
  } },
  { header: "Tags", fieldKey: "tagIds", get: (r) => leadTagIds(r).map((id) => tags.find((tag) => tag.id === id)?.name).filter(Boolean).join(", "), render: (r) => {
    const assigned = leadTagIds(r).map((id) => tags.find((tag) => tag.id === id)).filter((tag): tag is Tag => Boolean(tag));
    return assigned.length ? <span className="flex max-w-64 flex-wrap gap-1.5">{assigned.map((tag) => <TagBadge key={tag.id} name={tag.name} color={tag.color} size="sm" />)}</span> : "—";
  } },
  { header: "Company", fieldKey: "company", render: (r) => text(r.company) || "—" },
  { header: "Email", fieldKey: "email", render: (r) => text(r.email) || "—" },
  { header: "Phone", fieldKey: "phone", render: (r) => [text(r.phoneCountryCode), text(r.phone)].filter(Boolean).join(" ") || "—" },
  { header: "Lead Source", fieldKey: "leadSource", render: (r) => text(r.leadSource) || "—" },
  { header: "Lead Status", fieldKey: "leadStatus", render: (r) => text(r.leadStatus) || "—" },
  { header: "Lead Owner", fieldKey: "leadOwner", render: (r) => text(r.ownerName) || (r.leadOwner ? "Former user" : "—") },
];

const bulkImportFields = [
  { key: "leadOwner", label: "Lead owner ID" },
  { key: "company", label: "Company", required: true },
  { key: "firstName", label: "First name", required: true },
  { key: "lastName", label: "Last name" },
  { key: "title", label: "Department" },
  { key: "email", label: "Email", type: "email" as const },
  { key: "linkedinUrl", label: "LinkedIn URL", validate: validateLinkedInUrl },
  { key: "website", label: "Website" },
  { key: "phoneCountryCode", label: "Country code", validate: validatePhoneCountryCode },
  { key: "phone", label: "Phone" },
  { key: "faxCountryCode", label: "Fax country code", validate: validatePhoneCountryCode },
  { key: "fax", label: "Fax" },
  { key: "mobileCountryCode", label: "Mobile country code", validate: validatePhoneCountryCode },
  { key: "mobile", label: "Mobile" },
  { key: "leadSource", label: "Lead source" },
  { key: "leadPriority", label: "Lead priority" },
  { key: "leadStatus", label: "Lead status" },
  { key: "industry", label: "Industry" },
  { key: "employeeCount", label: "No. of employees" },
  { key: "annualRevenue", label: "Annual revenue" },
  { key: "skypeId", label: "Skype ID" },
  { key: "twitter", label: "Twitter" },
  { key: "tagName", label: "Tag names (comma separated)" },
  { key: "secondaryEmail", label: "Secondary email", type: "email" as const },
  { key: "homePhoneCountryCode", label: "Home phone country code", validate: validatePhoneCountryCode },
  { key: "homePhone", label: "Home phone" },
  { key: "emailOptOut", label: "Email opt out", type: "checkbox" as const },
  { key: "dateOfBirth", label: "Date of birth", type: "date" as const },
  { key: "country", label: "Country / Region" },
  { key: "flat", label: "Flat / House no. / Building" },
  { key: "street", label: "Street address" },
  { key: "city", label: "City" },
  { key: "state", label: "State / Province" },
  { key: "zip", label: "Zip / Postal code" },
  { key: "latitude", label: "Latitude" },
  { key: "longitude", label: "Longitude" },
  { key: "otherAddressLine1", label: "Other address building" },
  { key: "otherAddressLine2", label: "Other street address" },
  { key: "otherCity", label: "Other city" },
  { key: "otherState", label: "Other state" },
  { key: "otherCountry", label: "Other country" },
  { key: "otherPincode", label: "Other postal code" },
  { key: "description", label: "Description" },
];

export default function Leads({ embed }: EmbedProps = {}) {
  const { currentWorkspace } = useWorkspace();
  const { user } = useAuth();
  const currentUserName = user?.display_name || user?.employee_name || user?.username || "";
  const workspaceMembers = useWorkspaceMembers();
  const [sources, setSources] = useState<string[]>(fallbackSources);
  const [tags, setTags] = useState<Tag[]>([]);
  const decorate = (lead: LeadRecord): LeadRecord => ({
    ...lead,
    ownerName: workspaceMembers.find((member) => member.id === lead.leadOwner)?.name ??
      (lead.leadOwner === user?.id ? currentUserName : ""),
  });
  const columns = useMemo(() => leadColumns(tags), [tags]);

  const store = useMemo(
    () => ({
      list: async () => {
        if (!currentWorkspace) return [];

        const leads = await listLeads();

        return leads.filter((lead) => lead.workspaceId === currentWorkspace.id).map(decorate);
      },
      create: async (values: Record<string, string | boolean>) => decorate(await createLead({ ...values, workspaceId: currentWorkspace?.id ?? "" })),
      update: async (id: string, values: Record<string, string | boolean>) => decorate(await updateLead(id, values)),
      remove: deleteLead,
    }),
    [currentWorkspace, user?.id, currentUserName, workspaceMembers],
  );

  useEffect(() => {
    let active = true;
    void listOptions("lead_source")
      .then((options) => {
        const configured = [...new Set(options.map((o) => o.value.trim()))].filter(Boolean);
        if (active && configured.length) setSources(configured);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => { void listTags().then(setTags).catch(() => setTags([])); }, []);

  const sections = useMemo<FormSection[]>(
    () => [
      {
        title: "Profile",
        subtitle: "Basic lead information and qualification details.",
        fields: [
          { key: "leadOwner", label: "Lead owner", type: "select", options: workspaceMembers.map((member) => ({ value: member.id, label: member.name })), placeholder: "Select owner", defaultValue: user?.id ?? "", unknownValueLabel: "Former user" },
          { key: "company", label: "Company", required: true, placeholder: "Enter company" },
          { key: "firstName", label: "First name", required: true, placeholder: "Enter first name" },
          { key: "lastName", label: "Last name", placeholder: "Enter last name" },
          { key: "title", label: "Department", placeholder: "Enter department" },
          { key: "tagIds", label: "Tags", type: "tags", options: tags.map((tag) => ({ value: tag.id, label: tag.name, color: tag.color })) },
          { key: "leadSource", label: "Lead source", type: "select", options: sources },
          { key: "leadPriority", label: "Lead priority", type: "select", options: ["Cold", "Warm", "Hot"], defaultValue: "Cold" },
          { key: "leadStatus", label: "Lead status", type: "select", options: ["Not contacted", "Attempted", "Contacted", "Qualified", "Lost"], defaultValue: "Not contacted" },
          { key: "industry", label: "Industry", type: "select", options: ["Technology", "Finance", "Manufacturing", "Retail", "Healthcare", "Education"] },
          { key: "employeeCount", label: "No. of employees", type: "number", placeholder: "0" },
          { key: "annualRevenue", label: "Annual revenue", type: "number", placeholder: "Rs." },
          { key: "skypeId", label: "Skype ID", placeholder: "live:your-skype-id" },
          { key: "dateOfBirth", label: "Date of birth", type: "date" },
          { key: "twitter", label: "Twitter", placeholder: "@" },
          { key: "emailOptOut", label: "Email opt out", type: "checkbox" },
        ],
      },
      {
        title: "Contact channels",
        fields: [
          { key: "email", label: "Email", type: "email", placeholder: "name@example.com" },
          { key: "secondaryEmail", label: "Secondary email", type: "email", placeholder: "name@example.com" },
          { key: "linkedinUrl", label: "LinkedIn URL", placeholder: "https://www.linkedin.com/in/username", validate: validateLinkedInUrl },
          { key: "website", label: "Website", placeholder: "https://" },
        ],
      },
      {
        title: "Phone numbers",
        fields: [
          { key: "phoneCountryCode", label: "Country code", type: "tel", placeholder: "+91", validate: validatePhoneCountryCode },
          { key: "phone", label: "Phone", type: "tel", placeholder: "Enter phone number" },
          { key: "faxCountryCode", label: "Fax country code", type: "tel", placeholder: "+91", validate: validatePhoneCountryCode },
          { key: "fax", label: "Fax", placeholder: "Enter fax number"},
          { key: "mobileCountryCode", label: "Mobile country code", type: "tel", placeholder: "+91", validate: validatePhoneCountryCode },
          { key: "mobile", label: "Mobile", type: "tel", placeholder: "Enter mobile number" },
          { key: "homePhoneCountryCode", label: "Home phone country code", type: "tel", validate: validatePhoneCountryCode },
          { key: "homePhone", label: "Home phone", type: "tel" },
        ],
      },
      {
        title: "Address information",
        fields: [
          { key: "country", label: "Country / Region" },
          { key: "flat", label: "Flat / House no. / Building" },
          { key: "street", label: "Street address" },
          { key: "city", label: "City" },
          { key: "state", label: "State / Province" },
          { key: "zip", label: "Zip / Postal code" },
          { key: "otherAddressLine1", label: "Other address building" },
          { key: "otherAddressLine2", label: "Other street address" },
          { key: "otherCity", label: "Other city" },
          { key: "otherState", label: "Other state" },
          { key: "otherCountry", label: "Other country" },
          { key: "otherPincode", label: "Other postal code" },
          { key: "latitude", label: "Latitude", validate: validateCoordinate(-90, 90, "Latitude") },
          { key: "longitude", label: "Longitude", validate: validateCoordinate(-180, 180, "Longitude") },
        ],
      },
      {
        title: "Description information",
        fields: [{ key: "description", label: "Description", type: "textarea", placeholder: "Add notes about this lead" }],
      },
    ],
    [sources, tags, workspaceMembers, user?.id],
  );

  return (
    <RecordPage<LeadRecord>
      permissionMenu="Leads"
      recordRoutes
      embed={embed}
      pageTitle="Leads"
      parent={{ label: "Engagement" }}
      heading="Lead Information"
      subtitle="Track and manage leads in one place."
      singular="Lead"
      plural="leads"
      addLabel="Add Lead"
      searchPlaceholder="Search leads"
      sections={sections}
      columns={columns}
      searchText={(r) => [leadName(r), text(r.company), text(r.email), text(r.phone), text(r.leadSource), text(r.leadOwner)]}
      recordName={leadName}
      store={store}
      filters={[
        { label: "Lead Source", get: (record) => text(record.leadSource) },
        { label: "Lead Priority", get: (record) => text(record.leadPriority) },
        { label: "Lead Status", get: (record) => text(record.leadStatus) },
        { label: "Lead Owner", get: (record) => text(record.ownerName) },
        { label: "Tag", type: "tags", options: tags.map((tag) => ({ value: tag.id, label: tag.name, color: tag.color })), get: (record) => leadTagIds(record).join(","), matches: (record, value) => leadTagIds(record).includes(value) },
      ]}
      sorts={[
        { label: "Lead Name", get: leadName },
        { label: "Company", get: (record) => text(record.company) },
        { label: "Email", get: (record) => text(record.email) },
        { label: "Phone", get: (record) => [text(record.phoneCountryCode), text(record.phone)].filter(Boolean).join(" ") },
        { label: "Lead Source", get: (record) => text(record.leadSource) },
        { label: "Lead Priority", get: (record) => text(record.leadPriority) },
        { label: "Lead Status", get: (record) => text(record.leadStatus) },
        { label: "Lead Owner", get: (record) => text(record.ownerName) },
      ]}
      bulkImportFields={bulkImportFields}
      bulkTagOptions={tags}
      onBulkTag={async (ids, tagId) => { const leads = await listLeads(); await Promise.all(ids.map((id) => { const lead = leads.find((item) => item.id === id); const existing = lead ? leadTagIds(lead) : []; return updateContact(id, { tag_ids: [...new Set([...existing, tagId])], tag_id: existing[0] ?? tagId }); })); }}
      showExport={false}
      viewBadge={() => currentWorkspace?.name ?? ""}
      viewTagBadge={(record) => {
        const tag = tags.find((item) => item.id === record.tagId);
        return tag ? { name: tag.name, color: tag.color } : undefined;
      }}
      moves={[
        {
          label: "Move to customer",
          tone: "emerald",
          confirm: (n) => `Move ${n} to Customers? It will be removed from Leads.`,
          done: (n) => `${n} moved to Customers.`,
          run: (r) => addLeadToCustomers(r.id, typeof r.workspaceId === "string" ? r.workspaceId : undefined),
        },
      ]}
    />
  );
}
