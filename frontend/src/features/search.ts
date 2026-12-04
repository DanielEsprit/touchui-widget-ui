/*
 * Dialog property search
 *
 * Adds a search box to the header of every dialog touch-widget-ui renders. Typing a query lists
 * the matching fields on a "Search" tab. The results are the real fields, moved into the list
 * (with a marker left where each came from), so they can be authored there and are submitted
 * with the form as usual. Each result has a breadcrumb of where the field lives in the dialog;
 * clicking it puts every field back, opens the tabs/accordion items on the way to that field,
 * scrolls to it and outlines it.
 *
 * Matches on the field label, its property name (./title) and its description. Every word of
 * the query must match. Fields inside multifield items are not listed on their own; the
 * multifield they belong to is.
 *
 * Turn it off with TouchWidgetUI.config.search = false.
 */
import { config, warn } from "../core/namespace";
import { util } from "../core/util";
import { coral, onDialogForms, type CoralAccordionItem, type CoralPanel, type CoralTab, type CoralTabView } from "../core/coral";

const HIGHLIGHT_MS = 6000;
const DEBOUNCE_MS = 150;

interface Crumb {
    label: string;
    tab?: CoralTab;
    item?: CoralAccordionItem;
}

export interface SearchEntry {
    wrapper: HTMLElement;
    label: string;
    name: string;
    crumbs: Crumb[];
    haystack: string;
}

function text(el: Element | null | undefined): string {
    return el ? String(el.textContent || "").replace(/\s+/g, " ").trim() : "";
}

function childrenByTag(parent: Element | null | undefined, tag: string): HTMLElement[] {
    return parent ? (Array.from(parent.children) as HTMLElement[]).filter((c) => c.tagName === tag) : [];
}

/** The property a field saves to, e.g. "./title" (Sling @hints and the charset are ignored). */
export function fieldName(wrapper: Element): string {
    // a multifield saves under its own name, not the names of the fields in its items
    const multifield = wrapper.querySelector(":scope > coral-multifield");
    if (multifield && multifield.getAttribute("data-granite-coral-multifield-name")) {
        return multifield.getAttribute("data-granite-coral-multifield-name")!;
    }
    for (const el of Array.from(wrapper.querySelectorAll("[name]"))) {
        const name = el.getAttribute("name");
        if (name && name.indexOf("@") < 0 && name !== "_charset_") {
            return name;
        }
    }
    return "";
}

export function fieldLabel(wrapper: Element): string {
    let label = text(wrapper.querySelector(":scope > .coral-Form-fieldlabel, :scope > label"));
    if (!label) {
        // checkbox / switch: the text is the control's own label
        label = text(wrapper.querySelector("coral-checkbox-label, coral-switch-label"));
    }
    return label || fieldName(wrapper) || util.t("Field");
}

function fieldDescription(wrapper: Element): string {
    const own = wrapper.querySelector(":scope > coral-tooltip, :scope > .coral-Form-fieldDescription");
    if (own) {
        return text(own);
    }
    // an opened tooltip has moved to <body>; its icon still points at it
    const icon = wrapper.querySelector(":scope > .coral-Form-fieldinfo[aria-describedby]");
    const id = icon && icon.getAttribute("aria-describedby");
    return text(id ? wrapper.ownerDocument.getElementById(id) : null);
}

/**
 * Labels and property names of the fields inside a multifield's items (from its item template,
 * so an empty multifield matches too). Lets "item title" find the multifield that holds it.
 */
function multifieldTerms(wrapper: Element): string {
    const multifield = wrapper.querySelector(":scope > coral-multifield");
    if (!multifield) {
        return "";
    }
    const terms: string[] = [];
    multifield.querySelectorAll("template").forEach((template) => {
        const root: ParentNode = template.content || template;
        root.querySelectorAll(".coral-Form-fieldlabel, coral-checkbox-label, label").forEach((l) => terms.push(text(l)));
        root.querySelectorAll("[name]").forEach((el) => terms.push(el.getAttribute("name") || ""));
    });
    return terms.join(" ");
}

