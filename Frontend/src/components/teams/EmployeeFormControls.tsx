import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Eye, EyeOff, Image as ImageIcon, Plus, Trash2, X } from "lucide-react";

import { useClickOutside } from "@/hooks/useClickOutside";
import { EmployeeDocumentInlinePreview } from "@/components/teams/EmployeeDocumentInlinePreview";
import { EmployeeDateInput } from "@/components/teams/EmployeeDateInput";
import { ChevronDownIcon, UploadIcon } from "@/icons";
import {
  getEmployeeFileUrl,
  teamInputClass,
  type Field,
  type TeamFormValues,
  type WorkspaceOption,
} from "@/components/teams/employeeFormConfig";

export function ImageUploadPreview({
  src,
  fileName,
  alt,
  onError,
}: {
  src: string;
  fileName: string;
  alt: string;
  onError: () => void;
}) {
  return (
    <div className="w-full max-w-lg">
      <div className="flex h-64 items-center justify-center">
        <img src={src} alt={alt} onError={onError} className="max-h-full max-w-full object-contain" />
      </div>
      <div className="mt-3 flex items-center gap-3">
        <ImageIcon className="size-5 shrink-0 text-brand-500 dark:text-brand-300" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-gray-800 dark:text-white/90" title={fileName}>
            {fileName}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Image preview</p>
        </div>
      </div>
    </div>
  );
}

