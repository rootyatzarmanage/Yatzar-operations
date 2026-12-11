export function recordActionSearch(
  currentSearch: string,
  key: string,
  id: string,
  action: "view" | "edit",
) {
  const params = new URLSearchParams(currentSearch);
  params.set(`${key}_id`, id);
  params.set(`${key}_action`, action);
  return `?${params.toString()}`;
}

export function clearRecordActionSearch(currentSearch: string, key: string) {
  const params = new URLSearchParams(currentSearch);
  params.delete(`${key}_id`);
  params.delete(`${key}_action`);
  const next = params.toString();
  return next ? `?${next}` : "";
}
