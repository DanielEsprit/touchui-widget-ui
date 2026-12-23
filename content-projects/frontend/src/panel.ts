/*
 * The Content projects panel of the page editor: copied values and projects next to the page. Apply them to a component
 * (after a look at what changes), or copy one value into a dialog's field.
 */
import { currentComponent, dialogComponent, dialogForm, reload } from "./author";
import type { Component } from "./author";
import { copies, forget, parseCopy, remember, rememberValue } from "./buffer";
import {
    apply, bindCopy, bindDiff, button, canApply, chosen, commonStyles, date, diffHtml, esc, failed, fieldValuesHtml, get, isolate, modal, notify, onTop,
    plural, preview, projects, URL_CONSOLE
} from "./common";
import { entryMatches, fieldIsSet, fieldText, partsOf, wordsIn } from "./model";
import { pasteAll, pasteField } from "./pastemode";
import type { Copy, Entry, Field, Item, Match, ProjectInfo, Use } from "./model";

const COPIED = "copied:";
const frame = (inner: string) => "<svg viewBox='0 0 18 18' width='16' height='16' aria-hidden='true' focusable='false'><g fill='none' stroke='currentColor' stroke-width='1.6'>" + inner + "</g></svg>";
const ICON_DETACH = frame("<path d='M8 3.500H3.500v11h11V10M11 2.500h4.500V7M15.200 2.800L8.500 9.500'/>");
const ICON_ATTACH = frame("<rect x='2.500' y='3.500' width='13' height='11' rx='1'/><path d='M10.500 3.500v11'/>");

interface Shown {
    copy: Copy;
    entry?: Entry;
    /** The index among the copies. */
    index: number;
    note: string;
    match: Match;
}

let panel: HTMLElement | null = null;
let changed: () => void = () => undefined;
let source = "";
let query = "";
let onlyFitting = true;
let target: Component | null = null;
let openEntryId = "";
/** The dialog the values are pasted into; without one they are applied to the component. */
let dialog: HTMLFormElement | null = null;
let known: ProjectInfo[] = [];

export function onPanelChange(fn: () => void): void {
    changed = fn;
}

/** Open the panel, for a component to apply to or for an entry to show. */
export function openPanel(options: { target?: Component | null; use?: Use; paste?: boolean } = {}): void {
    target = options.target || currentComponent();
    dialog = openDialog();
    if (options.use) {
        source = options.use.project;
        openEntryId = options.use.entry;
        query = "";
        onlyFitting = false;
    } else if (options.paste) {
        // a single value can come from any component
        onlyFitting = false;
    } else if (options.target) {
        onlyFitting = true;
    }
    if (!panel) {
        ofDialog = !!options.paste;
        draw();
    }
    onTop(panel!, 10030);
    arrange();
    refresh().catch(failed);
}

function openDialog(): HTMLFormElement | null {
    const form = dialogForm();
    return form && dialogComponent(form) ? form : null;
}

export function closePanel(): void {
    panel?.remove();
    panel = null;
    arrange();
}

// ------------------------------------------------------------------ attached to the dialog, or a window of its own

const DETACHED = "twu-content-projects.detached";
/** It was opened from the dialog it is attached to, and closes with it. */
let ofDialog = false;
let following = 0;

function isDetached(): boolean {
    try {
        return localStorage.getItem(DETACHED) === "true";
    } catch {
        return false;
    }
}

function setDetached(on: boolean): void {
    try {
        localStorage.setItem(DETACHED, String(on));
    } catch { /* not remembered */ }
    ["left", "right", "top", "height"].forEach((name) => panel!.style.removeProperty(name));
    arrange();
}

/** Attach the panel to the open dialog, unless the author detached it. The dialog moves aside for it. */
function arrange(): void {
    const docked = !!panel && !!dialog && !isDetached();
    if (panel) {
        if (!docked && panel.classList.contains("is-docked")) {
            ["left", "right", "top", "height"].forEach((name) => panel!.style.removeProperty(name));
        }
        panel.classList.toggle("is-docked", docked);
        const b = panel.querySelector<HTMLButtonElement>(".twu-Projects-dock")!;
        b.hidden = !dialog;
        b.innerHTML = docked ? ICON_DETACH : ICON_ATTACH;
        b.title = docked ? "Detach from the dialog" : "Attach to the dialog";
        b.setAttribute("aria-label", b.title);
    }
    // a window that was dragged somewhere stays there, and needs no room
    document.documentElement.classList.toggle("twu-Projects-beside", !!panel && !!dialog && (docked || !panel.style.left));
    cancelAnimationFrame(following);
    if (docked) {
        follow();
    }
}

