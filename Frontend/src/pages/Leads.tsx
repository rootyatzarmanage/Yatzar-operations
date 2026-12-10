import { listOptions } from "@/api/options";
import { listTags, type Tag } from "@/api/tags";
import { updateContact } from "@/api/contacts";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useAuth } from "../context/AuthContext";
import TagBadge from "@/components/common/TagBadge";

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
const leadPriorityStyles = {
  Cold: "bg-[#E0FBF5] text-[#6A928B] dark:bg-[#21423B] dark:text-[#B1F4E7]",
  Warm: "bg-[#FFDB99] text-[#996300] dark:bg-[#4A3510] dark:text-[#FFDB99]",
  Hot: "bg-[#FF9999] text-[#990000] dark:bg-[#4A2020] dark:text-[#FF9999]",
} as const;

const leadColumns = (tags: Tag[]): Column<LeadRecord>[] => [
  { header: "Lead Name", render: (r) => {
    const tag = tags.find((item) => item.id === r.tagId);
    return <span className="flex flex-col items-start gap-1 font-medium text-gray-800 dark:text-white/90">
      {r.leadPriority && <span className={`rounded px-2 py-0.5 text-[10px] font-normal ${leadPriorityStyles[r.leadPriority]}`}>{r.leadPriority}</span>}
      <span>{leadName(r)}</span>
      {tag && <TagBadge name={tag.name} color={tag.color} size="sm" />}
    </span>;
  } },
  { header: "Company", render: (r) => text(r.company) || "—" },
  { header: "Email", render: (r) => text(r.email) || "—" },
  { header: "Phone", render: (r) => [text(r.phoneCountryCode), text(r.phone)].filter(Boolean).join(" ") || "—" },
  { header: "Lead Source", render: (r) => text(r.leadSource) || "—" },
  { header: "Lead Status", render: (r) => text(r.leadStatus) || "—" },
  { header: "Lead Owner", render: (r) => text(r.leadOwner) || "—" },
];

const bulkImportFields = [
  { key: "company", label: "Company", required: true },
  { key: "firstName", label: "First name", required: true },
  { key: "lastName", label: "Last name" },
  { key: "title", label: "Title" },
  { key: "email", label: "Email", type: "email" as const },
  { key: "linkedinUrl", label: "LinkedIn URL", validate: validateLinkedInUrl },
  { key: "phoneCountryCode", label: "Country code", validate: validatePhoneCountryCode },
  { key: "phone", label: "Phone" },
  { key: "faxCountryCode", label: "Fax country code", validate: validatePhoneCountryCode },
  { key: "fax", label: "Fax" },
  { key: "mobileCountryCode", label: "Mobile country code", validate: validatePhoneCountryCode },
  { key: "mobile", label: "Mobile" },
  { key: "leadSource", label: "Lead source" },
  { key: "leadPriority", label: "Lead priority" },
  { key: "tagName", label: "Tag name" },
  { key: "secondaryEmail", label: "Secondary email", type: "email" as const },
  { key: "emailOptOut", label: "Email opt out", type: "checkbox" as const },
  { key: "country", label: "Country / Region" },
  { key: "flat", label: "Flat / House no. / Building" },
  { key: "street", label: "Street address" },
  { key: "city", label: "City" },
  { key: "state", label: "State / Province" },
  { key: "zip", label: "Zip / Postal code" },
  { key: "description", label: "Description" },
];

