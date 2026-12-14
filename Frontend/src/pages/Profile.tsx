"use client";

import PageMeta from "@/components/common/PageMeta";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import { hasPermission, useAuth } from "@/context/AuthContext";
import { ApiValidationError, request } from "@/api/client";
import { getStorageFileUrl } from "@/api/storage";
import { getProfile, updateProfile, uploadProfilePhoto } from "@/api/profile";
import {
  getEmployee,
  listEmployees,
  updateEmployee,
  uploadEmployeeFile,
  type EmployeeRecord,
} from "@/api/employees";
import { listCountries, listDistricts, listStates } from "@/api/locations";
import {
  EducationField,
  type EducationEntry,
} from "@/components/teams/EducationField";
import { FieldControl } from "@/components/teams/EmployeeFormControls";
import {
  employeeFieldGroups,
  type FieldGroup,
  type TeamFormValues,
} from "@/components/teams/employeeFormConfig";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";

type AdminProfileForm = {
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
  country: string;
  state: string;
  district: string;
  pincode: string;
};

const inputClass =
  "h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-500/10 dark:border-[#292929] dark:bg-[#111] dark:text-white/90";
const labelClass =
  "mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300";
const cardClass =
  "rounded-lg border border-gray-200 bg-white p-4 shadow-theme-xs sm:p-5 dark:border-[#292929] dark:bg-[#000]";

const READ_ONLY_PROFILE_FIELDS = ["employee_code", "employee_name"];
const HIDDEN_IDENTITY_FIELDS = new Set(["display_name", "employee_type"]);
const HIDDEN_DOCUMENT_FIELDS = new Set([
  "resume_file",
  "offer_letter_file",
  "remarks",
]);
const FRONTEND_ONLY_PROFILE_FIELDS = new Set(["bank_branch", "experience"]);
const PERMANENT_ADDRESS_FIELDS = [
  "permanent_address_line1",
  "permanent_address_line2",
  "permanent_country",
  "permanent_state",
  "permanent_district",
  "permanent_pincode",
] as const;
const REQUIRED_EMPLOYEE_UPDATE_FIELDS = new Set([
  "date_of_birth",
  "gender",
  "mobile_number",
  "email",
  "address_line1",
  "country",
  "state",
  "district",
  "pincode",
  "date_of_joining",
  "department",
  "designation",
  "work_location",
  "employment_status",
]);

const SECTION_DESCRIPTIONS: Record<string, string> = {
  Profile: "Your core identity and personal registration details.",
  "Contact Details": "Your phone numbers, personal email, and emergency contact.",
  Address: "Your current and permanent residential address details.",
  "Statutory / Compliance": "Your statutory identifiers and banking details.",
  "Documents / Other": "Your uploaded documents, experience, and qualifications.",
};

const profileFieldGroups: FieldGroup[] = employeeFieldGroups
  .filter(
    (group) =>
      group.label !== "Login & Access" &&
      group.label !== "Employment Details",
  )
  .map((group) => {
    if (group.label === "Identity & Registration") {
      return {
        ...group,
        label: "Profile",
        fields: group.fields.filter(
          (field) => !HIDDEN_IDENTITY_FIELDS.has(field.name),
        ),
      };
    }
    if (group.label === "Statutory / Compliance") {
      const bankNameIndex = group.fields.findIndex(
        (field) => field.name === "bank_name",
      );
      const nextFields = [...group.fields];
      nextFields.splice(
        bankNameIndex >= 0 ? bankNameIndex + 1 : nextFields.length,
        0,
        { name: "bank_branch", label: "Bank branch" },
      );
      return { ...group, fields: nextFields };
    }
    if (group.label === "Documents / Other") {
      return {
        ...group,
        fields: group.fields
          .filter((field) => !HIDDEN_DOCUMENT_FIELDS.has(field.name))
          .map((field) =>
            field.name === "experience"
              ? { ...field, label: "Education", type: "education" }
              : field,
          ),
      };
    }
    return group;
  });

function getBankBranchStorageKey(userId?: string) {
  return userId ? `yo_profile_bank_branch:${userId}` : "";
}

