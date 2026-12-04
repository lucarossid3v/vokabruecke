import type { Block, Inline } from "../game/reference";
import { lessonGroups, loadReference, referenceGroups } from "../game/catalog";
import { icon, type IconName } from "./icons";
import { t } from "../i18n";
import { renderPdfViewer } from "./pdf-viewer";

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

function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const element = el("button", className, text);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

function inline(parent: HTMLElement, parts: Inline[]): void {
  for (const part of parts) {
    parent.append(part.bold ? el("strong", undefined, part.text) : part.text);
  }
}

function renderBlock(block: Block): HTMLElement {
  if (block.type === "heading") {
    return el(block.level === 1 ? "h1" : "h2", "reference__heading", block.text);
  }
  if (block.type === "paragraph") {
    const paragraph = el("p", "reference__text");
    inline(paragraph, block.inline);
    return paragraph;
  }
  if (block.type === "list") {
    const list = el("ul", "reference__list");
    for (const item of block.items) {
      const row = el("li");
      inline(row, item);
      list.append(row);
    }
    return list;
  }
  const wrapper = el("div", "reference__table-wrap");
  const table = el("table", "reference__table");
  const head = el("tr");
  for (const cell of block.head) {
    const th = el("th");
    inline(th, cell);
    head.append(th);
  }
  const thead = el("thead");
  thead.append(head);
  table.append(thead);
  const body = el("tbody");
  for (const row of block.rows) {
    const tr = el("tr");
    for (const cell of row) {
      const td = el("td");
      inline(td, cell);
      tr.append(td);
    }
    body.append(tr);
  }
  table.append(body);
  wrapper.append(table);
  return wrapper;
}

function iconSpan(className: string, name: IconName, size?: number): HTMLSpanElement {
  const span = el("span", className);
  span.innerHTML = icon(name, size);
  return span;
}

function backButton(onClick: () => void): HTMLButtonElement {
  const back = button("icon-button", "", onClick);
  back.innerHTML = icon("arrow-left", 24);
  back.setAttribute("aria-label", t("common.back"));
  return back;
}

// Nell'elenco il titolo è quello della sezione; in un documento il titolo è il suo `#`,
// e la barra mostra solo il gruppo.
function bar(back: HTMLButtonElement, title: string, heading = true): HTMLElement {
  const header = el("div", "menu__bar");
  header.append(
    back,
    el(heading ? "h1" : "span", heading ? "menu__mode-title" : "menu__bar-label", title),
  );
  return header;
}

function show(root: HTMLElement, content: HTMLElement): void {
  root.replaceChildren(content);
  window.scrollTo(0, 0);
}

export function renderReferenceDoc(root: HTMLElement, id: string, onBack: () => void): void {
  const doc = loadReference(id);
  const page = el("div", "menu reference");
  page.append(bar(backButton(onBack), t("reference.title"), false));
  if (!doc) {
    page.append(el("p", "menu__notice", t("reference.notFound")));
  } else {
    page.append(...doc.blocks.map(renderBlock));
  }
  show(root, page);
}

export function renderReferenceList(root: HTMLElement, onBack: () => void): void {
  const page = el("div", "menu");
  page.append(bar(backButton(onBack), t("reference.title")));
  for (const group of referenceGroups()) {
    const section = el("section", "menu__section");
    section.append(el("h2", "section-title", group.title));
    const list = el("ul", "list-group");
    for (const doc of group.docs) {
      const item = el("li");
      const row = button("list-item", "", () =>
        renderReferenceDoc(root, doc.id, () => renderReferenceList(root, onBack)),
      );
      row.append(
        iconSpan("list-item__lead", "book-open"),
        el("span", "list-item__text", doc.name),
        iconSpan("chevron", "chevron-right"),
      );
      item.append(row);
      list.append(item);
    }
    section.append(list);
    page.append(section);
  }
  for (const group of lessonGroups()) {
    const section = el("section", "menu__section");
    section.append(el("h2", "section-title", t("reference.lessons", { group: group.title })));
    const list = el("ul", "list-group");
    for (const lesson of group.lessons) {
      const item = el("li");
      const row = button("list-item", "", () =>
        renderPdfViewer(root, lesson, () => renderReferenceList(root, onBack)),
      );
      const text = el("span", "list-item__text list-item__text--stacked");
      text.append(
        el("span", undefined, lesson.name),
        el("span", "list-item__meta", t("reference.lesson", { number: lesson.number })),
      );
      row.append(
        iconSpan("list-item__lead", "file-text"),
        text,
        iconSpan("chevron", "chevron-right"),
      );
      item.append(row);
      list.append(item);
    }
    section.append(list);
    page.append(section);
  }
  show(root, page);
}
