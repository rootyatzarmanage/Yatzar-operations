import {
  createContact,
  deleteContact,
  listContactStage,
  moveContact,
  updateContact,
  type Contact,
  type ContactPayload,
} from "@/api/contacts";
import type { RecordValues, StoredRecord } from "@/storage/localStore";

export type LeadRecord = StoredRecord & {
  workspaceId: string;
  leadOwner: string;
  ownerName: string;
  company: string;
  firstName: string;
  lastName: string;
  email: string;
  linkedinUrl: string;
  homePhone: string;
  homePhoneCountryCode: string;
  otherPhone: string;
  otherPhoneCountryCode: string;
  mobile: string;
  dateOfBirth: string;
  emailOptOut: boolean;
  otherAddressLine1: string;
  otherAddressLine2: string;
  otherCity: string;
  otherState: string;
  otherCountry: string;
  otherPincode: string;
  phoneCountryCode: string;
  faxCountryCode: string;
  mobileCountryCode: string;
  tagId: string;
  tagIds: string;
  secondaryEmail: string;
  website: string;
  industry: string;
  employeeCount: string;
  annualRevenue: string;
  skypeId: string;
  twitter: string;
  latitude: string;
  longitude: string;
  leadPriority: "Cold" | "Warm" | "Hot" | "";
  phone: string;
};

const text = (values: RecordValues, key: string) => String(values[key] ?? "").trim();
const nullable = (values: RecordValues, key: string) => text(values, key) || null;

