import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type { Lesson } from "../game/catalog";
import { icon, setIconLabel } from "./icons";
import { t } from "../i18n";

const ZOOMS = [1, 1.5, 2, 3];
const MAX_DPR = 2;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function iconButton(name: "arrow-left" | "zoom-in" | "zoom-out" | "maximize", label: string) {
  const button = el("button", "icon-button");
  button.type = "button";
  button.innerHTML = icon(name, 22);
  button.setAttribute("aria-label", label);
  return button;
}

// pdf.js si carica solo qui: il bundle iniziale non cresce.
async function openPdf(url: string): Promise<PDFDocumentLoadingTask> {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs.getDocument({ url });
}

interface PageSlot {
  wrap: HTMLDivElement;
  canvas: HTMLCanvasElement;
  ratio: number; // altezza / larghezza
  task: RenderTask | null;
  drawnWidth: number;
}

export function renderPdfViewer(root: HTMLElement, lesson: Lesson, onBack: () => void): void {
  const page = el("div", "pdf-viewer");
  const back = iconButton("arrow-left", t("common.back"));
  const zoomOut = iconButton("zoom-out", t("pdf.zoomOut"));
  const zoomIn = iconButton("zoom-in", t("pdf.zoomIn"));
  const full = iconButton("maximize", t("pdf.fullscreen"));
  const counter = el("span", "pdf-viewer__counter", "");
  const bar = el("div", "pdf-viewer__bar");
  const tools = el("div", "pdf-viewer__tools");
  tools.append(counter, zoomOut, zoomIn, full);
  bar.append(
    back,
    el("span", "pdf-viewer__title", t("reference.lesson", { number: lesson.number })),
    tools,
  );
  const status = el("p", "menu__notice", t("common.loading"));
  const scroller = el("div", "pdf-viewer__pages");
  scroller.append(status);
  const heading = el("h1", "pdf-viewer__heading", lesson.name);
  page.append(bar, heading, scroller);

  let pdf: PDFDocumentProxy | null = null;
  let loading: PDFDocumentLoadingTask | null = null;
  let slots: PageSlot[] = [];
  let zoom = 1;
  let overlay = false;
  let disposed = false;
  let observer: IntersectionObserver | null = null;
  let resizeTimer = 0;

  const isFullscreen = () => overlay || document.fullscreenElement === page;

  function pageWidth(): number {
    return Math.max(120, (scroller.clientWidth - 2) * zoom);
  }

  async function draw(index: number): Promise<void> {
    const slot = slots[index];
    const doc = pdf;
    if (!doc || disposed) {
      return;
    }
    const width = Math.round(pageWidth());
    if (slot.drawnWidth === width) {
      return;
    }
    slot.task?.cancel();
    slot.drawnWidth = width;
    const pdfPage = await doc.getPage(index + 1);
    const base = pdfPage.getViewport({ scale: 1 });
    const scale = width / base.width;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const viewport = pdfPage.getViewport({ scale: scale * dpr });
    slot.canvas.width = Math.floor(viewport.width);
    slot.canvas.height = Math.floor(viewport.height);
    slot.canvas.style.width = `${width}px`;
    slot.canvas.style.height = `${Math.round(width * slot.ratio)}px`;
    const context = slot.canvas.getContext("2d");
    if (!context) {
      return;
    }
    slot.task = pdfPage.render({ canvas: slot.canvas, canvasContext: context, viewport });
    try {
      await slot.task.promise;
    } catch {
      // render annullato da un ridisegno più recente
    }
  }

  function layout(): void {
    const width = Math.round(pageWidth());
    slots.forEach((slot) => {
      slot.wrap.style.width = `${width}px`;
      slot.wrap.style.height = `${Math.round(width * slot.ratio)}px`;
      slot.drawnWidth = 0;
      slot.task?.cancel();
    });
    observer?.disconnect();
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            void draw(slots.findIndex((slot) => slot.wrap === entry.target));
          }
        }
      },
      { root: scroller, rootMargin: "100% 0px" },
    );
    slots.forEach((slot) => observer?.observe(slot.wrap));
  }

  function updateCounter(): void {
    if (slots.length === 0) {
      return;
    }
    const middle = scroller.getBoundingClientRect().top + scroller.clientHeight / 2;
    let current = 0;
    slots.forEach((slot, index) => {
      if (slot.wrap.getBoundingClientRect().top <= middle) {
        current = index;
      }
    });
    counter.textContent = `${current + 1} / ${slots.length}`;
  }

  function relayout(): void {
    if (slots.length > 0) {
      layout();
    }
  }

  function setZoom(next: number): void {
    zoom = next;
    zoomOut.disabled = zoom === ZOOMS[0];
    zoomIn.disabled = zoom === ZOOMS[ZOOMS.length - 1];
    scroller.classList.toggle("pdf-viewer__pages--zoomed", zoom > 1);
    relayout();
  }

  function syncFullscreenUi(): void {
    const on = isFullscreen();
    page.classList.toggle("pdf-viewer--full", on);
    page.classList.toggle("pdf-viewer--overlay", overlay);
    document.body.classList.toggle("no-scroll", overlay);
    full.innerHTML = icon(on ? "minimize" : "maximize", 22);
    full.setAttribute("aria-label", t(on ? "pdf.exitFullscreen" : "pdf.fullscreen"));
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(relayout, 150);
  }

  async function toggleFullscreen(): Promise<void> {
    if (isFullscreen()) {
      overlay = false;
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => undefined);
      }
      syncFullscreenUi();
      return;
    }
    if (page.requestFullscreen) {
      try {
        await page.requestFullscreen();
        return; // syncFullscreenUi parte da fullscreenchange
      } catch {
        // ripiego: overlay
      }
    }
    overlay = true;
    syncFullscreenUi();
  }

  const onFullscreenChange = () => syncFullscreenUi();
  const onResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(relayout, 150);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && overlay) {
      void toggleFullscreen();
    }
  };

  function dispose(): void {
    disposed = true;
    observer?.disconnect();
    slots.forEach((slot) => slot.task?.cancel());
    window.clearTimeout(resizeTimer);
    document.removeEventListener("fullscreenchange", onFullscreenChange);
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", onResize);
    document.body.classList.remove("no-scroll");
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    void loading?.destroy();
  }

  back.addEventListener("click", () => {
    dispose();
    onBack();
  });
  zoomOut.addEventListener("click", () => {
    const index = ZOOMS.indexOf(zoom);
    setZoom(ZOOMS[Math.max(0, index - 1)]);
  });
  zoomIn.addEventListener("click", () => {
    const index = ZOOMS.indexOf(zoom);
    setZoom(ZOOMS[Math.min(ZOOMS.length - 1, index + 1)]);
  });
  full.addEventListener("click", () => void toggleFullscreen());
  scroller.addEventListener("scroll", updateCounter, { passive: true });
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize);
  zoomOut.disabled = true;

  root.replaceChildren(page);
  window.scrollTo(0, 0);

  openPdf(lesson.url)
    .then(async (task) => {
      loading = task;
      const doc = await task.promise;
      if (disposed) {
        void task.destroy();
        return;
      }
      pdf = doc;
      const built: PageSlot[] = [];
      for (let number = 1; number <= doc.numPages; number++) {
        const pdfPage = await doc.getPage(number);
        const base = pdfPage.getViewport({ scale: 1 });
        const wrap = el("div", "pdf-viewer__page");
        const canvas = el("canvas");
        wrap.append(canvas);
        built.push({ wrap, canvas, ratio: base.height / base.width, task: null, drawnWidth: 0 });
      }
      if (disposed) {
        return;
      }
      slots = built;
      scroller.replaceChildren(...slots.map((slot) => slot.wrap));
      layout();
      updateCounter();
    })
    .catch(() => {
      status.textContent = t("pdf.failed");
      const link = el("a", "button button--secondary", "");
      setIconLabel(link, "download", t("pdf.open"));
      link.href = lesson.url;
      link.target = "_blank";
      link.rel = "noopener";
      scroller.append(link);
    });
}