export default function Leads({ embed }: EmbedProps = {}) {
  const { currentWorkspace } = useWorkspace();
  const { user } = useAuth();
  const currentUserName = user?.display_name || user?.employee_name || user?.username || "";
  const workspaceMembers = useWorkspaceMembers();
  const [sources, setSources] = useState<string[]>(fallbackSources);
  const [tags, setTags] = useState<Tag[]>([]);
  const columns = useMemo(() => leadColumns(tags), [tags]);

  const store = useMemo(
    () => ({
      list: async () => {
        if (!currentWorkspace) return [];

        const leads = await listLeads();

        return leads
          .filter((lead) => lead.workspaceId === currentWorkspace.id)
          .map((lead) => ({
            ...lead,
            leadOwner: workspaceMembers.find((member) => member.id === lead.leadOwner)?.name ??
              (lead.leadOwner === user?.id ? currentUserName : lead.leadOwner ? "Unknown user" : ""),
          }));
      },
      create: createLead,
      update: updateLead,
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
        title: "Lead Information",
        fields: [
          { key: "leadOwner", label: "Lead owner", type: "select", options: ["superadmin"], placeholder: "Select owner", defaultValue: "superadmin" },
          { key: "company", label: "Company", required: true, placeholder: "Enter company" },
          { key: "firstName", label: "First name", required: true, placeholder: "Enter first name" },
          { key: "lastName", label: "Last name", placeholder: "Enter last name" },
          { key: "title", label: "Title", placeholder: "Enter title" },
          { key: "email", label: "Email", type: "email", placeholder: "name@example.com" },
          { key: "linkedinUrl", label: "LinkedIn URL", placeholder: "https://www.linkedin.com/in/username", validate: validateLinkedInUrl },
          { key: "tagId", label: "Tag", type: "select", options: tags.map((tag) => ({ value: tag.id, label: tag.name })), placeholder: "Select tag" },
          { key: "phoneCountryCode", label: "Country code", type: "tel", placeholder: "+91", validate: validatePhoneCountryCode },
          { key: "phone", label: "Phone", type: "tel", placeholder: "Enter phone number" },
          { key: "faxCountryCode", label: "Fax country code", type: "tel", placeholder: "+91", validate: validatePhoneCountryCode },
          { key: "fax", label: "Fax", placeholder: "Enter fax number"},
          { key: "mobileCountryCode", label: "Mobile country code", type: "tel", placeholder: "+91", validate: validatePhoneCountryCode },
          { key: "mobile", label: "Mobile", type: "tel", placeholder: "Enter mobile number" },
          { key: "website", label: "Website", placeholder: "https://" },
          { key: "leadSource", label: "Lead source", type: "select", options: sources },
          { key: "leadPriority", label: "Lead priority", type: "select", options: ["Cold", "Warm", "Hot"], defaultValue: "Cold" },
          { key: "leadStatus", label: "Lead status", type: "select", options: ["Not contacted", "Attempted", "Contacted", "Qualified", "Lost"], defaultValue: "Not contacted" },
          { key: "industry", label: "Industry", type: "select", options: ["Technology", "Finance", "Manufacturing", "Retail", "Healthcare", "Education"] },
          { key: "employees", label: "No. of employees", type: "number", placeholder: "0" },
          { key: "annualRevenue", label: "Annual revenue", type: "number", placeholder: "Rs." },
          { key: "rating", label: "Rating", type: "select", options: ["Hot", "Warm", "Cold"] },
          { key: "skypeId", label: "Skype ID", placeholder: "live:your-skype-id" },
          { key: "secondaryEmail", label: "Secondary email", type: "email", placeholder: "name@example.com" },
          { key: "twitter", label: "Twitter", placeholder: "@" },
          { key: "emailOptOut", label: "Email opt out", type: "checkbox" },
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
          { key: "latitude", label: "Latitude", validate: validateCoordinate(-90, 90, "Latitude") },
          { key: "longitude", label: "Longitude", validate: validateCoordinate(-180, 180, "Longitude") },
        ],
      },
      {
        title: "Description information",
        fields: [{ key: "description", label: "Description", type: "textarea", placeholder: "Add notes about this lead" }],
      },
    ],
    [sources, tags],
  );

  return (
    <RecordPage<LeadRecord>
      permissionMenu="Leads"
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
        { label: "Lead Owner", get: (record) => text(record.leadOwner) },
        { label: "Tag", get: (record) => tags.find((tag) => tag.id === record.tagId)?.name ?? "" },
      ]}
      sorts={[
        { label: "Lead Name", get: leadName },
        { label: "Company", get: (record) => text(record.company) },
        { label: "Email", get: (record) => text(record.email) },
        { label: "Phone", get: (record) => [text(record.phoneCountryCode), text(record.phone)].filter(Boolean).join(" ") },
        { label: "Lead Source", get: (record) => text(record.leadSource) },
        { label: "Lead Priority", get: (record) => text(record.leadPriority) },
        { label: "Lead Status", get: (record) => text(record.leadStatus) },
        { label: "Lead Owner", get: (record) => text(record.leadOwner) },
      ]}
      bulkImportFields={bulkImportFields}
      bulkTagOptions={tags}
      onBulkTag={async (ids, tagId) => { await Promise.all(ids.map((id) => updateContact(id, { tag_id: tagId }))); }}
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
