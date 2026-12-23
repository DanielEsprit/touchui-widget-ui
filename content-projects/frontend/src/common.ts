/*
 * What the console and the page editor share: the server, messages, windows, and how values and changes look.
 */
import css from "./common.css?inline";
import { isColorValue } from "@shared/values";
import { leaves, valueText, wordsIn } from "./model";
import type { Field, Item, Kind, Preview, PreviewField, Project, ProjectInfo, Single, Value } from "./model";

export const URL_PROJECTS = "/bin/twu-content-projects/projects.json";
export const URL_CONSOLE = "/apps/touch-ui-plus/content-projects/content/console.html";
const URL_CSRF = "/libs/granite/csrf/token.json";

const w = window as any;

export function esc(value: unknown): string {
    return String(value === undefined || value === null ? "" : value)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function addStyles(id: string, text: string): void {
    if (!document.getElementById(id)) {
        const style = document.createElement("style");
        style.id = id;
        style.textContent = text;
        document.head.appendChild(style);
    }
}

export function commonStyles(): void {
    addStyles("twu-projects-common", css);
}

export function plural(n: number, one: string, many = one + "s"): string {
    return n + " " + (n === 1 ? one : many);
}

export function date(value: string | null | undefined): string {
    const d = new Date(value || "");
    return isNaN(d.getTime()) ? "" : d.toLocaleString();
}

export function notify(message: string, type: "success" | "error" = "success"): void {
    const $ = w.jQuery || w.$;
    const ui = $ && $(window).adaptTo ? $(window).adaptTo("foundation-ui") : null;
    if (ui && ui.notify) {
        ui.notify(type === "error" ? "Error" : "", esc(message), type);
    } else if (type === "error") {
        w.alert(message);
    }
}

export function failed(err: unknown): void {
    notify((err as Error).message || String(err), "error");
}

// ------------------------------------------------------------------ the server

async function json<T>(res: Response): Promise<T> {
    if (res.ok) {
        return res.json();
    }
    const text = await res.text().catch(() => "");
    const m = /<title>([^<]*)<\/title>/i.exec(text) || /<h1>([^<]*)<\/h1>/i.exec(text);
    const holder = document.createElement("textarea");
    holder.innerHTML = m ? m[1].trim() : "HTTP " + res.status;
    // Sling's error page title is "<status> <message>"
    throw new Error(holder.value.replace(/^\d{3}\s+/, ""));
}

export async function get<T>(params: Record<string, string> = {}): Promise<T> {
    const query = new URLSearchParams(params).toString();
    return json<T>(await fetch(URL_PROJECTS + (query ? "?" + query : ""), { credentials: "same-origin", headers: { Accept: "application/json" } }));
}

export async function post<T>(params: Record<string, string | undefined>): Promise<T> {
    // multipart: AEM's server takes no more than 200 KB in a plain form, which a large project can be
    const body = new FormData();
    body.append("_charset_", "utf-8");
    Object.keys(params).forEach((name) => {
        if (params[name] !== undefined) {
            body.append(name, params[name]!);
        }
    });
    const token = await fetch(URL_CSRF, { credentials: "same-origin" }).then((r) => r.json()).then((t) => t.token || "", () => "");
    return json<T>(await fetch(URL_PROJECTS, {
        method: "POST",
        credentials: "same-origin",
        headers: { "CSRF-Token": token, Accept: "application/json" },
        body
    }));
}

export async function projects(): Promise<ProjectInfo[]> {
    return (await get<{ projects: ProjectInfo[] }>()).projects;
}

export async function preview(items: Item[], options: Record<string, string> = {}): Promise<Preview[]> {
    return (await post<{ items: Preview[] }>({ action: "preview", items: JSON.stringify(items), ...options })).items;
}

export async function apply(items: Item[], options: Record<string, string> = {}): Promise<Preview[]> {
    return (await post<{ items: Preview[] }>({ action: "apply", items: JSON.stringify(items), ...options })).items;
}

// ------------------------------------------------------------------ clipboard

/** Put text on the system clipboard. navigator.clipboard is only there on https and localhost. */
export async function toClipboard(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        const area = document.createElement("textarea");
        const active = document.activeElement as HTMLElement | null;
        area.value = text;
        area.style.cssText = "position:fixed;opacity:0;top:0";
        document.body.appendChild(area);
        area.select();
        let ok = false;
        try {
            ok = document.execCommand("copy");
        } catch { /* not allowed */ }
        area.remove();
        active?.focus();
        return ok;
    }
}

