/*
 * "Insert value from context": right-click a text field in a dialog (or in a console that opts in
 * with data-twu-tokens) and pick a value from a context. Choosing a value inserts its reference,
 *
 *     ${namespace:key}      e.g. ${design:token.forms.title.padding}
 *
 * at the caret. The reference is what is saved; the server replaces it with the value when the
 * page is rendered (ContextValueFilter). Fields that hold references show the values
 * they stand for, as links laid over the field, also while they are edited (editor.ts).
 *
 * The contexts are an open set: the server offers every OSGi service that implements
 * com.touchuiplus.contexts.ValueContext (design tokens are one of them), and this menu
 * lists them (GET /bin/twu-value-contexts/context.json). A clientlib can add or override a context
 * in the browser with ValueContexts.register(...). See docs/value-contexts.md.
 *
 * Shift + right-click opens the browser's own menu.
 */
import { log } from "./log";
import { TextField, TokenEditor } from "./editor";
import { attachRich, insertRich, isRichField, patchEditor, richSelection, richTokens, selectToken } from "./richtext";
import { isColorValue, pagePath } from "@shared/values";
import { baseReference, contextReference, isContextReference, isTransformChain, parseReferences, parseTransforms, referencePattern,
    transformText } from "@shared/references";
import { ServerItem, listContexts, listTransforms, loadListing, resolveValues } from "./server";

/** A source of values for the menu. */
export interface ValueContext {
    /** The namespace of its references: ${id:key}. */
    id: string;
    title: string;
    icon: string;
    description?: string;
    /** Whether it may have values for a piece of content (default: yes). */
    active?: boolean;
    /** The values for a field (path: the content the field belongs to, a page or a /conf path). Default: the server's listing. */
    load?(path: string | null): Promise<ContextValues>;
    /** The values of references to it (by reference as written). Default: the server resolves them. */
    resolve?(path: string | null, refs: string[]): Promise<Record<string, string>>;
}

export interface ContextValues {
    /** Shown above the list, e.g. "Brand v2". */
    source: string;
    /** Shown when there are no values. */
    empty: string;
    items: ContextItem[];
}

export interface ContextItem {
    /** What is inserted: the reference. */
    insert: string;
    label: string;
    value: string;
    type?: string;
    description?: string;
    group?: string;
}

/** Contexts registered in the browser, by namespace: they add to (or take over from) the server's. */
const registered: Record<string, ContextRegistration> = {};

/** What a clientlib registers: a whole context, or only what differs from the server's. */
export type ContextRegistration = Partial<ValueContext> & { id: string };

/**
 * Add a context in the browser, or change how one the server offers is listed or resolved
 * (give only what differs: { id: "design", title: "Tokens" }). Its id is the namespace.
 */
export function registerContext(context: ContextRegistration): void {
    if (!/^[a-z][a-z0-9_-]{0,63}$/.test(context.id || "")) {
        throw new Error("A value context id is its namespace: a lowercase letter, then lowercase letters, digits, - or _ (" + context.id + ")");
    }
    registered[context.id] = context;
}

function serverValues(namespace: string, path: string | null): Promise<ContextValues> {
    return loadListing(namespace, path).then((l) => ({
        source: l.source || "",
        empty: l.empty || "Nothing to insert here.",
        items: (l.items || []).map((i: ServerItem) => ({
            insert: i.reference || contextReference(namespace, i.key),
            label: i.label || i.key,
            value: i.value,
            type: i.type,
            description: i.description,
            group: i.group
        }))
    }));
}

/** The contexts for a piece of content: the server's, with the browser's registrations merged in. */
export function contextsFor(path: string | null): Promise<ValueContext[]> {
    return listContexts(path).then((server) => {
        const out: ValueContext[] = server.map((c) => ({
            title: c.title,
            icon: c.icon || "brackets",
            description: c.description,
            active: c.active !== false,
            ...(registered[c.namespace] || {}),
            id: c.namespace
        }));
        Object.keys(registered).forEach((id) => {
            if (!out.some((c) => c.id === id)) {
                out.push({ title: id, icon: "brackets", ...registered[id] });
            }
        });
        return out;
    });
}

function valuesOf(context: ValueContext, path: string | null): Promise<ContextValues> {
    return context.load ? context.load(path) : serverValues(context.id, path);
}

/** The values of references (any namespace) for a piece of content, by reference as written. */
export function referenceValues(path: string | null, refs: string[]): Promise<Record<string, string>> {
    const own = refs.filter((r) => {
        const p = parseReferences(r)[0];
        return p && registered[p.namespace] && registered[p.namespace].resolve;
    });
    const rest = refs.filter((r) => own.indexOf(r) < 0);
    const byNamespace: Record<string, string[]> = {};
    own.forEach((r) => {
        const ns = parseReferences(r)[0].namespace;
        (byNamespace[ns] = byNamespace[ns] || []).push(r);
    });
    return Promise.all([resolveValues(path, rest)].concat(Object.keys(byNamespace).map((ns) =>
        registered[ns].resolve!(path, byNamespace[ns]).catch((err) => {
            log("Values of " + ns + " references not loaded", err);
            return {} as Record<string, string>;
        })))).then((parts) => Object.assign({}, ...parts));
}

// ------------------------------------------------------------------ which fields, which content

const TEXT_TYPES = ["", "text", "search", "url", "email", "tel"];

