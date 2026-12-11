import { API_BASE, request } from "@/api/client";

export type ContactFields = {
  contactOwner: string;
  workspace: string;
  secondaryEmail: string;
  homePhone: string;
  homePhoneCountryCode: string;
  mobile: string;
  mobileCountryCode: string;
  dateOfBirth: string;
  emailOptOut: boolean;
  description: string;
  firstName: string;
  lastName: string;
  company: string;
  email: string;
  linkedinUrl: string;
  website: string;
  phoneCountryCode: string;
  phone: string;
  otherPhone: string;
  otherPhoneCountryCode: string;
  department: string;
  leadSource: string;
  tagId: string;
  tagIds: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  country: string;
  pincode: string;
  latitude: string;
  longitude: string;
  otherAddressLine1: string;
  otherAddressLine2: string;
  otherCity: string;
  otherState: string;
  otherCountry: string;
  otherPincode: string;
};

export type LocalContact = ContactFields & {
  id: string;
  createdAt: string;
  updatedAt: string;
  photoUrl: string;
};

export type ContactPayload = {
  workspace_id?: string | null;
  secondary_email: string | null;
  home_phone: string | null;
  home_phone_country_code: string | null;
  mobile: string | null;
  mobile_country_code: string | null;
  date_of_birth: string | null;
  email_opt_out: boolean;
  description: string | null;
  first_name: string;
  last_name: string | null;
  company: string | null;
  email: string | null;
  linkedin_url: string | null;
  phone_country_code: string | null;
  phone: string | null;
  other_phone: string | null;
  other_phone_country_code: string | null;
  department: string | null;
  lead_source: string | null;
  lead_priority?: "Cold" | "Warm" | "Hot" | null;
  lead_status?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  owner_id?: string | null;
  website?: string | null;
  industry?: string | null;
  employee_count?: number | null;
  annual_revenue?: string | null;
  skype_id?: string | null;
  twitter?: string | null;
  tag_id: string | null;
  tag_ids?: string[];
  tag_name?: string | null;
  mailing_country: string | null;
  mailing_state: string | null;
  mailing_city: string | null;
  mailing_zip: string | null;
  mailing_building: string | null;
  mailing_street: string | null;
  other_country: string | null;
  other_state: string | null;
  other_city: string | null;
  other_zip: string | null;
  other_building: string | null;
  other_street: string | null;
  purchased_products?: PurchasedProduct[];
};

export type PurchasedProduct = {
  name: string;
  quantity: number;
  purchased_on: string | null;
};

export type Contact = Omit<ContactPayload, "first_name" | "email" | "phone"> & {
  id: string;
  first_name: string | null;
  email: string | null;
  phone: string | null;
  workspace_id: string | null;
  owner_id: string | null;
  photo: string | null;
  stage: "contact" | "lead" | "customer";
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string | null;
  tag_ids: string[];
  purchased_products: PurchasedProduct[];
};

export type ContactTimelineEvent = {
  id: string;
  action: string;
  entity_type: string;
  summary: string;
  actor_name: string;
  changed_fields: string[];
  changed_values: Record<string, { old?: unknown; new?: unknown }>;
  event_at: string;
};

const timelineFieldNames: Record<string, string> = {
  first_name: "First name", last_name: "Last name", company: "Company", email: "Email",
  phone: "Phone", mobile: "Mobile", mailing_building: "Building", mailing_street: "Street address",
  mailing_city: "City", mailing_state: "State", mailing_country: "Country", mailing_zip: "Pincode",
  latitude: "Map location", longitude: "Map location", tag_id: "Tags", tag_ids: "Tags",
  owner_id: "Record owner", lead_source: "Lead source", lead_status: "Status", lead_priority: "Priority",
  department: "Department", website: "Website", title: "Title", description: "Description",
};

