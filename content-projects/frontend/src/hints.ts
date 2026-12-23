/*
 * Which components and fields are in a content project: a mark on the component in the page editor, and next to the
 * labels of its dialog.
 */
import { dialogComponent, editables, pageOf } from "./author";
import { esc, get, ICON_PROJECT } from "./common";
import type { DialogField } from "./form";
import type { Use } from "./model";

type Usage = Record<string, Use[]>;

const pages = new Map<string, Promise<Usage>>();
let openEntry: (use: Use) => void = () => undefined;

export function onHint(open: (use: Use) => void): void {
    openEntry = open;
}

function usage(page: string): Promise<Usage> {
    let found = pages.get(page);
    if (!found) {
        // without access to the projects there are no hints
        found = get<{ components: Usage }>({ page }).then((r) => r.components, () => ({}));
        pages.set(page, found);
    }
    return found;
}

export function forgetUsage(): void {
    pages.clear();
}

function mark(tag: string, uses: Use[], text: string, title: string): HTMLElement {
    const el = document.createElement(tag);
    el.innerHTML = ICON_PROJECT + "<span>" + esc(text) + "</span>";
    el.title = title;
    el.addEventListener("click", (e) => {
        // not a click on the label or the component below
        e.preventDefault();
        e.stopPropagation();
        openEntry(uses[0]);
    });
    ["mousedown", "mouseup", "pointerdown", "keydown"].forEach((type) => el.addEventListener(type, (e) => e.stopPropagation()));
    return el;
}

function names(uses: Use[]): string {
    return uses[0].title + (uses.length > 1 ? " +" + (uses.length - 1) : "");
}

function describe(use: Use, field?: string): string {
    const state = field ? use.fields[field] : Object.keys(use.fields).some((f) => use.fields[f] === "changed") ? "changed" : "same";
    return (use.role === "source" ? "In content project " : "Applied from content project ") + "\"" + use.title + "\"" +
        (state === "same" ? "" : field ? " with another value" : ", with other values");
}

// ------------------------------------------------------------------ on the page

let drawing = 0;

/** Mark the components on the page. Their overlays are made again whenever the page changes. */
export function markComponents(): void {
    clearTimeout(drawing);
    drawing = window.setTimeout(async () => {
        const all = editables();
        const found: Usage = Object.assign({}, ...await Promise.all(Array.from(new Set(all.map((e) => pageOf(e.path)))).map(usage)));
        all.forEach((editable) => {
            const overlay = editable.overlay?.dom?.[0];
            if (!overlay || !overlay.querySelector) {
                return;
            }
            overlay.querySelectorAll(":scope > .twu-Projects-mark").forEach((el) => el.remove());
            const uses = found[editable.path];
            if (uses) {
                const el = mark("span", uses, names(uses), uses.map((use) => describe(use)).join("\n"));
                const differs = uses.some((use) => Object.keys(use.fields).some((f) => use.fields[f] === "changed"));
                el.className = "twu-Projects-mark" + (differs ? " is-changed" : "");
                overlay.appendChild(el);
            }
        });
    }, 150);
}

// ------------------------------------------------------------------ in the dialog

export async function markFields(form: HTMLFormElement, fields: DialogField[]): Promise<void> {
    const component = dialogComponent(form);
    if (!component) {
        return;
    }
    const uses = (await usage(pageOf(component.path)))[component.path] || [];
    fields.forEach((field) => {
        field.el.querySelectorAll(".twu-Projects-hint").forEach((el) => el.remove());
        const mine = uses.filter((use) => use.fields[field.name]);
        if (mine.length) {
            const el = mark("button", mine, names(mine), mine.map((use) => describe(use, field.name)).join("\n"));
            el.setAttribute("type", "button");
            el.className = "twu-Projects-hint" + (mine.some((use) => use.fields[field.name] === "changed") ? " is-changed" : "");
            const label = field.el.querySelector(":scope > .coral-Form-fieldlabel");
            if (label) {
                if (!/\s$/.test(label.textContent || "")) {
                    label.append(" ");
                }
                label.appendChild(el);
            } else {
                // a checkbox: its label is inside the control
                field.el.appendChild(el);
            }
        }
    });
}
