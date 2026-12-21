import { request } from "@/api/client";

export type DropdownOption = {
  id: string;
  value: string;
  description?: string | null;
};
export type DropdownOptionUsage = {
  option_id: string;
  value: string;
  kind: string;
  employees: { id: string; employee_code: string; name: string }[];
};

export type OptionKind =
  | "department"
  | "reporting_manager"
  | "lead_source"
  | "skill"
  | "salary_template";

export function listOptions(kind: OptionKind) {
  return request<DropdownOption[]>(`/support/options/${kind}`);
}

export function createOption(
  kind: OptionKind,
  value: string,
  description?: string | null,
) {
  return request<DropdownOption>(`/support/options/${kind}`, {
    method: "POST",
    body: JSON.stringify(
      description !== undefined ? { value, description } : { value },
    ),
  });
}

export async function createOrGetOption(
  kind: OptionKind,
  rawValue: string,
): Promise<{ id?: string; value: string; options?: DropdownOption[] }> {
  const trimmed = rawValue.trim();
  try {
    const created = await createOption(kind, trimmed);
    return { id: created.id, value: created.value };
  } catch (error) {
    const latest = await listOptions(kind).catch(() => null);
    if (latest) {
      const match = latest.find(
        (item) => item.value.toLowerCase() === trimmed.toLowerCase(),
      );
      if (match) {
        return { id: match.id, value: match.value, options: latest };
      }
    }
    throw error;
  }
}

export function updateOption(
  id: string,
  value: string,
  description?: string | null,
) {
  return request<DropdownOption>(`/support/options/${id}`, {
    method: "PUT",
    body: JSON.stringify(
      description !== undefined ? { value, description } : { value },
    ),
  });
}

export function deleteOption(id: string) {
  return request<{ deleted_id: string }>(`/support/options/${id}`, {
    method: "DELETE",
  });
}

export function getOptionUsage(id: string) {
  return request<DropdownOptionUsage>(`/support/options/${id}/usage`);
}
