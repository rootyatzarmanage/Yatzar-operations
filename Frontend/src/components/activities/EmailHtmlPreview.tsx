import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import DOMPurify from "dompurify";
import { ArrowLeft, ArrowRight } from "lucide-react";

const RESPONSIVE_STYLE_ID = "email-preview-responsive-styles";
const EMAIL_DESIGN_WIDTH = 600;

function createSrcDoc(content: string, editable: boolean) {
  const isFullDocument = /<html[\s>]/i.test(content);
  const safeContent = DOMPurify.sanitize(
    content,
    isFullDocument ? { WHOLE_DOCUMENT: true } : undefined,
  );
  const responsiveStyles = `<style id="${RESPONSIVE_STYLE_ID}">
    html,body{box-sizing:border-box;width:100%!important;max-width:100%!important;min-width:0!important;margin:0;padding:0;overflow-x:hidden!important}
    *,table,img,video{box-sizing:border-box;min-width:0!important;max-width:100%!important}
    body{overflow-wrap:anywhere}
    img,video{height:auto}
    table{width:100%!important;max-width:100%!important;table-layout:fixed}
    td,th{overflow-wrap:anywhere}
    ${editable ? ".email-editor-image-selected{outline:2px solid #465fff!important;outline-offset:2px;cursor:grab!important}.email-editor-image-selected:active{cursor:grabbing!important}" : ""}
  </style>`;
  return isFullDocument
    ? safeContent.replace(/<\/head\s*>/i, `${responsiveStyles}</head>`)
    : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${responsiveStyles}</head><body>${safeContent}</body></html>`;
}

function fitIframeToWidth(iframe: HTMLIFrameElement, containerWidth: number) {
  const scale = Math.min(1, containerWidth / EMAIL_DESIGN_WIDTH);

  // iframe.style.setProperty("width", `${EMAIL_DESIGN_WIDTH}px`, "important");
  // iframe.style.setProperty("min-width", `${EMAIL_DESIGN_WIDTH}px`, "important");
  // iframe.style.setProperty("max-width", "none", "important");
  iframe.style.setProperty("zoom", String(scale), "important");
}

export default function EmailHtmlPreview({
  content,
  height = "h-[1220px]",
  editable = false,
  fitToWidth = false,
  showNavigationControls = false,
  onChange,
  onDocumentReady,
}: {
  content: string;
  height?: string;
  editable?: boolean;
  fitToWidth?: boolean;
  showNavigationControls?: boolean;
  onChange?: (html: string) => void;
  onDocumentReady?: (document: Document | null) => void;
}) {
  const [srcDoc, setSrcDoc] = useState(() => createSrcDoc(content, editable));
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [frameVersion, setFrameVersion] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const navigationHistoryRef = useRef<Array<string | null>>([null]);
  const navigationIndexRef = useRef(0);
  const historyInitializedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const lastEditedContentRef = useRef<string | null>(null);
  const renderedContentRef = useRef(content);
  const renderedEditableRef = useRef(editable);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => () => onDocumentReady?.(null), [onDocumentReady]);

  useEffect(() => {
    if (!showNavigationControls) return;

    navigationHistoryRef.current = [null];
    navigationIndexRef.current = 0;
    setCanGoBack(false);
    setCanGoForward(false);
    if (historyInitializedRef.current) {
      setFrameVersion((version) => version + 1);
    }
    historyInitializedRef.current = true;
  }, [showNavigationControls, srcDoc]);

  useEffect(() => {
    if (!fitToWidth || !iframeRef.current?.parentElement) return;

    const container = iframeRef.current.parentElement;
    const resizeObserver = new ResizeObserver(() => {
      const iframe = iframeRef.current;
      if (iframe) fitIframeToWidth(iframe, container.clientWidth);
    });

    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, [fitToWidth]);

  useEffect(() => {
    if (editable && content === lastEditedContentRef.current) {
      lastEditedContentRef.current = null;
      renderedContentRef.current = content;
      renderedEditableRef.current = editable;
      return;
    }
    if (
      content === renderedContentRef.current &&
      editable === renderedEditableRef.current
    )
      return;

    lastEditedContentRef.current = null;
    renderedContentRef.current = content;
    renderedEditableRef.current = editable;
    setSrcDoc(createSrcDoc(content, editable));
  }, [content, editable]);

  const navigateHistory = (direction: -1 | 1) => {
    const nextIndex = navigationIndexRef.current + direction;
    if (nextIndex < 0 || nextIndex >= navigationHistoryRef.current.length)
      return;

    navigationIndexRef.current = nextIndex;
    setCanGoBack(nextIndex > 0);
    setCanGoForward(nextIndex < navigationHistoryRef.current.length - 1);
    setFrameVersion((version) => version + 1);
  };

  const handleLoad = (event: SyntheticEvent<HTMLIFrameElement>) => {
    const frameDocument = event.currentTarget.contentDocument;
    const frameWindow = frameDocument?.defaultView;
    if (showNavigationControls && frameDocument && frameWindow) {
      frameDocument.addEventListener(
        "click",
        (clickEvent) => {
          const target = clickEvent.target;
          if (!(target instanceof frameWindow.Element)) return;

          const link = target.closest("a[href]");
          if (
            !(link instanceof frameWindow.HTMLAnchorElement) ||
            (link.target && link.target !== "_self") ||
            !/^https?:\/\//i.test(link.href)
          )
            return;

          clickEvent.preventDefault();
          const nextHistory = [
            ...navigationHistoryRef.current.slice(
              0,
              navigationIndexRef.current + 1,
            ),
            link.href,
          ];
          navigationHistoryRef.current = nextHistory;
          navigationIndexRef.current = nextHistory.length - 1;
          setCanGoBack(true);
          setCanGoForward(false);
          setFrameVersion((version) => version + 1);
        },
        true,
      );
    }
    if (fitToWidth) {
      fitIframeToWidth(
        event.currentTarget,
        event.currentTarget.parentElement?.clientWidth ??
          event.currentTarget.clientWidth,
      );
    }
    if (!editable || !frameDocument?.body) {
      onDocumentReady?.(null);
      return;
    }

    onDocumentReady?.(frameDocument);
    frameDocument.body.contentEditable = "true";
    frameDocument.body.setAttribute(
      "aria-label",
      "Email content. Click to edit.",
    );
    frameDocument.body.addEventListener("input", () => {
      const documentCopy = frameDocument.documentElement.cloneNode(
        true,
      ) as HTMLElement;
      documentCopy.querySelector(`#${RESPONSIVE_STYLE_ID}`)?.remove();
      documentCopy
        .querySelectorAll(".email-editor-image-selected")
        .forEach((image) => {
          image.classList.remove("email-editor-image-selected");
        });
      documentCopy.querySelector("body")?.removeAttribute("contenteditable");
      documentCopy.querySelector("body")?.removeAttribute("aria-label");
      const serialized = `${frameDocument.doctype ? "<!doctype html>" : ""}${documentCopy.outerHTML}`;
      const safeHtml = DOMPurify.sanitize(serialized, { WHOLE_DOCUMENT: true });

      lastEditedContentRef.current = safeHtml;
      onChangeRef.current?.(safeHtml);
    });
  };

  const currentUrl = showNavigationControls
    ? navigationHistoryRef.current[navigationIndexRef.current]
    : null;

  return (
    <div className="flex min-h-0 w-full max-w-full min-w-0 grow flex-col overflow-x-hidden">
      {showNavigationControls && (
        <div className="grid grid-cols-1 items-end gap-4 text-end sm:grid-cols-1 md:gap-6 xl:grid-cols-1">
          {/* <div>
            <h3 className="pl-5 pt-2 font-semibold">&nbsp;</h3>
          </div> */}
          <div className="flex items-end border-b border-gray-200 bg-white px-2 py-1 text-end dark:border-gray-700 dark:bg-gray-900">
            <button
              type="button"
              aria-label="Back in email preview"
              title="Back"
              disabled={!canGoBack}
              onClick={() => navigateHistory(-1)}
              className="flex size-8 items-center justify-center rounded text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-white/10"
            >
              <ArrowLeft size={16} />
            </button>
            <button
              type="button"
              aria-label="Forward in email preview"
              title="Forward"
              disabled={!canGoForward}
              onClick={() => navigateHistory(1)}
              className="flex size-8 items-center justify-center rounded text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-white/10"
            >
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
      <iframe
        key={frameVersion}
        ref={iframeRef}
        title="Email preview"
        src={currentUrl ?? undefined}
        srcDoc={currentUrl ? undefined : srcDoc}
        sandbox={editable || showNavigationControls ? "allow-same-origin" : ""}
        onLoad={handleLoad}
        className={`block w-full max-w-full min-w-0 grow border-0 bg-white ${fitToWidth ? "mx-auto" : ""} ${height}`}
      />
    </div>
  );
}
