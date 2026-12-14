import {
  createContact,
  deleteContact,
  listContactStage,
  moveContact,
  updateContact,
  type Contact,
  type ContactPayload,
  type PurchasedProduct,
} from "@/api/contacts";
import type { RecordValues, StoredRecord } from "@/storage/localStore";

export type CustomerRecord = StoredRecord & {
  workspaceId: string;
  contactOwner: string;
  customerId: string;
  firstName: string;
  lastName: string;
  email: string;
  linkedinUrl: string;
  phoneCountryCode: string;
  otherPhoneCountryCode: string;
  tagId: string;
  tagIds: string;
  phone: string;
  department: string;
  leadSource: string;
  website: string;
  industry: string;
  employeeCount: string;
  annualRevenue: string;
  skypeId: string;
  twitter: string;
  leadStatus: string;
  latitude: string;
  longitude: string;
  secondaryEmail: string;
  homePhone: string;
  homePhoneCountryCode: string;
  mobile: string;
  mobileCountryCode: string;
  dateOfBirth: string;
  emailOptOut: boolean;
  description: string;
};

const text = (values: RecordValues, key: string) => String(values[key] ?? "").trim();
const nullable = (values: RecordValues, key: string) => text(values, key) || null;

function purchasedProducts(values: RecordValues): PurchasedProduct[] {
  try {
    const parsed: unknown = JSON.parse(text(values, "purchasedProducts") || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item): PurchasedProduct[] => {
      if (typeof item !== "object" || item === null) return [];
      const product = item as Record<string, unknown>;
      const name = typeof product.name === "string" ? product.name.trim() : "";
      if (!name) return [];
      const quantity = Number(product.quantity);
      return [{
        name,
        quantity: Number.isInteger(quantity) && quantity >= 1 && quantity <= 100000 ? quantity : 1,
        purchased_on: typeof product.purchased_on === "string" && product.purchased_on ? product.purchased_on : null,
      }];
    });
  } catch {
    return [];
  }
}