function toPayload(values: RecordValues): ContactPayload {
  return {
    workspace_id: nullable(values, "workspaceId"),
    first_name: text(values, "firstName"),
    owner_id: nullable(values, "leadOwner"),
    last_name: nullable(values, "lastName"),
    company: nullable(values, "company"),
    email: nullable(values, "email"),
    linkedin_url: nullable(values, "linkedinUrl"),
    phone_country_code: nullable(values, "phoneCountryCode"),
    other_phone_country_code: nullable(values, "faxCountryCode"),
    home_phone_country_code: nullable(values, "homePhoneCountryCode"),
    home_phone: nullable(values, "homePhone"),
    mobile_country_code: nullable(values, "mobileCountryCode"),
    phone: nullable(values, "phone"),
    mobile: nullable(values, "mobile"),
    other_phone: nullable(values, "fax") ?? nullable(values, "otherPhone"),
    secondary_email: nullable(values, "secondaryEmail"),
    department: nullable(values, "title") ?? nullable(values, "department"),
    lead_source: nullable(values, "leadSource"),
    lead_priority: (nullable(values, "leadPriority") as "Cold" | "Warm" | "Hot" | null),
    lead_status: nullable(values, "leadStatus"),
    latitude: text(values, "latitude") ? Number(text(values, "latitude")) : null,
    longitude: text(values, "longitude") ? Number(text(values, "longitude")) : null,
    website: nullable(values, "website"),
    industry: nullable(values, "industry"),
    employee_count: text(values, "employeeCount") ? Number(text(values, "employeeCount")) : null,
    annual_revenue: nullable(values, "annualRevenue"),
    skype_id: nullable(values, "skypeId"),
    twitter: nullable(values, "twitter"),
    description: nullable(values, "description"),
    tag_id: nullable(values, "tagId"),
    tag_ids: text(values, "tagName") ? undefined : (() => { try { const parsed: unknown = JSON.parse(text(values, "tagIds") || "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []; } catch { return []; } })(),
    tag_name: nullable(values, "tagName"),
    email_opt_out: Boolean(values.emailOptOut),
    mailing_country: nullable(values, "country"),
    mailing_building: nullable(values, "flat"),
    mailing_street: nullable(values, "street"),
    mailing_city: nullable(values, "city"),
    mailing_state: nullable(values, "state"),
    mailing_zip: nullable(values, "zip"),
    other_country: nullable(values, "otherCountry"),
    other_state: nullable(values, "otherState"),
    other_city: nullable(values, "otherCity"),
    other_zip: nullable(values, "otherPincode"),
    other_building: nullable(values, "otherAddressLine1"),
    other_street: nullable(values, "otherAddressLine2"),
    date_of_birth: nullable(values, "dateOfBirth"),
  };
}

function fromContact(contact: Contact): LeadRecord {
  return {
    id: contact.id,
    workspaceId: contact.workspace_id ?? "",
    createdAt: contact.created_at,
    updatedAt: contact.updated_at ?? contact.created_at,
    leadOwner: contact.owner_id ?? "",
    ownerName: "",
    company: contact.company ?? "",
    firstName: contact.first_name ?? "",
    lastName: contact.last_name ?? "",
    email: contact.email ?? "",
    linkedinUrl: contact.linkedin_url ?? "",
    phoneCountryCode: contact.phone_country_code ?? "",
    faxCountryCode: contact.other_phone_country_code ?? "",
    mobileCountryCode: contact.mobile_country_code ?? "",
    tagId: contact.tag_id ?? "",
    tagIds: JSON.stringify(contact.tag_ids?.length ? contact.tag_ids : contact.tag_id ? [contact.tag_id] : []),
    secondaryEmail: contact.secondary_email ?? "",
    website: contact.website ?? "",
    industry: contact.industry ?? "",
    employeeCount: contact.employee_count == null ? "" : String(contact.employee_count),
    annualRevenue: contact.annual_revenue ?? "",
    skypeId: contact.skype_id ?? "",
    twitter: contact.twitter ?? "",
    phone: contact.phone ?? "",
    homePhone: contact.home_phone ?? "",
    homePhoneCountryCode: contact.home_phone_country_code ?? "",
    otherPhone: contact.other_phone ?? "",
    otherPhoneCountryCode: contact.other_phone_country_code ?? "",
    dateOfBirth: contact.date_of_birth ?? "",
    mobile: contact.mobile ?? "",
    fax: contact.other_phone ?? "",
    title: contact.department ?? "",
    leadSource: contact.lead_source ?? "",
    leadPriority: contact.lead_priority ?? "",
    emailOptOut: contact.email_opt_out,
    country: contact.mailing_country ?? "",
    flat: contact.mailing_building ?? "",
    street: contact.mailing_street ?? "",
    city: contact.mailing_city ?? "",
    state: contact.mailing_state ?? "",
    zip: contact.mailing_zip ?? "",
    otherAddressLine1: contact.other_building ?? "",
    otherAddressLine2: contact.other_street ?? "",
    otherCity: contact.other_city ?? "",
    otherState: contact.other_state ?? "",
    otherCountry: contact.other_country ?? "",
    otherPincode: contact.other_zip ?? "",
    description: contact.description ?? "",
    leadStatus: contact.lead_status ?? "Not contacted",
    latitude: contact.latitude == null ? "" : String(contact.latitude),
    longitude: contact.longitude == null ? "" : String(contact.longitude),
  };
}

const leadUpdateFields = [
  "first_name", "owner_id", "last_name", "company", "email", "linkedin_url",
  "phone_country_code", "other_phone_country_code", "mobile_country_code",
  "phone", "mobile", "other_phone", "secondary_email", "department",
  "lead_source", "lead_priority", "lead_status", "latitude", "longitude",
  "website", "industry", "employee_count", "annual_revenue", "skype_id",
  "twitter", "description", "tag_id", "tag_ids", "email_opt_out",
  "mailing_country", "mailing_building", "mailing_street", "mailing_city",
  "mailing_state", "mailing_zip",
  "home_phone", "home_phone_country_code", "date_of_birth",
  "other_country", "other_state", "other_city", "other_zip", "other_building", "other_street",
] as const satisfies readonly (keyof ContactPayload)[];

function toLeadUpdatePayload(values: RecordValues): Partial<ContactPayload> {
  const payload = toPayload(values);
  return Object.fromEntries(
    leadUpdateFields.map((field) => [field, payload[field]]),
  ) as Partial<ContactPayload>;
}

export const listLeads = async () =>
  (await listContactStage("lead")).map(fromContact);

export const createLead = async (values: RecordValues) =>
  fromContact(await moveContact((await createContact(toPayload(values))).id, "lead"));

export const updateLead = async (id: string, values: RecordValues) =>
  fromContact(await updateContact(id, toLeadUpdatePayload(values)));

export const deleteLead = async (id: string) => {
  await deleteContact(id);
};

export const addContactToLeads = (contactId: string, workspaceId?: string) =>
  moveContact(contactId, "lead", workspaceId);

export const addLeadToCustomers = (leadId: string, workspaceId?: string) =>
  moveContact(leadId, "customer", workspaceId);
