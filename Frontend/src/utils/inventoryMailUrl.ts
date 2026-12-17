const MAIL_RECIPIENT_PARAM = "mailTo";

export function mailRecipientIds(search: string): string[] {
  return [...new Set(new URLSearchParams(search).getAll(MAIL_RECIPIENT_PARAM).filter(Boolean))];
}

export function mailRecipientSearch(search: string, ids: string[]): string {
  const params = new URLSearchParams(search);
  params.delete(MAIL_RECIPIENT_PARAM);
  for (const id of [...new Set(ids)]) params.append(MAIL_RECIPIENT_PARAM, id);
  const query = params.toString();
  return query ? `?${query}` : "";
}