function toPayload(values: RecordValues): ContactPayload {
  return {
    workspace_id: nullable(values, "workspaceId"),
    owner_id: nullable(values, "contactOwner"),
    first_name: text(values, "firstName"),
    last_name: nullable(values, "lastName"),
    company: nullable(values, "company"),
    email: nullable(values, "email"),
    linkedin_url: nullable(values, "linkedinUrl"),
    website: nullable(values, "website"),
    industry: nullable(values, "industry"),
    employee_count: text(values, "employeeCount") ? Number(text(values, "employeeCount")) : null,
    annual_revenue: nullable(values, "annualRevenue"),
    skype_id: nullable(values, "skypeId"),
    twitter: nullable(values, "twitter"),
    lead_status: nullable(values, "leadStatus"),
    latitude: text(values, "latitude") ? Number(text(values, "latitude")) : null,
    longitude: text(values, "longitude") ? Number(text(values, "longitude")) : null,
    phone_country_code: nullable(values, "phoneCountryCode"),
    other_phone_country_code: nullable(values, "otherPhoneCountryCode"),
    home_phone_country_code: nullable(values, "homePhoneCountryCode"),
    mobile_country_code: nullable(values, "mobileCountryCode"),
    phone: nullable(values, "phone"),
    other_phone: nullable(values, "otherPhone"),
    department: nullable(values, "department"),
    lead_source: null,
    mailing_building: nullable(values, "addressLine1"),
    mailing_street: nullable(values, "addressLine2"),
    mailing_city: nullable(values, "city"),
    mailing_state: nullable(values, "state"),
    mailing_country: nullable(values, "country"),
    mailing_zip: nullable(values, "pincode"),
    other_building: nullable(values, "otherAddressLine1"),
    other_street: nullable(values, "otherAddressLine2"),
    other_city: nullable(values, "otherCity"),
    other_state: nullable(values, "otherState"),
    other_country: nullable(values, "otherCountry"),
    other_zip: nullable(values, "otherPincode"),
    secondary_email: nullable(values, "secondaryEmail"),
    home_phone: nullable(values, "homePhone"),
    mobile: nullable(values, "mobile"),
    date_of_birth: nullable(values, "dateOfBirth"),
    description: nullable(values, "description"),
    tag_id: nullable(values, "tagId"),
    tag_ids: text(values, "tagName") ? undefined : (() => { try { const parsed: unknown = JSON.parse(text(values, "tagIds") || "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []; } catch { return []; } })(),
    tag_name: nullable(values, "tagName"),
    email_opt_out: Boolean(values.emailOptOut),
    purchased_products: purchasedProducts(values),
  };
}

function fromContact(contact: Contact): CustomerRecord {
  return {
    id: contact.id,
    createdAt: contact.created_at,
    updatedAt: contact.updated_at ?? contact.created_at,
    customerId: contact.id,
    workspaceId: contact.workspace_id ?? "",
    contactOwner: contact.owner_id ?? "",
    company: contact.company ?? "",
    firstName: contact.first_name ?? "",
    lastName: contact.last_name ?? "",
    email: contact.email ?? "",
    linkedinUrl: contact.linkedin_url ?? "",
    phoneCountryCode: contact.phone_country_code ?? "",
    otherPhoneCountryCode: contact.other_phone_country_code ?? "",
    tagId: contact.tag_id ?? "",
    tagIds: JSON.stringify(contact.tag_ids?.length ? contact.tag_ids : contact.tag_id ? [contact.tag_id] : []),
    phone: contact.phone ?? "",
    otherPhone: contact.other_phone ?? "",
    department: contact.department ?? "",
    leadSource: "",
    website: contact.website ?? "",
    industry: contact.industry ?? "",
    employeeCount: contact.employee_count == null ? "" : String(contact.employee_count),
    annualRevenue: contact.annual_revenue ?? "",
    skypeId: contact.skype_id ?? "",
    twitter: contact.twitter ?? "",
    leadStatus: contact.lead_status ?? "",
    latitude: contact.latitude == null ? "" : String(contact.latitude),
    longitude: contact.longitude == null ? "" : String(contact.longitude),
    secondaryEmail: contact.secondary_email ?? "",
    homePhone: contact.home_phone ?? "",
    homePhoneCountryCode: contact.home_phone_country_code ?? "",
    mobile: contact.mobile ?? "",
    mobileCountryCode: contact.mobile_country_code ?? "",
    dateOfBirth: contact.date_of_birth ?? "",
    emailOptOut: contact.email_opt_out,
    description: contact.description ?? "",
    addressLine1: contact.mailing_building ?? "",
    addressLine2: contact.mailing_street ?? "",
    city: contact.mailing_city ?? "",
    state: contact.mailing_state ?? "",
    country: contact.mailing_country ?? "",
    pincode: contact.mailing_zip ?? "",
    otherAddressLine1: contact.other_building ?? "",
    otherAddressLine2: contact.other_street ?? "",
    otherCity: contact.other_city ?? "",
    otherState: contact.other_state ?? "",
    otherCountry: contact.other_country ?? "",
    otherPincode: contact.other_zip ?? "",
    purchasedProducts: JSON.stringify(contact.purchased_products ?? []),
  };
}

const customerUpdateFields = [
  "first_name", "last_name", "company", "email", "linkedin_url", "phone_country_code",
  "other_phone_country_code", "phone", "other_phone", "department",
  "website", "industry", "employee_count", "annual_revenue", "skype_id", "twitter",
  "lead_status", "latitude", "longitude", "owner_id", "secondary_email", "home_phone",
  "home_phone_country_code", "mobile", "mobile_country_code", "date_of_birth", "description", "email_opt_out",
  "mailing_building", "mailing_street", "mailing_city",
  "mailing_state", "mailing_country", "mailing_zip", "other_building",
  "other_street", "other_city", "other_state", "other_country", "other_zip",
  "tag_id", "tag_ids", "purchased_products",
] as const satisfies readonly (keyof ContactPayload)[];

function toCustomerUpdatePayload(values: RecordValues): Partial<ContactPayload> {
  const payload = toPayload(values);
  return Object.fromEntries(
    customerUpdateFields.map((field) => [field, payload[field]]),
  ) as Partial<ContactPayload>;
}

export const listCustomers = async () => {
  const customers = (await listContactStage("customer")).map(fromContact);
  const year = new Date().getFullYear();
  return customers
    .sort((first, second) => first.createdAt.localeCompare(second.createdAt) || first.id.localeCompare(second.id))
    .map((customer, index) => ({
      ...customer,
      customerId: `CUS-${year}-${String(index + 1).padStart(4, "0")}`,
    }));
};

const getCustomerWithDisplayId = async (customer: CustomerRecord) =>
  (await listCustomers()).find((item) => item.id === customer.id) ?? customer;

export const createCustomer = async (values: RecordValues) => {
  const customer = fromContact(
    await moveContact((await createContact(toPayload(values))).id, "customer"),
  );
  return getCustomerWithDisplayId(customer);
};

export const updateCustomer = async (id: string, values: RecordValues) => {
  const customer = fromContact(await updateContact(id, toCustomerUpdatePayload(values)));
  return getCustomerWithDisplayId(customer);
};

export const deleteCustomer = async (id: string) => {
  await deleteContact(id);
};

export const addContactToCustomers = (contactId: string, workspaceId?: string) =>
  moveContact(contactId, "customer", workspaceId);