// ------------------------------------------------------------------ windows

/**
 * Keep an element's events from the page around it. The editor has shortcuts on the document (Delete, Ctrl+V), and a rich
 * text field takes every key it sees there.
 */
export function isolate(el: HTMLElement): void {
    ["click", "mousedown", "mouseup", "pointerdown", "keydown", "keypress", "keyup", "copy", "cut", "paste", "focusin"].forEach((type) =>
        el.addEventListener(type, (e) => e.stopPropagation()));
}

/** Put an element over the dialogs: every dialog AEM opens is above the one before. */
export function onTop(el: HTMLElement, least: number): void {
    const above = Array.from(document.querySelectorAll("coral-dialog, .twu-Projects-panel")).filter((d) => d !== el)
        .map((d) => (parseInt(getComputedStyle(d).zIndex, 10) || 0) + 1);
    el.style.zIndex = String(Math.max(least, ...above));
}

export interface Button {
    text: string;
    variant?: "cta" | "warning";
    /** Return false to keep the window open. */
    run?: (root: HTMLElement) => boolean | void | Promise<boolean | void>;
}

export function button(text: string, attributes: string, variant = "default"): string {
    return "<button is='coral-button' type='button' variant='" + variant + "' " + attributes + ">" + esc(text) + "</button>";
}

