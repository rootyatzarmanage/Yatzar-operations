import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextStyleKit } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import { Table, TableRow, TableCell, TableHeader } from "@tiptap/extension-table";
import {
  Bold, Italic, Underline as UnderlineIcon, Eraser, List, ListOrdered,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, Link as LinkIcon,
  Image as ImageIcon, Video, Minus, Maximize2, Minimize2, Code2, HelpCircle, Highlighter,
} from "lucide-react";
import Swal from "sweetalert2";
import EmailHtmlPreview from "@/components/activities/EmailHtmlPreview";

const ResizableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element) => {
          const width = element.style.width || element.getAttribute("width");
          return width ? Number.parseInt(width, 10) || null : null;
        },
        renderHTML: (attributes) => attributes.width
          ? { style: `width:${attributes.width}px;max-width:100%;height:auto` }
          : {},
      },
    };
  },
});

const MAX_IMAGE_MB = 2;

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Unable to read the file."));
    reader.readAsDataURL(file);
  });

const isHttpUrl = (value: string) => /^https?:\/\/\S+$/i.test(value);

type UploadImage = (file: File) => Promise<string>;

async function askImage(onUploadImage?: UploadImage) {
  const result = await Swal.fire({
    title: "Insert image",
    html: `
      <div style="text-align:left;font-size:14px">
        <label>Upload from device</label>
        <input id="swal-img-file" type="file" accept="image/*" class="swal2-file" style="width:100%;margin:6px 0 4px" />
        <div style="text-align:center;margin:10px 0;color:#98a2b3">— or —</div>
        <label>Image URL</label>
        <input id="swal-img-url" class="swal2-input" placeholder="https://example.com/image.jpg" style="width:100%;margin:6px 0 12px" />
        <label>Alt text (optional)</label>
        <input id="swal-img-alt" class="swal2-input" placeholder="Describe the image" style="width:100%;margin:6px 0 0" />
      </div>`,
    showCancelButton: true,
    confirmButtonText: "Insert",
    focusConfirm: false,
    showLoaderOnConfirm: true,
    allowOutsideClick: () => !Swal.isLoading(),
    preConfirm: async () => {
      const popup = Swal.getPopup()!;
      const file = (popup.querySelector("#swal-img-file") as HTMLInputElement).files?.[0];
      const url = (popup.querySelector("#swal-img-url") as HTMLInputElement).value.trim();
      const alt = (popup.querySelector("#swal-img-alt") as HTMLInputElement).value.trim();

      if (file) {
        if (!file.type.startsWith("image/")) {
          Swal.showValidationMessage("Please choose an image file.");
          return false;
        }
        if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
          Swal.showValidationMessage(`Image must be under ${MAX_IMAGE_MB} MB.`);
          return false;
        }
        try {
          const src = onUploadImage ? await onUploadImage(file) : await readAsDataUrl(file);
          return { src, alt };
        } catch (error) {
          Swal.showValidationMessage(error instanceof Error ? error.message : "Upload failed.");
          return false;
        }
      }

      if (url) {
        if (!isHttpUrl(url)) {
          Swal.showValidationMessage("Enter a valid URL starting with http:// or https://");
          return false;
        }
        return { src: url, alt };
      }

      Swal.showValidationMessage("Choose a file or enter an image URL.");
      return false;
    },
  });
  return result.isConfirmed ? (result.value as { src: string; alt: string }) : null;
}