/** Stay at the dialog's right side: it can be dragged, resized and made full screen. */
function follow(): void {
    if (!panel || !dialog || !dialog.isConnected) {
        return;
    }
    const box = dialog.getBoundingClientRect();
    if (box.width) {
        const at = {
            left: Math.max(0, Math.min(box.right, window.innerWidth - panel.offsetWidth)) + "px",
            top: Math.max(0, box.top) + "px",
            height: Math.min(box.height, window.innerHeight - Math.max(0, box.top)) + "px"
        };
        if (panel.style.left !== at.left || panel.style.top !== at.top || panel.style.height !== at.height) {
            Object.assign(panel.style, { right: "auto" }, at);
        }
    }
    following = requestAnimationFrame(follow);
}

export function togglePanel(): void {
    if (panel) {
        closePanel();
    } else {
        openPanel();
    }
}

/** Another component was selected, or a dialog opened or closed. */
export function targetChanged(): void {
    if (panel) {
        onTop(panel, 10030);
        const now = currentComponent();
        // clicking next to the components keeps the last one
        const form = openDialog();
        if (now && now.path !== target?.path || form !== dialog) {
            target = now || target;
            const closed = !!dialog && !form;
            const docked = panel.classList.contains("is-docked");
            dialog = form;
            if (closed && docked && ofDialog) {
                closePanel();
                return;
            }
            arrange();
            list().catch(failed);
        }
    }
}

/** Something was copied or added to a project. */
export function panelContentChanged(): void {
    if (panel) {
        refresh().catch(failed);
    }
}

function draw(): void {
    commonStyles();
    const el = panel = document.createElement("section");
    el.className = "twu-Projects-panel";
    el.setAttribute("aria-label", "Content projects");
    el.innerHTML = "<header class='twu-Projects-panelHead'><h2>Content projects</h2><a href='" + URL_CONSOLE + "' target='_blank'>Manage</a>" +
        "<button type='button' class='twu-Projects-dock' hidden></button><button type='button' class='twu-Projects-close' aria-label='Close' title='Close'>×</button></header>" +
        "<div class='twu-Projects-panelTools'><div class='twu-Projects-row'><select class='twu-Projects-input' name='source' aria-label='Show'></select>" +
        button("Paste…", "data-do='paste' title='Paste values that were copied on another site'") + "</div>" +
        "<input type='search' class='twu-Projects-input' name='q' placeholder='Search properties, components and pages' aria-label='Search properties, components and pages'>" +
        "<div class='twu-Projects-target'></div></div><div class='twu-Projects-entries' tabindex='-1'></div>";
    isolate(el);
    document.body.appendChild(el);
    bindCopy(el, rememberValue);
    drag(el, el.querySelector(".twu-Projects-panelHead")!);
    el.querySelector(".twu-Projects-close")!.addEventListener("click", closePanel);
    el.querySelector(".twu-Projects-dock")!.addEventListener("click", () => setDetached(!isDetached()));
    el.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            closePanel();
        }
    });
    el.querySelector<HTMLSelectElement>("[name=source]")!.addEventListener("change", (e) => {
        source = (e.target as HTMLSelectElement).value;
        list().catch(failed);
    });
    const search = el.querySelector<HTMLInputElement>("[name=q]")!;
    search.value = query;
    let typing = 0;
    search.addEventListener("input", () => {
        query = search.value;
        clearTimeout(typing);
        typing = window.setTimeout(() => list().catch(failed), 200);
    });
    // Ctrl+V anywhere in the panel
    el.addEventListener("paste", (e) => {
        const copy = parseCopy(e.clipboardData?.getData("text") || "");
        if (copy) {
            e.preventDefault();
            pasted(copy);
        }
    });
    el.addEventListener("click", (e) => {
        if ((e.target as Element).closest("[data-do=paste]")) {
            paste();
        }
    });
}

function drag(el: HTMLElement, handle: HTMLElement): void {
    handle.addEventListener("pointerdown", (down) => {
        if ((down.target as Element).closest("button, a")) {
            return;
        }
        down.preventDefault();
        const box = el.getBoundingClientRect();
        const move = (e: PointerEvent) => {
            if (el.classList.contains("is-docked")) {
                // a small movement is still a click
                if (Math.abs(e.clientX - down.clientX) + Math.abs(e.clientY - down.clientY) < 8) {
                    return;
                }
                setDetached(true);
            }
            el.style.right = "auto";
            el.style.left = Math.max(60 - box.width, Math.min(window.innerWidth - 60, box.left + e.clientX - down.clientX)) + "px";
            el.style.top = Math.max(0, Math.min(window.innerHeight - 40, box.top + e.clientY - down.clientY)) + "px";
        };
        const up = () => {
            document.documentElement.classList.remove("twu-Projects-dragging");
            arrange();
            window.removeEventListener("pointermove", move, true);
            window.removeEventListener("pointerup", up, true);
        };
        // the page is in a frame, which would take the pointer
        document.documentElement.classList.add("twu-Projects-dragging");
        window.addEventListener("pointermove", move, true);
        window.addEventListener("pointerup", up, true);
    });
}