/** The tab that shows a given panel: same position in the tablist as the panel in the panelstack. */
function tabForPanel(panel: HTMLElement): CoralTab | null {
    const tabView = panel.parentElement && panel.parentElement.parentElement;
    if (!tabView || tabView.tagName !== "CORAL-TABVIEW") {
        return null;
    }
    const index = childrenByTag(panel.parentElement, "CORAL-PANEL").indexOf(panel);
    const tabList = childrenByTag(tabView, "CORAL-TABLIST")[0];
    return (childrenByTag(tabList, "CORAL-TAB")[index] as CoralTab) || null;
}

/**
 * Where a field sits in the dialog, outermost first: tabs, accordion items and fieldsets.
 * Each step keeps the element that has to be opened to reveal the field.
 */
export function crumbsFor(wrapper: HTMLElement, root: Element): Crumb[] {
    const crumbs: Crumb[] = [];
    for (let el = wrapper.parentElement; el && el !== root; el = el.parentElement) {
        if (el.tagName === "CORAL-PANEL") {
            const tab = tabForPanel(el);
            if (tab) {
                crumbs.unshift({ label: text(tab.querySelector("coral-tab-label")) || util.t("Tab"), tab });
            }
        } else if (el.tagName === "CORAL-ACCORDION-ITEM") {
            crumbs.unshift({ label: text(el.querySelector("coral-accordion-item-label")) || util.t("Section"), item: el as CoralAccordionItem });
        } else if (el.classList.contains("coral-Form-fieldset")) {
            const legend = text(el.querySelector(":scope > .coral-Form-fieldset-legend, :scope > legend"));
            if (legend) {
                crumbs.unshift({ label: legend });
            }
        }
    }
    return crumbs;
}

/** One search per dialog form. */
export class DialogSearch {
    readonly form: HTMLFormElement;
    readonly content: HTMLElement;
    input!: HTMLInputElement;
    list!: HTMLElement;
    tab: CoralTab | null = null;
    panel: CoralPanel | null = null;
    query = "";
    private moved: Array<{ wrapper: HTMLElement; marker: Comment }> = [];
    private timer: ReturnType<typeof setTimeout> | undefined;
    private highlighted: HTMLElement | null = null;
    private highlightTimer: ReturnType<typeof setTimeout> | undefined;
    private lastTab: CoralTab | null = null;
    private readonly tabView: CoralTabView | null;

    constructor(form: HTMLFormElement) {
        this.form = form;
        this.content = form.querySelector<HTMLElement>(".cq-dialog-content")!;
        this.tabView = (childrenByTag(this.content, "CORAL-TABVIEW")[0] as CoralTabView) || null;
        this.buildInput();
        this.buildPanel();
    }