/** A window over everything; `body` is markup. */
export function modal(title: string, body: string, buttons: Button[], wide = false): HTMLElement {
    commonStyles();
    const before = document.activeElement as HTMLElement | null;
    const el = document.createElement("div");
    el.className = "twu-Projects-modal";
    el.innerHTML = "<div class='twu-Projects-modalBox" + (wide ? " is-wide" : "") + "' role='dialog' aria-modal='true' aria-label='" + esc(title) + "'>" +
        "<h2 class='twu-Projects-modalTitle'>" + esc(title) + "</h2><div class='twu-Projects-modalBody'>" + body + "</div>" +
        "<div class='twu-Projects-modalFoot'>" + buttons.map((b, i) => button(b.text, "data-button='" + i + "'", b.variant)).join("") + "</div></div>";
    isolate(el);
    const close = () => {
        el.remove();
        document.removeEventListener("keydown", onKey, true);
        before?.focus?.();
    };
    const press = async (b: HTMLButtonElement) => {
        const run = buttons[Number(b.dataset.button)].run;
        if (run) {
            b.disabled = true;
            try {
                if ((await run(el)) === false) {
                    return;
                }
            } catch (err) {
                failed(err);
                return;
            } finally {
                b.disabled = false;
            }
        }
        close();
    };
    const onKey = (e: KeyboardEvent) => {
        // the last window that was opened
        if (el !== Array.from(document.querySelectorAll(".twu-Projects-modal")).pop()) {
            return;
        }
        if (e.key === "Escape") {
            e.stopPropagation();
            e.preventDefault();
            close();
        } else if (e.key === "Tab") {
            const all = Array.from(el.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary"))
                .filter((x) => !(x as HTMLButtonElement).disabled && x.getClientRects().length);
            const at = all.indexOf(document.activeElement as HTMLElement);
            if (all.length && (at < 0 || (e.shiftKey ? at === 0 : at === all.length - 1))) {
                e.preventDefault();
                all[e.shiftKey ? all.length - 1 : 0].focus();
            }
        }
    };
    document.addEventListener("keydown", onKey, true);
    el.addEventListener("click", (e) => {
        const b = (e.target as Element).closest<HTMLButtonElement>("button[data-button]");
        if (b) {
            press(b);
        }
    });
    el.addEventListener("keydown", (e) => {
        const main = el.querySelector<HTMLButtonElement>("[data-button='" + (buttons.length - 1) + "']");
        if (e.key === "Enter" && (e.target as Element).matches("input:not([type=checkbox]):not([type=radio]):not([type=file])") && main && !main.disabled) {
            e.preventDefault();
            press(main);
        }
    });
    onTop(el, 10050);
    document.body.appendChild(el);
    (el.querySelector<HTMLElement>("input:not([type=checkbox]):not([type=search]), textarea, select") || el.querySelector<HTMLElement>("button"))?.focus();
    return el;
}

export function field(label: string, control: string, help = ""): string {
    return "<label class='twu-Projects-field'><span class='twu-Projects-label'>" + esc(label) + "</span>" + control +
        (help ? "<span class='twu-Projects-help'>" + esc(help) + "</span>" : "") + "</label>";
}

export function check(name: string, label: string, checked: boolean): string {
    return "<label class='twu-Projects-check'><input type='checkbox' name='" + name + "'" + (checked ? " checked" : "") + "><span>" + esc(label) + "</span></label>";
}

export function inputValue(root: Element, name: string): string {
    return root.querySelector<HTMLInputElement>("[name='" + name + "']")?.value.trim() || "";
}

export function isChecked(root: Element, name: string): boolean {
    return !!root.querySelector<HTMLInputElement>("[name='" + name + "']")?.checked;
}

export function projectFields(title = "", description = ""): string {
    return field("Title", "<input name='title' class='twu-Projects-input' maxlength='200' value='" + esc(title) + "'>") +
        field("Description", "<textarea name='description' class='twu-Projects-input' rows='3'>" + esc(description) + "</textarea>");
}

/** Ask for a title and description and create a project (with its first component, when there is one). */
export function newProject(entry: string | undefined, done: (project: Project) => void): void {
    modal("New content project", projectFields(), [{ text: "Cancel" }, {
        text: "Create", variant: "cta", run: async (root) => {
            done(await post<Project>({ action: "create", title: inputValue(root, "title"), description: inputValue(root, "description"), entry }));
        }
    }]);
}

// ------------------------------------------------------------------ values

function textHtml(text: string): string {
    return (isColorValue(text) ? "<span class='twu-Projects-swatch' style='background:" + esc(text) + "'></span>" : "") +
        (text === "" ? "<em class='twu-Projects-muted'>empty</em>" : "<span class='twu-Projects-text'>" + esc(text) + "</span>");
}

export function singleHtml(value: Single | null): string {
    if (!value) {
        return "<em class='twu-Projects-muted'>not set</em>";
    }
    if (Array.isArray(value.value)) {
        return value.value.length ? "<ul class='twu-Projects-list'>" + value.value.map((v) => "<li>" + textHtml(v) + "</li>").join("") + "</ul>"
            : "<em class='twu-Projects-muted'>empty list</em>";
    }
    return textHtml(value.type === "Date" ? date(value.value) || value.value : value.value);
}

/** The values of a field, each with a button to copy it when `copy` is set. */
export function fieldValuesHtml(f: Field, copy: boolean, paste = false): string {
    const names = Object.keys(f.values);
    const rows: { path: string; value: Value }[] = [];
    names.filter((name) => names.length === 1 || !/(?:^|\/)textIsRich$/.test(name)).forEach((name) => {
        const inner = leaves(f.values[name]);
        inner.forEach((leaf) => rows.push({ path: leaf.path ? name + "/" + leaf.path : name, value: leaf.value }));
        // of a field with several properties, only those that are set
        if (!inner.length && names.length === 1) {
            rows.push({ path: name, value: null });
        }
    });
    if (!rows.length) {
        return "<div class='twu-Projects-value'>" + singleHtml(null) + "</div>";
    }
    return rows.map((row) => "<div class='twu-Projects-value'>" +
        (row.path !== f.name ? "<code class='twu-Projects-path'>" + esc(row.path) + "</code>" : "") +
        "<div class='twu-Projects-valueText'>" + singleHtml(row.value as Single | null) + "</div>" +
        (copy && row.value ? "<button type='button' class='twu-Projects-copyValue' data-field-copied='" + esc(JSON.stringify(asField(f, row.path, row.value as Single))) + "' data-copy='" + esc(valueText(row.value as Single)) +
            "' title='Copy this value' aria-label='Copy the value of " + esc(row.path === f.name ? f.label : row.path) + "'>" + ICON_COPY + "</button>" : "") +
        // one of several values; a single one is pasted with its field
        (paste && row.value && rows.length > 1 ? "<button type='button' class='twu-Copy-link' data-do='pasteValue' data-path='" + esc(row.path) + "' title='Paste only this value'>Paste</button>" : "") + "</div>").join("");
}

/** One value with what it was: a type, and whether it is rich text. */
function asField(f: Field, path: string, value: Single): Field {
    const rich = Object.keys(f.values).some((name) => /(?:^|\/)textIsRich$/.test(name));
    return { name: path, label: f.label, values: { [path]: value, ...(rich ? { textIsRich: { type: "String", value: "true" } as Single } : {}) } };
}

export const ICON_COPY = icon("M6 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-1v-1.5h1a.5.5 0 0 0 .5-.5V4a.5.5 0 0 0-.5-.5H6a.5.5 0 0 0-.5.5v1H4V4a2 2 0 0 1 2-2zM4 6h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm0 1.500a.5.5 0 0 0-.5.5v6a.5.5 0 0 0 .5.5h6a.5.5 0 0 0 .5-.5V8a.5.5 0 0 0-.5-.5z");
export const ICON_PROJECT = icon("M9 1.500l7.500 3.900L9 9.300 1.500 5.400zM3.200 8.300L9 11.300l5.800-3 1.700.9L9 13.100 1.500 9.200zM3.200 12.100L9 15.100l5.800-3 1.700.9L9 16.900 1.500 13z");

function icon(path: string): string {
    return "<svg viewBox='0 0 18 18' width='18' height='18' aria-hidden='true' focusable='false'><path fill='currentColor' d='" + path + "'></path></svg>";
}

/** The copy buttons in fieldValuesHtml. */
export function bindCopy(root: HTMLElement, copied: (field: Field) => void = () => undefined): void {
    root.addEventListener("click", async (e) => {
        const b = (e.target as Element).closest<HTMLElement>("[data-copy]");
        if (b) {
            e.preventDefault();
            copied(JSON.parse(b.dataset.fieldCopied!));
            if (await toClipboard(b.dataset.copy!)) {
                b.classList.add("is-done");
                setTimeout(() => b.classList.remove("is-done"), 1200);
                notify("Value copied. Paste it into a field, also from its right-click menu.");
            } else {
                notify("The browser does not allow copying here", "error");
            }
        }
    });
}

// ------------------------------------------------------------------ changes

const STATUS: Record<Preview["status"], string> = {
    ready: "",
    create: "The component is not on this page",
    noPage: "This page does not exist",
    noContainer: "The part of the page that should hold it does not exist",
    denied: "You may not change this component",
    gone: "The component is not on this page any more",
    exists: "There is a component in its place again"
};

export interface DiffOptions {
    /** The heading of the values as they would be. */
    after?: string;
    /** Components that are missing are created. */
    create: boolean;
    /** Show where each component goes, as a field to change. */
    targets: boolean;
}

export function canApply(p: Preview, create: boolean): boolean {
    return p.status === "ready" || create && p.status === "create";
}

/** Everything that would change, with a checkbox for every component and field. */
export function diffHtml(items: Preview[], options: DiffOptions): string {
    const counts: Record<Kind, number> = { added: 0, changed: 0, removed: 0, same: 0 };
    items.filter((p) => canApply(p, options.create)).forEach((p) => p.fields.filter((f) => !f.problem).forEach((f) => counts[f.kind]++));
    const problems = ([] as PreviewField[]).concat(...items.map((p) => p.fields)).filter((f) => f.problem).length;
    return "<div class='twu-Projects-summary'>" + (["changed", "added", "removed", "same"] as Kind[]).map((k) =>
        "<span class='twu-Projects-kind is-" + k + "'>" + counts[k] + " " + (k === "same" ? "already the same" : k) + "</span>").join("") +
        (problems ? "<span class='twu-Projects-kind is-removed'>" + problems + " cannot be pasted</span>" : "") +
        "<input type='search' class='twu-Projects-input twu-Projects-diffSearch' placeholder='Filter the changes' aria-label='Filter the changes'></div>" +
        items.map((p, i) => itemHtml(p, i, options)).join("");
}

function itemHtml(p: Preview, i: number, options: DiffOptions): string {
    const ok = canApply(p, options.create);
    const changes = p.fields.filter((f) => f.kind !== "same" || f.problem);
    const same = p.fields.filter((f) => f.kind === "same" && !f.problem);
    const notes: string[] = [];
    if (p.status !== "ready") {
        notes.push(p.status === "create" && options.create ? "New: the component will be added to the page" : STATUS[p.status]);
    }
    if (ok && p.match !== "exact") {
        notes.push("The target is " + (p.match === "similar" ? "a related" : "another") + " component type: " + p.targetType);
    }
    if (p.status === "create" && !p.knownType) {
        notes.push("This server has no component " + p.type);
    }
    return "<section class='twu-Projects-diff" + (ok ? "" : " is-blocked") + "' data-item='" + i + "'><header class='twu-Projects-diffHead'>" +
        "<input type='checkbox' data-all aria-label='Apply " + esc(p.title) + "'" + (ok && changes.some((f) => !f.problem) ? " checked" : " disabled") + ">" +
        "<div class='twu-Projects-diffTitle'><strong>" + esc(p.title) + "</strong><span class='twu-Projects-muted'>" + esc(p.pageTitle || p.page) + "</span>" +
        (options.targets ? "<input class='twu-Projects-input' data-target value='" + esc(p.target) + "' aria-label='Apply " + esc(p.title) + " to' spellcheck='false'>"
            : "<code class='twu-Projects-path'>" + esc(p.target) + "</code>") +
        notes.map((n) => "<span class='twu-Projects-note'>" + esc(n) + "</span>").join("") + "</div></header>" +
        (changes.length ? "<table class='twu-Projects-table'><thead><tr><th></th><th>Property</th><th>Now</th><th>" + esc(options.after || "After") + "</th></tr></thead><tbody>" +
            changes.map((f) => rowHtml(f, ok && !f.problem)).join("") + "</tbody></table>" : "") +
        (same.length ? "<p class='twu-Projects-same'>Already the same: " + esc(same.map((f) => f.label).join(", ")) + "</p>" : "") + "</section>";
}

function rowHtml(f: Preview["fields"][0], ok: boolean): string {
    const side = (which: "before" | "after") => f.changes.map((c) => "<div class='twu-Projects-value'>" +
        (c.name !== f.name || f.changes.length > 1 ? "<code class='twu-Projects-path'>" + esc(c.name) + "</code>" : "") + singleHtml(c[which]) + "</div>").join("");
    const text = [f.label, ...f.changes.map((c) => [c.name, c.before && valueText(c.before), c.after && valueText(c.after)].join("\n"))].join("\n");
    return "<tr data-text='" + esc(text) + "'><td><input type='checkbox' data-field='" + esc(f.name) + "' aria-label='Apply " + esc(f.label) + "'" +
        (!ok ? " disabled" : f.since ? "" : " checked") + "></td><td><strong>" + esc(f.label) + "</strong>" + (f.name[0] === ":" ? "" : "<code class='twu-Projects-path'>" + esc(f.name) + "</code>") +
        (f.since ? "<span class='twu-Projects-note'>Changed again after the deployment</span>" : "") +
        (f.problem ? "<span class='twu-Projects-note'>" + esc(f.problem) + "</span>" : "<span class='twu-Projects-kind is-" + f.kind + "'>" + f.kind + "</span>") + "</td><td class='is-before'>" + side("before") + "</td><td class='is-after'>" + side("after") + "</td></tr>";
}

/** The change of one field: its value now and after. Of a field with several values, each that changes. */
export function changeHtml(changes: PreviewField["changes"], name: string, before = "Now", after = "After"): string {
    const named = changes.length > 1 || changes[0].name !== name;
    return "<table class='twu-Projects-change'><thead><tr>" + (named ? "<th>Property</th>" : "") + "<th>" + esc(before) + "</th><th>" + esc(after) + "</th></tr></thead><tbody>" +
        changes.map((c) => "<tr>" + (named ? "<td><code class='twu-Projects-path'>" + esc(c.name) + "</code></td>" : "") +
            "<td class='is-before'>" + singleHtml(c.before) + "</td><td class='is-after'>" + singleHtml(c.after) + "</td></tr>").join("") + "</tbody></table>";
}

/** The checkboxes and the filter; `changed` gets the number of chosen fields. */
export function bindDiff(root: HTMLElement, changed: (fields: number) => void): void {
    const boxes = (el: Element) => Array.from(el.querySelectorAll<HTMLInputElement>("[data-field]:not([disabled])"));
    const count = () => {
        root.querySelectorAll(".twu-Projects-diff").forEach((section) => {
            const all = section.querySelector<HTMLInputElement>("[data-all]")!;
            const on = boxes(section).filter((b) => b.checked).length;
            all.checked = on > 0;
            all.indeterminate = on > 0 && on < boxes(section).length;
        });
        changed(boxes(root).filter((b) => b.checked).length);
    };
    root.querySelectorAll<HTMLInputElement>("[data-all]").forEach((all) => all.addEventListener("change", () => {
        boxes(all.closest(".twu-Projects-diff")!).forEach((b) => (b.checked = all.checked));
        count();
    }));
    boxes(root).forEach((b) => b.addEventListener("change", count));
    const search = root.querySelector<HTMLInputElement>(".twu-Projects-diffSearch");
    search?.addEventListener("input", () => {
        root.querySelectorAll<HTMLElement>(".twu-Projects-diff").forEach((section) => {
            const whole = wordsIn(section.querySelector(".twu-Projects-diffTitle")!.textContent || "", search.value.trim());
            let any = whole;
            section.querySelectorAll<HTMLElement>("tbody tr").forEach((tr) => {
                tr.hidden = !whole && !wordsIn(tr.dataset.text || "", search.value.trim());
                any = any || !tr.hidden;
            });
            section.hidden = !any;
        });
    });
    count();
}

/** The items with only the chosen fields; those without any are left out. */
export function chosen<T extends object>(root: HTMLElement, items: T[]): (T & { names: string[] })[] {
    const out: (T & { names: string[] })[] = [];
    root.querySelectorAll<HTMLElement>(".twu-Projects-diff").forEach((section) => {
        const names = Array.from(section.querySelectorAll<HTMLInputElement>("[data-field]:checked")).map((b) => b.dataset.field!);
        if (names.length) {
            out.push({ ...items[Number(section.dataset.item)], names });
        }
    });
    return out;
}