export function SearchableSelect({
  label,
  options,
  value,
  onChange,
  hasError,
  searchable = true,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  hasError: boolean;
  searchable?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = () => {
    setIsOpen(false);
    setQuery("");
  };
  useClickOutside(wrapperRef, closeMenu, isOpen, menuRef);
  const safeOptions = options.filter(
    (option): option is string =>
      typeof option === "string" && option.trim().length > 0,
  );
  const filteredOptions = searchable
    ? safeOptions.filter((option) =>
        option.toLowerCase().includes(query.toLowerCase()),
      )
    : safeOptions;
  useEffect(() => {
    if (!isOpen) return;
    const updatePlacement = () => {
      if (!wrapperRef.current) return;
      const rect = wrapperRef.current.getBoundingClientRect();
      const viewportPadding = 8;
      const gap = 4;
      const spaceBelow = window.innerHeight - rect.bottom - viewportPadding;
      const spaceAbove = rect.top - viewportPadding;
      const opensAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
      const availableHeight = Math.max(
        120,
        Math.min(320, opensAbove ? spaceAbove - gap : spaceBelow - gap),
      );
      setMenuStyle({
        left: rect.left,
        width: rect.width,
        maxHeight: availableHeight,
        ...(opensAbove
          ? { bottom: window.innerHeight - rect.top + gap }
          : { top: rect.bottom + gap }),
      });
    };
    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [isOpen]);
  return (
    <div
      ref={wrapperRef}
      className={`relative min-w-0 ${isOpen ? "z-30" : ""}`}
    >
      <button
        type="button"
        onClick={() => isOpen ? closeMenu() : setIsOpen(true)}
        aria-expanded={isOpen}
        className={`${teamInputClass} ${hasError ? "border-error-500" : ""} flex items-center justify-between text-start`}
      >
        <span
          className={
            value ? "text-gray-800 dark:text-white/90" : "text-gray-400"
          }
        >
          {value || `Select ${label.toLowerCase()}`}
        </span>
        <ChevronDownIcon className="size-4 text-gray-400" />
      </button>
      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            style={menuStyle}
            className="fixed z-9999 flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white p-2 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
          >
            {searchable && (
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className={`${teamInputClass} h-9 shrink-0`}
                placeholder={`Search ${label.toLowerCase()}`}
              />
            )}
            <div className="mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {filteredOptions.length ? (
                filteredOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      onChange(option);
                      setQuery("");
                      setIsOpen(false);
                    }}
                    className="w-full rounded-md px-3 py-2 text-start text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
                  >
                    {option}
                  </button>
                ))
              ) : (
                <p className="px-3 py-2 text-sm text-gray-400">
                  No results found
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export function SkillMultiSelect({
  label,
  options,
  value,
  onChange,
  onCreateOption,
  onDeleteOption,
  hasError,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  onCreateOption?: (newValue: string) => Promise<string | void> | string | void;
  onDeleteOption?: (optionValue: string) => Promise<void> | void;
  hasError: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [deletingOption, setDeletingOption] = useState<string | null>(null);
  const [createError, setCreateError] = useState("");
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const safeOptions = useMemo(() => {
    const seen = new Set<string>();
    const merged: string[] = [];
    for (const option of options) {
      if (typeof option !== "string") continue;
      const trimmed = option.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(trimmed);
      }
    }
    return merged.sort((a, b) => a.localeCompare(b));
  }, [options]);

  const selectedSkills = useMemo(() => {
    const seen = new Set<string>();
    const items: string[] = [];
    for (const part of value.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        items.push(trimmed);
      }
    }
    return items;
  }, [value]);

  const selectedKeys = useMemo(
    () => new Set(selectedSkills.map((item) => item.toLowerCase())),
    [selectedSkills],
  );

  const trimmedQuery = query.trim();
  const filteredOptions = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    return q
      ? safeOptions.filter((option) => option.toLowerCase().includes(q))
      : safeOptions;
  }, [safeOptions, trimmedQuery]);

  const exactOptionMatch = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return undefined;
    return safeOptions.find((option) => option.toLowerCase() === q);
  }, [safeOptions, trimmedQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const updatePlacement = () => {
      if (!wrapperRef.current) return;
      const rect = wrapperRef.current.getBoundingClientRect();
      const viewportPadding = 8;
      const gap = 4;
      const spaceBelow = window.innerHeight - rect.bottom - viewportPadding;
      const spaceAbove = rect.top - viewportPadding;
      const opensAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
      const availableHeight = Math.max(
        120,
        Math.min(320, opensAbove ? spaceAbove - gap : spaceBelow - gap),
      );
      setMenuStyle({
        left: rect.left,
        width: rect.width,
        maxHeight: availableHeight,
        ...(opensAbove
          ? { bottom: window.innerHeight - rect.top + gap }
          : { top: rect.bottom + gap }),
      });
    };
    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [isOpen, selectedSkills.length]);

  useClickOutside(wrapperRef, () => setIsOpen(false), isOpen, menuRef);

  const commitSelection = (nextItems: string[]) => {
    onChange(nextItems.join(", "));
  };

  const toggleOption = (option: string) => {
    const key = option.toLowerCase();
    if (selectedKeys.has(key)) {
      commitSelection(
        selectedSkills.filter((item) => item.toLowerCase() !== key),
      );
    } else {
      commitSelection([...selectedSkills, option]);
    }
    setQuery("");
    setCreateError("");
    inputRef.current?.focus();
  };

  const handleAddNew = async (rawCandidate?: string) => {
    const target = (rawCandidate ?? trimmedQuery).trim();
    if (!target || isCreating) return;
    const match = safeOptions.find(
      (option) => option.toLowerCase() === target.toLowerCase(),
    );
    if (match) {
      if (!selectedKeys.has(match.toLowerCase())) {
        commitSelection([...selectedSkills, match]);
      }
      setQuery("");
      setCreateError("");
      return;
    }
    setIsCreating(true);
    setCreateError("");
    try {
      const created = onCreateOption
        ? await onCreateOption(target)
        : target;
      const finalValue = (created || target).trim();
      if (finalValue && !selectedKeys.has(finalValue.toLowerCase())) {
        commitSelection([...selectedSkills, finalValue]);
      }
      setQuery("");
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : "Unable to add skill.",
      );
    } finally {
      setIsCreating(false);
      inputRef.current?.focus();
    }
  };

  const handleDeleteOptionClick = async (
    event: React.MouseEvent,
    option: string,
  ) => {
    event.stopPropagation();
    if (!onDeleteOption || deletingOption) return;
    if (!window.confirm(`Delete "${option}" from the skills dropdown?`)) {
      return;
    }
    setDeletingOption(option);
    setCreateError("");
    try {
      await onDeleteOption(option);
      const key = option.toLowerCase();
      if (selectedKeys.has(key)) {
        commitSelection(
          selectedSkills.filter((item) => item.toLowerCase() !== key),
        );
      }
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : "Unable to delete skill.",
      );
    } finally {
      setDeletingOption(null);
    }
  };

  return (
    <div ref={wrapperRef} className={`relative min-w-0 ${isOpen ? "z-30" : ""}`}>
      <div
        onClick={() => {
          setIsOpen(true);
          inputRef.current?.focus();
        }}
        className={`${teamInputClass} ${hasError ? "border-error-500" : ""} flex h-auto min-h-11 cursor-text flex-wrap items-center gap-1.5 px-2.5 py-1.5`}
      >
        {selectedSkills.map((skill) => (
          <span
            key={skill.toLowerCase()}
            className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
          >
            {skill}
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                commitSelection(
                  selectedSkills.filter(
                    (item) => item.toLowerCase() !== skill.toLowerCase(),
                  ),
                );
              }}
              aria-label={`Remove ${skill}`}
              className="rounded hover:text-brand-900 dark:hover:text-white"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            const nextVal = event.target.value;
            if (nextVal.endsWith(",")) {
              const candidate = nextVal.slice(0, -1).trim();
              if (candidate) {
                void handleAddNew(candidate);
              } else {
                setQuery("");
              }
              return;
            }
            setQuery(nextVal);
            setCreateError("");
            setIsOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void handleAddNew();
            } else if (
              event.key === "Backspace" &&
              !query &&
              selectedSkills.length > 0
            ) {
              commitSelection(selectedSkills.slice(0, -1));
            } else if (event.key === "Escape") {
              setIsOpen(false);
            }
          }}
          placeholder={
            selectedSkills.length === 0
              ? `Select or type ${label.toLowerCase()}...`
              : "Add more..."
          }
          className="min-w-[130px] flex-1 bg-transparent py-1 text-sm text-gray-800 outline-none placeholder:text-gray-400 dark:text-white/90"
        />
        <ChevronDownIcon
          className={`ms-auto size-4 shrink-0 text-gray-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </div>
      {createError && (
        <span className="mt-1 block text-xs text-error-500">{createError}</span>
      )}
      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            style={menuStyle}
            className="fixed z-9999 flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
          >
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {trimmedQuery && !exactOptionMatch && (
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => void handleAddNew()}
                  className="mb-1 flex w-full items-center gap-2 rounded-md bg-brand-50 px-3 py-2 text-start text-sm font-medium text-brand-700 hover:bg-brand-100 disabled:opacity-50 dark:bg-brand-500/15 dark:text-brand-300 dark:hover:bg-brand-500/25"
                >
                  <Plus className="size-4 shrink-0" />
                  <span>
                    {isCreating
                      ? `Adding "${trimmedQuery}"...`
                      : `Add "${trimmedQuery}"`}
                  </span>
                </button>
              )}
              {filteredOptions.length ? (
                filteredOptions.map((option) => {
                  const isSelected = selectedKeys.has(option.toLowerCase());
                  const isDeletingThis = deletingOption === option;
                  return (
                    <div
                      key={option}
                      className={`flex w-full items-center gap-1 rounded-md transition ${
                        isSelected
                          ? "bg-gray-100 text-gray-900 dark:bg-white/10 dark:text-white"
                          : "text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleOption(option)}
                        className={`flex min-w-0 flex-1 items-center justify-between px-3 py-2 text-start text-sm ${
                          isSelected ? "font-medium" : ""
                        }`}
                      >
                        <span className="truncate">{option}</span>
                        {isSelected && (
                          <Check className="size-4 shrink-0 text-brand-500" />
                        )}
                      </button>
                      {onDeleteOption && (
                        <button
                          type="button"
                          disabled={Boolean(deletingOption)}
                          onClick={(event) =>
                            void handleDeleteOptionClick(event, option)
                          }
                          aria-label={`Delete ${option}`}
                          title={`Delete ${option}`}
                          className="me-1.5 rounded p-1.5 text-error-500 transition hover:bg-error-50 hover:text-error-600 disabled:opacity-40 dark:text-error-400 dark:hover:bg-error-500/10"
                        >
                          <Trash2
                            className={`size-3.5 ${isDeletingThis ? "animate-pulse" : ""}`}
                          />
                        </button>
                      )}
                    </div>
                  );
                })
              ) : !trimmedQuery ? (
                <p className="px-3 py-2 text-sm text-gray-400">
                  Type a skill and press Enter to add it.
                </p>
              ) : null}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export function FieldControl({
  field,
  value = "",
  onValueChange,
  selectedFile,
  selectedFilePreviewUrl,
  onFileChange,
  isDifferentAddress = false,
  onDifferentAddressChange,
  hasError = false,
  optionsOverride,
  optionsOverrides,
  onCreateOption,
  onDeleteOption,
  addressValues = {},
  onAddressValueChange,
  workspaceOptions = [],
  readOnlyFields = ["employee_code"],
  verified = false,
  maskValue = false,
  currentFilePreviewUrl,
  savedDocumentPath,
}: {
  field: Field;
  value?: string;
  onValueChange: (value: string) => void;
  selectedFile?: File | null;
  selectedFilePreviewUrl?: string;
  onFileChange?: (file: File | null) => void;
  isDifferentAddress?: boolean;
  onDifferentAddressChange?: (value: boolean) => void;
  hasError?: boolean;
  optionsOverride?: string[];
  optionsOverrides?: Record<string, string[]>;
  onCreateOption?: (newValue: string) => Promise<string | void> | string | void;
  onDeleteOption?: (optionValue: string) => Promise<void> | void;
  addressValues?: TeamFormValues;
  onAddressValueChange?: (name: string, value: string) => void;
  workspaceOptions?: WorkspaceOption[];
  readOnlyFields?: string[];
  verified?: boolean;
  maskValue?: boolean;
  currentFilePreviewUrl?: string;
  savedDocumentPath?: string;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);
  const [workspaceMenuStyle, setWorkspaceMenuStyle] = useState<React.CSSProperties>({});
  const [showPassword, setShowPassword] = useState(false);
  const [photoPreviewError, setPhotoPreviewError] = useState(false);
  const workspaceWrapperRef = useRef<HTMLDivElement>(null);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isReadOnly = readOnlyFields.includes(field.name);

  useEffect(() => {
    if (!isWorkspaceMenuOpen) return;
    const updatePosition = () => {
      const rect = workspaceWrapperRef.current?.getBoundingClientRect();
      if (rect) {
        setWorkspaceMenuStyle({ left: rect.left, top: rect.bottom + 4, width: rect.width });
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsWorkspaceMenuOpen(false);
        workspaceWrapperRef.current?.querySelector("button")?.focus();
      }
    };
    updatePosition();
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isWorkspaceMenuOpen]);

  useClickOutside(workspaceWrapperRef, () => setIsWorkspaceMenuOpen(false), isWorkspaceMenuOpen, workspaceMenuRef);

  const photoPreviewUrl = selectedFile?.type.startsWith("image/")
    ? selectedFilePreviewUrl ?? ""
    : field.name === "photo" && value
        ? getEmployeeFileUrl(value)
        : "";
  const inlineDocument = savedDocumentPath !== undefined
    ? selectedFile ?? (value ? savedDocumentPath : undefined)
    : undefined;
  const readProfilePhoto = (file: File | undefined) => {
    if (!file) return;
    setPhotoPreviewError(false);
    onFileChange?.(file);
    onValueChange(file.name);
  };
  const fieldClass = hasError
    ? "border-error-500 focus:border-error-500 focus:ring-error-500/10"
    : "";
  const normalizeInput = (input: string) => {
    if (field.inputFormat === "digits") {
      return input
        .replace(/\D/g, "")
        .slice(0, field.maxLength ?? input.length);
    }
    if (field.inputFormat === "alphanumeric") {
      return input
        .replace(/[^a-z0-9]/gi, "")
        .slice(0, field.maxLength ?? input.length)
        .toUpperCase();
    }
    return input;
  };

  if (field.type === "multi-select") {
    const selectedIds = new Set(value.split(",").filter(Boolean));
    const selectedNames = workspaceOptions
      .filter((workspace) => selectedIds.has(workspace.id))
      .map((workspace) => workspace.name);

    return (
      <div
        ref={workspaceWrapperRef}
        className="relative"
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next && !event.currentTarget.contains(next) && !workspaceMenuRef.current?.contains(next)) {
            setIsWorkspaceMenuOpen(false);
          }
        }}
      >
        <button
          type="button"
          onClick={() => setIsWorkspaceMenuOpen((current) => !current)}
          aria-expanded={isWorkspaceMenuOpen}
          className={`${teamInputClass} ${fieldClass} flex items-center justify-between text-start`}
        >
          <span className={selectedNames.length ? "text-gray-800 dark:text-white/90" : "text-gray-400"}>
            {selectedNames.length
              ? selectedNames.length === 1
                ? selectedNames[0]
                : `${selectedNames.length} workspaces selected`
              : "Select workspaces"}
          </span>
          <ChevronDownIcon
            className={`size-4 text-gray-400 transition-transform ${isWorkspaceMenuOpen ? "rotate-180" : ""}`}
          />
        </button>
        {isWorkspaceMenuOpen &&
          createPortal(
            <div
              ref={workspaceMenuRef}
              className="fixed z-9999 w-[min(32rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-gray-200 bg-white p-2 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
              style={workspaceMenuStyle}
            >
              <div className="max-h-52 overflow-y-auto">
                {workspaceOptions.length ? (
                  workspaceOptions.map((workspace) => (
                    <label
                      key={workspace.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(workspace.id)}
                        onChange={(event) => {
                          const next = new Set(selectedIds);
                          if (event.target.checked) next.add(workspace.id);
                          else next.delete(workspace.id);
                          onValueChange([...next].join(","));
                        }}
                        className="size-4 rounded accent-brand-500"
                      />
                      {workspace.name}
                    </label>
                  ))
                ) : (
                  <p className="px-3 py-2 text-sm text-gray-400">
                    No workspaces found
                  </p>
                )}
              </div>
            </div>,
            document.body,
          )}
      </div>
    );
  }

  if (field.type === "radio")
    return (
      <div className="flex flex-wrap gap-4 pt-2">
        {field.options?.map((option) => (
          <label
            key={option}
            className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"
          >
            <input
              type="radio"
              name={field.name}
              value={option}
              checked={value === option}
              onChange={(event) => onValueChange(event.target.value)}
              className="size-4 accent-brand-500"
            />
            {option}
          </label>
        ))}
      </div>
    );
  if (field.type === "checkbox")
    return (
      <label className="flex h-11 items-center gap-3 text-sm text-gray-600 dark:text-gray-300">
        <input
          type="checkbox"
          checked={value === "true"}
          onChange={(event) => onValueChange(String(event.target.checked))}
          className="size-4 rounded accent-brand-500"
        />
        {field.label}
      </label>
    );
  if (field.type === "file" && field.name === "photo")
    return (
      <div
        className={`flex min-h-52 w-full min-w-0 flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-6 text-center transition ${isDragging ? "border-brand-500 bg-brand-50 shadow-focus-ring dark:bg-brand-500/10" : "border-gray-300 bg-gray-50/40 hover:border-brand-400 dark:border-gray-700 dark:bg-white/[0.02] dark:hover:border-brand-500"}`}
        onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => { event.preventDefault(); setIsDragging(false); setPhotoPreviewError(false); readProfilePhoto(event.dataTransfer.files?.[0]); }}
      >
        {photoPreviewUrl && !photoPreviewError ? (
          <ImageUploadPreview
            src={photoPreviewUrl}
            fileName={selectedFile?.name || "Current photo"}
            alt={field.label}
            onError={() => setPhotoPreviewError(true)}
          />
        ) : (
          <>
            <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-gray-200/80 text-gray-700 dark:bg-white/10 dark:text-gray-200"><UploadIcon className="size-5" /></div>
            <p className="text-base font-semibold text-gray-900 dark:text-white">Upload a photo</p>
            <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">Choose an image or drag it here.</p>
          </>
        )}
        {photoPreviewError && <p role="status" className="mt-3 text-xs text-error-600">Image preview could not be loaded.</p>}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={() => fileInputRef.current?.click()} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600">
            {photoPreviewUrl ? "Change photo" : "Browse image"}
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={(event) => { setPhotoPreviewError(false); readProfilePhoto(event.target.files?.[0]); }} className="hidden" />
          {(selectedFile || value) && <button type="button" onClick={() => { onFileChange?.(null); onValueChange(""); setPhotoPreviewError(false); if (fileInputRef.current) fileInputRef.current.value = ""; }} className="text-sm font-medium text-error-600 hover:text-error-700 dark:text-error-400">Remove photo</button>}
        </div>
      </div>
    );
  if (field.type === "file")
    return (
      <div
        className={`flex min-h-52 w-full min-w-0 flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-6 text-center transition ${isDragging ? "border-brand-500 bg-brand-50 shadow-focus-ring dark:bg-brand-500/10" : "border-gray-300 bg-gray-50/40 hover:border-brand-400 dark:border-gray-700 dark:bg-white/[0.02] dark:hover:border-brand-500"}`}
        onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          setPhotoPreviewError(false);
          readProfilePhoto(event.dataTransfer.files?.[0]);
        }}
      >
        {inlineDocument ? (
          <EmployeeDocumentInlinePreview source={inlineDocument} label={field.label} />
        ) : selectedFile?.type.startsWith("image/") && photoPreviewUrl && !photoPreviewError ? (
          <ImageUploadPreview
            src={photoPreviewUrl}
            fileName={selectedFile.name}
            alt={`${field.label} preview`}
            onError={() => setPhotoPreviewError(true)}
          />
        ) : (
          <>
            <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-gray-200/80 text-gray-700 dark:bg-white/10 dark:text-gray-200">
              <UploadIcon className="size-6" />
            </div>
            <p className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">
              Drag &amp; Drop Files Here
            </p>
            <p className="mt-2 max-w-sm text-sm leading-5 text-gray-600 dark:text-gray-400">
              Drag and drop a file here or browse. Any file format is supported.
            </p>
          </>
        )}
        {selectedFile && (inlineDocument || !selectedFile.type.startsWith("image/")) && (
          <p className="mt-4 max-w-full truncate text-xs text-gray-500 dark:text-gray-400">
            Selected:{" "}
            {!inlineDocument && selectedFilePreviewUrl &&
            (selectedFile.type === "application/pdf" ||
              selectedFile.name.toLowerCase().endsWith(".pdf")) ? (
              <a
                href={selectedFilePreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Preview PDF in a new tab"
                className="font-medium text-brand-600 underline hover:text-brand-700 dark:text-brand-400"
              >
                {selectedFile.name}
              </a>
            ) : (
              selectedFile.name
            )}
          </p>
        )}
        {!selectedFile && value && (
          <p className="mt-4 max-w-full truncate text-xs text-gray-500 dark:text-gray-400">
            Current file:{" "}
            {currentFilePreviewUrl ? (
              <a href={currentFilePreviewUrl} target="_blank" rel="noopener noreferrer"
                className="font-medium text-brand-600 underline dark:text-brand-400">
                {value.split("/").pop()}
              </a>
            ) : value.split("/").pop()}
          </p>
        )}
        {selectedFile?.type.startsWith("image/") && photoPreviewError && (
          <p role="status" className="mt-3 text-xs text-error-600">Image preview could not be loaded.</p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label={`Choose ${field.label}`}
            aria-invalid={hasError}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600"
          >
            {selectedFile || value ? "Change file" : "Browse file"}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="*/*"
            onChange={(event) => { setPhotoPreviewError(false); readProfilePhoto(event.target.files?.[0]); }}
            className="hidden"
          />
          {selectedFile && (
            <button
              type="button"
              onClick={() => {
                onFileChange?.(null);
                onValueChange("");
                setPhotoPreviewError(false);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="text-sm font-medium text-error-600 hover:text-error-700 dark:text-error-400"
            >
              Remove file
            </button>
          )}
        </div>
      </div>
    );
  if (field.type === "conditional-address") {
    const permanentFields: Field[] = [
      {
        name: "permanent_address_line1",
        label: "Address line 1",
        required: true,
      },
      { name: "permanent_address_line2", label: "Address line 2" },
      {
        name: "permanent_country",
        label: "Country",
        required: true,
        options: [],
      },
      { name: "permanent_state", label: "State", required: true, options: [] },
      {
        name: "permanent_district",
        label: "District",
        required: true,
        options: [],
      },
      {
        name: "permanent_pincode",
        label: "Pincode",
        type: "number",
        required: true,
      },
    ];
    return (
      <div className="space-y-4 md:col-span-2">
        <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
          <input
            type="checkbox"
            checked={isDifferentAddress}
            onChange={(event) =>
              onDifferentAddressChange?.(event.target.checked)
            }
            className="size-4 rounded accent-brand-500"
          />
          Permanent address is different from current address
        </label>
        {isDifferentAddress && (
          <div className="grid grid-cols-1 gap-5 rounded-xl border border-gray-200 p-4 md:grid-cols-2 dark:border-gray-800">
            <h4 className="text-sm font-semibold text-gray-800 md:col-span-2 dark:text-white/90">
              Permanent address
            </h4>
            {permanentFields.map((addressField) => (
              <label key={addressField.name}>
                <span className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">
                  {addressField.label}
                  {addressField.required && (
                    <span className="ms-1 text-error-500">*</span>
                  )}
                </span>
                <FieldControl
                  field={addressField}
                  value={addressValues[addressField.name]}
                  onValueChange={(nextValue) =>
                    onAddressValueChange?.(addressField.name, nextValue)
                  }
                  optionsOverride={optionsOverrides?.[addressField.name]}
                  readOnlyFields={readOnlyFields}
                />
              </label>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (field.type === "skills-select")
    return (
      <SkillMultiSelect
        label={field.label}
        options={optionsOverride ?? field.options ?? []}
        value={value}
        onChange={onValueChange}
        onCreateOption={onCreateOption}
        onDeleteOption={onDeleteOption}
        hasError={hasError}
      />
    );
  if (field.options || optionsOverride)
    return (
      <SearchableSelect
        label={field.label}
        options={optionsOverride ?? field.options ?? []}
        value={value}
        onChange={onValueChange}
        hasError={hasError}
        searchable={field.searchable}
      />
    );
  if (field.type === "date")
    return <EmployeeDateInput label={field.label} value={value} onChange={onValueChange} hasError={hasError} />;
  if (field.type === "textarea")
    return (
      <textarea
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        placeholder={`Enter ${field.label.toLowerCase()}`}
        className={`${teamInputClass} ${fieldClass} h-24 py-3`}
      />
    );
  return field.type === "password-toggle" ? (
    <div className="relative">
      <input type={showPassword ? "text" : "password"} autoComplete="new-password" value={value} onChange={(event) => onValueChange(event.target.value)} placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`} className={`${teamInputClass} ${fieldClass} pe-11`} />
      <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute inset-y-0 end-0 flex items-center px-3 text-gray-500">
        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  ) : (
    <div className="relative">
      <input
        type={maskValue && !showPassword ? "password" : field.type || "text"}
        autoComplete={maskValue ? "off" : undefined}
        readOnly={isReadOnly}
        value={value}
        minLength={field.minLength}
        maxLength={field.maxLength}
        pattern={field.pattern}
        inputMode={field.inputMode}
        aria-label={field.label}
        aria-invalid={hasError}
        onChange={(event) => {
          if (!isReadOnly) onValueChange(normalizeInput(event.target.value));
        }}
        placeholder={field.placeholder ?? (field.name === "employee_code" ? "Generated employee ID" : `Enter ${field.label.toLowerCase()}`)}
        className={`${teamInputClass} ${fieldClass} ${verified && maskValue ? "pe-20" : verified || maskValue ? "pe-10" : ""} ${isReadOnly ? "cursor-not-allowed bg-gray-50 text-gray-500 dark:bg-white/5 dark:text-gray-400" : ""}`}
      />
      {maskValue && (
        <button type="button" onClick={() => setShowPassword((visible) => !visible)}
          aria-label={`${showPassword ? "Hide" : "Show"} ${field.label.toLowerCase()}`}
          aria-pressed={showPassword}
          className="absolute inset-y-0 end-0 flex items-center px-3 text-gray-500 hover:text-brand-600">
          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      )}
      {verified && (
        <span role="status" className={`pointer-events-none absolute inset-y-0 ${maskValue ? "end-10" : "end-0"} flex items-center pe-3 text-green-600 dark:text-green-400`}>
          <Check size={18} aria-hidden="true" />
          <span className="sr-only">Account numbers match</span>
        </span>
      )}
    </div>
  );
}