function loadStoredBankBranch(userId?: string) {
  const key = getBankBranchStorageKey(userId);
  if (!key) return "";
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function saveStoredBankBranch(userId: string | undefined, value: string) {
  const key = getBankBranchStorageKey(userId);
  if (!key) return;
  try {
    if (value.trim()) window.localStorage.setItem(key, value.trim());
    else window.localStorage.removeItem(key);
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

function getEducationStorageKey(userId?: string) {
  return userId ? `yo_profile_education:${userId}` : "";
}

function loadStoredEducation(userId?: string): EducationEntry[] {
  const key = getEducationStorageKey(userId);
  if (!key) return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStoredEducation(
  userId: string | undefined,
  entries: EducationEntry[],
) {
  const key = getEducationStorageKey(userId);
  if (!key) return;
  try {
    if (entries.length) {
      window.localStorage.setItem(key, JSON.stringify(entries));
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

function splitName(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}

function getProfilePhotoUrl(photo: string | null | undefined) {
  return getStorageFileUrl(photo);
}

function employeeRecordToProfileValues(employee: EmployeeRecord): TeamFormValues {
  const values: TeamFormValues = {};
  for (const group of profileFieldGroups) {
    for (const field of group.fields) {
      if (field.name === "permanent_address") continue;
      values[field.name] = String(employee[field.name] ?? "");
    }
  }
  for (const fieldName of PERMANENT_ADDRESS_FIELDS) {
    values[fieldName] = String(employee[fieldName] ?? "");
  }
  return values;
}

export default function Profile() {
  const { user, refreshUser } = useAuth();
  const isAdmin = user?.role === "Super Admin" || user?.role === "Admin";
  const canViewTeams = hasPermission(user, "Teams", "view");
  const canUpdateTeams = hasPermission(user, "Teams", "update");
  const photoInputRef = useRef<HTMLInputElement>(null);
  const saveLock = useRef(false);

  const name = user?.display_name || user?.employee_name || user?.username || "";
  const initialName = useMemo(() => splitName(name), [name]);
  const [adminForm, setAdminForm] = useState<AdminProfileForm>({
    ...initialName,
    email: user?.email ?? "",
    mobile: "",
    country: "India",
    state: "Tamil Nadu",
    district: "Coimbatore",
    pincode: "",
  });

  const [formValues, setFormValues] = useState<TeamFormValues>({
    employee_code: "",
    employee_name: name,
    email: user?.email ?? "",
    mobile_number: "",
    country: "India",
    state: "Tamil Nadu",
    district: "Coimbatore",
    pincode: "",
    photo: user?.photo ?? "",
  });
  const [employeeRecord, setEmployeeRecord] = useState<EmployeeRecord | null>(null);
  const [educationEntries, setEducationEntries] = useState<EducationEntry[]>([]);
  const [isDifferentAddress, setIsDifferentAddress] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<Record<string, File>>({});
  const [selectedFilePreviewUrls, setSelectedFilePreviewUrls] = useState<
    Record<string, string>
  >({});
  const selectedFilePreviewUrlsRef = useRef<Record<string, string>>({});
  const [validationErrors, setValidationErrors] = useState<
    Record<string, string>
  >({});

  const [countries, setCountries] = useState<string[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [districts, setDistricts] = useState<string[]>([]);
  const [permStates, setPermStates] = useState<string[]>([]);
  const [permDistricts, setPermDistricts] = useState<string[]>([]);

  const [profileNotice, setProfileNotice] = useState("");
  const [addressNotice, setAddressNotice] = useState("");
  const [sectionNoticeKey, setSectionNoticeKey] = useState("");
  const [sectionNoticeText, setSectionNoticeText] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [addressSaving, setAddressSaving] = useState(false);
  const [savingSection, setSavingSection] = useState<string | null>(null);

  const [passwordForm, setPasswordForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [passwordNotice, setPasswordNotice] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);

  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);

  useAutoDismissMessage(profileNotice, setProfileNotice);
  useAutoDismissMessage(addressNotice, setAddressNotice);
  useAutoDismissMessage(sectionNoticeText, setSectionNoticeText);
  useAutoDismissMessage(passwordNotice, setPasswordNotice);

  useEffect(() => {
    return () => {
      Object.values(selectedFilePreviewUrlsRef.current).forEach((url) =>
        URL.revokeObjectURL(url),
      );
      selectedFilePreviewUrlsRef.current = {};
    };
  }, []);

  useEffect(() => {
    if (isAdmin) return;
    void listCountries()
      .then(setCountries)
      .catch(() => setCountries([]));
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) return;
    let active = true;
    const country = formValues.country;
    if (!country) return () => {
      active = false;
    };
    void listStates(country)
      .then((items) => {
        if (active) setStates(items);
      })
      .catch(() => {
        if (active) setStates([]);
      });
    return () => {
      active = false;
    };
  }, [formValues.country, isAdmin]);

  useEffect(() => {
    if (isAdmin) return;
    let active = true;
    const country = formValues.country;
    const state = formValues.state;
    if (!country || !state) return () => {
      active = false;
    };
    void listDistricts(country, state)
      .then((items) => {
        if (active) setDistricts(items);
      })
      .catch(() => {
        if (active) setDistricts([]);
      });
    return () => {
      active = false;
    };
  }, [formValues.country, formValues.state, isAdmin]);

  useEffect(() => {
    if (isAdmin) return;
    let active = true;
    const country = formValues.permanent_country;
    if (!country) return () => {
      active = false;
    };
    void listStates(country)
      .then((items) => {
        if (active) setPermStates(items);
      })
      .catch(() => {
        if (active) setPermStates([]);
      });
    return () => {
      active = false;
    };
  }, [formValues.permanent_country, isAdmin]);

  useEffect(() => {
    if (isAdmin) return;
    let active = true;
    const country = formValues.permanent_country;
    const state = formValues.permanent_state;
    if (!country || !state) return () => {
      active = false;
    };
    void listDistricts(country, state)
      .then((items) => {
        if (active) setPermDistricts(items);
      })
      .catch(() => {
        if (active) setPermDistricts([]);
      });
    return () => {
      active = false;
    };
  }, [formValues.permanent_country, formValues.permanent_state, isAdmin]);

  useEffect(() => {
    let active = true;
    const loadProfileData = async () => {
      setProfileLoading(true);
      setProfileError("");
      try {
        const [profile, employees] = await Promise.all([
          getProfile(),
          !isAdmin && canViewTeams
            ? listEmployees().catch(() => [])
            : Promise.resolve([]),
        ]);
        if (!active) return;

        const profileName = splitName(profile.name);
        setAdminForm({
          ...profileName,
          email: profile.email,
          mobile: profile.mobile,
          country: profile.country || "India",
          state: profile.state || "Tamil Nadu",
          district: profile.district || "Coimbatore",
          pincode: profile.pincode,
        });

        const matchedEmployee = isAdmin
          ? null
          : (employees.find((item) => item.user_id && item.user_id === user?.id) ??
            employees.find(
              (item) =>
                (item.login_email &&
                  user?.email &&
                  item.login_email.toLowerCase() === user.email.toLowerCase()) ||
                (item.username &&
                  user?.username &&
                  item.username.toLowerCase() === user.username.toLowerCase()),
            ) ??
            null);

        setEmployeeRecord(matchedEmployee);
        setEducationEntries(loadStoredEducation(user?.id));

        if (matchedEmployee) {
          const employeeValues = employeeRecordToProfileValues(matchedEmployee);
          setFormValues({
            ...employeeValues,
            bank_branch:
              employeeValues.bank_branch || loadStoredBankBranch(user?.id),
            employee_code: matchedEmployee.employee_code || "",
            employee_name:
              matchedEmployee.employee_name || profile.name || name,
            email: employeeValues.email || profile.email || "",
            mobile_number: employeeValues.mobile_number || profile.mobile || "",
            country: employeeValues.country || profile.country || "India",
            state: employeeValues.state || profile.state || "Tamil Nadu",
            district: employeeValues.district || profile.district || "Coimbatore",
            pincode: employeeValues.pincode || profile.pincode || "",
            photo:
              employeeValues.photo ||
              profile.profile_image ||
              user?.photo ||
              "",
          });
          setIsDifferentAddress(Boolean(matchedEmployee.permanent_address_line1));
        } else {
          setFormValues((current) => ({
            ...current,
            bank_branch: loadStoredBankBranch(user?.id),
            employee_code: "",
            employee_name: profile.name || name,
            email: profile.email || "",
            mobile_number: profile.mobile || "",
            country: profile.country || "India",
            state: profile.state || "Tamil Nadu",
            district: profile.district || "Coimbatore",
            pincode: profile.pincode || "",
            photo: profile.profile_image || user?.photo || "",
          }));
          setIsDifferentAddress(false);
        }
      } catch (error) {
        if (active) {
          setProfileError(
            error instanceof Error
              ? error.message
              : "Unable to load your profile.",
          );
        }
      } finally {
        if (active) setProfileLoading(false);
      }
    };

    void loadProfileData();
    return () => {
      active = false;
    };
  }, [canViewTeams, isAdmin, name, user?.email, user?.id, user?.photo, user?.username]);

  const updateAdminField = (field: keyof AdminProfileForm, value: string) => {
    setAdminForm((current) => ({ ...current, [field]: value }));
    setProfileNotice("");
    setAddressNotice("");
    setProfileError("");
  };

  const persistAdminProfile = async (notice: "profile" | "address") => {
    setProfileSaving(notice === "profile");
    setAddressSaving(notice === "address");
    setProfileError("");
    setProfileNotice("");
    setAddressNotice("");
    try {
      const saved = await updateProfile({
        name: [adminForm.firstName, adminForm.lastName]
          .filter(Boolean)
          .join(" "),
        email: adminForm.email,
        mobile: adminForm.mobile,
        country: adminForm.country,
        state: adminForm.state,
        district: adminForm.district,
        pincode: adminForm.pincode,
      });
      const savedName = splitName(saved.name);
      setAdminForm({
        ...savedName,
        email: saved.email,
        mobile: saved.mobile,
        country: saved.country || "India",
        state: saved.state || "Tamil Nadu",
        district: saved.district || "Coimbatore",
        pincode: saved.pincode,
      });
      if (notice === "profile") setProfileNotice("Profile details saved.");
      else setAddressNotice("Address details saved.");
    } catch (error) {
      setProfileError(
        error instanceof Error ? error.message : "Unable to save your profile.",
      );
    } finally {
      setProfileSaving(false);
      setAddressSaving(false);
    }
  };

  const saveAdminProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void persistAdminProfile("profile");
  };

  const saveAdminAddress = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void persistAdminProfile("address");
  };

  const updateFile = (nameKey: string, file: File | null) => {
    const nextPreviewUrls = { ...selectedFilePreviewUrlsRef.current };
    const previousPreviewUrl = nextPreviewUrls[nameKey];
    if (previousPreviewUrl) URL.revokeObjectURL(previousPreviewUrl);
    if (file?.type.startsWith("image/")) {
      nextPreviewUrls[nameKey] = URL.createObjectURL(file);
    } else {
      delete nextPreviewUrls[nameKey];
    }
    selectedFilePreviewUrlsRef.current = nextPreviewUrls;
    setSelectedFilePreviewUrls(nextPreviewUrls);

    setSelectedFiles((current) => {
      const next = { ...current };
      if (file) next[nameKey] = file;
      else delete next[nameKey];
      return next;
    });
  };

  const clearSectionFiles = (fieldNames: Set<string>) => {
    const nextPreviewUrls = { ...selectedFilePreviewUrlsRef.current };
    for (const key of fieldNames) {
      if (nextPreviewUrls[key]) {
        URL.revokeObjectURL(nextPreviewUrls[key]);
        delete nextPreviewUrls[key];
      }
    }
    selectedFilePreviewUrlsRef.current = nextPreviewUrls;
    setSelectedFilePreviewUrls(nextPreviewUrls);
    setSelectedFiles((current) => {
      const next = { ...current };
      for (const key of fieldNames) delete next[key];
      return next;
    });
  };

  const updateFormValue = (fieldName: string, value: string) => {
    if (READ_ONLY_PROFILE_FIELDS.includes(fieldName)) return;
    setFormValues((current) => ({
      ...current,
      [fieldName]: value,
      ...(fieldName === "country" ? { state: "", district: "" } : {}),
      ...(fieldName === "state" ? { district: "" } : {}),
      ...(fieldName === "permanent_country"
        ? { permanent_state: "", permanent_district: "" }
        : {}),
      ...(fieldName === "permanent_state" ? { permanent_district: "" } : {}),
    }));
    setValidationErrors((current) => {
      const next = { ...current };
      delete next[fieldName];
      return next;
    });
    setSectionNoticeText("");
    setProfileError("");
  };

  const persistEmployeeSection = async (group: FieldGroup) => {
    if (saveLock.current || profileLoading) return;

    const sectionFieldNames = new Set(
      group.fields
        .map((field) => field.name)
        .filter(
          (fieldName) =>
            !READ_ONLY_PROFILE_FIELDS.includes(fieldName) &&
            fieldName !== "permanent_address",
        ),
    );

    if (group.label === "Address" && isDifferentAddress) {
      const nextErrors: Record<string, string> = {};
      let hasPermanentError = false;
      for (const fieldName of [
        "permanent_address_line1",
        "permanent_country",
        "permanent_state",
        "permanent_district",
        "permanent_pincode",
      ]) {
        if (!formValues[fieldName]?.trim()) {
          nextErrors[fieldName] = "This field is required.";
          hasPermanentError = true;
        }
      }
      if (hasPermanentError) {
        nextErrors.permanent_address = "Complete the permanent address.";
        setValidationErrors((current) => ({ ...current, ...nextErrors }));
        return;
      }
    }

    saveLock.current = true;
    setSavingSection(group.label);
    setProfileError("");
    setSectionNoticeKey("");
    setSectionNoticeText("");
    setValidationErrors((current) => {
      const next = { ...current };
      for (const fieldName of sectionFieldNames) delete next[fieldName];
      if (group.label === "Address") {
        delete next.permanent_address;
        for (const fieldName of PERMANENT_ADDRESS_FIELDS) delete next[fieldName];
      }
      return next;
    });

    try {
      if (sectionFieldNames.has("bank_branch")) {
        saveStoredBankBranch(user?.id, formValues.bank_branch ?? "");
      }
      if (sectionFieldNames.has("experience")) {
        saveStoredEducation(user?.id, educationEntries);
      }
      if (employeeRecord && canUpdateTeams) {
        const payload: Record<string, unknown> = {};
        for (const fieldName of sectionFieldNames) {
          if (selectedFiles[fieldName] || FRONTEND_ONLY_PROFILE_FIELDS.has(fieldName)) {
            continue;
          }
          const rawValue = formValues[fieldName] ?? "";
          const trimmed = rawValue.trim();
          if (!trimmed) {
            if (!REQUIRED_EMPLOYEE_UPDATE_FIELDS.has(fieldName)) {
              payload[fieldName] = null;
            }
          } else {
            payload[fieldName] = trimmed;
          }
        }

        if (group.label === "Address") {
          if (isDifferentAddress) {
            for (const fieldName of PERMANENT_ADDRESS_FIELDS) {
              const trimmed = (formValues[fieldName] ?? "").trim();
              payload[fieldName] = trimmed || null;
            }
          } else {
            for (const fieldName of PERMANENT_ADDRESS_FIELDS) {
              payload[fieldName] = null;
            }
          }
        }

        if (Object.keys(payload).length > 0) {
          await updateEmployee(employeeRecord.id, payload);
        }

        if (sectionFieldNames.has("photo") && selectedFiles.photo) {
          await uploadProfilePhoto(selectedFiles.photo);
          setPhotoLoadFailed(false);
        }

        for (const fieldName of sectionFieldNames) {
          if (fieldName === "photo" || !selectedFiles[fieldName]) continue;
          const fileType =
            fieldName === "resume_file"
              ? "resume"
              : fieldName === "offer_letter_file"
                ? "offerletter"
                : "id-proof";
          await uploadEmployeeFile(
            employeeRecord.id,
            fileType,
            selectedFiles[fieldName],
          );
        }

        const refreshed = await getEmployee(employeeRecord.id);
        setEmployeeRecord(refreshed);
        setFormValues({
          ...employeeRecordToProfileValues(refreshed),
          bank_branch:
            String(refreshed.bank_branch ?? "") ||
            formValues.bank_branch ||
            loadStoredBankBranch(user?.id),
        });
        setIsDifferentAddress(Boolean(refreshed.permanent_address_line1));
        clearSectionFiles(sectionFieldNames);
        await refreshUser();
      } else {
        if (sectionFieldNames.has("photo") && selectedFiles.photo) {
          await uploadProfilePhoto(selectedFiles.photo);
          setPhotoLoadFailed(false);
          clearSectionFiles(new Set(["photo"]));
          await refreshUser();
        }
        const canSaveViaProfileEndpoint =
          group.label === "Profile" ||
          group.label === "Contact Details" ||
          group.label === "Address";
        if (group.label === "Statutory / Compliance") {
          const hasServerStatutoryChanges = [
            "aadhar_number",
            "pan_number",
            "uan_number",
            "bank_name",
            "account_number",
            "ifsc_code",
          ].some(
            (key) =>
              (formValues[key] ?? "").trim() !==
              String(employeeRecord?.[key] ?? "").trim(),
          );
          if (hasServerStatutoryChanges) {
            throw new Error(
              "You do not have permission to update statutory fields.",
            );
          }
          setSectionNoticeKey(group.label);
          setSectionNoticeText("Bank branch saved.");
          return;
        }
        if (group.label === "Documents / Other") {
          const hasServerDocChanges =
            Boolean(selectedFiles.id_proof_file) ||
            ["id_proof_file", "skills", "qualifications"].some(
              (key) =>
                (formValues[key] ?? "").trim() !==
                String(employeeRecord?.[key] ?? "").trim(),
            );
          if (hasServerDocChanges) {
            throw new Error(
              "You do not have permission to update document fields.",
            );
          }
          setSectionNoticeKey(group.label);
          setSectionNoticeText("Education saved.");
          return;
        }
        if (!canSaveViaProfileEndpoint) {
          throw new Error(
            "You do not have permission to update this section.",
          );
        }
        const saved = await updateProfile({
          name:
            formValues.employee_name ||
            user?.display_name ||
            user?.employee_name ||
            user?.username ||
            "",
          email: employeeRecord
            ? user?.email || formValues.email || ""
            : formValues.email || user?.email || "",
          mobile: formValues.mobile_number || "",
          country: formValues.country || "",
          state: formValues.state || "",
          district: formValues.district || "",
          pincode: formValues.pincode || "",
        });
        setFormValues((current) => ({
          ...current,
          employee_name: saved.name || current.employee_name,
          email: employeeRecord ? current.email : saved.email,
          mobile_number: saved.mobile,
          country: saved.country || "India",
          state: saved.state || "Tamil Nadu",
          district: saved.district || "Coimbatore",
          pincode: saved.pincode,
          photo: saved.profile_image || current.photo,
        }));
        await refreshUser();
      }
      setSectionNoticeKey(group.label);
      setSectionNoticeText(`${group.label} saved.`);
    } catch (error) {
      if (error instanceof ApiValidationError) {
        const fields: Record<string, string> = {};
        for (const [fieldName, message] of Object.entries(error.fields)) {
          if (
            sectionFieldNames.has(fieldName) ||
            PERMANENT_ADDRESS_FIELDS.includes(
              fieldName as (typeof PERMANENT_ADDRESS_FIELDS)[number],
            )
          ) {
            fields[fieldName] = message;
          } else {
            setProfileError(
              `The server rejected “${fieldName}”. Please check the form value and try again.`,
            );
          }
        }
        setValidationErrors((current) => ({ ...current, ...fields }));
        if (Object.keys(fields).length) setProfileError(error.message);
      } else {
        setProfileError(
          error instanceof Error ? error.message : "Unable to save your profile.",
        );
      }
    } finally {
      saveLock.current = false;
      setSavingSection(null);
    }
  };

  const displayName = useMemo(() => {
    if (isAdmin) {
      return (
        [adminForm.firstName, adminForm.lastName].filter(Boolean).join(" ") ||
        user?.username ||
        "Your Name"
      );
    }
    return (
      formValues.employee_name ||
      user?.display_name ||
      user?.employee_name ||
      user?.username ||
      "Your Name"
    );
  }, [
    adminForm.firstName,
    adminForm.lastName,
    formValues.employee_name,
    isAdmin,
    user?.display_name,
    user?.employee_name,
    user?.username,
  ]);

  const initials = displayName
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const headerPhotoSrc =
    !isAdmin && selectedFiles.photo?.type.startsWith("image/")
      ? selectedFilePreviewUrls.photo
      : getProfilePhotoUrl(
          isAdmin ? user?.photo : formValues.photo || user?.photo,
        );

  const headerEmail = isAdmin
    ? adminForm.email
    : formValues.email || user?.email;
  const headerMobile = isAdmin ? adminForm.mobile : formValues.mobile_number;
  const headerState = isAdmin ? adminForm.state : formValues.state;
  const headerCountry = isAdmin ? adminForm.country : formValues.country;

  const changePhoto = async (file?: File) => {
    if (!file) return;
    setPhotoError("");
    if (!file.type.startsWith("image/")) {
      setPhotoError("Choose a JPG, PNG, GIF, or WEBP image.");
      return;
    }
    setPhotoSaving(true);
    try {
      const uploaded = await uploadProfilePhoto(file);
      setPhotoLoadFailed(false);
      setFormValues((current) => ({ ...current, photo: uploaded.photo }));
      updateFile("photo", null);
      await refreshUser();
    } catch (error) {
      setPhotoError(
        error instanceof Error
          ? error.message
          : "Unable to update profile photo.",
      );
    } finally {
      setPhotoSaving(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordSaving(true);
    setPasswordError("");
    setPasswordNotice("");
    try {
      await request<null>("/profile/change-password", {
        method: "POST",
        body: JSON.stringify(passwordForm),
      });
      setPasswordNotice("Password changed successfully.");
      setPasswordForm({
        current_password: "",
        new_password: "",
        confirm_password: "",
      });
      setShowPasswordDialog(false);
    } catch (error) {
      setPasswordError(
        error instanceof Error ? error.message : "Unable to change password.",
      );
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <>
      <PageMeta
        title="Profile | Yatzar Operations"
        description="Manage your Yatzar Operations profile"
      />
      <PageBreadcrumb pageTitle="Profile" />
      <div className="mx-auto w-full space-y-4">
        {profileError && (
          <p role="alert" className="text-xs text-red-600">
            {profileError}
          </p>
        )}

        <section className={cardClass}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="relative shrink-0">
              <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-gray-100 text-3xl font-semibold text-gray-500 dark:border-gray-700 dark:bg-white/5 dark:text-gray-300">
                {headerPhotoSrc && !photoLoadFailed ? (
                  <img
                    key={headerPhotoSrc}
                    src={headerPhotoSrc}
                    alt={`${displayName} profile`}
                    onError={() => setPhotoLoadFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials || "U"
                )}
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="hidden"
                onChange={(event) => void changePhoto(event.target.files?.[0])}
              />
              <button
                type="button"
                disabled={photoSaving}
                onClick={() => photoInputRef.current?.click()}
                className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-gray-200 bg-white px-2 py-1 text-[10px] font-medium text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                aria-label="Edit profile photo"
              >
                {photoSaving ? "Saving..." : "Edit ✎"}
              </button>
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
              <h1 className="text-base font-semibold text-gray-900 dark:text-white">
                {displayName}
              </h1>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {(!isAdmin && formValues.employee_code) ||
                  displayName ||
                  user?.username ||
                  "USR-1001"}{" "}
                <span className="mx-1">|</span> {headerEmail || "Not provided"}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {headerMobile || "+91"}
              </p>
            </div>
            <p className="self-end text-xs text-gray-600 sm:self-center dark:text-gray-400">
              {headerState}, {headerCountry}
            </p>
          </div>
          {photoError && (
            <p role="alert" className="mt-3 text-xs text-red-600">
              {photoError}
            </p>
          )}
        </section>

        {isAdmin ? (
          <>
            <section className={cardClass}>
              <div className="mb-4">
                <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                  Profile
                </h2>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Your Basic Account Information.
                </p>
              </div>
              <form onSubmit={saveAdminProfile}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label>
                    <span className={labelClass}>First Name</span>
                    <input
                      value={adminForm.firstName}
                      onChange={(event) =>
                        updateAdminField("firstName", event.target.value)
                      }
                      className={inputClass}
                      placeholder="Enter first name"
                      disabled={profileLoading || profileSaving}
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Last Name</span>
                    <input
                      value={adminForm.lastName}
                      onChange={(event) =>
                        updateAdminField("lastName", event.target.value)
                      }
                      className={inputClass}
                      placeholder="Enter last name"
                      disabled={profileLoading || profileSaving}
                    />
                  </label>
                  <label>
                    <span className={labelClass}>E-mail Address</span>
                    <input
                      type="email"
                      value={adminForm.email}
                      onChange={(event) =>
                        updateAdminField("email", event.target.value)
                      }
                      className={inputClass}
                      placeholder="name@example.com"
                      disabled={profileLoading || profileSaving}
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Mobile Number</span>
                    <div className="flex gap-2">
                      <select
                        aria-label="Country calling code"
                        className="h-10 w-16 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-700 outline-none dark:border-[#292929] dark:bg-[#111] dark:text-white/90"
                      >
                        <option>+91</option>
                      </select>
                      <input
                        type="tel"
                        value={adminForm.mobile}
                        onChange={(event) =>
                          updateAdminField("mobile", event.target.value)
                        }
                        className={inputClass}
                        placeholder="Enter mobile number"
                        disabled={profileLoading || profileSaving}
                      />
                    </div>
                  </label>
                </div>
                <div className="mt-4 flex items-center justify-end gap-3">
                  {profileNotice && (
                    <span className="text-xs text-green-600">
                      {profileNotice}
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={profileLoading || profileSaving || addressSaving}
                    className="rounded-lg bg-[#00a6f4] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                  >
                    {profileSaving ? "Saving..." : " Save"}
                  </button>
                </div>
              </form>
            </section>

            <section className={cardClass}>
              <div className="mb-4">
                <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                  Address
                </h2>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  This address appears on your invoices and account records.
                </p>
              </div>
              <form onSubmit={saveAdminAddress}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label>
                    <span className={labelClass}>Country</span>
                    <select
                      value={adminForm.country}
                      onChange={(event) =>
                        updateAdminField("country", event.target.value)
                      }
                      className={inputClass}
                      disabled={profileLoading || addressSaving}
                    >
                      <option>India</option>
                      <option>United States</option>
                      <option>United Kingdom</option>
                    </select>
                  </label>
                  <label>
                    <span className={labelClass}>State</span>
                    <select
                      value={adminForm.state}
                      onChange={(event) =>
                        updateAdminField("state", event.target.value)
                      }
                      className={inputClass}
                      disabled={profileLoading || addressSaving}
                    >
                      <option>Tamil Nadu</option>
                      <option>Karnataka</option>
                      <option>Kerala</option>
                    </select>
                  </label>
                  <label>
                    <span className={labelClass}>District</span>
                    <select
                      value={adminForm.district}
                      onChange={(event) =>
                        updateAdminField("district", event.target.value)
                      }
                      className={inputClass}
                      disabled={profileLoading || addressSaving}
                    >
                      <option>Coimbatore</option>
                      <option>Chennai</option>
                      <option>Madurai</option>
                    </select>
                  </label>
                  <label>
                    <span className={labelClass}>Pin code</span>
                    <input
                      value={adminForm.pincode}
                      onChange={(event) =>
                        updateAdminField("pincode", event.target.value)
                      }
                      className={inputClass}
                      placeholder="e.g. 641006"
                      disabled={profileLoading || addressSaving}
                    />
                  </label>
                </div>
                <div className="mt-4 flex justify-end gap-3">
                  {addressNotice && (
                    <span className="text-xs text-green-600">
                      {addressNotice}
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={profileLoading || profileSaving || addressSaving}
                    className="rounded-lg bg-[#00a6f4] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                  >
                    {addressSaving ? "Saving..." : " Save"}
                  </button>
                </div>
              </form>
            </section>
          </>
        ) : (
          profileFieldGroups.map((group) => {
            const Icon = group.icon;
            const isSectionSaving = savingSection === group.label;
            const showNotice =
              sectionNoticeKey === group.label && Boolean(sectionNoticeText);
            return (
              <section key={group.label} className={cardClass}>
                <div className="mb-4">
                  <div className="flex items-center gap-2">
                    <Icon className="size-4 text-gray-500 dark:text-gray-400" />
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                      {group.label}
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {SECTION_DESCRIPTIONS[group.label]}
                  </p>
                </div>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void persistEmployeeSection(group);
                  }}
                >
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {group.label === "Address" && (
                      <h4 className="text-sm font-semibold text-gray-800 md:col-span-2 dark:text-white/90">
                        Current address
                      </h4>
                    )}
                    {group.fields.map((field) => {
                      if (field.type === "education") {
                        return (
                          <div key={field.name} className="md:col-span-2">
                            <EducationField
                              entries={educationEntries}
                              onChange={(nextEntries) => {
                                setEducationEntries(nextEntries);
                                saveStoredEducation(user?.id, nextEntries);
                                setSectionNoticeText("");
                              }}
                            />
                          </div>
                        );
                      }
                      const isReadOnly = READ_ONLY_PROFILE_FIELDS.includes(
                        field.name,
                      );
                      return (
                        <div
                          key={field.name}
                          className={
                            field.type === "textarea" ||
                            field.type === "conditional-address"
                              ? "md:col-span-2"
                              : ""
                          }
                        >
                          <span
                            className={`mb-2 block text-sm font-medium ${validationErrors[field.name] ? "text-error-500" : "text-gray-700 dark:text-gray-300"}`}
                          >
                            {field.label}
                            {field.required && !isReadOnly && (
                              <span className="ms-1 text-error-500">*</span>
                            )}
                          </span>
                          <FieldControl
                            field={field}
                            value={formValues[field.name]}
                            selectedFile={selectedFiles[field.name]}
                            selectedFilePreviewUrl={
                              selectedFilePreviewUrls[field.name]
                            }
                            onFileChange={(file) =>
                              updateFile(field.name, file)
                            }
                            onValueChange={(value) =>
                              updateFormValue(field.name, value)
                            }
                            isDifferentAddress={isDifferentAddress}
                            onDifferentAddressChange={(value) => {
                              setIsDifferentAddress(value);
                              if (!value) {
                                PERMANENT_ADDRESS_FIELDS.forEach((fieldName) =>
                                  updateFormValue(fieldName, ""),
                                );
                              }
                            }}
                            addressValues={formValues}
                            onAddressValueChange={updateFormValue}
                            hasError={Boolean(validationErrors[field.name])}
                            readOnlyFields={READ_ONLY_PROFILE_FIELDS}
                            optionsOverride={
                              field.name === "country"
                                ? countries
                                : field.name === "state"
                                  ? formValues.country
                                    ? states
                                    : []
                                  : field.name === "district"
                                    ? formValues.country && formValues.state
                                      ? districts
                                      : []
                                    : undefined
                            }
                            optionsOverrides={{
                              permanent_country: countries,
                              permanent_state: formValues.permanent_country
                                ? permStates
                                : [],
                              permanent_district:
                                formValues.permanent_country &&
                                formValues.permanent_state
                                  ? permDistricts
                                  : [],
                            }}
                          />
                          {validationErrors[field.name] && (
                            <span className="mt-1.5 block text-xs text-error-500">
                              {validationErrors[field.name]}
                            </span>
                          )}
                          {field.description && (
                            <span className="mt-1.5 block text-xs text-gray-400">
                              {field.description}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-4 flex items-center justify-end gap-3">
                    {showNotice && (
                      <span className="text-xs text-green-600">
                        {sectionNoticeText}
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={profileLoading || savingSection !== null}
                      className="rounded-lg bg-[#00a6f4] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                    >
                      {isSectionSaving ? "Saving..." : "Save"}
                    </button>
                  </div>
                </form>
              </section>
            );
          })
        )}

        <section className={cardClass}>
          <div className="mb-3">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">
              Security
            </h2>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Manage how you sign in and keep your account secure.
            </p>
          </div>
          <div className="flex items-center justify-between border-b border-gray-100 py-3 dark:border-gray-800">
            <div>
              <p className="text-xs font-medium text-gray-800 dark:text-gray-200">
                Change Password
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Update your account password.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPasswordError("");
                setPasswordNotice("");
                setShowPasswordDialog(true);
              }}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300"
            >
              Change Password
            </button>
          </div>
          {passwordNotice && (
            <p role="status" className="pt-3 text-xs text-green-600">
              {passwordNotice}
            </p>
          )}
        </section>
      </div>

      {showPasswordDialog && (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-password-title"
            className="w-full max-w-lg rounded-xl border border-gray-200 bg-white p-5 shadow-xl dark:border-[#292929] dark:bg-[#000]"
          >
            <h2
              id="change-password-title"
              className="mb-4 text-base font-semibold text-gray-900 dark:text-white"
            >
              Change Password
            </h2>
            <form onSubmit={changePassword} className="space-y-3">
              <label className="block">
                <span className={labelClass}>Current password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={passwordForm.current_password}
                  onChange={(event) =>
                    setPasswordForm((current) => ({
                      ...current,
                      current_password: event.target.value,
                    }))
                  }
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>New password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={passwordForm.new_password}
                  onChange={(event) =>
                    setPasswordForm((current) => ({
                      ...current,
                      new_password: event.target.value,
                    }))
                  }
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Confirm new password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  maxLength={128}
                  value={passwordForm.confirm_password}
                  onChange={(event) =>
                    setPasswordForm((current) => ({
                      ...current,
                      confirm_password: event.target.value,
                    }))
                  }
                  className={inputClass}
                />
              </label>
              {passwordError && (
                <p role="alert" className="text-xs text-red-600">
                  {passwordError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={passwordSaving}
                  onClick={() => setShowPasswordDialog(false)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300"
                >
                  {passwordSaving ? "Saving..." : "Change Password"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
