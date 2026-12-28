import { useEffect, useRef } from "react";
import $ from "jquery";
import Swal from "sweetalert2";
import "summernote/dist/summernote-lite.css";
import "./SummernoteEditor.css";

const MAX_IMAGE_SIZE = 2 * 1024 * 1024;
const EDITOR_LOAD_ERROR = "Unable to initialize the email editor.";

function getEditableHtml(value: string) {
  if (!/<(?:!doctype|html|head)\b/i.test(value)) return value;
  return new DOMParser().parseFromString(value, "text/html").body.innerHTML;
}

function updateEmailHtml(value: string, bodyHtml: string) {
  if (!/<(?:!doctype|html|head)\b/i.test(value)) return bodyHtml;

  const document = new DOMParser().parseFromString(value, "text/html");
  document.body.innerHTML = bodyHtml;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(value)?.[0] ?? "<!doctype html>";
  return `${doctype}\n${document.documentElement.outerHTML}`;
}

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Unable to read the image file."));
    reader.readAsDataURL(file);
  });
}

export default function SummernoteEditor({
  value,
  onChange,
  onUploadImage,
  fillHeight = false,
}: {
  value: string;
  onChange: (html: string) => void;
  onUploadImage?: (file: File) => Promise<string>;
  fillHeight?: boolean;
}) {
  const elementRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<ReturnType<typeof $> | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onUploadImageRef = useRef(onUploadImage);

  useEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
    onUploadImageRef.current = onUploadImage;
  }, [value, onChange, onUploadImage]);

  useEffect(() => {
    let active = true;
    let editor: ReturnType<typeof $> | null = null;

    const initializeEditor = async () => {
      window.jQuery = $;
      await import("summernote/dist/summernote-lite.js");
      if (!active || !elementRef.current) return;

      editor = $(elementRef.current);
      editorRef.current = editor;
      editor.summernote({
        placeholder: "Write your email content...",
        height: 320,
        disableDragAndDrop: true,
        toolbar: [
          ["style", ["style"]],
          ["font", ["bold", "italic", "underline", "clear"]],
          ["fontname", ["fontname"]],
          ["fontsize", ["fontsize"]],
          ["color", ["color"]],
          ["para", ["ul", "ol", "paragraph"]],
          ["table", ["table"]],
          ["insert", ["link", "picture", "video", "hr"]],
          ["view", ["codeview", "fullscreen", "help"]],
        ],
        callbacks: {
          onChange: (html) => {
            const updatedHtml = updateEmailHtml(valueRef.current, html);
            valueRef.current = updatedHtml;
            onChangeRef.current(updatedHtml);
          },
          onImageUpload: async (files) => {
            for (const file of files) {
              if (!file.type.startsWith("image/")) {
                await Swal.fire("Invalid image", "Choose an image file.", "error");
                continue;
              }
              if (file.size > MAX_IMAGE_SIZE) {
                await Swal.fire("Image too large", "Images must be under 2 MB.", "error");
                continue;
              }

              try {
                const url = onUploadImageRef.current
                  ? await onUploadImageRef.current(file)
                  : await readAsDataUrl(file);
                if (active) editor?.summernote("insertImage", url);
              } catch (error) {
                await Swal.fire(
                  "Image upload failed",
                  error instanceof Error ? error.message : "Unable to upload the image.",
                  "error",
                );
              }
            }
          },
        },
      });

      const currentHtml = editor.summernote("code");
      const editableHtml = getEditableHtml(valueRef.current);
      if (currentHtml !== editableHtml) {
        editor.summernote("code", editableHtml);
      }
    };

    void initializeEditor().catch(async (error: unknown) => {
      if (!active) return;
      await Swal.fire(
        "Editor unavailable",
        error instanceof Error ? error.message : EDITOR_LOAD_ERROR,
        "error",
      );
    });

    return () => {
      active = false;
      editor?.summernote("destroy");
      editorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;

    const currentHtml = editor.summernote("code");
    const editableHtml = getEditableHtml(value);
    if (currentHtml !== editableHtml) editor.summernote("code", editableHtml);
  }, [value]);

  return (
    <div className={`summernote-email-editor min-w-0 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900${fillHeight ? " summernote-email-editor-fill" : ""}`}>
      <div ref={elementRef} />
    </div>
  );
}
