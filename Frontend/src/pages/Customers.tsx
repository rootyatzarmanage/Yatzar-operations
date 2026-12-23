import { listTags, type Tag } from "@/api/tags";
import TagBadge from "@/components/common/TagBadge";
import { useWorkspaceMembers } from "@/components/activities/WorkspaceAssigneeField";
import { updateContact } from "@/api/contacts";
import { useWorkspace } from "@/context/WorkspaceContext";
import {
  createCustomer,
  deleteCustomer,
  listCustomers,
  updateCustomer,
  type CustomerRecord,
} from "@/api/customers";
import RecordPage, {
  type Column,
  type FieldDef,
  type FormSection,
} from "@/components/records/RecordPage";
import { useEffect, useMemo, useState } from "react";
import type { EmbedProps } from "@/components/records/embed";
import { validateLinkedInUrl, validatePhoneCountryCode } from "@/utils/linkedin";
import type { RecordValues } from "@/storage/localStore";

const text = (value: string | boolean | undefined) => String(value ?? "");
const customerName = (c: CustomerRecord) => `${text(c.firstName)} ${text(c.lastName)}`.trim();
const customerTagIds = (customer: CustomerRecord): string[] => { try { const parsed: unknown = JSON.parse(customer.tagIds || "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []; } catch { return customer.tagId ? [customer.tagId] : []; } };
const purchasedProducts = (value: string | boolean | undefined) => {
  try {
    const parsed: unknown = JSON.parse(text(value) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is { name: string; quantity?: number } =>
      typeof item === "object" && item !== null && typeof item.name === "string" && item.name.trim().length > 0,
    );
  } catch {
    return [];
  }
};

const customerColumns = (tags: Tag[]): Column<CustomerRecord>[] => [
  { header: "Customer ID", get: (r) => r.customerId, render: (r) => text(r.customerId) || "—" },
  { header: "Customer Name", get: customerName, render: (r) => {
    return <span className="flex flex-col items-start gap-1 font-medium text-gray-800 dark:text-white/90">
      <span>{customerName(r)}</span>
    </span>;
  } },
  { header: "Company", fieldKey: "company", get: (r) => r.company, render: (r) => text(r.company) || "—" },
  { header: "Tags", fieldKey: "tagIds", get: (r) => customerTagIds(r).map((id) => tags.find((tag) => tag.id === id)?.name).filter(Boolean).join(", "), render: (r) => {
    const assigned = customerTagIds(r).map((id) => tags.find((tag) => tag.id === id)).filter((tag): tag is Tag => Boolean(tag));
    return assigned.length ? <span className="flex max-w-64 flex-wrap gap-1.5">{assigned.map((tag) => <TagBadge key={tag.id} name={tag.name} color={tag.color} size="sm" />)}</span> : "—";
  } },
  { header: "Email", fieldKey: "email", render: (r) => text(r.email) || "—" },
  { header: "Phone", fieldKey: "phone", render: (r) => [text(r.phoneCountryCode), text(r.phone)].filter(Boolean).join(" ") || "—" },
  { header: "Department", fieldKey: "department", render: (r) => text(r.department) || "—" },
  { header: "Purchased Products", fieldKey: "purchasedProducts", render: (r) => {
    const products = purchasedProducts(r.purchasedProducts);
    return products.length
      ? <span>{products.map((product) => `${product.name} × ${product.quantity ?? 1}`).join(", ")}</span>
      : "—";
  } },
];

const bulkImportFields = [
  { key: "contactOwner", label: "Contact owner ID" },
  { key: "firstName", label: "First name", required: true },
  { key: "lastName", label: "Last name" },
  { key: "company", label: "Company" },
  { key: "email", label: "Email", type: "email" as const },
  { key: "linkedinUrl", label: "LinkedIn URL", validate: validateLinkedInUrl },
  { key: "website", label: "Website" },
  { key: "phoneCountryCode", label: "Country code", validate: validatePhoneCountryCode },
  { key: "phone", label: "Phone", required: true },
  { key: "otherPhoneCountryCode", label: "Other phone country code", validate: validatePhoneCountryCode },
  { key: "otherPhone", label: "Other phone" },
  { key: "homePhoneCountryCode", label: "Home phone country code", validate: validatePhoneCountryCode },
  { key: "homePhone", label: "Home phone" },
  { key: "mobileCountryCode", label: "Mobile country code", validate: validatePhoneCountryCode },
  { key: "mobile", label: "Mobile" },
  { key: "secondaryEmail", label: "Secondary email", type: "email" as const },
  { key: "dateOfBirth", label: "Date of birth", type: "date" as const },
  { key: "department", label: "Department" },
  { key: "industry", label: "Industry" },
  { key: "employeeCount", label: "No. of employees" },
  { key: "annualRevenue", label: "Annual revenue" },
  { key: "skypeId", label: "Skype ID" },
  { key: "twitter", label: "Twitter" },
  { key: "leadStatus", label: "Lead status" },
  { key: "latitude", label: "Latitude" },
  { key: "longitude", label: "Longitude" },
  { key: "emailOptOut", label: "Email opt out", type: "checkbox" as const },
  { key: "description", label: "Description" },
  { key: "tagName", label: "Tag names (comma separated)" },
  { key: "addressLine1", label: "Flat / House no. / Building" },
  { key: "addressLine2", label: "Street address" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "country", label: "Country" },
  { key: "pincode", label: "Pincode" },
  { key: "otherAddressLine1", label: "Other address building" },
  { key: "otherAddressLine2", label: "Other street address" },
  { key: "otherCity", label: "Other city" },
  { key: "otherState", label: "Other state" },
  { key: "otherCountry", label: "Other country" },
  { key: "otherPincode", label: "Other pincode" },
  { key: "purchasedProducts", label: "Purchased products (JSON)" },
];

const addressFields = (prefix: "" | "other"): FieldDef[] => {
  const k = (name: string) => (prefix ? `${prefix}${name}` : name[0].toLowerCase() + name.slice(1));
  return [
    { key: k("AddressLine1"), label: "Flat / House no. / Building" },
    { key: k("AddressLine2"), label: "Street address" },
    { key: k("City"), label: "City" },
    { key: k("State"), label: "State" },
    { key: k("Country"), label: "Country" },
    { key: k("Pincode"), label: "Pincode" },
  ];
};

export default function Customers({ embed }: EmbedProps = {}) {
  const { currentWorkspace } = useWorkspace();
  const workspaceMembers = useWorkspaceMembers();
  const [tags, setTags] = useState<Tag[]>([]);
  const columns = useMemo(() => customerColumns(tags), [tags]);

  const store = useMemo(
    () => ({
      list: async () => {
        if (!currentWorkspace) return [];

        const customers = await listCustomers();

        return customers.filter(
          (customer) => customer.workspaceId === currentWorkspace.id,
        );
      },
      create: (values: RecordValues) => createCustomer({ ...values, workspaceId: currentWorkspace?.id ?? "" }),
      update: updateCustomer,
      remove: deleteCustomer,
    }),
    [currentWorkspace],
  )

  useEffect(() => { void listTags().then(setTags).catch(() => setTags([])); }, []);

  const sections = useMemo<FormSection[]>(
    () => [
      {
        title: "Profile",
        fields: [
          { key: "contactOwner", label: "Contact owner", type: "select", options: workspaceMembers.map((member) => ({ value: member.id, label: member.name })), placeholder: "Select owner", defaultValue: "" },
          { key: "firstName", label: "First name", required: true, placeholder: "Enter first name" },
          { key: "lastName", label: "Last name", placeholder: "Enter last name" },
          { key: "company", label: "Company" },
          { key: "tagIds", label: "Tags", type: "tags", options: tags.map((tag) => ({ value: tag.id, label: tag.name, color: tag.color })) },
          { key: "dateOfBirth", label: "Date of birth", type: "date" },
          { key: "department", label: "Department" },
          { key: "industry", label: "Industry" },
          { key: "employeeCount", label: "No. of employees", type: "number" },
          { key: "annualRevenue", label: "Annual revenue", type: "number" },
          { key: "skypeId", label: "Skype ID" },
          { key: "twitter", label: "Twitter" },
          { key: "leadStatus", label: "Lead status", type: "select", options: ["Not contacted", "Attempted", "Contacted", "Qualified", "Lost"] },
          { key: "emailOptOut", label: "Email opt out", type: "checkbox" },
        ],
      },
      {
        title: "Contact channels",
        fields: [
          { key: "email", label: "Email", type: "email", placeholder: "name@example.com" },
          { key: "secondaryEmail", label: "Secondary email", type: "email" },
          { key: "linkedinUrl", label: "LinkedIn URL", placeholder: "https://www.linkedin.com/in/username", validate: validateLinkedInUrl },
          { key: "website", label: "Website", placeholder: "https://" },
        ],
      },
      {
        title: "Phone numbers",
        fields: [
          { key: "phoneCountryCode", label: "Country code", type: "tel", placeholder: "+91", validate: validatePhoneCountryCode },
          { key: "phone", label: "Phone", type: "tel", required: true },
          { key: "otherPhoneCountryCode", label: "Other phone country code", type: "tel", placeholder: "+91", validate: validatePhoneCountryCode },
          { key: "otherPhone", label: "Other phone", type: "tel" },
          { key: "homePhoneCountryCode", label: "Home phone country code", type: "tel", validate: validatePhoneCountryCode },
          { key: "homePhone", label: "Home phone", type: "tel" },
          { key: "mobileCountryCode", label: "Mobile country code", type: "tel", validate: validatePhoneCountryCode },
          { key: "mobile", label: "Mobile", type: "tel" },
        ],
      },
      { title: "Description", subtitle: "Notes about this customer", fields: [{ key: "description", label: "Description", type: "textarea" }] },
      { title: "Address", subtitle: "Mailing address", fields: [...addressFields(""), { key: "latitude", label: "Latitude", type: "number" }, { key: "longitude", label: "Longitude", type: "number" }] },
      { title: "Other address", fields: addressFields("other") },
      {
        title: "Purchased products",
        subtitle: "Products purchased by this customer",
        fields: [{ key: "purchasedProducts", label: "Products", type: "purchased-products" }],
      },
    ],
    [tags, workspaceMembers],
  );

  return (
    <RecordPage<CustomerRecord>
      permissionMenu="Customers"
      recordRoutes
      embed={embed}
      pageTitle="Customers"
      parent={{ label: "Engagement" }}
      heading="Customer Information"
      subtitle="Manage customer records and their information in one place."
      singular="Customer"
      plural="customers"
      addLabel="Add Customer"
      searchPlaceholder="Search customers"
      sections={sections}
      columns={columns}
      searchText={(r) => [text(r.customerId), customerName(r), text(r.company), text(r.email), text(r.phone), text(r.department), ...purchasedProducts(r.purchasedProducts).map((product) => product.name)]}
      recordName={customerName}
      store={store}
      filters={[
        { label: "Department", get: (record) => text(record.department) },
        { label: "Tag", type: "tags", options: tags.map((tag) => ({ value: tag.id, label: tag.name, color: tag.color })), get: (record) => customerTagIds(record).join(","), matches: (record, value) => customerTagIds(record).includes(value) },
      ]}
      sorts={[
        { label: "Customer ID", get: (record) => text(record.customerId) },
        { label: "Customer Name", get: customerName },
        { label: "Company", get: (record) => text(record.company) },
        { label: "Email", get: (record) => text(record.email) },
        { label: "Phone", get: (record) => [text(record.phoneCountryCode), text(record.phone)].filter(Boolean).join(" ") },
        { label: "Department", get: (record) => text(record.department) },
        { label: "Purchased Products", get: (record) => purchasedProducts(record.purchasedProducts).map((product) => product.name).join(", ") },
      ]}
      bulkImportFields={bulkImportFields}
      bulkTagOptions={tags}
      onBulkTag={async (ids, tagId) => { const customers = await listCustomers(); await Promise.all(ids.map((id) => { const customer = customers.find((item) => item.id === id); const existing = customer ? customerTagIds(customer) : []; return updateContact(id, { tag_ids: [...new Set([...existing, tagId])], tag_id: existing[0] ?? tagId }); })); }}
      showExport={false}
      viewBadge={() => currentWorkspace?.name ?? ""}
      viewTagBadge={(record) => {
        const tag = tags.find((item) => item.id === record.tagId);
        return tag ? { name: tag.name, color: tag.color } : undefined;
      }}
    />
  );
}