async function askVideo() {
  const result = await Swal.fire({
    title: "Insert video link",
    html: `
      <div style="text-align:left;font-size:14px">
        <label>Video URL (YouTube, Vimeo, etc.)</label>
        <input id="swal-vid-url" class="swal2-input" placeholder="https://youtube.com/watch?v=..." style="width:100%;margin:6px 0 12px" />
        <label>Link text</label>
        <input id="swal-vid-text" class="swal2-input" value="Watch the video" style="width:100%;margin:6px 0 0" />
      </div>`,
    showCancelButton: true,
    confirmButtonText: "Insert",
    focusConfirm: false,
    preConfirm: () => {
      const popup = Swal.getPopup()!;
      const url = (popup.querySelector("#swal-vid-url") as HTMLInputElement).value.trim();
      const text = (popup.querySelector("#swal-vid-text") as HTMLInputElement).value.trim() || "Watch the video";
      if (!isHttpUrl(url)) {
        Swal.showValidationMessage("Enter a valid video URL.");
        return false;
      }
      return { url, text };
    },
  });
  return result.isConfirmed ? (result.value as { url: string; text: string }) : null;
}

async function askLink(previous?: string) {
  const result = await Swal.fire({
    title: "Insert link",
    input: "url",
    inputValue: previous ?? "",
    inputPlaceholder: "https://example.com",
    showCancelButton: true,
    showDenyButton: Boolean(previous),
    denyButtonText: "Remove link",
    confirmButtonText: "Apply",
    inputValidator: (value) => (!value ? "Enter a URL." : undefined),
  });
  if (result.isDenied) return "";
  return result.isConfirmed ? (result.value as string) : null;
}

const FONTS = ["sans-serif", "Arial", "Georgia", "Times New Roman", "Courier New", "Verdana"];
const SIZES = ["12", "14", "15", "16", "18", "20", "24", "32"];
const LINE_HEIGHTS = ["1", "1.15", "1.5", "2"];

const btn = (active = false) =>
  `flex h-9 w-9 items-center justify-center rounded text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10 ${
    active ? "bg-gray-200 dark:bg-white/15" : ""
  }`;
const sel =
  "h-9 rounded border border-gray-200 bg-white px-2 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300";