/** The editable text control at an element, or null. */
export function textControl(target: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | HTMLElement | null {
    const el = target instanceof Element ? target : null;
    if (!el) {
        return null;
    }
    // the text laid over a field stands for that field
    const over = el.closest(".twu-Ctx-overlay");
    const field = over ? overlayFields.get(over) || null : el.closest("input, textarea, [contenteditable='true'], [contenteditable='']") as HTMLElement | null;
    if (!field || !inScope(field)) {
        return null;
    }
    if (field instanceof HTMLInputElement) {
        return TEXT_TYPES.indexOf((field.getAttribute("type") || "").toLowerCase()) >= 0 && !field.readOnly && !field.disabled ? field : null;
    }
    if (field instanceof HTMLTextAreaElement) {
        return !field.readOnly && !field.disabled ? field : null;
    }
    return field;
}

function inScope(field: Element): boolean {
    if (field.closest("[data-twu-tokens='off'], .twu-Ctx")) {
        return false;
    }
    return !!field.closest("[data-twu-tokens], .cq-dialog, coral-dialog.cq-Dialog, .cq-dialog-floating, form.cq-dialog");
}

/** The content a field belongs to: a data-twu-tokens path, the dialog's content, or the page being edited. */
export function contentPathOf(field: Element): string | null {
    const scoped = field.closest("[data-twu-tokens]");
    const value = scoped && scoped.getAttribute("data-twu-tokens");
    if (value && value !== "on" && value !== "off") {
        return value;
    }
    const form = field.closest("form") as HTMLFormElement | null;
    const action = form ? form.getAttribute("action") || "" : "";
    const m = /^(\/content\/[^?#]*?)(?:\/jcr:content|\/_jcr_content)(?:[/?#.]|$)/.exec(action) || /^(\/content\/[^?#.]*)/.exec(action);
    if (m) {
        return decodeURI(m[1]);
    }
    return pagePath();
}

// ------------------------------------------------------------------ inserting

/**
 * Insert at the caret (replacing the selection). The whole value is replaced instead when the
 * field holds one value that is a reference, or when it is marked data-twu-tokens-replace
 * (fields that take a single value, such as a colour).
 */
function insertText(field: HTMLElement, text: string): void {
    if (!isTextField(field)) {
        insertRich(field, text);
        return;
    }
    const whole = isContextReference(field.value) || !!field.closest("[data-twu-tokens-replace]");
    const start = whole ? 0 : field.selectionStart === null ? field.value.length : field.selectionStart;
    const end = whole ? field.value.length : field.selectionEnd === null ? start : field.selectionEnd;
    const editor = liveEditor(field);
    if (editor) {
        editor.pull();
        editor.replace(start, end, text);
        editor.committed();
        field.dispatchEvent(new Event("change", { bubbles: true }));
        return;
    }
    field.focus();
    field.setRangeText(text, start, end, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    // straight on as the token's value, with the caret after it
    showValues(field);
    if (isFocused(field)) {
        field.blur();
    }
}

// ------------------------------------------------------------------ the menu

let menu: HTMLElement | null = null;
let lastSelection: { field: HTMLElement; start: number | null; end: number | null; range: (() => void) | null } | null = null;

function close(): void {
    hideTip();
    if (menu) {
        menu.remove();
        menu = null;
    }
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("mousedown", onOutside, true);
    window.removeEventListener("blur", close);
}

function onKey(e: KeyboardEvent): void {
    if (e.key === "Escape" && menu) {
        e.preventDefault();
        e.stopPropagation();
        close();
        restore();
    }
}

function onOutside(e: MouseEvent): void {
    if (menu && !menu.contains(e.target as Node)) {
        close();
    }
}

function esc(value: unknown): string {
    return String(value === undefined || value === null ? "" : value)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function swatch(value: string, type?: string): string {
    return isColorValue(value, type) ? "<span class='twu-Ctx-swatch' style='background:" + esc(value) + "'></span>" : "";
}

function place(el: HTMLElement, x: number, y: number): void {
    el.style.left = "0px";
    el.style.top = "0px";
    const r = el.getBoundingClientRect();
    el.style.left = Math.max(4, Math.min(x, window.innerWidth - r.width - 4)) + "px";
    el.style.top = Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) + "px";
}

function remember(field: HTMLElement): void {
    if (isTextField(field)) {
        const editor = liveEditor(field);
        if (editor && editor.active) {
            field.setSelectionRange(...editor.selection());
        }
        lastSelection = { field, start: field.selectionStart, end: field.selectionEnd, range: null };
    } else {
        const sel = window.getSelection();
        const range = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
        const again = range && (() => { sel!.removeAllRanges(); sel!.addRange(range); });
        lastSelection = { field, start: null, end: null, range: isRichField(field) ? richSelection(field) : again };
    }
}

function restore(): HTMLElement | null {
    if (!lastSelection) {
        return null;
    }
    const { field, start, end, range } = lastSelection;
    if (isTextField(field) && start !== null) {
        select(field, start, end === null ? start : end);
        return field;
    }
    field.focus();
    if (range) {
        range();
    }
    return field;
}

/**
 * Keep the menu's clicks and keys from the page: a rich text editor listens on the document, ends
 * at a click outside it, and would take the Enter that chose a value as its own.
 */
function keepEvents(el: HTMLElement): void {
    ["click", "keydown", "keypress"].forEach((type) => el.addEventListener(type, (e) => e.stopPropagation()));
}

/** An item another product adds to the menu. */
export interface MenuItem {
    icon: string;
    title: string;
    /** Why it cannot be used now; shown as its tooltip. */
    disabled?: string;
    /** It opens another window. */
    more?: boolean;
    run(x: number, y: number): void;
}

/** Ask the page for more items: "twu-context-menu" bubbles from the clicked element, and listeners add to detail.items. */
function moreItems(target: Element): MenuItem[] {
    const items: MenuItem[] = [];
    if (inScope(target)) {
        target.dispatchEvent(new CustomEvent("twu-context-menu", { bubbles: true, detail: { items } }));
    }
    return items;
}

/** Step 1: the small menu at the pointer. Without a text field there are only the added items. */
export function openMenu(field: HTMLElement | null, x: number, y: number, more: MenuItem[] = []): void {
    close();
    lastSelection = null;
    if (field) {
        remember(field);
    }
    menu = document.createElement("div");
    menu.className = "twu-Ctx twu-Ctx-menu";
    menu.setAttribute("role", "menu");
    const chevron = "<coral-icon icon='chevronRight' size='XS' class='twu-Ctx-chev'></coral-icon>";
    menu.innerHTML = (field ? "<button type='button' role='menuitem' class='twu-Ctx-item' data-ctx='open'>" +
        "<coral-icon icon='brackets' size='XS'></coral-icon><span>Insert value from context</span>" + chevron + "</button>" : "") +
        more.map((item, n) => "<button type='button' role='menuitem' class='twu-Ctx-item' data-more='" + n + "'" +
            (item.disabled ? " disabled title='" + esc(item.disabled) + "'" : "") + "><coral-icon icon='" + esc(item.icon) + "' size='XS'></coral-icon><span>" +
            esc(item.title) + "</span>" + (item.more ? chevron : "") + "</button>").join("") +
        "<div class='twu-Ctx-hint'>Shift + right-click: browser menu</div>";
    keepEvents(menu);
    document.body.appendChild(menu);
    place(menu, x, y);
    const buttons = Array.from(menu.querySelectorAll<HTMLButtonElement>(".twu-Ctx-item")).filter((b) => !b.disabled);
    buttons.forEach((b, n) => {
        const item = more[Number(b.dataset.more)];
        const run = () => {
            if (item) {
                close();
                item.run(x, y);
            } else {
                openPicker(field!, x, y);
            }
        };
        b.addEventListener("click", run);
        b.addEventListener("keydown", (e) => {
            if (e.key === "ArrowRight" && (!item || item.more)) {
                run();
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                buttons[(n + (e.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length].focus();
            }
        });
    });
    buttons[0]?.focus();
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onOutside, true);
    window.addEventListener("blur", close);
}

/**
 * Step 2: the contexts and their values. current: the reference the field holds where the
 * picker was opened from (a value link under the field): it is highlighted, and the selection
 * (that reference) is what the chosen value replaces.
 */
export function openPicker(field: HTMLElement, x: number, y: number, contextId?: string, current?: string): void {
    close();
    remember(field);
    const path = contentPathOf(field);
    menu = document.createElement("div");
    menu.className = "twu-Ctx twu-Ctx-picker";
    menu.setAttribute("role", "dialog");
    menu.setAttribute("aria-label", "Insert value from context");
    menu.innerHTML = "<div class='twu-Ctx-head'><span class='twu-Ctx-title'>Insert value from context</span>" +
        "<button type='button' class='twu-Ctx-close' aria-label='Close'><coral-icon icon='close' size='XS'></coral-icon></button></div>" +
        "<div class='twu-Ctx-body'><nav class='twu-Ctx-contexts' role='tablist'></nav>" +
        "<div class='twu-Ctx-pane'><div class='twu-Ctx-intro'><coral-wait size='S'></coral-wait></div></div></div>";
    keepEvents(menu);
    document.body.appendChild(menu);
    place(menu, x, y);
    menu.querySelector(".twu-Ctx-close")!.addEventListener("click", () => {
        close();
        restore();
    });
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onOutside, true);
    const owner = menu;
    contextsFor(path).then((contexts) => {
        if (menu !== owner) {
            return;
        }
        const nav = owner.querySelector<HTMLElement>(".twu-Ctx-contexts")!;
        const pane = owner.querySelector<HTMLElement>(".twu-Ctx-pane")!;
        if (!contexts.length) {
            pane.innerHTML = "<div class='twu-Ctx-empty'>No value contexts are installed.</div>";
            return;
        }
        // the ones with values for this content first
        const sorted = contexts.filter((c) => c.active !== false).concat(contexts.filter((c) => c.active === false));
        nav.innerHTML = sorted.map((c) =>
            "<button type='button' role='tab' class='twu-Ctx-context" + (c.active === false ? " is-inactive" : "") + "' data-context='" + esc(c.id) + "'" +
            (c.description ? " title='" + esc(c.description) + "'" : "") + "><coral-icon icon='" + esc(c.icon) + "' size='XS'></coral-icon>" +
            "<span>" + esc(c.title) + "</span></button>").join("");
        pane.innerHTML = "<div class='twu-Ctx-intro'>Choose a context to see its values.</div>";
        nav.querySelectorAll<HTMLElement>("[data-context]").forEach((b) => b.addEventListener("click", () => {
            const context = sorted.find((c) => c.id === b.dataset.context);
            if (context && menu === owner) {
                nav.querySelectorAll("[data-context]").forEach((other) => other.classList.toggle("is-active", other === b));
                showContext(context, path, x, y, current);
            }
        }));
        place(owner, x, y);
        const first = contextId ? nav.querySelector<HTMLElement>("[data-context='" + contextId + "']") : null;
        (first || nav.querySelector<HTMLElement>("[data-context]"))?.click();
    });
}

function showContext(context: ValueContext, path: string | null, x: number, y: number, current?: string): void {
    const pane = menu && menu.querySelector<HTMLElement>(".twu-Ctx-pane");
    if (!pane) {
        return;
    }
    pane.innerHTML = "<div class='twu-Ctx-intro'><coral-wait size='S'></coral-wait></div>";
    const owner = menu;
    valuesOf(context, path).then((values) => {
        if (menu !== owner) {
            return;
        }
        pane.innerHTML = "<div class='twu-Ctx-listView'><div class='twu-Ctx-search'><input type='search' class='twu-Ctx-filter' placeholder='Filter " + esc(context.title.toLowerCase()) + "'" +
            " aria-label='Filter " + esc(context.title) + "' autocomplete='off' spellcheck='false'></div>" +
            (values.source ? "<div class='twu-Ctx-source'>" + esc(values.source) + "</div>" : "") +
            "<ul class='twu-Ctx-list' role='listbox'></ul>" +
            "<div class='twu-Ctx-keys'>Enter: insert · Shift + Enter or <b>ƒx</b>: format or transform</div></div>";
        const listView = pane.querySelector<HTMLElement>(".twu-Ctx-listView")!;
        const list = pane.querySelector<HTMLElement>(".twu-Ctx-list")!;
        const filter = pane.querySelector<HTMLInputElement>(".twu-Ctx-filter")!;
        // the reference the picker was opened from (a value link): its item, and its transforms
        const currentRef = current ? parseReferences(current)[0] : undefined;
        const currentBase = currentRef ? currentRef.base : current;
        const currentChain = currentRef ? transformText(currentRef.transforms) : "";
        const isCurrentItem = (i: ContextItem) => !!currentBase && baseReference(i.insert) === currentBase;
        let active = 0;
        let shown: ContextItem[] = [];
        let jump = !!current; // first render: start at the current value
        const render = () => {
            const q = filter.value.trim().toLowerCase();
            const words = q.split(/\s+/).filter(Boolean);
            shown = values.items.filter((i) => {
                const text = (i.label + " " + i.value + " " + (i.type || "") + " " + (i.description || "")).toLowerCase();
                return words.every((w) => text.indexOf(w) >= 0);
            });
            if (jump) {
                jump = false;
                active = Math.max(0, shown.findIndex(isCurrentItem));
            }
            active = Math.min(active, Math.max(0, shown.length - 1));
            let group = "";
            list.innerHTML = shown.length ? shown.map((i, n) => {
                const head = !q && i.group && i.group !== group ? "<li class='twu-Ctx-group' role='presentation'>" + esc(group = i.group) + "</li>" : "";
                const isCurrent = isCurrentItem(i);
                return head + "<li role='option' class='twu-Ctx-option" + (n === active ? " is-active" : "") + (isCurrent ? " is-current" : "") + "' data-n='" + n + "' aria-selected='" + (n === active) + "'" +
                    (i.type ? " data-type='" + esc(i.type) + "'" : "") + (i.description ? " title='" + esc(i.description) + "'" : "") + ">" +
                    swatch(i.value, i.type) + "<span class='twu-Ctx-label'>" + esc(i.label) + "</span>" +
                    (isCurrent ? "<span class='twu-Ctx-current'>current</span>" : "") +
                    "<span class='twu-Ctx-value'>" + (isEmptyValue(i.value) ? EMPTY_PLACEHOLDER : esc(i.value)) + "</span>" +
                    "<button type='button' class='twu-Ctx-fx' tabindex='-1' title='Format or transform' aria-label='Format or transform " + esc(i.label) + "'>ƒx</button></li>";
            }).join("") : "<li class='twu-Ctx-empty'>" + esc(values.items.length ? "Nothing matches “" + filter.value + "”." : values.empty) + "</li>";
        };
        const insert = (text: string) => {
            close();
            const field = restore();
            if (field) {
                insertText(field, text);
            }
        };
        const transform = (item: ContextItem) => {
            listView.hidden = true;
            openTransformPanel(pane, item, path, isCurrentItem(item) ? currentChain : "", insert, () => {
                listView.hidden = false;
                filter.focus();
            });
            if (menu) {
                place(menu, x, y);
            }
        };
        // a date is formatted first; the current value (with its transforms) is edited where it was left
        const choose = (n: number, transformIt = false) => {
            const item = shown[n];
            if (!item) {
                return;
            }
            if (transformIt || item.type === "date" || (isCurrentItem(item) && currentChain)) {
                transform(item);
                return;
            }
            insert(item.insert);
        };
        const move = (to: number) => {
            if (!shown.length) {
                return;
            }
            active = (to + shown.length) % shown.length;
            list.querySelectorAll(".twu-Ctx-option").forEach((o) => {
                const on = Number((o as HTMLElement).dataset.n) === active;
                o.classList.toggle("is-active", on);
                o.setAttribute("aria-selected", String(on));
                if (on) {
                    (o as HTMLElement).scrollIntoView({ block: "nearest" });
                }
            });
        };
        filter.addEventListener("input", () => {
            active = 0;
            render();
        });
        filter.addEventListener("keydown", (e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                move(active + (e.key === "ArrowDown" ? 1 : -1));
            } else if (e.key === "Enter") {
                e.preventDefault();
                choose(active, e.shiftKey);
            }
        });
        list.addEventListener("click", (e) => {
            const option = (e.target as Element).closest<HTMLElement>(".twu-Ctx-option");
            if (option) {
                choose(Number(option.dataset.n), !!(e.target as Element).closest(".twu-Ctx-fx"));
            }
        });
        render();
        if (menu) {
            place(menu, x, y);
        }
        const start = list.querySelector<HTMLElement>(".twu-Ctx-option.is-active");
        if (start && typeof start.scrollIntoView === "function") {
            start.scrollIntoView({ block: "center" });
        }
        filter.focus();
    }, (err) => {
        log("Context values not loaded", err);
        pane.innerHTML = "<div class='twu-Ctx-empty'>Could not load " + esc(context.title.toLowerCase()) + ".</div>";
    });
}

// ------------------------------------------------------------------ formatting and transforming a value

/** The date formats offered for a date (null: the value as stored). */
export const DATE_FORMATS: (string | null)[] = [null, "medium", "long", "full", "short", "iso", "d MMM yyyy", "dd/MM/yyyy",
    "MMMM yyyy", "d MMM yyyy, HH:mm", "HH:mm"];

/** The reference of an item with a chain of transforms ("|date:d MMM yyyy|upper"). */
export function withChain(insert: string, chain: string): string {
    return insert.slice(0, -1) + chain + "}";
}

/**
 * The step after choosing a value: its transforms. A date first offers formats (each shown as
 * the value formatted, for this content and its language); every value offers the transforms
 * the server has. The chain can be edited as text; the preview is the server's value.
 */
function openTransformPanel(pane: HTMLElement, item: ContextItem, path: string | null, chain: string,
    insert: (reference: string) => void, back: () => void): void {
    const panel = document.createElement("div");
    panel.className = "twu-Ctx-fxPanel";
    const isDate = item.type === "date";
    panel.innerHTML = "<div class='twu-Ctx-fxHead'><button type='button' class='twu-Ctx-back' aria-label='Back to the list'>" +
        "<coral-icon icon='chevronLeft' size='XS'></coral-icon></button><span class='twu-Ctx-fxLabel'>" + esc(item.label) + "</span>" +
        "<span class='twu-Ctx-value'>" + (isEmptyValue(item.value) ? EMPTY_PLACEHOLDER : esc(item.value)) + "</span></div>" +
        (isDate ? "<div class='twu-Ctx-fxSection'><div class='twu-Ctx-fxTitle'>Date format</div><div class='twu-Ctx-fxDates' role='listbox' aria-label='Date format'>" +
            DATE_FORMATS.map((f, n) => "<button type='button' role='option' class='twu-Ctx-fxDate' data-date='" + n + "'>" +
                "<span class='twu-Ctx-fxSample'>" + (f === null ? "As stored" : "…") + "</span><code>" + esc(f === null ? "no format" : f) + "</code></button>").join("") +
            "</div><input type='text' class='twu-Ctx-fxPattern' placeholder='Your pattern, e.g. EEEE d MMMM yyyy' aria-label='Date pattern' spellcheck='false'></div>" : "") +
        "<div class='twu-Ctx-fxSection'><div class='twu-Ctx-fxTitle'>Transforms</div><div class='twu-Ctx-fxChips'></div></div>" +
        "<div class='twu-Ctx-fxSection'><label class='twu-Ctx-fxTitle'>Chain <input type='text' class='twu-Ctx-fxChain' spellcheck='false' autocomplete='off'" +
        " placeholder='|date:d MMM yyyy|upper'></label></div>" +
        "<div class='twu-Ctx-fxFoot'><div class='twu-Ctx-fxPreview' aria-live='polite'><code class='twu-Ctx-fxRef'></code>" +
        "<span class='twu-Ctx-fxResult'></span></div>" +
        "<button type='button' is='coral-button' variant='primary' class='twu-Ctx-fxInsert'>Insert</button></div>";
    pane.appendChild(panel);
    const chainInput = panel.querySelector<HTMLInputElement>(".twu-Ctx-fxChain")!;
    const refEl = panel.querySelector<HTMLElement>(".twu-Ctx-fxRef")!;
    const result = panel.querySelector<HTMLElement>(".twu-Ctx-fxResult")!;
    const insertButton = panel.querySelector<HTMLButtonElement>(".twu-Ctx-fxInsert")!;
    const pattern = panel.querySelector<HTMLInputElement>(".twu-Ctx-fxPattern");
    chainInput.value = chain;

    const dateStep = () => parseTransforms(chainInput.value).filter((t) => t.name === "date")[0];
    const setDate = (format: string | null) => {
        const steps = parseTransforms(chainInput.value).filter((t) => t.name !== "date");
        if (format !== null) {
            steps.unshift({ name: "date", argument: format === "medium" ? null : format });
        }
        chainInput.value = transformText(steps);
        update();
    };
    const markDate = () => {
        const step = dateStep();
        const current = step ? (step.argument === null ? "medium" : step.argument) : null;
        let known = false;
        panel.querySelectorAll<HTMLElement>(".twu-Ctx-fxDate").forEach((b) => {
            const on = DATE_FORMATS[Number(b.dataset.date)] === current;
            known = known || on;
            b.classList.toggle("is-active", on);
            b.setAttribute("aria-selected", String(on));
        });
        if (pattern && document.activeElement !== pattern) {
            pattern.value = current !== null && !known ? current : "";
        }
    };

    let timer = 0;
    let asked = 0;
    const update = () => {
        markDate();
        const text = chainInput.value.trim();
        const valid = isTransformChain(text);
        chainInput.classList.toggle("is-invalid", !valid);
        insertButton.disabled = !valid;
        const ref = withChain(item.insert, valid ? text : "");
        refEl.textContent = valid ? ref : "Not a chain of transforms: |name or |name:argument, one after the other";
        result.className = "twu-Ctx-fxResult";
        result.textContent = "";
        if (!valid) {
            return;
        }
        window.clearTimeout(timer);
        const n = ++asked;
        timer = window.setTimeout(() => {
            referenceValues(path, [ref]).then((values) => {
                if (n !== asked) {
                    return;
                }
                const value = values[ref];
                if (value === undefined) {
                    result.classList.add("is-missing");
                    result.textContent = "Cannot apply to this value: the reference would stay as written";
                } else if (isEmptyValue(value)) {
                    result.innerHTML = EMPTY_PLACEHOLDER;
                } else {
                    result.textContent = value;
                }
            });
        }, 150);
    };

    // a date: each format shown as this value formatted
    if (isDate) {
        const refs = DATE_FORMATS.map((f) => withChain(item.insert, f === null ? "" : "|date" + (f === "medium" ? "" : ":" + f)));
        referenceValues(path, refs).then((values) => {
            panel.querySelectorAll<HTMLElement>(".twu-Ctx-fxDate").forEach((b) => {
                const v = values[refs[Number(b.dataset.date)]];
                const sample = b.querySelector<HTMLElement>(".twu-Ctx-fxSample")!;
                if (v === undefined) {
                    b.hidden = Number(b.dataset.date) > 0; // a format this value cannot take (a time of a date)
                } else if (isEmptyValue(v)) {
                    sample.innerHTML = EMPTY_PLACEHOLDER;
                } else {
                    sample.textContent = v;
                }
            });
        });
        panel.querySelectorAll<HTMLElement>(".twu-Ctx-fxDate").forEach((b) => b.addEventListener("click", () => setDate(DATE_FORMATS[Number(b.dataset.date)])));
        pattern!.addEventListener("input", () => setDate(pattern!.value.trim() ? pattern!.value : null));
    }

    // the transforms the server has (the date ones above)
    const chips = panel.querySelector<HTMLElement>(".twu-Ctx-fxChips")!;
    listTransforms(path).then((transforms) => {
        chips.innerHTML = transforms.filter((t) => t.name !== "date" || !isDate).map((t) =>
            "<button type='button' class='twu-Ctx-fxChip' data-name='" + esc(t.name) + "' data-arg='" + esc(t.argument) + "'" +
            " title='" + esc(t.description + (t.argument ? " (|" + t.name + ":" + t.argument + ")" : " (|" + t.name + ")")) + "'>" +
            esc(t.title) + (t.argument ? "…" : "") + "</button>").join("") || "<span class='twu-Ctx-fxNone'>No transforms installed.</span>";
    });
    chips.addEventListener("click", (e) => {
        const chip = (e.target as Element).closest<HTMLElement>(".twu-Ctx-fxChip");
        if (!chip) {
            return;
        }
        const needsArgument = !!chip.dataset.arg;
        chainInput.value = chainInput.value.trim() + "|" + chip.dataset.name + (needsArgument ? ":" : "");
        update();
        if (needsArgument) {
            chainInput.focus();
            chainInput.setSelectionRange(chainInput.value.length, chainInput.value.length);
        }
    });

    chainInput.addEventListener("input", update);
    const done = () => {
        const text = chainInput.value.trim();
        if (isTransformChain(text)) {
            insert(withChain(item.insert, text));
        }
    };
    panel.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.target as Element).tagName === "INPUT") {
            e.preventDefault();
            done();
        }
    });
    insertButton.addEventListener("click", done);
    panel.querySelector(".twu-Ctx-back")!.addEventListener("click", () => {
        panel.remove();
        back();
    });
    update();
    (pattern && !chain ? panel.querySelector<HTMLElement>(".twu-Ctx-fxDate") : chainInput)?.focus();
}