// ------------------------------------------------------------------ what is shown

async function refresh(): Promise<void> {
    known = await projects().catch(() => []);
    if (!panel) {
        return;
    }
    const select = panel.querySelector<HTMLSelectElement>("[name=source]")!;
    if (source && source !== COPIED && !known.some((p) => p.id === source)) {
        source = "";
    }
    select.innerHTML = "<option value='" + COPIED + "'>Copied values</option><option value=''>All projects</option>" +
        known.map((p) => "<option value='" + esc(p.id) + "'>" + esc(p.title) + "</option>").join("");
    select.value = source;
    await list();
}

let request = 0;

async function list(): Promise<void> {
    const mine = ++request;
    const type = target ? target.type : "";
    const fits = onlyFitting ? type : "";
    let shown: Shown[];
    if (source === COPIED) {
        shown = copies().map((copy, index) => ({ copy, index, note: "Copied " + date(copy.at), match: fit(copy.type, type) }))
            .filter((s) => (!fits || s.match !== "different") && (!query.trim() || entryMatches(s.copy, query.trim())));
    } else {
        const params: Record<string, string> = { entries: "true" };
        Object.entries({ project: source, q: query.trim(), type, others: type && !fits ? "true" : "" }).forEach(([name, value]) => value && (params[name] = value));
        const found = (await get<{ entries: Entry[] }>(params)).entries;
        shown = found.map((entry) => ({ copy: entry, entry, index: -1, note: entry.projectTitle, match: entry.match || "different" }));
    }
    // stable: otherwise as they came
    const rank: Match[] = ["exact", "similar", "different"];
    shown.sort((a, b) => rank.indexOf(a.match) - rank.indexOf(b.match));
    if (!panel || mine !== request) {
        return;
    }
    drawTarget();
    drawEntries(shown, !!fits);
}

/** As Targets.match on the server, without what only that knows (the types' ancestors). */
function fit(a: string, b: string): Match {
    const name = (type: string) => type.slice(type.lastIndexOf("/") + 1);
    return a === b ? "exact" : name(a) === name(b) ? "similar" : "different";
}

