import { useRef } from "react";

const payrollEmbedCss = `
  #yop .bar,
  #yop .compact {
    display: none !important;
  }
  #yop aside {
    display: block !important;
    width: 0 !important;
    padding: 0 !important;
    overflow: hidden !important;
    visibility: hidden !important;
    border: 0 !important;
  }
  #yop .grid {
    display: grid !important;
    grid-template-columns: 0 minmax(0, 1fr) !important;
  }
  #yop .wrap {
    min-width: 0 !important;
    width: 100% !important;
    padding: 0 24px 44px !important;
  }
  #yop .trail {
    min-height: 74px !important;
  }
  #yop .pad {
    padding: 28px !important;
  }
  #yop .person {
    grid-template-columns: minmax(170px, 1.5fr) 1fr .8fr .8fr auto !important;
  }
  #yop .tabs {
    padding: 0 20px !important;
  }
  #yop .two {
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  }
  #yop .three {
    grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
  }
  #yop .slip {
    max-width: none !important;
    width: 100% !important;
    overflow: visible !important;
  }
  #yop .slip .sheet {
    min-width: 0 !important;
  }
`;

export default function Payroll({
  screen,
}: {
  screen?: "payroll" | "payments";
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const applyPayrollLayout = () => {
    const frameDocument = iframeRef.current?.contentDocument;
    if (!frameDocument) return;

    let style = frameDocument.querySelector<HTMLStyleElement>(
      "#payroll-desktop-layout",
    );
    if (!style) {
      style = frameDocument.createElement("style");
      style.id = "payroll-desktop-layout";
      frameDocument.head.append(style);
    }
    style.textContent = payrollEmbedCss;

    const aside = frameDocument.querySelector<HTMLElement>("#yop aside");
    if (aside) {
      aside.style.display = "block";
      aside.style.width = "0";
      aside.style.padding = "0";
      aside.style.overflow = "hidden";
      aside.style.visibility = "hidden";
      aside.style.border = "0";
    }

    frameDocument.documentElement.style.width = "100%";
    frameDocument.documentElement.style.overflow = "visible";
    frameDocument.body.style.margin = "0";
    frameDocument.body.style.width = "100%";
    frameDocument.body.style.maxWidth = "none";

    window.requestAnimationFrame(() => {
      const grid = frameDocument.querySelector<HTMLElement>("#yop .grid");
      const main = grid?.querySelector<HTMLElement>("main");
      if (grid) {
        grid.style.display = "grid";
        grid.style.gridTemplateColumns = "0 minmax(0, 1fr)";
      }
      if (main) {
        main.style.minWidth = "0";
        main.style.width = "100%";
      }
      const wrap = frameDocument.querySelector<HTMLElement>("#yop .wrap");
      if (wrap) {
        wrap.style.width = "100%";
        wrap.style.maxWidth = "none";
      }

      const iframe = iframeRef.current;
      const yop = frameDocument.querySelector<HTMLElement>("#yop");
      const resizeIframe = () => {
        if (!iframe || !yop) return;
        iframe.style.height = `${Math.max(yop.scrollHeight, 715)}px`;
      };
      resizeIframe();

      const resizeObserver = frameDocument.defaultView?.ResizeObserver;
      if (resizeObserver && yop) {
        const observer = new resizeObserver(resizeIframe);
        observer.observe(yop);
      }
      const slip = frameDocument.querySelector<HTMLElement>("#yop .slip");
      if (slip) {
        slip.style.maxWidth = "none";
        slip.style.width = "100%";
        slip.style.overflow = "visible";
      }
    });
  };

  return (
    <iframe
      ref={iframeRef}
      title="Yatzar Payroll"
      src={`/Yatzar-Payroll.html?embed=6&screen=${screen ?? "payroll"}`}
      onLoad={applyPayrollLayout}
      style={{
        width: "100%",
        maxWidth: "none",
        height: "auto",
        minHeight: 715,
        overflow: "visible",
      }}
      className="block border-0"
    />
  );
}
