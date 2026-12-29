"use client";

import PageMeta from "@/components/common/PageMeta";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, ApiValidationError, request } from "@/api/client";
import { getStorageFileUrl } from "@/api/storage";
import {
  changeEmployeeProfilePassword,
  createEmployeeExperience,
  deleteEmployeeExperience,
  getEmployeeProfile,
  getProfile,
  updateEmployeeExperience,
  updateEmployeeProfile,
  updateProfile,
  uploadEmployeeProfileFile,
  uploadEmployeeProfilePhoto,
  uploadProfilePhoto,
  type EmployeeExperience,
  type EmployeeExperiencePayload,
  type EmployeeProfile,
} from "@/api/profile";
import { listCountries, listDistricts, listStates } from "@/api/locations";
import { createOrGetOption, listOptions } from "@/api/options";
import { employeeDocumentFilePath } from "@/hooks/useEmployeeDocumentPreview";
import { FieldControl } from "@/components/teams/EmployeeFormControls";
import {
  employeeFieldGroups,
  employeeDocumentTypes,
  showEmployeeField,
  type FieldGroup,
  type TeamFormValues,
} from "@/components/teams/employeeFormConfig";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useAutoDismissMessage } from "@/hooks/useAutoDismissMessage";
import { Building2, Pencil, Plus, Trash2, X } from "lucide-react";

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
  "offer_letter_file",
  "remarks",
]);
const PROFILE_FILE_FIELDS = new Set(["photo", ...Object.keys(employeeDocumentTypes)]);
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
  "Contact Details":
    "Your phone numbers, personal email, and emergency contact.",
  Address: "Your current and permanent residential address details.",
  "Statutory / Compliance": "Your statutory identifiers and banking details.",
  "Documents / Other":
    "Your uploaded documents, experience, and qualifications.",
};