// ------------------------------------------------------------------ the values behind references

interface Overlay {
    el: HTMLElement;
    editor: TokenEditor;
    /** The field's own tabindex, while the overlay takes its place in the tab order. */
    tabindex: string | null;
}

/** A field that holds references -> the layer over it that shows (and edits) them as their values. */
const overlays = new WeakMap<HTMLElement, Overlay>();
const overlayFields = new WeakMap<Element, TextField>();

function isTextField(field: unknown): field is TextField {
    return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
}

/** The editor over a field, while it is shown and can be edited. */
function liveEditor(field: HTMLElement): TokenEditor | null {
    const o = overlays.get(field);
    return o && o.el.isConnected && !o.el.hidden && o.editor.editable ? o.editor : null;
}

/** Focus a field with a selection: in the editor over it, when there is one. */
function select(field: TextField, start: number, end: number): void {
    field.setSelectionRange(start, end);
    const editor = liveEditor(field);
    if (editor) {
        editor.pull();
        editor.select(start, end);
    } else {
        field.focus();
    }
}

function fieldValue(field: HTMLElement): string {
    return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value : field.textContent || "";
}

function isFocused(field: HTMLElement): boolean {
    return document.activeElement === field;
}

/** Lay the overlay over the field's text area: inside its border, with its padding and font. */
function fit(field: HTMLInputElement | HTMLTextAreaElement, overlay: HTMLElement): void {
    const cs = getComputedStyle(field);
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    const bt = parseFloat(cs.borderTopWidth) || 0;
    overlay.style.left = (field.offsetLeft + bl) + "px";
    overlay.style.top = (field.offsetTop + bt) + "px";
    overlay.style.width = field.clientWidth + "px";
    overlay.style.height = field.clientHeight + "px";
    overlay.style.padding = cs.paddingTop + " " + cs.paddingRight + " " + cs.paddingBottom + " " + cs.paddingLeft;
    overlay.style.font = cs.font;
    overlay.style.lineHeight = cs.lineHeight;
    overlay.style.textAlign = cs.textAlign;
    overlay.style.borderRadius = cs.borderRadius;
    const bg = cs.backgroundColor;
    overlay.style.backgroundColor = !bg || bg === "transparent" || /rgba\(.*,\s*0\)$/.test(bg) ? "#ffffff" : bg;
}

