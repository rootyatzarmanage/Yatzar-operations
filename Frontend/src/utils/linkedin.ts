export function linkedinHref(value: string): string | null {
  const candidate = value.trim();
  if (!candidate) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`);
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      (url.hostname === "linkedin.com" || url.hostname.endsWith(".linkedin.com"))
    ) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function validateLinkedInUrl(value: string): string | undefined {
  if (value.length > 500) return "Use 500 characters or fewer.";
  return value.trim() && !linkedinHref(value) ? "Enter a valid LinkedIn URL." : undefined;
}

export function validatePhoneCountryCode(value: string): string | undefined {
  return value.trim() && !/^\+?\d{1,8}$/.test(value.trim())
    ? "Enter a country code such as +91."
    : undefined;
}