export function formatContactTimelineEvent(event: ContactTimelineEvent) {
  const fields = event.changed_fields.filter((field) => !["updated_at", "updated_by", "workspace_id"].includes(field));
  const tagChange = fields.includes("tag_id") || fields.includes("tag_ids");
  const addressChange = fields.some((field) => field.startsWith("mailing_") || ["latitude", "longitude"].includes(field));
  let title = event.summary;
  let detail = event.actor_name;
  if (tagChange) {
    const tagValues = event.changed_values.tag_ids;
    const oldTags = Array.isArray(tagValues?.old) ? tagValues.old : [];
    const newTags = Array.isArray(tagValues?.new) ? tagValues.new : [];
    const tagIdChange = event.changed_values.tag_id;
    const action = oldTags.length < newTags.length || (tagIdChange?.old == null && tagIdChange?.new != null)
      ? "Tag added"
      : oldTags.length > newTags.length || (tagIdChange?.old != null && tagIdChange?.new == null)
        ? "Tag removed"
        : "Tags updated";
    title = action;
  } else if (addressChange) {
    title = "Mailing address updated";
    const addressFields = fields.filter((field) => field.startsWith("mailing_") || ["latitude", "longitude"].includes(field));
    const labels = [...new Set(addressFields.map((field) => timelineFieldNames[field]).filter(Boolean))];
    if (labels.length) detail = `${event.actor_name} · ${labels.join(", ")}`;
  } else if (event.action === "created") {
    title = `${event.entity_type} created`;
  } else if (event.action === "moved") {
    title = `${event.entity_type} moved`;
  } else if (event.action === "deleted") {
    title = `${event.entity_type} deleted`;
  } else if (fields.length > 6) {
    title = `${event.entity_type} details updated`;
  } else {
    const labels = [...new Set(fields.map((field) => timelineFieldNames[field]).filter(Boolean))];
    title = labels.length ? `${labels.join(", ")} updated` : `${event.entity_type} updated`;
    if (labels.length && labels.length <= 3) detail = event.actor_name;
  }
  return { title, detail, date: event.event_at };
}

export type ContactStage = Contact["stage"];
export type ContactList = {
  items: Contact[];
  total: number;
  page: number;
  per_page: number;
};

const nullable = (value: string | null | undefined): string | null => value?.trim() || null;

export function toContactPayload(fields: ContactFields): ContactPayload {
  return {
    owner_id: nullable(fields.contactOwner),
    secondary_email: nullable(fields.secondaryEmail),
    home_phone: nullable(fields.homePhone),
    home_phone_country_code: nullable(fields.homePhoneCountryCode),
    mobile: nullable(fields.mobile),
    mobile_country_code: nullable(fields.mobileCountryCode),
    date_of_birth: nullable(fields.dateOfBirth),
    email_opt_out: fields.emailOptOut,
    latitude: fields.latitude.trim() ? Number(fields.latitude) : null,
    longitude: fields.longitude.trim() ? Number(fields.longitude) : null,
    description: nullable(fields.description),
    first_name: fields.firstName.trim(),
    last_name: nullable(fields.lastName),
    company: nullable(fields.company),
    email: nullable(fields.email),
    linkedin_url: nullable(fields.linkedinUrl),
    website: nullable(fields.website),
    phone_country_code: nullable(fields.phoneCountryCode),
    phone: fields.phone.trim(),
    other_phone: nullable(fields.otherPhone),
    other_phone_country_code: nullable(fields.otherPhoneCountryCode),
    department: nullable(fields.department),
    lead_source: nullable(fields.leadSource),
    tag_id: nullable(fields.tagId),
    tag_ids: (() => { try { const parsed: unknown = JSON.parse(fields.tagIds || "[]"); return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []; } catch { return fields.tagId ? [fields.tagId] : []; } })(),
    mailing_country: nullable(fields.country),
    mailing_state: nullable(fields.state),
    mailing_city: nullable(fields.city),
    mailing_zip: nullable(fields.pincode),
    mailing_building: nullable(fields.addressLine1),
    mailing_street: nullable(fields.addressLine2),
    other_country: nullable(fields.otherCountry),
    other_state: nullable(fields.otherState),
    other_city: nullable(fields.otherCity),
    other_zip: nullable(fields.otherPincode),
    other_building: nullable(fields.otherAddressLine1),
    other_street: nullable(fields.otherAddressLine2),
    workspace_id: fields.workspace.trim() || null,
  };
}