function createOverlay(field: TextField): Overlay {
    const el = document.createElement("div");
    el.className = "twu-Ctx-overlay" + (field instanceof HTMLTextAreaElement ? " is-multiline" : "");
    const editor = new TokenEditor(field, resolvedHtml, () => showValues(field));
    el.appendChild(editor.el);
    const parent = field.parentElement!;
    if (getComputedStyle(parent).position === "static") {
        parent.style.position = "relative";
    }
    const overlay: Overlay = { el, editor, tabindex: null };
    el.hidden = true;
    field.insertAdjacentElement("afterend", el);
    bindTokenLinks(el, field);
    // beside the text (the field's padding): the caret goes to the nearest place in it
    el.addEventListener("mousedown", (e) => {
        if (e.target !== el || !editor.editable) {
            return;
        }
        e.preventDefault();
        const r = editor.el.getBoundingClientRect();
        const end = field.value.length;
        select(field, e.clientX < r.left ? 0 : end, e.clientX < r.left ? 0 : end);
    });
    // inside a <label>: the click is for this text, not for the label's first control
    el.addEventListener("click", (e) => e.preventDefault());
    // whatever focuses the field (a label, the dialog, validation) edits the text over it
    field.addEventListener("focus", () => handOver(field));
    if (typeof ResizeObserver === "function") {
        // fields in hidden tabs have no size until their tab is shown; dialogs are resized
        new ResizeObserver(() => fit(field, el)).observe(field);
    }
    overlays.set(field, overlay);
    overlayFields.set(el, field);
    return overlay;
}

