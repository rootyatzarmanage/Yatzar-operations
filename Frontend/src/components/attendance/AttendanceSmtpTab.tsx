import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { getAttendanceSmtp, saveAttendanceSmtp, type AttendanceSmtpSettings } from "@/api/attendance";

const fieldClass = "w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-3 text-sm text-gray-700 transition outline-none focus:border-brand-300 focus:bg-white focus:ring-2 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-dark dark:text-white/90 dark:focus:border-brand-800 dark:focus:bg-transparent";

const blank: AttendanceSmtpSettings = {
  platform_name: "Attendance", mailer: "smtp", status: "Enabled",
  host: "", port: 587, username: "", encryption: "TLS", from_address: "", from_name: "",
};

function SmtpField({ label, name, required, children }: {
  label: string;
  name: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={`attendance-smtp-${name}`} className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {children}
    </div>
  );
}

export default function AttendanceSmtpTab() {
  const [settings, setSettings] = useState(blank);
  const [savedSettings, setSavedSettings] = useState<AttendanceSmtpSettings | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [serverDefault, setServerDefault] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getAttendanceSmtp().then((data) => {
      if (!active) return;
      setSettings(data.settings ?? blank);
      setSavedSettings(data.settings);
      setHasPassword(data.has_password);
      setServerDefault(data.server_default_available);
    }).catch((reason: unknown) => {
      if (!active) return;
      setLoadFailed(true);
      setError(reason instanceof Error ? reason.message : "Unable to load SMTP settings.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function change<K extends keyof AttendanceSmtpSettings>(field: K, value: AttendanceSmtpSettings[K]) {
    setSettings((current) => ({ ...current, [field]: value }));
    setMessage("");
    setError("");
  }

  const canKeepPassword = hasPassword
    && savedSettings?.host === settings.host.trim()
    && savedSettings?.username === settings.username.trim();
  const passwordRequired = settings.status === "Enabled" && Boolean(settings.username.trim()) && !canKeepPassword;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    setMessage("");
    if (settings.status === "Enabled" && settings.port === 587 && settings.encryption === "SSL") {
      setError("Use TLS with port 587, or use port 465 for SSL.");
      return;
    }
    if (settings.status === "Enabled" && settings.port === 465 && settings.encryption !== "SSL") {
      setError("Use SSL with port 465, or use port 587 for TLS.");
      return;
    }
    setSaving(true);
    try {
      const data = await saveAttendanceSmtp({ ...settings, ...(password ? { password } : {}) });
      setSettings(data.settings ?? blank);
      setSavedSettings(data.settings);
      setHasPassword(data.has_password);
      setServerDefault(data.server_default_available);
      setPassword("");
      setShowPassword(false);
      setMessage("Attendance SMTP settings saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save SMTP settings.");
    } finally {
      setSaving(false);
    }
  }

  const usingFallback = !savedSettings || savedSettings.status === "Disabled";

  return (
    <form onSubmit={(event) => void submit(event)} autoComplete="off">
      <div className="p-3 sm:px-2 sm:pb-7">
        <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">Email (SMTP) settings for attendance.</p>
        {!loading && !loadFailed && usingFallback && (
          <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">
            {serverDefault ? "Attendance currently uses the server’s default SMTP settings." : "Enable and save an SMTP sender to send attendance emails."}
          </p>
        )}
        {error && <p role="alert" className="mb-4 text-sm text-error-600 dark:text-error-300">{error}</p>}
        {message && <p role="status" className="mb-4 text-sm text-success-700 dark:text-success-300">{message}</p>}
        {loading ? <p className="text-sm">Loading SMTP settings…</p> : !loadFailed && (
          <fieldset className="grid gap-6 md:grid-cols-2" disabled={saving}>
            <SmtpField name="platform_name" label="Platform Name" required>
              <input id="attendance-smtp-platform_name" required maxLength={150} value={settings.platform_name}
                onChange={(event) => change("platform_name", event.target.value)} className={fieldClass} placeholder="Enter platform name" />
            </SmtpField>
            <SmtpField name="mailer" label="Mailer" required>
              <select id="attendance-smtp-mailer" value={settings.mailer} className={fieldClass}
                onChange={() => change("mailer", "smtp")}>
                <option value="smtp">smtp</option>
              </select>
            </SmtpField>
            <SmtpField name="host" label="Host" required>
              <input id="attendance-smtp-host" required maxLength={255} value={settings.host}
                onChange={(event) => change("host", event.target.value)} className={fieldClass} placeholder="smtp.example.com" />
            </SmtpField>
            <SmtpField name="port" label="Port" required>
              <input id="attendance-smtp-port" type="number" min={1} max={65535} required value={settings.port || ""}
                onChange={(event) => change("port", Number(event.target.value))} className={fieldClass} />
            </SmtpField>
            <SmtpField name="username" label="Username">
              <input id="attendance-smtp-username" autoComplete="username" maxLength={320} value={settings.username}
                onChange={(event) => change("username", event.target.value)} className={fieldClass} placeholder="SMTP username" />
            </SmtpField>
            <SmtpField name="password" label={canKeepPassword ? "Password (leave blank to keep current)" : "Password"} required={passwordRequired}>
              <div className="relative">
                <input id="attendance-smtp-password" type={showPassword ? "text" : "password"} autoComplete="new-password"
                  maxLength={500} required={passwordRequired} value={password}
                  onChange={(event) => setPassword(event.target.value)} className={`${fieldClass} pe-16`}
                  placeholder={canKeepPassword ? "Configured; enter a new password to replace" : "SMTP password"} />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide SMTP password" : "Show SMTP password"}
                  className="absolute inset-e-3 top-1/2 -translate-y-1/2 text-xs font-medium text-brand-500">
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </SmtpField>
            <SmtpField name="encryption" label="Encryption">
              <select id="attendance-smtp-encryption" value={settings.encryption} className={fieldClass}
                onChange={(event) => change("encryption", event.target.value as AttendanceSmtpSettings["encryption"])}>
                <option value="TLS">TLS</option><option value="SSL">SSL</option><option value="none">None</option>
              </select>
            </SmtpField>
            <SmtpField name="from_address" label="From Address" required>
              <input id="attendance-smtp-from_address" type="email" maxLength={320} required value={settings.from_address}
                onChange={(event) => change("from_address", event.target.value)} className={fieldClass} placeholder="sender@example.com" />
            </SmtpField>
            <SmtpField name="from_name" label="From Name">
              <input id="attendance-smtp-from_name" maxLength={150} value={settings.from_name}
                onChange={(event) => change("from_name", event.target.value)} className={fieldClass} placeholder="Sender name" />
            </SmtpField>
            <SmtpField name="status" label="Status">
              <select id="attendance-smtp-status" value={settings.status} className={fieldClass}
                onChange={(event) => change("status", event.target.value as AttendanceSmtpSettings["status"])}>
                <option value="Enabled">Enable</option><option value="Disabled">Disable</option>
              </select>
            </SmtpField>
          </fieldset>
        )}
      </div>
      {!loading && !loadFailed && (
        <div className="flex justify-end border-t border-gray-200 px-3 pt-4 dark:border-gray-800 sm:px-2">
          <button type="submit" disabled={saving || !settings.platform_name.trim() || !settings.host.trim() || !settings.from_address.trim()}
            className="h-10 min-w-28 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      )}
    </form>
  );
}