    private buildInput(): void {
        const header = this.form.querySelector("coral-dialog-header");
        const box = document.createElement("div");
        box.className = "twu-Search";
        box.setAttribute("role", "search");
        box.innerHTML =
            "<coral-icon icon=\"search\" size=\"XS\" class=\"twu-Search-icon\" aria-hidden=\"true\"></coral-icon>" +
            "<input type=\"search\" class=\"twu-Search-input\" autocomplete=\"off\" spellcheck=\"false\"" +
            " placeholder=\"" + util.esc(util.t("Search properties")) + "\"" +
            " aria-label=\"" + util.esc(util.t("Search dialog properties")) + "\">";
        (header || this.form).appendChild(box);
        this.input = box.querySelector("input")!;

        // the header is the dialog's drag handle: keep clicks in the box from starting a drag
        ["mousedown", "pointerdown", "touchstart"].forEach((type) => {
            box.addEventListener(type, (e) => e.stopPropagation());
        });

        this.input.addEventListener("input", () => {
            clearTimeout(this.timer);
            this.timer = setTimeout(() => this.search(this.input.value), DEBOUNCE_MS);
        });
        this.input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault(); // never submit the dialog from here
                clearTimeout(this.timer);
                this.search(this.input.value);
            } else if (e.key === "Escape" && this.input.value) {
                e.preventDefault();
                e.stopPropagation(); // clear the search, don't close the dialog
                this.input.value = "";
                this.search("");
            }
        });
    }

    /** The results live on a "Search" tab placed first in the dialog's tabs (hidden until used). */
    private buildPanel(): void {
        this.list = document.createElement("div");
        this.list.className = "twu-SearchPanel";

        const tabList = this.tabView && this.tabView.tabList;
        const panelStack = this.tabView && this.tabView.panelStack;
        if (!tabList || !panelStack) {
            // no top-level tabs: show the results above the dialog content instead
            this.content.insertBefore(this.list, this.content.firstChild);
            this.list.hidden = true;
            return;
        }

        this.tab = tabList.items.add({ label: { innerHTML: util.esc(util.t("Search")) }, icon: "search" }, tabList.items.first());
        this.panel = panelStack.items.add({}, panelStack.items.first());
        this.tab.classList.add("twu-SearchTab");
        this.panel.classList.add("twu-SearchTabPanel");
        this.tab.hidden = true;
        this.panel.content.appendChild(this.list);

        tabList.addEventListener("coral-tablist:change", (e) => {
            const selected = (e as CustomEvent).detail && (e as CustomEvent).detail.selection as CoralTab;
            if (selected === this.tab) {
                if (!this.moved.length && this.query) {
                    this.search(this.query);
                }
            } else {
                this.lastTab = selected;
                if (this.moved.length) {
                    this.restore(); // leaving the results puts every field back
                }
            }
        });
        this.lastTab = tabList.selectedItem;
    }

    /**
     * Every field the search can list: top-level field wrappers, not inside a multifield item,
     * hidden by show/hide or by renderHidden.
     */
    candidates(): HTMLElement[] {
        return Array.from(this.content.querySelectorAll<HTMLElement>(".coral-Form-fieldwrapper")).filter((wrapper) =>
            !this.list.contains(wrapper) &&
            !(wrapper.parentElement && wrapper.parentElement.closest(".coral-Form-fieldwrapper")) &&
            !wrapper.closest("coral-multifield-item, .hide, .foundation-layout-util-hidden, .twu-renderHidden"));
    }

    /** Put every listed field back where it came from. */
    restore(): void {
        this.moved.forEach((entry) => {
            if (entry.marker.parentNode) {
                entry.marker.parentNode.replaceChild(entry.wrapper, entry.marker);
            }
        });
        this.moved = [];
        this.list.innerHTML = "";
    }

    search(query: string): SearchEntry[] {
        this.query = String(query || "").trim();
        this.restore();

        const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
        if (!words.length) {
            this.close();
            return [];
        }

        // describe every field from where it sits now, before any of them move
        const results = this.candidates().map((wrapper) => {
            const label = fieldLabel(wrapper);
            const name = fieldName(wrapper);
            return {
                wrapper, label, name,
                crumbs: crumbsFor(wrapper, this.content),
                haystack: [label, name, fieldDescription(wrapper), multifieldTerms(wrapper)].join(" ").toLowerCase()
            };
        }).filter((entry) => words.every((word) => entry.haystack.indexOf(word) >= 0));

        const summary = document.createElement("p");
        summary.className = "twu-SearchPanel-summary";
        summary.textContent = results.length
            ? results.length + " " + util.t(results.length === 1 ? "property matches" : "properties match") + " “" + this.query + "”"
            : util.t("No properties match") + " “" + this.query + "”";
        this.list.appendChild(summary);

        results.forEach((entry) => this.list.appendChild(this.renderResult(entry)));
        this.open(results.length);
        return results;
    }

    private renderResult(entry: SearchEntry): HTMLElement {
        const section = document.createElement("section");
        section.className = "twu-SearchResult";

        const head = document.createElement("div");
        head.className = "twu-SearchResult-head";

        const crumbs = document.createElement("button");
        crumbs.type = "button";
        crumbs.className = "twu-SearchResult-crumbs";
        crumbs.title = util.t("Show this field in the dialog");
        const steps = entry.crumbs.map((c) => c.label).concat(entry.label);
        crumbs.innerHTML = steps.map((label, i) =>
            "<span class=\"twu-Crumb" + (i === steps.length - 1 ? " twu-Crumb--field" : "") + "\">" + util.esc(label) + "</span>"
        ).join("");
        crumbs.addEventListener("click", () => this.reveal(entry));
        head.appendChild(crumbs);

        if (entry.name) {
            const name = document.createElement("code");
            name.className = "twu-SearchResult-name";
            name.textContent = entry.name;
            head.appendChild(name);
        }
        section.appendChild(head);

        // move the real field into the result, leaving a marker so it can go back
        const slot = document.createElement("div");
        slot.className = "twu-SearchResult-field";
        const marker = document.createComment("touch-widget-ui search: " + (entry.name || entry.label));
        entry.wrapper.parentNode!.insertBefore(marker, entry.wrapper);
        slot.appendChild(entry.wrapper);
        this.moved.push({ wrapper: entry.wrapper, marker });
        section.appendChild(slot);
        return section;
    }

    private open(count: number): void {
        if (this.tab && this.panel) {
            this.tab.label.textContent = util.t("Search") + " (" + count + ")";
            this.tab.hidden = false;
            if (!this.tab.selected) {
                this.tab.selected = true;
            }
            this.panel.content.scrollTop = 0;
        } else {
            this.list.hidden = false;
            this.content.classList.add("twu-is-searching");
        }
    }

    private close(): void {
        if (this.tab) {
            if (this.tab.selected && this.lastTab && this.lastTab !== this.tab) {
                this.lastTab.selected = true;
            }
            this.tab.hidden = true;
        } else {
            this.list.hidden = true;
            this.content.classList.remove("twu-is-searching");
        }
    }

    /** Put the field back, open every tab / accordion item on the way to it, scroll to it and outline it. */
    reveal(entry: SearchEntry): void {
        const wrapper = entry.wrapper;
        this.restore();
        if (!this.tab) {
            this.list.hidden = true;
            this.content.classList.remove("twu-is-searching");
        }

        entry.crumbs.forEach((crumb) => {
            if (crumb.tab && !crumb.tab.selected) {
                crumb.tab.selected = true;
            }
            if (crumb.item && !crumb.item.selected) {
                crumb.item.selected = true; // Coral 3 accordion items open with "selected"
            }
        });

        // let Coral show the panels before measuring
        requestAnimationFrame(() => requestAnimationFrame(() => {
            wrapper.scrollIntoView({ block: "center", behavior: "smooth" });
            this.highlight(wrapper);
        }));
    }

    private highlight(wrapper: HTMLElement): void {
        if (this.highlighted) {
            this.highlighted.classList.remove("twu-is-located");
        }
        clearTimeout(this.highlightTimer);
        // restart the animation if the same field is located twice
        wrapper.classList.remove("twu-is-located");
        void wrapper.offsetWidth;
        wrapper.classList.add("twu-is-located");
        this.highlighted = wrapper;
        this.highlightTimer = setTimeout(() => {
            wrapper.classList.remove("twu-is-located");
            if (this.highlighted === wrapper) {
                this.highlighted = null;
            }
        }, HIGHLIGHT_MS);
    }
}

/** Attach a search to a rendered dialog form once Coral has upgraded its tabs. */
export function attachSearch(form: HTMLFormElement): void {
    if (!config.search || !form || form.hasAttribute("data-twu-search")) {
        return;
    }
    form.setAttribute("data-twu-search", "");
    const start = () => {
        try {
            (form as any).twuSearch = new DialogSearch(form);
        } catch (e) {
            warn("search could not start", e);
        }
    };
    const tabView = form.querySelector(".cq-dialog-content > coral-tabview");
    const c = coral();
    if (tabView && c && c.commons && c.commons.ready) {
        c.commons.ready(tabView, start);
    } else {
        start();
    }
}

export function installSearch(): void {
    onDialogForms("data-twu-search", attachSearch);
}