/** The focus, and the caret, from a field to the editor over it. */
function handOver(field: TextField): void {
    if (isFocused(field) && liveEditor(field)) {
        const end = field.value.length;
        select(field, field.selectionStart ?? end, field.selectionEnd ?? end);
    }
}

function setShown(field: TextField, overlay: Overlay, shown: boolean): void {
    if (overlay.el.hidden !== shown) {
        return;
    }
    overlay.el.hidden = !shown;
    // one stop in the tab order, and one field for assistive technology
    if (shown && overlay.editor.editable) {
        overlay.tabindex = field.getAttribute("tabindex");
        field.setAttribute("tabindex", "-1");
        field.setAttribute("aria-hidden", "true");
    } else if (!shown && field.getAttribute("aria-hidden") === "true") {
        overlay.tabindex === null ? field.removeAttribute("tabindex") : field.setAttribute("tabindex", overlay.tabindex);
        field.removeAttribute("aria-hidden");
    }
}

/**
 * Over a field that holds references: its text with each reference shown as the token's value, as
 * a link (hover: the reference; click: the picker at that token). The text around the tokens is
 * edited there too (see TokenEditor), so a reference never shows as ${...}.
 */
export function showValues(field: HTMLElement): void {
    // (the source view of a rich text field is for the references themselves)
    if (!isTextField(field) || field.closest("[data-twu-values='off'], .rte-sourceEditor")) {
        return;
    }
    let overlay = overlays.get(field);
    // the last token was deleted: the editor stays until the field is left
    if (!hasReferences(field.value) && !(overlay && overlay.editor.active)) {
        if (overlay) {
            setShown(field, overlay, false);
        }
        return;
    }
    if (!overlay || !overlay.el.isConnected) {
        overlay = createOverlay(field);
    }
    const { el, editor } = overlay;
    editor.pull();
    setShown(field, overlay, true);
    fit(field, el);
    handOver(field);
    const asked = field.value;
    const refs = parseReferences(asked).map((r) => r.raw);
    referenceValues(contentPathOf(field), refs).then((values) => {
        if (field.value !== asked) {
            return; // changed meanwhile: a later call shows it
        }
        editor.setValues(refs, values);
        el.classList.toggle("has-missing", !!el.querySelector(".is-missing"));
        fit(field, el);
    });
}