const profileFieldGroups: FieldGroup[] = employeeFieldGroups
  .filter(
    (group) =>
      group.label !== "Login & Access" && group.label !== "Employment Details",
  )
  .map((group) => {
    if (group.label === "Documents / Other") {
      const fields = group.fields.filter(
        (field) => !HIDDEN_DOCUMENT_FIELDS.has(field.name),
      );
      const skillsIndex = fields.findIndex((field) => field.name === "skills");
      const qualificationsIndex = fields.findIndex(
        (field) => field.name === "qualifications",
      );
      if (skillsIndex !== -1 && qualificationsIndex !== -1) {
        [fields[skillsIndex], fields[qualificationsIndex]] = [
          fields[qualificationsIndex],
          fields[skillsIndex],
        ];
      }
      return {
        ...group,
        fields,
      };
    }
    if (group.label === "Identity & Registration") {
      return {
        ...group,
        label: "Profile",
        fields: group.fields.filter(
          (field) => !HIDDEN_IDENTITY_FIELDS.has(field.name),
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

function splitName(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}

function getProfilePhotoUrl(photo: string | null | undefined) {
  return getStorageFileUrl(photo);
}

function employeeRecordToProfileValues(
  employee: EmployeeProfile,
): TeamFormValues {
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

function emptyExperienceDraft(): EmployeeExperiencePayload {
  const now = new Date();
  return {
    job_title: "",
    organization: "",
    location: "",
    location_type: "",
    employment_type: "",
    source: "",
    is_current: true,
    start_month: now.getMonth() + 1,
    start_year: now.getFullYear(),
    end_month: null,
    end_year: null,
    highlights: "",
    skills: "",
    end_current_experience_id: null,
  };
}

function sortExperiences(experiences: EmployeeExperience[]) {
  return [...experiences].sort(
    (left, right) =>
      right.start_year - left.start_year ||
      right.start_month - left.start_month,
  );
}

function formatExperienceDate(month: number, year: number) {
  return new Date(year, month - 1).toLocaleString(undefined, {
    month: "short",
    year: "numeric",
  });
}

export default function Profile() {
  const { user, refreshUser } = useAuth();
  const isAdmin = user?.role === "Super Admin" || user?.role === "Admin";
  const photoInputRef = useRef<HTMLInputElement>(null);
  const saveLock = useRef(false);

  const name =
    user?.display_name || user?.employee_name || user?.username || "";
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
  const [employeeRecord, setEmployeeRecord] = useState<EmployeeProfile | null>(
    null,
  );
  const [experiences, setExperiences] = useState<EmployeeExperience[]>([]);
  const [experienceDraft, setExperienceDraft] =
    useState<EmployeeExperiencePayload>(emptyExperienceDraft);
  const [editingExperience, setEditingExperience] =
    useState<EmployeeExperience | null>(null);
  const [showExperienceDialog, setShowExperienceDialog] = useState(false);
  const [experienceEditMode, setExperienceEditMode] = useState(false);
  const [experienceSaving, setExperienceSaving] = useState(false);
  const [experienceError, setExperienceError] = useState("");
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
  const [skillOptions, setSkillOptions] = useState<string[]>([]);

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
    void listOptions("skill")
      .then((options) => setSkillOptions(options.map((item) => item.value)))
      .catch(() => setSkillOptions([]));
  }, [isAdmin]);

  const handleCreateSkill = async (rawValue: string) => {
    const result = await createOrGetOption("skill", rawValue);
    if (result.options) {
      setSkillOptions(result.options.map((item) => item.value));
    } else {
      setSkillOptions((current) =>
        current.some(
          (item) => item.toLowerCase() === result.value.toLowerCase(),
        )
          ? current
          : [...current, result.value].sort((a, b) => a.localeCompare(b)),
      );
    }
    return result.value;
  };

  useEffect(() => {
    if (isAdmin) return;
    let active = true;
    const country = formValues.country;
    if (!country)
      return () => {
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
    if (!country || !state)
      return () => {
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
    if (!country)
      return () => {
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
    if (!country || !state)
      return () => {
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
        const [profile, matchedEmployee] = await Promise.all([
          isAdmin ? getProfile() : Promise.resolve(null),
          user?.role === "Super Admin" ? Promise.resolve(null) : getEmployeeProfile().catch((error) => {
            if (isAdmin && error instanceof ApiRequestError && error.status === 403) return null;
            throw error;
          }),
        ]);
        if (!active) return;

        if (profile) {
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
        }

        setEmployeeRecord(matchedEmployee);
        setExperiences(matchedEmployee?.experiences ?? []);

        if (matchedEmployee) {
          const employeeValues = employeeRecordToProfileValues(matchedEmployee);
          setFormValues({
            ...employeeValues,
            bank_branch:
              matchedEmployee.bank_branch ?? loadStoredBankBranch(user?.id),
            employee_code: matchedEmployee.employee_code || "",
            employee_name:
              matchedEmployee.employee_name || profile?.name || name,
            email: employeeValues.email || profile?.email || "",
            mobile_number:
              employeeValues.mobile_number || profile?.mobile || "",
            country: employeeValues.country || profile?.country || "India",
            state: employeeValues.state || profile?.state || "Tamil Nadu",
            district:
              employeeValues.district || profile?.district || "Coimbatore",
            pincode: employeeValues.pincode || profile?.pincode || "",
            photo:
              profile?.profile_image ||
              user?.photo ||
              employeeValues.photo ||
              "",
          });
          setIsDifferentAddress(
            Boolean(matchedEmployee.permanent_address_line1),
          );
        } else {
          setFormValues((current) => ({
            ...current,
            employee_code: "",
            employee_name: profile?.name || name,
            email: profile?.email || "",
            mobile_number: profile?.mobile || "",
            country: profile?.country || "India",
            state: profile?.state || "Tamil Nadu",
            district: profile?.district || "Coimbatore",
            pincode: profile?.pincode || "",
            photo: profile?.profile_image || user?.photo || "",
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
  }, [isAdmin, name, user?.email, user?.id, user?.photo, user?.role, user?.username]);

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
    if (file) {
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

  const openExperienceDialog = (experience?: EmployeeExperience) => {
    setEditingExperience(experience ?? null);
    setExperienceDraft(
      experience
        ? {
            job_title: experience.job_title,
            organization: experience.organization,
            location: experience.location ?? "",
            location_type: experience.location_type ?? "",
            employment_type: experience.employment_type ?? "",
            source: experience.source ?? "",
            is_current: experience.is_current,
            start_month: experience.start_month,
            start_year: experience.start_year,
            end_month: experience.end_month,
            end_year: experience.end_year,
            highlights: experience.highlights ?? "",
            skills: experience.skills ?? "",
            end_current_experience_id: null,
          }
        : emptyExperienceDraft(),
    );
    setExperienceError("");
    setShowExperienceDialog(true);
  };

  const saveExperience = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setExperienceSaving(true);
    setExperienceError("");
    try {
      const payload: EmployeeExperiencePayload = {
        ...experienceDraft,
        job_title: experienceDraft.job_title.trim(),
        organization: experienceDraft.organization.trim(),
        location: experienceDraft.location?.trim() || null,
        location_type: experienceDraft.location_type?.trim() || null,
        employment_type: experienceDraft.employment_type?.trim() || null,
        source: experienceDraft.source?.trim() || null,
        end_month: experienceDraft.is_current
          ? null
          : experienceDraft.end_month,
        end_year: experienceDraft.is_current ? null : experienceDraft.end_year,
        highlights: experienceDraft.highlights?.trim() || null,
        skills: experienceDraft.skills?.trim() || null,
        end_current_experience_id: editingExperience
          ? null
          : (experienceDraft.end_current_experience_id ?? null),
      };
      const saved = editingExperience
        ? await updateEmployeeExperience(editingExperience.id, payload)
        : await createEmployeeExperience(payload);
      setExperiences((current) =>
        sortExperiences([
          ...current
            .filter((item) => item.id !== saved.id)
            .map((item) =>
              item.id === payload.end_current_experience_id
                ? {
                    ...item,
                    is_current: false,
                    end_month: new Date().getMonth() + 1,
                    end_year: new Date().getFullYear(),
                  }
                : item,
            ),
          saved,
        ]),
      );
      setShowExperienceDialog(false);
      setEditingExperience(null);
    } catch (error) {
      setExperienceError(
        error instanceof Error ? error.message : "Unable to save experience.",
      );
    } finally {
      setExperienceSaving(false);
    }
  };

  const removeExperience = async (experience: EmployeeExperience) => {
    if (
      !window.confirm(
        `Remove ${experience.job_title} at ${experience.organization}?`,
      )
    ) {
      return;
    }
    setExperienceError("");
    try {
      await deleteEmployeeExperience(experience.id);
      setExperiences((current) =>
        current.filter((item) => item.id !== experience.id),
      );
    } catch (error) {
      setExperienceError(
        error instanceof Error ? error.message : "Unable to remove experience.",
      );
    }
  };

  const persistEmployeeSection = async (group: FieldGroup) => {
    if (saveLock.current || profileLoading) return;

    const visibleFields = group.fields.filter((field) =>
      showEmployeeField(field.name, formValues.has_experience === "true"),
    );
    const sectionFieldNames = new Set(
      visibleFields
        .map((field) => field.name)
        .filter(
          (fieldName) =>
            !READ_ONLY_PROFILE_FIELDS.includes(fieldName) &&
            fieldName !== "permanent_address",
        ),
    );

    if (group.label === "Statutory / Compliance" || group.label === "Documents / Other") {
      const errors: Record<string, string> = {};
      for (const field of visibleFields) {
        const file = selectedFiles[field.name];
        if (field.required && !formValues[field.name]?.trim() && !file) {
          errors[field.name] = "This field is required.";
        } else if (file && (!file.size || file.size > 20 * 1024 * 1024)) {
          errors[field.name] = "Choose a non-empty file up to 20 MB.";
        }
      }
      if (group.label === "Statutory / Compliance" && !errors.confirm_account_number &&
          formValues.account_number?.trim() !== formValues.confirm_account_number?.trim()) {
        errors.confirm_account_number = "Account numbers must match.";
      }
      if (Object.keys(errors).length) {
        setValidationErrors((current) => ({ ...current, ...errors }));
        return;
      }
    }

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
        for (const fieldName of PERMANENT_ADDRESS_FIELDS)
          delete next[fieldName];
      }
      return next;
    });

    try {
      if (!employeeRecord) {
        throw new Error("An active employee profile is required.");
      }

      const payload: Record<string, unknown> = {};
      for (const fieldName of sectionFieldNames) {
        if (
          PROFILE_FILE_FIELDS.has(fieldName) ||
          selectedFiles[fieldName]
        ) {
          continue;
        }
        if (fieldName === "has_experience") {
          payload.has_experience = formValues.has_experience === "true";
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
        await updateEmployeeProfile(payload);
      }

      if (sectionFieldNames.has("photo") && selectedFiles.photo) {
        await uploadEmployeeProfilePhoto(selectedFiles.photo);
        setPhotoLoadFailed(false);
      }

      for (const fieldName of sectionFieldNames) {
        const fileType = employeeDocumentTypes[fieldName];
        const file = selectedFiles[fieldName];
        if (!fileType || !file) continue;
        const { path } = await uploadEmployeeProfileFile(fileType, file);
        setFormValues((current) => ({ ...current, [fieldName]: path }));
        clearSectionFiles(new Set([fieldName]));
      }

      const refreshed = await getEmployeeProfile();
      setEmployeeRecord(refreshed);
      if (sectionFieldNames.has("bank_branch")) {
        try {
          window.localStorage.removeItem(getBankBranchStorageKey(user?.id));
        } catch {
          // The updated branch is already saved to the employee record.
        }
      }
      setFormValues({
        ...employeeRecordToProfileValues(refreshed),
        bank_branch: refreshed.bank_branch ?? loadStoredBankBranch(user?.id),
      });
      setIsDifferentAddress(Boolean(refreshed.permanent_address_line1));
      clearSectionFiles(sectionFieldNames);
      await refreshUser();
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
          error instanceof Error
            ? error.message
            : "Unable to save your profile.",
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
      const uploaded = isAdmin
        ? await uploadProfilePhoto(file)
        : await uploadEmployeeProfilePhoto(file);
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
      if (isAdmin) {
        await request<null>("/profile/change-password", {
          method: "POST",
          body: JSON.stringify(passwordForm),
        });
      } else {
        await changeEmployeeProfilePassword(passwordForm);
      }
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
        ) : null}
        {(!isAdmin || employeeRecord) &&
          profileFieldGroups.filter((group) => !isAdmin ||
            group.label === "Statutory / Compliance" || group.label === "Documents / Other"
          ).map((group) => {
            const Icon = group.icon;
            const isSectionSaving = savingSection === group.label;
            const showNotice =
              sectionNoticeKey === group.label && Boolean(sectionNoticeText);
            return (
              <Fragment key={group.label}>
                <section className={cardClass}>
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
                      {group.fields
                        .filter((field) => showEmployeeField(field.name, formValues.has_experience === "true"))
                        .map((field) => {
                        const isReadOnly = READ_ONLY_PROFILE_FIELDS.includes(
                          field.name,
                        );
                        return (
                          <Fragment key={field.name}>
                            <div
                              className={
                                field.type === "textarea" ||
                                field.type === "conditional-address" ||
                                field.name === "has_experience"
                                  ? "md:col-span-2"
                                  : ""
                              }
                            >
                              <span
                                className={`mb-2 block text-sm font-medium ${validationErrors[field.name] ? "text-error-500" : "text-gray-700 dark:text-gray-300"}`}
                              >
                                {field.name !== "has_experience" && field.label}
                                {field.required && !isReadOnly && (
                                  <span className="ms-1 text-error-500">*</span>
                                )}
                              </span>
                              <FieldControl
                                field={field}
                                value={formValues[field.name]}
                                verified={field.name === "account_number" && Boolean(
                                  formValues.account_number?.trim() &&
                                  formValues.account_number.trim() === formValues.confirm_account_number?.trim()
                                )}
                                maskValue={field.name === "account_number" || field.name === "confirm_account_number"}
                                savedDocumentPath={
                                  employeeRecord && employeeDocumentTypes[field.name]
                                    ? employeeDocumentFilePath(employeeRecord.id, employeeDocumentTypes[field.name])
                                    : undefined
                                }
                                currentFilePreviewUrl={
                                  employeeRecord && employeeDocumentTypes[field.name] && formValues[field.name]
                                    ? `/profile/documents/${employeeRecord.id}/${employeeDocumentTypes[field.name]}?ext=${encodeURIComponent(formValues[field.name].split(".").pop() ?? "")}`
                                    : undefined
                                }
                                selectedFile={selectedFiles[field.name]}
                                selectedFilePreviewUrl={
                                  selectedFilePreviewUrls[field.name]
                                }
                                onFileChange={(file) =>
                                  updateFile(field.name, file)
                                }
                                onValueChange={(value) =>
                                  !employeeDocumentTypes[field.name] && updateFormValue(field.name, value)
                                }
                                isDifferentAddress={isDifferentAddress}
                                onDifferentAddressChange={(value) => {
                                  setIsDifferentAddress(value);
                                  if (!value) {
                                    PERMANENT_ADDRESS_FIELDS.forEach(
                                      (fieldName) =>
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
                                        : field.name === "skills"
                                          ? skillOptions
                                          : undefined
                                }
                                onCreateOption={
                                  field.name === "skills"
                                    ? handleCreateSkill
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
                            {group.label === "Documents / Other" &&
                              field.name === "skills" && (
                                <div className="flex h-full flex-col">
                                  <header className="relative mb-2 h-5">
                                    <h3 className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                                      Work history
                                    </h3>
                                    <div className="absolute right-0 top-1/2 flex -translate-y-1/2 items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => openExperienceDialog()}
                                        disabled={
                                          profileLoading || !employeeRecord
                                        }
                                        aria-label="Add experience"
                                        title="Add experience"
                                        className="inline-flex size-8 items-center justify-center rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-brand-600 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                                      >
                                        <Plus size={18} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExperienceEditMode(
                                            (editing) => !editing,
                                          )
                                        }
                                        disabled={
                                          profileLoading ||
                                          experiences.length === 0
                                        }
                                        aria-label={
                                          experienceEditMode
                                            ? "Finish editing experiences"
                                            : "Edit experiences"
                                        }
                                        title={
                                          experienceEditMode
                                            ? "Finish editing"
                                            : "Edit experiences"
                                        }
                                        className="inline-flex size-8 items-center justify-center rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-brand-600 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                                      >
                                        {experienceEditMode ? (
                                          <X size={17} />
                                        ) : (
                                          <Pencil size={16} />
                                        )}
                                      </button>
                                    </div>
                                  </header>
                                  <div className="min-h-0 flex-1 rounded-lg border border-gray-200 p-4 dark:border-gray-700 md:mb-6">
                                    {experienceError &&
                                      !showExperienceDialog && (
                                        <p
                                          role="alert"
                                          className="mb-3 text-sm text-error-600"
                                        >
                                          {experienceError}
                                        </p>
                                      )}
                                    {experiences.length === 0 ? (
                                      <p className="rounded-lg border border-dashed border-gray-300 px-3 py-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
                                        Add your work experience to build your
                                        profile.
                                      </p>
                                    ) : (
                                      <div className="space-y-4">
                                        {sortExperiences(experiences).map(
                                          (experience) => (
                                            <article
                                              key={experience.id}
                                              className="flex gap-3 border-b border-gray-100 pb-4 last:border-b-0 last:pb-0 dark:border-gray-800"
                                            >
                                              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-600 dark:bg-white/5 dark:text-gray-300">
                                                <Building2 size={19} />
                                              </span>
                                              <div className="min-w-0 flex-1">
                                                <div className="flex items-start justify-between gap-2">
                                                  <div>
                                                    <h4 className="font-semibold text-gray-900 dark:text-white">
                                                      {experience.job_title}
                                                    </h4>
                                                    <p className="text-sm text-gray-700 dark:text-gray-300">
                                                      {experience.organization}
                                                    </p>
                                                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                                      {formatExperienceDate(
                                                        experience.start_month,
                                                        experience.start_year,
                                                      )}{" "}
                                                      –{" "}
                                                      {experience.is_current
                                                        ? "Present"
                                                        : experience.end_month &&
                                                            experience.end_year
                                                          ? formatExperienceDate(
                                                              experience.end_month,
                                                              experience.end_year,
                                                            )
                                                          : ""}
                                                    </p>
                                                    {experience.location && (
                                                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                                        {experience.location}
                                                        {experience.location_type
                                                          ? ` · ${experience.location_type}`
                                                          : ""}
                                                      </p>
                                                    )}
                                                  </div>
                                                  {experience.is_current && (
                                                    <span className="rounded-md bg-cyan-50 px-2 py-1 text-xs font-medium text-cyan-800 dark:bg-cyan-500/10 dark:text-cyan-300">
                                                      Present
                                                    </span>
                                                  )}
                                                </div>
                                                {experience.employment_type && (
                                                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                                    {experience.employment_type}
                                                  </p>
                                                )}
                                                {experienceEditMode && (
                                                  <div className="mt-3 flex gap-2">
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        openExperienceDialog(
                                                          experience,
                                                        )
                                                      }
                                                      aria-label={`Edit ${experience.job_title}`}
                                                      className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                                                    >
                                                      <Pencil size={13} />
                                                      Edit
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        void removeExperience(
                                                          experience,
                                                        )
                                                      }
                                                      aria-label={`Remove ${experience.job_title}`}
                                                      className="inline-flex items-center gap-1 rounded-md border border-error-200 px-2.5 py-1.5 text-xs text-error-600 hover:bg-error-50 dark:border-error-500/30 dark:text-error-400 dark:hover:bg-error-500/10"
                                                    >
                                                      <Trash2 size={13} />
                                                      Remove
                                                    </button>
                                                  </div>
                                                )}
                                              </div>
                                            </article>
                                          ),
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                          </Fragment>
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
              </Fragment>
            );
          })}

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

      {showExperienceDialog && (
        <div
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !experienceSaving) {
              setShowExperienceDialog(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="employee-experience-title"
            className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-[#292929] dark:bg-[#000]"
          >
            <header className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800">
              <h2
                id="employee-experience-title"
                className="text-lg font-semibold text-gray-900 dark:text-white"
              >
                {editingExperience
                  ? "Edit experience"
                  : "Add a role to your profile"}
              </h2>
              <button
                type="button"
                disabled={experienceSaving}
                onClick={() => setShowExperienceDialog(false)}
                aria-label="Close experience form"
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-white/5"
              >
                <X size={20} />
              </button>
            </header>
            <form
              onSubmit={saveExperience}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="grid gap-4 overflow-y-auto p-5 sm:grid-cols-2">
                <label className="block">
                  <span className={labelClass}>Job title*</span>
                  <input
                    required
                    maxLength={150}
                    value={experienceDraft.job_title}
                    onChange={(event) =>
                      setExperienceDraft((current) => ({
                        ...current,
                        job_title: event.target.value,
                      }))
                    }
                    className={inputClass}
                    placeholder="Example: Senior Product Manager"
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>Organization*</span>
                  <input
                    required
                    maxLength={150}
                    value={experienceDraft.organization}
                    onChange={(event) =>
                      setExperienceDraft((current) => ({
                        ...current,
                        organization: event.target.value,
                      }))
                    }
                    className={inputClass}
                    placeholder="Example: Yatzar Creations"
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>Location</span>
                  <input
                    maxLength={150}
                    value={experienceDraft.location ?? ""}
                    onChange={(event) =>
                      setExperienceDraft((current) => ({
                        ...current,
                        location: event.target.value,
                      }))
                    }
                    className={inputClass}
                    placeholder="City or region"
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>Location type</span>
                  <select
                    value={experienceDraft.location_type ?? ""}
                    onChange={(event) =>
                      setExperienceDraft((current) => ({
                        ...current,
                        location_type: event.target.value,
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="">Please select</option>
                    <option value="On-site">On-site</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Remote">Remote</option>
                  </select>
                </label>
                <label className="block">
                  <span className={labelClass}>Employment type</span>
                  <select
                    value={experienceDraft.employment_type ?? ""}
                    onChange={(event) =>
                      setExperienceDraft((current) => ({
                        ...current,
                        employment_type: event.target.value,
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="">Please select</option>
                    <option value="Full-time">Full-time</option>
                    <option value="Part-time">Part-time</option>
                    <option value="Self-employed">Self-employed</option>
                    <option value="Freelance">Freelance</option>
                    <option value="Contract">Contract</option>
                    <option value="Internship">Internship</option>
                    <option value="Apprenticeship">Apprenticeship</option>
                    <option value="Seasonal">Seasonal</option>
                  </select>
                </label>
                <label className="flex items-center gap-3 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={experienceDraft.is_current}
                    onChange={(event) =>
                      setExperienceDraft((current) => ({
                        ...current,
                        is_current: event.target.checked,
                        ...(event.target.checked
                          ? { end_month: null, end_year: null }
                          : {}),
                      }))
                    }
                    className="size-4 accent-emerald-700"
                  />
                  <span className="text-sm text-gray-700 dark:text-gray-300">
                    I currently work here
                  </span>
                </label>
                {!editingExperience &&
                  experienceDraft.is_current &&
                  experiences
                    .filter((experience) => experience.is_current)
                    .map((experience) => (
                      <label
                        key={experience.id}
                        className="flex items-center gap-3 sm:col-span-2"
                      >
                        <input
                          type="checkbox"
                          checked={
                            experienceDraft.end_current_experience_id ===
                            experience.id
                          }
                          onChange={(event) =>
                            setExperienceDraft((current) => ({
                              ...current,
                              end_current_experience_id: event.target.checked
                                ? experience.id
                                : null,
                            }))
                          }
                          className="size-4 accent-emerald-700"
                        />
                        <span className="text-sm text-gray-700 dark:text-gray-300">
                          End current position as of now —{" "}
                          {experience.job_title}
                        </span>
                      </label>
                    ))}
                <label className="block">
                  <span className={labelClass}>Start month*</span>
                  <select
                    required
                    value={experienceDraft.start_month}
                    onChange={(event) =>
                      setExperienceDraft((current) => ({
                        ...current,
                        start_month: Number(event.target.value),
                      }))
                    }
                    className={inputClass}
                  >
                    {Array.from({ length: 12 }, (_, index) => (
                      <option key={index + 1} value={index + 1}>
                        {new Date(2000, index).toLocaleString(undefined, {
                          month: "long",
                        })}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={labelClass}>Start year*</span>
                  <select
                    required
                    value={experienceDraft.start_year}
                    onChange={(event) =>
                      setExperienceDraft((current) => ({
                        ...current,
                        start_year: Number(event.target.value),
                      }))
                    }
                    className={inputClass}
                  >
                    {Array.from({ length: 101 }, (_, index) => {
                      const year = new Date().getFullYear() - index;
                      return (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      );
                    })}
                  </select>
                </label>
                {!experienceDraft.is_current && (
                  <>
                    <label className="block">
                      <span className={labelClass}>End month*</span>
                      <select
                        required
                        value={experienceDraft.end_month ?? ""}
                        onChange={(event) =>
                          setExperienceDraft((current) => ({
                            ...current,
                            end_month: Number(event.target.value),
                          }))
                        }
                        className={inputClass}
                      >
                        <option value="">Select month</option>
                        {Array.from({ length: 12 }, (_, index) => (
                          <option key={index + 1} value={index + 1}>
                            {new Date(2000, index).toLocaleString(undefined, {
                              month: "long",
                            })}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className={labelClass}>End year*</span>
                      <select
                        required
                        value={experienceDraft.end_year ?? ""}
                        onChange={(event) =>
                          setExperienceDraft((current) => ({
                            ...current,
                            end_year: Number(event.target.value),
                          }))
                        }
                        className={inputClass}
                      >
                        <option value="">Select year</option>
                        {Array.from({ length: 101 }, (_, index) => {
                          const year = new Date().getFullYear() - index;
                          return (
                            <option key={year} value={year}>
                              {year}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  </>
                )}
                {experienceError && (
                  <p
                    role="alert"
                    className="text-sm text-error-600 sm:col-span-2"
                  >
                    {experienceError}
                  </p>
                )}
              </div>
              <footer className="flex justify-end gap-2 border-t border-gray-200 px-5 py-3 dark:border-gray-800">
                <button
                  type="button"
                  disabled={experienceSaving}
                  onClick={() => setShowExperienceDialog(false)}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={experienceSaving}
                  className="rounded-lg bg-brand-500 px-5 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"
                >
                  {experienceSaving ? "Saving..." : "Save"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}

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