function HtmlEmailToolbar({
  document: htmlDocument,
  onToggleCode,
  onToggleFullscreen,
  isFullscreen,
  onUploadImage,
}: {
  document: Document | null;
  onToggleCode: () => void;
  onToggleFullscreen: () => void;
  isFullscreen: boolean;
  onUploadImage?: UploadImage;
}) {
  const savedRange = useRef<Range | null>(null);
  const selectedImage = useRef<HTMLImageElement | null>(null);
  const draggedImage = useRef<HTMLImageElement | null>(null);
  const [, refreshSelection] = useState(0);

  useEffect(() => {
    if (!htmlDocument) return;
    selectedImage.current = null;
    htmlDocument.querySelectorAll("img").forEach((image) => { image.draggable = true; });
    const saveSelection = () => {
      const selection = htmlDocument.getSelection();
      if (selection?.rangeCount && htmlDocument.body.contains(selection.anchorNode)) {
        savedRange.current = selection.getRangeAt(0).cloneRange();
      }
      refreshSelection((value) => value + 1);
    };
    const rememberImage = (event: Event) => {
      const ImageElement = htmlDocument.defaultView?.HTMLImageElement;
      const nextImage = ImageElement && event.target instanceof ImageElement
        ? event.target
        : null;
      selectedImage.current?.classList.remove("email-editor-image-selected");
      selectedImage.current = nextImage;
      if (nextImage) nextImage.draggable = true;
      selectedImage.current?.classList.add("email-editor-image-selected");
      refreshSelection((value) => value + 1);
    };
    const startImageDrag = (event: Event) => {
      const ImageElement = htmlDocument.defaultView?.HTMLImageElement;
      const image = ImageElement && event.target instanceof ImageElement ? event.target : null;
      if (!image || !htmlDocument.body.contains(image)) return;
      const dragEvent = event as DragEvent;
      image.draggable = true;
      draggedImage.current = image;
      selectedImage.current?.classList.remove("email-editor-image-selected");
      selectedImage.current = image;
      image.classList.add("email-editor-image-selected");
      if (dragEvent.dataTransfer) {
        dragEvent.dataTransfer.effectAllowed = "move";
        dragEvent.dataTransfer.setData("text/plain", "email-editor-image");
      }
    };
    const allowImageDrop = (event: Event) => {
      if (!draggedImage.current) return;
      event.preventDefault();
      const transfer = (event as DragEvent).dataTransfer;
      if (transfer) transfer.dropEffect = "move";
    };
    const dropImage = (event: Event) => {
      const dragEvent = event as DragEvent;
      const image = draggedImage.current;
      if (!image) return;
      dragEvent.preventDefault();
      const documentWithCaret = htmlDocument as Document & {
        caretRangeFromPoint?: (x: number, y: number) => Range | null;
        caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
      };
      let range = documentWithCaret.caretRangeFromPoint?.(dragEvent.clientX, dragEvent.clientY) ?? null;
      if (!range) {
        const position = documentWithCaret.caretPositionFromPoint?.(dragEvent.clientX, dragEvent.clientY);
        if (position) {
          range = htmlDocument.createRange();
          range.setStart(position.offsetNode, position.offset);
          range.collapse(true);
        }
      }
      if (!range) {
        const target = htmlDocument.elementFromPoint(dragEvent.clientX, dragEvent.clientY);
        const block = target?.closest("p,div,li,td,th") ?? null;
        if (block && htmlDocument.body.contains(block)) {
          range = htmlDocument.createRange();
          const bounds = block.getBoundingClientRect();
          range.setStart(block, dragEvent.clientX > bounds.left + bounds.width / 2 ? block.childNodes.length : 0);
          range.collapse(true);
        } else if (target && htmlDocument.body.contains(target)) {
          range = htmlDocument.createRange();
          range.setStart(htmlDocument.body, htmlDocument.body.childNodes.length);
          range.collapse(true);
        }
      }
      if (range && htmlDocument.body.contains(range.startContainer) && !image.contains(range.startContainer)) {
        image.remove();
        range.insertNode(image);
        const selection = htmlDocument.getSelection();
        const afterImage = htmlDocument.createRange();
        afterImage.setStartAfter(image);
        afterImage.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(afterImage);
        savedRange.current = afterImage.cloneRange();
        selectedImage.current?.classList.remove("email-editor-image-selected");
        selectedImage.current = image;
        image.classList.add("email-editor-image-selected");
        notifyInput();
        refreshSelection((value) => value + 1);
      }
      draggedImage.current = null;
    };
    const endImageDrag = () => { draggedImage.current = null; };
    htmlDocument.addEventListener("selectionchange", saveSelection);
    htmlDocument.body.addEventListener("click", rememberImage);
    htmlDocument.body.addEventListener("dragstart", startImageDrag);
    htmlDocument.body.addEventListener("dragover", allowImageDrop);
    htmlDocument.body.addEventListener("drop", dropImage);
    htmlDocument.body.addEventListener("dragend", endImageDrag);
    return () => {
      htmlDocument.removeEventListener("selectionchange", saveSelection);
      htmlDocument.body.removeEventListener("click", rememberImage);
      htmlDocument.body.removeEventListener("dragstart", startImageDrag);
      htmlDocument.body.removeEventListener("dragover", allowImageDrop);
      htmlDocument.body.removeEventListener("drop", dropImage);
      htmlDocument.body.removeEventListener("dragend", endImageDrag);
    };
  }, [htmlDocument]);

  const restoreSelection = () => {
    if (!htmlDocument) return;
    htmlDocument.body.focus();
    const selection = htmlDocument.getSelection();
    if (selection && savedRange.current) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
  };
  const execute = (command: string, value?: string) => {
    if (!htmlDocument) return;
    restoreSelection();
    htmlDocument.execCommand(command, false, value);
  };
  const notifyInput = () => {
    const FrameEvent = htmlDocument?.defaultView?.Event;
    if (FrameEvent) htmlDocument?.body.dispatchEvent(new FrameEvent("input", { bubbles: true }));
  };
  const currentElement = () => {
    const node = htmlDocument?.getSelection()?.anchorNode;
    return node?.nodeType === Node.ELEMENT_NODE ? node as Element : node?.parentElement ?? null;
  };
  const findLink = () => currentElement()?.closest("a")?.getAttribute("href") ?? undefined;
  const setLink = async () => {
    const url = await askLink(findLink());
    if (url === null) return;
    if (url === "") execute("unlink");
    else execute("createLink", url);
  };
  const addImage = async () => {
    const image = await askImage(onUploadImage);
    if (!image || !htmlDocument) return;
    execute("insertImage", image.src);
    const inserted = htmlDocument.querySelectorAll("img");
    const lastImage = inserted.item(inserted.length - 1);
    if (lastImage) {
      if (image.alt) lastImage.alt = image.alt;
      lastImage.draggable = true;
      selectedImage.current = lastImage;
      lastImage.classList.add("email-editor-image-selected");
      notifyInput();
      refreshSelection((value) => value + 1);
    }
  };
  const addVideoLink = async () => {
    const video = await askVideo();
    if (!video) return;
    const escape = (text: string) => text.replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char]!);
    execute(
      "insertHTML",
      `<a href="${escape(video.url)}" target="_blank" rel="noopener noreferrer">${escape(video.text)}</a>`,
    );
  };
  const applyStyle = (value: string) => {
    if (value === "p") execute("formatBlock", "<p>");
    else if (value === "quote") execute("formatBlock", "<blockquote>");
    else if (value === "code") execute("formatBlock", "<pre>");
    else execute("formatBlock", `<h${value}>`);
  };
  const applyLineHeight = (value: string) => {
    restoreSelection();
    const element = currentElement()?.closest("p,h1,h2,h3,h4,h5,h6,li,div,td,blockquote");
    const FrameHTMLElement = htmlDocument?.defaultView?.HTMLElement;
    if (FrameHTMLElement && element instanceof FrameHTMLElement) {
      element.style.lineHeight = value;
      notifyInput();
    }
  };
  const applyTableAction = (action: string) => {
    if (action === "insert") {
      execute("insertHTML", `<table><tbody>${"<tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>".repeat(3)}</tbody></table><p><br></p>`);
      return;
    }
    restoreSelection();
    const cell = currentElement()?.closest("td,th");
    const row = cell?.closest("tr");
    const table = row?.closest("table");
    if (!cell || !row || !table) return;
    if (action === "addRow") {
      const newRow = row.cloneNode(true) as HTMLTableRowElement;
      Array.from(newRow.cells).forEach((newCell) => {
        newCell.innerHTML = "&nbsp;";
      });
      row.after(newRow);
    } else if (action === "addCol") {
      const cellElement = cell as HTMLTableCellElement;
      const index = cellElement.cellIndex;
      Array.from(table.rows).forEach((tableRow) => {
        const newCell = htmlDocument!.createElement(
          tableRow.cells[index]?.tagName.toLowerCase() === "th" ? "th" : "td"
        );
        newCell.innerHTML = "&nbsp;";
        tableRow.cells[index]?.after(newCell);
      });
    } else if (action === "delRow") {
      row.remove();
    } else if (action === "delCol") {
      const cellElement = cell as HTMLTableCellElement;
      const index = cellElement.cellIndex;
      Array.from(table.rows).forEach((tableRow) => {
        tableRow.cells[index]?.remove();
      });
    } else if (action === "delTable") {
      table.remove();
    }
    notifyInput();
  };

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-gray-200 bg-gray-50 p-2 dark:border-gray-700 dark:bg-white/[0.03]">
      <select className={sel} defaultValue="p" onChange={(event) => applyStyle(event.target.value)} title="Style">
        <option value="p">Normal</option><option value="1">Heading 1</option><option value="2">Heading 2</option><option value="3">Heading 3</option><option value="quote">Quote</option><option value="code">Code block</option>
      </select>
      <button type="button" title="Bold" className={btn(htmlDocument?.queryCommandState("bold"))} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("bold")}><Bold size={16} /></button>
      <button type="button" title="Italic" className={btn(htmlDocument?.queryCommandState("italic"))} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("italic")}><Italic size={16} /></button>
      <button type="button" title="Underline" className={btn(htmlDocument?.queryCommandState("underline"))} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("underline")}><UnderlineIcon size={16} /></button>
      <button type="button" title="Clear formatting" className={btn()} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("removeFormat")}><Eraser size={16} /></button>
      <select className={sel} title="Font" defaultValue="sans-serif" onChange={(event) => execute("fontName", event.target.value)}>
        {FONTS.map((font) => <option key={font} value={font}>{font}</option>)}
      </select>
      <select className={sel} title="Font size" defaultValue="15" onChange={(event) => {
        const size = Number(event.target.value);
        const commandSize = size <= 12 ? 2 : size <= 16 ? 3 : size <= 20 ? 4 : size <= 24 ? 5 : 6;
        execute("fontSize", String(commandSize));
      }}>
        {SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
      </select>
      <label title="Text color" className={`${btn()} cursor-pointer font-bold`}>A<input type="color" className="sr-only" onChange={(event) => execute("foreColor", event.target.value)} /></label>
      <label title="Highlight" className={`${btn()} cursor-pointer`}><Highlighter size={16} /><input type="color" defaultValue="#ffff00" className="sr-only" onChange={(event) => execute("hiliteColor", event.target.value)} /></label>
      <button type="button" title="Bullet list" className={btn(htmlDocument?.queryCommandState("insertUnorderedList"))} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("insertUnorderedList")}><List size={16} /></button>
      <button type="button" title="Numbered list" className={btn(htmlDocument?.queryCommandState("insertOrderedList"))} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("insertOrderedList")}><ListOrdered size={16} /></button>
      <button type="button" title="Align left" className={btn(htmlDocument?.queryCommandState("justifyLeft"))} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("justifyLeft")}><AlignLeft size={16} /></button>
      <button type="button" title="Align center" className={btn(htmlDocument?.queryCommandState("justifyCenter"))} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("justifyCenter")}><AlignCenter size={16} /></button>
      <button type="button" title="Align right" className={btn(htmlDocument?.queryCommandState("justifyRight"))} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("justifyRight")}><AlignRight size={16} /></button>
      <button type="button" title="Justify" className={btn(htmlDocument?.queryCommandState("justifyFull"))} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("justifyFull")}><AlignJustify size={16} /></button>
      <select className={sel} title="Line height" defaultValue="" onChange={(event) => applyLineHeight(event.target.value)}>
        <option value="" disabled>Line height</option>{LINE_HEIGHTS.map((height) => <option key={height} value={height}>{height}</option>)}
      </select>
      <select className={sel} title="Table" defaultValue="" onChange={(event) => applyTableAction(event.target.value)}>
        <option value="" disabled>Table</option><option value="insert">Insert 3×3 table</option><option value="addRow">Add row</option><option value="addCol">Add column</option><option value="delRow">Delete row</option><option value="delCol">Delete column</option><option value="delTable">Delete table</option>
      </select>
      <button type="button" title="Link" className={btn(Boolean(findLink()))} onMouseDown={(event) => event.preventDefault()} onClick={setLink}><LinkIcon size={16} /></button>
      <button type="button" title="Image" className={btn()} onMouseDown={(event) => event.preventDefault()} onClick={addImage}><ImageIcon size={16} /></button>
      <button type="button" title="Video link" className={btn()} onMouseDown={(event) => event.preventDefault()} onClick={addVideoLink}><Video size={16} /></button>
      <button type="button" title="Horizontal line" className={btn()} onMouseDown={(event) => event.preventDefault()} onClick={() => execute("insertHorizontalRule")}><Minus size={16} /></button>
      <button type="button" title={isFullscreen ? "Exit fullscreen" : "Fullscreen"} className={btn()} onClick={onToggleFullscreen}>
        {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </button>
      <button type="button" title="HTML code view" className={btn()} onClick={onToggleCode}><Code2 size={16} /></button>
      <button type="button" title="Help" className={btn()} onClick={() => window.alert("Click inside the email to choose where formatting is applied.")}><HelpCircle size={16} /></button>
      <select
        className={sel}
        title="Image width"
        aria-label="Image width"
        value={selectedImage.current?.style.width.replace("px", "") ?? ""}
        disabled={!selectedImage.current}
        onChange={(event) => {
          if (selectedImage.current) {
            selectedImage.current.style.width = `${event.target.value}px`;
            notifyInput();
          }
          refreshSelection((value) => value + 1);
        }}
      >
        <option value="" disabled>Image size</option>{[120, 180, 240, 300, 420, 560].map((width) => <option key={width} value={width}>{width}px</option>)}
      </select>
      <select
        className={sel}
        title="Image alignment"
        aria-label="Image alignment"
        value={selectedImage.current ? selectedImage.current.dataset.emailAlign ?? "left" : ""}
        disabled={!selectedImage.current}
        onChange={(event) => {
          const image = selectedImage.current;
          if (!image) return;
          image.dataset.emailAlign = event.target.value;
          image.style.display = "block";
          image.style.float = "none";
          image.style.marginLeft = event.target.value === "right" || event.target.value === "center" ? "auto" : "0";
          image.style.marginRight = event.target.value === "left" || event.target.value === "center" ? "auto" : "0";
          notifyInput();
          refreshSelection((value) => value + 1);
        }}
      >
        <option value="" disabled>Image position</option>
        <option value="left">Image left</option>
        <option value="center">Image center</option>
        <option value="right">Image right</option>
      </select>
    </div>
  );
}