/** A value that renders as nothing (an empty page description, say): shown as a placeholder so it can be seen and clicked. */
export function isEmptyValue(value: string | null | undefined): boolean {
    return typeof value === "string" && value.trim() === "";
}

const EMPTY_PLACEHOLDER = "<span class='twu-Ctx-emptyValue'>empty</span>";

function hasReferences(text: string): boolean {
    return parseReferences(text).length > 0;
}

/**
 * A field's text with each reference shown as its value, as a link: hovering it shows the
 * reference, clicking it opens the picker at that value (see bindTokenLinks). A reference without
 * a value is shown as it is, marked. values: by reference as written (${namespace:key}).
 */
export function resolvedHtml(text: string, values: Record<string, string>): string {
    const re = referencePattern();
    let out = "";
    let last = 0;
    let n = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
        const value = Object.prototype.hasOwnProperty.call(values, m[0]) ? values[m[0]] : undefined;
        const empty = value !== undefined && isEmptyValue(value);
        out += esc(text.slice(last, m.index)) +
            "<a href='#' tabindex='-1' class='twu-Ctx-token" + (value === undefined ? " is-missing" : empty ? " is-empty" : "") + "' data-ref-n='" + n + "' data-ref='" + esc(m[0]) + "'" +
            " aria-label='" + esc((value === undefined ? "No value for " : empty ? "Empty value for " : "Value " + value + ", ") + m[0] + ". Change it") + "'>" +
            (value === undefined ? esc(m[0]) : empty ? EMPTY_PLACEHOLDER : (isColorValue(value) ? swatch(value) : "") + esc(value)) + "</a>";
        last = m.index + m[0].length;
        n++;
    }
    return out + esc(text.slice(last));
}