function drawTarget(): void {
    const el = panel!.querySelector<HTMLElement>(".twu-Projects-target")!;
    el.innerHTML = target
        ? "<span>" + (dialog ? "Paste into the dialog of" : "Apply to") + " <strong>" + esc(target.title) + "</strong> <code class='twu-Projects-path' title='" + esc(target.path) + "'>" +
          esc(target.path.replace(/^.*\/jcr:content\//, "")) + "</code></span>" +
          "<label class='twu-Projects-check'><input type='checkbox' name='fits'" + (onlyFitting ? " checked" : "") + "><span>Only what fits this component</span></label>"
        : "<span class='twu-Projects-muted'>Select a component on the page to apply values to it</span>";
    el.querySelector<HTMLInputElement>("[name=fits]")?.addEventListener("change", (e) => {
        onlyFitting = (e.target as HTMLInputElement).checked;
        list().catch(failed);
    });
}

function drawEntries(shown: Shown[], fitting: boolean): void {
    const root = panel!.querySelector<HTMLElement>(".twu-Projects-entries")!;
    if (!shown.length) {
        root.innerHTML = "<p class='twu-Projects-none'>" + (query.trim() ? "Nothing matches the search." : fitting ? "Nothing here fits a " + esc(target!.title) + "."
            : source === COPIED ? "Nothing was copied yet. Open a component's dialog and use the copy icon in its header."
            : known.length ? "This project is empty. Add fields to it with the copy icon in a dialog's header."
            : "There are no content projects yet. Create one with the copy icon in a dialog's header.") + "</p>";
        return;
    }
    root.innerHTML = shown.map((s, i) => {
        const q = query.trim();
        // the fields that match; all of them when the search found the component or the page
        const fields = q && s.copy.fields.some((f) => wordsIn(fieldText(f), q)) ? s.copy.fields.filter((f) => wordsIn(fieldText(f), q)) : s.copy.fields;
        const open = shown.length === 1 || !!q || !!s.entry && s.entry.id === openEntryId;
        return "<details class='twu-Projects-entry' data-i='" + i + "'" + (open ? " open" : "") + "><summary><span class='twu-Projects-entryText'><strong>" + esc(s.copy.title) +
            "</strong><span>" + esc([s.copy.pageTitle || s.copy.path, s.note].join(" · ")) + "</span><span>" + plural(s.copy.fields.length, "field") +
            (s.copy.origin && s.copy.origin !== window.location.origin ? " · from " + esc(s.copy.origin.replace(/^https?:\/\//, "")) : "") + "</span></span>" +
            (dialog ? button("Paste all…", "data-do='all'" + (s.match === "different" ? " disabled title='Only single values: this is another type of component'" : "")) :
                target ? button("Apply…", "data-do='apply'") : "") + "</summary>" +
            "<dl>" + fields.map((f) => "<dt>" + esc(f.label) + (dialog && fieldIsSet(f) ? "<button type='button' class='twu-Copy-link' data-do='paste-field' data-name='" + esc(f.name) +
                "' title='Paste into a field of the dialog' aria-label='Paste " + esc(f.label) + "'>Paste</button>" : "") + "</dt><dd>" +
                fieldValuesHtml(f, true, !!dialog) + "</dd>").join("") + "</dl>" +
            "<p class='twu-Projects-entryFoot'><code class='twu-Projects-path'>" + esc(s.copy.path) + "</code>" +
            (s.entry ? "" : "<button type='button' class='twu-Copy-link' data-do='forget'>Remove</button>") + "</p></details>";
    }).join("");
    root.querySelectorAll<HTMLElement>("[data-do]").forEach((b) => b.addEventListener("click", (e) => {
        e.preventDefault();
        const s = shown[Number(b.closest<HTMLElement>("[data-i]")!.dataset.i)];
        if (b.dataset.do === "forget") {
            forget(s.index);
            list().catch(failed);
        } else if (b.dataset.do === "apply") {
            applyTo(s, target!).catch(failed);
        } else if (dialog && dialog.isConnected) {
            if (b.dataset.do === "all") {
                pasteAll(dialog, target!, s.copy, s.match);
            } else {
                const name = b.dataset.name;
                pasteField(dialog, name ? s.copy.fields.filter((f) => f.name === name)[0] : oneValue(s.copy, b.dataset.path!));
            }
        }
    }));
    if (openEntryId) {
        root.querySelector("details[open]")?.scrollIntoView?.({ block: "nearest" });
        openEntryId = "";
    }
}

function oneValue(copy: Copy, path: string): Field {
    const found = ([] as Field[]).concat(...copy.fields.map(partsOf)).filter((f) => f.name === path)[0];
    if (!found) {
        throw new Error("The value is not there any more");
    }
    return found;
}

// ------------------------------------------------------------------ applying

async function applyTo(s: Shown, to: Component): Promise<void> {
    const items: Item[] = [s.entry ? { project: s.entry.project, entry: s.entry.id, target: to.path } : { source: s.copy, target: to.path }];
    const previews = await preview(items);
    if (!previews[0].fields.some((f) => f.kind !== "same")) {
        notify("The component has these values already");
        return;
    }
    const el = modal("Apply to " + to.title, diffHtml(previews, { create: false, targets: false }), [{ text: "Cancel" }, {
        text: "Apply", variant: "cta", run: async (root) => {
            const chosenItems = chosen(root, items);
            const done = await apply(chosenItems);
            if (!done[0].applied) {
                throw new Error("The component cannot be changed any more");
            }
            notify(plural(chosenItems[0].names!.length, "field") + " applied to " + to.title);
            reload(to.path);
            changed();
        }
    }], true);
    const main = el.querySelector<HTMLButtonElement>("[data-button='1']")!;
    bindDiff(el, (n) => {
        main.disabled = !n || !canApply(previews[0], false);
    });
}

// ------------------------------------------------------------------ pasting

function pasted(copy: Copy): void {
    remember(copy);
    source = COPIED;
    query = "";
    onlyFitting = onlyFitting && !!target && fit(copy.type, target.type) !== "different";
    panel!.querySelector<HTMLInputElement>("[name=q]")!.value = "";
    refresh().catch(failed);
    notify(plural(copy.fields.length, "field") + " of " + copy.title + " pasted");
}

async function paste(): Promise<void> {
    let text = "";
    try {
        text = await navigator.clipboard.readText();
    } catch { /* not allowed, or not https: ask for it */ }
    const copy = parseCopy(text);
    if (copy) {
        pasted(copy);
        return;
    }
    modal("Paste copied values", "<p>Copy fields in a dialog of the other site, then press Ctrl+V (⌘V) here.</p>" +
        "<textarea class='twu-Projects-input' name='text' rows='6' aria-label='Copied values' spellcheck='false'></textarea>", [{ text: "Cancel" }, {
        text: "Use", variant: "cta", run: (root) => {
            const found = parseCopy(root.querySelector<HTMLTextAreaElement>("[name=text]")!.value);
            if (!found) {
                throw new Error("These are not values that were copied from a dialog");
            }
            pasted(found);
        }
    }]);
}