function Toolbar({
  editor, htmlDocument, onToggleCode, onToggleFullscreen, isFullscreen, onUploadImage,
}: {
  editor: Editor;
  onToggleCode: () => void;
  onToggleFullscreen: () => void;
  isFullscreen: boolean;
  onUploadImage?: UploadImage;
  htmlDocument?: Document | null;
}) {
  if (htmlDocument !== undefined) {
    return (
      <HtmlEmailToolbar
        document={htmlDocument}
        onToggleCode={onToggleCode}
        onToggleFullscreen={onToggleFullscreen}
        isFullscreen={isFullscreen}
        onUploadImage={onUploadImage}
      />
    );
  }
  const setLink = async () => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = await askLink(previous);
    if (url === null) return;
    if (url === "") editor.chain().focus().unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  const addImage = async () => {
    const image = await askImage(onUploadImage);
    if (image) editor.chain().focus().setImage({ src: image.src, alt: image.alt }).run();
  };

  const addVideoLink = async () => {
    const video = await askVideo();
    if (!video) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "text",
        text: video.text,
        marks: [{ type: "link", attrs: { href: video.url, target: "_blank" } }],
      })
      .run();
  };

  const onStyleChange = (value: string) => {
    const chain = editor.chain().focus();
    if (value === "p") chain.setParagraph().run();
    else if (value === "quote") chain.toggleBlockquote().run();
    else if (value === "code") chain.toggleCodeBlock().run();
    else chain.setHeading({ level: Number(value) as 1 | 2 | 3 }).run();
  };

  const onTableAction = (action: string) => {
    const c = editor.chain().focus();
    switch (action) {
      case "insert": c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); break;
      case "addRow": c.addRowAfter().run(); break;
      case "addCol": c.addColumnAfter().run(); break;
      case "delRow": c.deleteRow().run(); break;
      case "delCol": c.deleteColumn().run(); break;
      case "delTable": c.deleteTable().run(); break;
    }
  };

  const attrs = editor.getAttributes("textStyle");

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-gray-200 bg-gray-50 p-2 dark:border-gray-700 dark:bg-white/[0.03]">
      {/* Style (magic wand dropdown) */}
      <select className={sel} defaultValue="p" onChange={(e) => onStyleChange(e.target.value)} title="Style">
        <option value="p">Normal</option>
        <option value="1">Heading 1</option>
        <option value="2">Heading 2</option>
        <option value="3">Heading 3</option>
        <option value="quote">Quote</option>
        <option value="code">Code block</option>
      </select>

      <button type="button" title="Bold" className={btn(editor.isActive("bold"))} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={16} /></button>
      <button type="button" title="Italic" className={btn(editor.isActive("italic"))} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={16} /></button>
      <button type="button" title="Underline" className={btn(editor.isActive("underline"))} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon size={16} /></button>
      <button type="button" title="Clear formatting" className={btn()} onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}><Eraser size={16} /></button>

      <select className={sel} title="Font" value={attrs.fontFamily ?? "sans-serif"} onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}>
        {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
      </select>

      <select className={sel} title="Font size" value={(attrs.fontSize ?? "15px").replace("px", "")} onChange={(e) => editor.chain().focus().setFontSize(`${e.target.value}px`).run()}>
        {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>

      {/* Text color + highlight */}
      <label title="Text color" className={`${btn()} cursor-pointer font-bold`} style={{ color: attrs.color ?? undefined }}>
        A
        <input type="color" className="sr-only" onChange={(e) => editor.chain().focus().setColor(e.target.value).run()} />
      </label>
      <label title="Highlight" className={`${btn(editor.isActive("highlight"))} cursor-pointer`}>
        <Highlighter size={16} />
        <input type="color" defaultValue="#ffff00" className="sr-only" onChange={(e) => editor.chain().focus().toggleHighlight({ color: e.target.value }).run()} />
      </label>

      <button type="button" title="Bullet list" className={btn(editor.isActive("bulletList"))} onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={16} /></button>
      <button type="button" title="Numbered list" className={btn(editor.isActive("orderedList"))} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={16} /></button>

      <button type="button" title="Align left" className={btn(editor.isActive({ textAlign: "left" }))} onClick={() => editor.chain().focus().setTextAlign("left").run()}><AlignLeft size={16} /></button>
      <button type="button" title="Align center" className={btn(editor.isActive({ textAlign: "center" }))} onClick={() => editor.chain().focus().setTextAlign("center").run()}><AlignCenter size={16} /></button>
      <button type="button" title="Align right" className={btn(editor.isActive({ textAlign: "right" }))} onClick={() => editor.chain().focus().setTextAlign("right").run()}><AlignRight size={16} /></button>
      <button type="button" title="Justify" className={btn(editor.isActive({ textAlign: "justify" }))} onClick={() => editor.chain().focus().setTextAlign("justify").run()}><AlignJustify size={16} /></button>

      <select className={sel} title="Line height" defaultValue="" onChange={(e) => editor.chain().focus().setLineHeight(e.target.value).run()}>
        <option value="" disabled>Line height</option>
        {LINE_HEIGHTS.map((l) => <option key={l} value={l}>{l}</option>)}
      </select>

      <select className={sel} title="Table" value="" onChange={(e) => onTableAction(e.target.value)}>
        <option value="" disabled>Table</option>
        <option value="insert">Insert 3×3 table</option>
        <option value="addRow">Add row</option>
        <option value="addCol">Add column</option>
        <option value="delRow">Delete row</option>
        <option value="delCol">Delete column</option>
        <option value="delTable">Delete table</option>
      </select>

      <button type="button" title="Link" className={btn(editor.isActive("link"))} onClick={setLink}><LinkIcon size={16} /></button>
      <button type="button" title="Image" className={btn()} onClick={addImage}><ImageIcon size={16} /></button>
      <button type="button" title="Video link" className={btn()} onClick={addVideoLink}><Video size={16} /></button>
      <button type="button" title="Horizontal line" className={btn()} onClick={() => editor.chain().focus().setHorizontalRule().run()}><Minus size={16} /></button>
      <button type="button" title={isFullscreen ? "Exit fullscreen" : "Fullscreen"} className={btn()} onClick={onToggleFullscreen}>
        {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </button>
      <button type="button" title="HTML code view" className={btn()} onClick={onToggleCode}><Code2 size={16} /></button>
      <button
        type="button"
        title="Help"
        className={btn()}
        onClick={() => window.alert("Shortcuts:\nCtrl+B Bold\nCtrl+I Italic\nCtrl+U Underline\nCtrl+Z Undo\nCtrl+Shift+Z Redo")}
      >
        <HelpCircle size={16} />
      </button>
      <select
        className={sel}
        title="Image width"
        aria-label="Image width"
        value={editor.isActive("image") ? String(editor.getAttributes("image").width ?? "") : ""}
        disabled={!editor.isActive("image")}
        onChange={(event) => editor.chain().focus().updateAttributes("image", { width: Number(event.target.value) }).run()}
      >
        <option value="" disabled>Image size</option>
        {[120, 180, 240, 300, 420, 560].map((width) => <option key={width} value={width}>{width}px</option>)}
      </select>
    </div>
  );
}

export default function RichTextEditor({
  value, onChange, placeholder = "Write your email content...", onUploadImage,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  onUploadImage?: (file: File) => Promise<string>;
}) {
  const [codeView, setCodeView] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [htmlDocument, setHtmlDocument] = useState<Document | null>(null);
  const isFullEmailHtml = /<(?:!doctype|html|head|meta|style)\b/i.test(value);

  useEffect(() => {
    if (!fullscreen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullscreen]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      ResizableImage.configure({ allowBase64: true }),
    ],
    content: value,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: {
      attributes: { class: "email-editor min-h-48 p-4 outline-none text-sm text-gray-800 dark:text-white/90" },
    },
  });

  // keep the editor in sync when the parent changes value (Clear button, edit/replicate)
  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [value, editor]);

  if (!editor) return null;

  const editorContent = (
    <div
      className={`min-w-0 overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900 ${
        fullscreen ? "fixed inset-0 z-[100000] flex h-screen w-screen min-h-0 min-w-0 flex-col rounded-none shadow-2xl" : ""
      }`}
    >
      {isFullEmailHtml ? (
        <>
          {!codeView && (
            <div className="border-b border-gray-200 bg-gray-50 px-3 py-1.5 text-xs text-gray-600 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-300">
              Click inside the email to choose where formatting is applied.
            </div>
          )}
          <Toolbar
            editor={editor}
            htmlDocument={codeView ? null : htmlDocument}
            onToggleCode={() => setCodeView((v) => !v)}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            isFullscreen={fullscreen}
            onUploadImage={onUploadImage}
          />
        </>
      ) : (
        <Toolbar
          editor={editor}
          onToggleCode={() => setCodeView((v) => !v)}
          onToggleFullscreen={() => setFullscreen((v) => !v)}
          isFullscreen={fullscreen}
          onUploadImage={onUploadImage}
        />
      )}
      {codeView ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          wrap="off"
          className="min-h-48 min-w-0 w-full flex-1 resize-none overflow-auto whitespace-pre bg-gray-900 p-4 font-mono text-xs text-green-300 outline-none"
          spellCheck={false}
        />
      ) : isFullEmailHtml ? (
        <div className={fullscreen ? "min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-gray-100 p-4 dark:bg-gray-800" : "max-h-[500px] min-w-0 overflow-auto bg-gray-100 p-3 dark:bg-gray-800"}>
          <EmailHtmlPreview
            content={value}
            height={fullscreen ? "h-full min-h-0" : "h-[500px]"}
            editable
            fitToWidth
            onChange={onChange}
            onDocumentReady={setHtmlDocument}
          />
        </div>
      ) : (
        <div className={fullscreen ? "min-h-0 min-w-0 flex-1 overflow-auto" : "max-h-[500px] min-w-0 overflow-auto"}>
          <EditorContent editor={editor} placeholder={placeholder} />
        </div>
      )}
    </div>
  );
  return fullscreen ? createPortal(editorContent, document.body) : editorContent;
}