// the reference behind a value link, shown on hover and focus
let tip: HTMLElement | null = null;

function showTip(link: HTMLElement): void {
    if (menu) {
        return; // the picker is open
    }
    if (!tip) {
        tip = document.createElement("div");
        tip.className = "twu-Ctx twu-Ctx-tip";
        tip.setAttribute("role", "tooltip");
    }
    if (!tip.isConnected) {
        document.body.appendChild(tip);
    }
    tip.innerHTML = "<code>" + esc(link.getAttribute("data-ref")) + "</code><span>" +
        (link.classList.contains("is-missing") ? "No value for this content. " : link.classList.contains("is-empty") ? "The value is empty for this content: nothing is rendered. " : "") + "Click to change it. Click beside it to edit the text.</span>";
    const r = link.getBoundingClientRect();
    tip.style.left = "0px";
    tip.style.top = "0px";
    const t = tip.getBoundingClientRect();
    const above = r.top - t.height - 6;
    tip.style.left = Math.max(4, Math.min(r.left, window.innerWidth - t.width - 4)) + "px";
    tip.style.top = (above >= 4 ? above : r.bottom + 6) + "px";
}

function hideTip(): void {
    if (tip) {
        tip.remove();
    }
}

/** The value links under a field: hover shows the reference, a click opens the picker at that token. */
export function bindTokenLinks(container: HTMLElement, field: HTMLElement): void {
    (container as any).__twuField = field;
    if ((container as any).__twuLinks) {
        return;
    }
    (container as any).__twuLinks = true;
    // typing moves tokens under a mouse that rests: no hint until the mouse moves
    let resting: { x: number; y: number } | null = null;
    let mouse = { x: 0, y: 0 };
    container.addEventListener("keydown", () => {
        hideTip();
        resting = mouse;
    });
    container.addEventListener("mousemove", (e) => {
        mouse = { x: e.clientX, y: e.clientY };
        if (resting && (resting.x !== mouse.x || resting.y !== mouse.y)) {
            resting = null;
            const link = linkOf(e);
            link && showTip(link);
        }
    });
    const linkOf = (e: Event) => (e.target as Element).closest<HTMLElement>(".twu-Ctx-token");
    container.addEventListener("mouseover", (e) => {
        const link = linkOf(e);
        link && !resting && showTip(link);
    });
    container.addEventListener("mouseout", (e) => {
        if (linkOf(e) && !(e.relatedTarget instanceof Node && linkOf(e)!.contains(e.relatedTarget))) {
            hideTip();
        }
    });
    container.addEventListener("focusin", (e) => {
        const link = linkOf(e);
        link && showTip(link);
    });
    container.addEventListener("focusout", hideTip);
    container.addEventListener("click", (e) => {
        const link = linkOf(e);
        if (!link || (isRichField(container) && container.getAttribute("contenteditable") !== "true")) {
            return; // (a click starts a rich text field's editor)
        }
        e.preventDefault();
        e.stopPropagation();
        hideTip();
        const target = (container as any).__twuField as HTMLElement;
        if (isRichField(target)) {
            selectToken(target, link);
        }
        const ref = link.getAttribute("data-ref") || "";
        // where the link is now: focusing the field can draw it again
        const r = link.getBoundingClientRect();
        // select that reference in the field: the chosen value replaces it
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
            const re = referencePattern();
            const wanted = Number(link.getAttribute("data-ref-n"));
            let m: RegExpExecArray | null;
            let n = 0;
            while ((m = re.exec(target.value))) {
                if (n++ === wanted) {
                    select(target, m.index, m.index + m[0].length);
                    break;
                }
            }
        }
        const parsed = parseReferences(ref)[0];
        openPicker(target, r.left, r.bottom + 4, parsed && parsed.namespace, ref);
    });
}

