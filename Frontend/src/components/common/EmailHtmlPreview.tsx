import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import DOMPurify from "dompurify";

const RESPONSIVE_STYLE_ID = "email-preview-responsive-styles";

function createSrcDoc(content: string, editable: boolean) {
  const isFullDocument = /<html[\s>]/i.test(content);
  const safeContent = DOMPurify.sanitize(content, isFullDocument ? { WHOLE_DOCUMENT: true } : undefined);
  const responsiveStyles = editable ? `<style id="${RESPONSIVE_STYLE_ID}">
    html,body{width:100%;min-width:600px;margin:0;padding:0;overflow-x:auto}
    body{box-sizing:border-box}
    img{max-width:100%;height:auto}
    table{max-width:none}
    td,th{overflow-wrap:anywhere}
  </style>` : `<style id="${RESPONSIVE_STYLE_ID}">
    html,body{width:100%;min-width:0;margin:0;padding:0;overflow-x:hidden}
    *,table,img,video{box-sizing:border-box;max-width:100%!important}
    body{overflow-wrap:anywhere}
    img,video{height:auto}
    table{table-layout:fixed}
    td,th{overflow-wrap:anywhere}
  </style>`;
  return isFullDocument
    ? safeContent.replace(/<\/head\s*>/i, `${responsiveStyles}</head>`)
    : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${responsiveStyles}</head><body>${safeContent}</body></html>`;
}

export default function EmailHtmlPreview({
  content,
  height = "h-[720px]",
  editable = false,
  onChange,
  onDocumentReady,
}: {
  content: string;
  height?: string;
  editable?: boolean;
  onChange?: (html: string) => void;
  onDocumentReady?: (document: Document | null) => void;
}) {
  const [srcDoc, setSrcDoc] = useState(() => createSrcDoc(content, editable));
  const onChangeRef = useRef(onChange);
  const lastEditedContentRef = useRef<string | null>(null);
  const renderedContentRef = useRef(content);
  const renderedEditableRef = useRef(editable);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => () => onDocumentReady?.(null), [onDocumentReady]);

  useEffect(() => {
    if (editable && content === lastEditedContentRef.current) {
      lastEditedContentRef.current = null;
      renderedContentRef.current = content;
      renderedEditableRef.current = editable;
      return;
    }
    if (content === renderedContentRef.current && editable === renderedEditableRef.current) return;

    lastEditedContentRef.current = null;
    renderedContentRef.current = content;
    renderedEditableRef.current = editable;
    setSrcDoc(createSrcDoc(content, editable));
  }, [content, editable]);

  const handleLoad = (event: SyntheticEvent<HTMLIFrameElement>) => {
    const frameDocument = event.currentTarget.contentDocument;
    if (!editable || !frameDocument?.body) {
      onDocumentReady?.(null);
      return;
    }

    onDocumentReady?.(frameDocument);
    frameDocument.body.contentEditable = "true";
    frameDocument.body.setAttribute("aria-label", "Email content. Click to edit.");
    frameDocument.body.addEventListener("input", () => {
      const documentCopy = frameDocument.documentElement.cloneNode(true) as HTMLElement;
      documentCopy.querySelector(`#${RESPONSIVE_STYLE_ID}`)?.remove();
      documentCopy.querySelector("body")?.removeAttribute("contenteditable");
      documentCopy.querySelector("body")?.removeAttribute("aria-label");
      const serialized = `${frameDocument.doctype ? "<!doctype html>" : ""}${documentCopy.outerHTML}`;
      const safeHtml = DOMPurify.sanitize(serialized, { WHOLE_DOCUMENT: true });

      lastEditedContentRef.current = safeHtml;
      onChangeRef.current?.(safeHtml);
    });
  };

  return (
    <div className={`w-full max-w-full ${editable ? "overflow-x-auto overscroll-x-contain" : "overflow-x-hidden"}`}>
      <iframe
        title="Email preview"
        srcDoc={srcDoc}
        sandbox={editable ? "allow-same-origin" : ""}
        onLoad={handleLoad}
        className={`block w-full ${editable ? "min-w-[640px]" : "min-w-0"} border-0 bg-white ${height}`}
      />
    </div>
  );
}