export function getContactPhotoUrl(photo: string | null): string {
  if (!photo) return "";
  if (/^https?:\/\//i.test(photo)) return photo;

  const backendOrigin = API_BASE.startsWith("/")
    ? ""
    : API_BASE.replace(/\/api\/v1\/?$/, "");
  return `${backendOrigin}/${photo.replace(/^\/+/, "")}`;
}

export async function listContacts(): Promise<Contact[]> {
  return listContactStage("contact");
}

export function getContactTimeline(contactId: string, workspaceId?: string): Promise<ContactTimelineEvent[]> {
  const query = workspaceId ? `?workspace_id=${encodeURIComponent(workspaceId)}` : "";
  return request<ContactTimelineEvent[]>(`/contacts/${encodeURIComponent(contactId)}/timeline${query}`);
}

export async function listContactStage(
  stage: ContactStage,
  search = "",
  page = 1,
  perPage = 100,
): Promise<Contact[]> {
  const query = new URLSearchParams({
    stage,
    page: String(page),
    per_page: String(perPage),
  });
  if (search.trim()) query.set("search", search.trim());
  const result = await request<ContactList>(`/contacts?${query}`);
  if (page * perPage < result.total) {
    return [
      ...result.items,
      ...(await listContactStage(stage, search, page + 1, perPage)),
    ];
  }
  return result.items;
}

export function createContact(payload: ContactPayload): Promise<Contact> {
  return request<Contact>("/contacts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateContact(
  contactId: string,
  payload: Partial<ContactPayload>,
): Promise<Contact> {
  return request<Contact>(`/contacts/${contactId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteContact(
  contactId: string,
): Promise<{ deleted_id: string }> {
  return request<{ deleted_id: string }>(`/contacts/${contactId}`, {
    method: "DELETE",
  });
}

export function uploadContactPhoto(
  contactId: string,
  file: File,
): Promise<Contact> {
  const formData = new FormData();
  formData.append("file", file);
  return request<Contact>(`/contacts/${contactId}/image`, {
    method: "POST",
    body: formData,
  });
}

export function moveContact(
  contactId: string,
  stage: Exclude<ContactStage, "contact">,
  workspaceId?: string,
): Promise<Contact> {
  const query = workspaceId ? `?workspace_id=${encodeURIComponent(workspaceId)}` : "";
  return request<Contact>(`/contacts/${contactId}/move-to-${stage}${query}`, {
    method: "POST",
  });
}

export function bulkDeleteContacts(
  ids: string[],
): Promise<{ deleted: number }> {
  return request<{ deleted: number }>("/contacts/bulk-delete", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
}

export async function listDeletedContactStage(
  stage: ContactStage,
  workspaceId: string,
  page = 1,
  perPage = 100,
): Promise<Contact[]> {
  const query = new URLSearchParams({
    workspace_id: workspaceId,
    stage,
    page: String(page),
    per_page: String(perPage),
  });
  const result = await request<ContactList>(`/contacts/trash?${query}`);
  if (page * perPage < result.total) {
    return [
      ...result.items,
      ...(await listDeletedContactStage(stage, workspaceId, page + 1, perPage)),
    ];
  }
  return result.items;
}

export function restoreDeletedContacts(
  workspaceId: string,
  contactIds: string[],
): Promise<{ restored: number }> {
  return request<{ restored: number }>("/contacts/restore", {
    method: "POST",
    body: JSON.stringify({ workspace_id: workspaceId, contact_ids: contactIds }),
  });
}