/** Show the values of every reference-holding field inside an element (a dialog that just opened). */
export function scanValues(root: ParentNode): void {
    root.querySelectorAll<HTMLElement>("input, textarea").forEach((f) => {
        if (inScope(f) && hasReferences(fieldValue(f))) {
            showValues(f);
        }
    });
    root.querySelectorAll<HTMLElement>(".cq-RichText-editable").forEach(showRichValues);
}

/** A rich text field: its references as their values, in the editor and before it starts. */
function showRichValues(field: HTMLElement): void {
    if (!inScope(field) || field.closest("[data-twu-values='off']") || !patchEditor()) {
        return;
    }
    bindTokenLinks(field, field);
    let wanted = false;
    const load = () => {
        wanted = false;
        const refs = richTokens(field).map((t) => t.getAttribute("data-ref") || "").filter((r, i, all) => r && all.indexOf(r) === i);
        referenceValues(contentPathOf(field), refs).then((values) => {
            richTokens(field).forEach((t) => {
                const ref = t.getAttribute("data-ref") || "";
                if (refs.indexOf(ref) >= 0) {
                    paintToken(t, values[ref]);
                }
                known[ref] = values[ref];
            });
        });
    };
    const known: Record<string, string | undefined> = {};
    attachRich(field, (token) => {
        const ref = token.getAttribute("data-ref") || "";
        if (ref in known) {
            paintToken(token, known[ref]);
        } else {
            token.classList.add("is-pending");
            token.setAttribute("data-value", parseReferences(ref)[0].key);
        }
        if (!wanted) {
            wanted = true;
            Promise.resolve().then(load);
        }
    });
}

function paintToken(token: HTMLElement, value: string | undefined): void {
    const empty = value !== undefined && isEmptyValue(value);
    const color = value !== undefined && isColorValue(value);
    token.classList.remove("is-pending");
    token.classList.toggle("is-missing", value === undefined);
    token.classList.toggle("is-empty", empty);
    token.classList.toggle("is-color", color);
    color ? token.style.setProperty("--twu-color", value!) : token.style.removeProperty("--twu-color");
    token.setAttribute("data-value", value === undefined ? token.getAttribute("data-ref") || "" : empty ? "\u2205\u00a0empty" : value);
}

let installed = false;

export function installContextMenu(): void {
    if (installed) {
        return;
    }
    installed = true;
    document.addEventListener("contextmenu", (e) => {
        if (e.shiftKey) {
            return;
        }
        const field = textControl(e.target);
        const more = e.target instanceof Element ? moreItems(e.target) : [];
        if (!field && !more.length) {
            return;
        }
        e.preventDefault();
        if (!field) {
            openMenu(null, e.clientX, e.clientY, more);
            return;
        }
        // on a token: what is chosen replaces it
        const token = (e.target as Element).closest<HTMLElement>(".twu-Ctx-token");
        const at = token && isTextField(field) ? parseReferences(field.value)[Number(token.getAttribute("data-ref-n"))] : undefined;
        if (at && isTextField(field)) {
            select(field, at.index, at.index + at.raw.length);
        } else if (token && isRichField(field)) {
            selectToken(field, token);
        }
        openMenu(field, e.clientX, e.clientY, more);
    }, true);
    // keyboard: Ctrl/Cmd + Shift + Space in a field opens the picker
    document.addEventListener("keydown", (e) => {
        if (e.key === " " && e.shiftKey && (e.ctrlKey || e.metaKey)) {
            const field = textControl(e.target);
            if (field) {
                e.preventDefault();
                const r = field.getBoundingClientRect();
                openPicker(field, r.left, r.bottom + 4);
            }
        }
    }, true);
    document.addEventListener("input", (e) => {
        const field = e.target as HTMLElement;
        if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && inScope(field) &&
            (overlays.has(field) || hasReferences(field.value))) {
            showValues(field);
        }
    }, true);
    const $ = (window as any).jQuery || (window as any).$;
    if ($ && $.fn) {
        $(document).on("foundation-contentloaded", (e: Event) => scanValues((e.target as ParentNode) || document));
    }
    // leaving a field: its references (typed, pasted or inserted) show as the tokens' values
    document.addEventListener("focusout", (e) => {
        const field = e.target as HTMLElement;
        if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && inScope(field) &&
            (overlays.has(field) || hasReferences(field.value))) {
            showValues(field);
        }
    }, true);
    document.addEventListener("focusin", (e) => {
        const field = e.target as HTMLElement;
        if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && !overlays.has(field) && inScope(field) &&
            hasReferences(field.value)) {
            showValues(field);
        }
    });
}
