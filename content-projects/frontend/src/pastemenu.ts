/*
 * Pasting from the right-click menu of a dialog's field: the value that was copied last, or one from a list of those that
 * fit the field. The menu itself is the one of Value contexts when that is installed: it asks for more items with an event.
 */
import { dialogComponent } from "./author";
import { copies, copiedValue } from "./buffer";
import { esc, failed, get, ICON_COPY, ICON_PROJECT, isolate, onTop } from "./common";
import { inMode } from "./dialogmodes";
import { fieldIsSet, fieldText, leaves, partsOf, valueText, wordsIn } from "./model";
import type { Copy, Entry, Field } from "./model";
import { pasteAt, spotAt } from "./pastemode";
import type { Spot } from "./pastemode";

/** An item for the menu; "twu-context-menu" is sent from the element that was clicked. */
export interface MenuItem {
    icon: string;
    title: string;
    /** Why it cannot be used. */
    disabled?: string;
    /** It opens another window. */
    more?: boolean;
    run(x: number, y: number): void;
}

const MOST = 200;
let open: HTMLElement | null = null;
let shut: () => void = () => undefined;

export function installPasteMenu(openPanel: () => void): void {
    document.addEventListener("twu-context-menu", (e) => {
        const detail = (e as CustomEvent<{ items: MenuItem[] }>).detail;
        detail.items.push(...itemsAt(e.target as Element, openPanel));
    });
    // when nothing else has a menu here
    document.addEventListener("contextmenu", (e) => {
        if (e.defaultPrevented || e.shiftKey || !(e.target instanceof Element)) {
            return;
        }
        const items = itemsAt(e.target, openPanel);
        if (items.length) {
            e.preventDefault();
            ownMenu(items, e.clientX, e.clientY);
        }
    });
}

function itemsAt(target: Element, openPanel: () => void): MenuItem[] {
    const form = target.closest<HTMLFormElement>("form.cq-dialog");
    const spot = form && !inMode(form) && dialogComponent(form) ? spotAt(form, target) : null;
    if (!form || !spot) {
        return [];
    }
    const items: MenuItem[] = [];
    const last = lastCopied(spot);
    if (last) {
        const issue = spot.fit(last).issue;
        items.push({ icon: "paste", title: "Paste “" + textOf(last, 32) + "”", disabled: issue && "Does not fit: " + issue, run: () => pasteAt(form, spot, last) });
    }
    items.push({ icon: "collection", title: "Paste from content projects", more: true, run: (x, y) => {
        picker(form, spot, x, y, openPanel).catch(failed);
    } });
    return items;
}

/** The last copied value, or the field of the last copy that goes here. */
function lastCopied(spot: Spot): Field | null {
    const value = copiedValue();
    const copy = copies()[0];
    if (value && (!copy || value.at >= copy.at)) {
        return value.field;
    }
    return copy ? copy.fields.filter((f) => f.name === spot.name && fieldIsSet(f))[0] || (copy.fields.length === 1 && fieldIsSet(copy.fields[0]) ? copy.fields[0] : null) : null;
}

function textOf(f: Field, most: number): string {
    const all = ([] as string[]).concat(...Object.keys(f.values).filter((name) => !/(?:^|\/)textIsRich$/.test(name))
        .map((name) => leaves(f.values[name]).filter((leaf) => !/(?:^|\/)textIsRich$/.test(leaf.path)).map((leaf) => valueText(leaf.value))));
    const holder = new DOMParser().parseFromString(all.join(", "), "text/html").body.textContent || "";
    // markup is left out only where it is rich text
    const text = (Object.keys(f.values).some((name) => /(?:^|\/)textIsRich$/.test(name)) ? holder : all.join(", ")).replace(/\s+/g, " ").trim();
    return text.length > most ? text.slice(0, most) + "…" : text;
}

// ------------------------------------------------------------------ windows at the pointer

function popup(html: string, name: string, x: number, y: number): HTMLElement {
    shut();
    const el = open = document.createElement("div");
    el.className = "twu-Projects-popup " + name;
    el.innerHTML = html;
    isolate(el);
    onTop(el, 10050);
    document.body.appendChild(el);
    place(el, x, y);
    const outside = (e: Event) => {
        if (!el.contains(e.target as Node)) {
            shut();
        }
    };
    const key = (e: KeyboardEvent) => {
        const options = Array.from(el.querySelectorAll<HTMLButtonElement>("[data-n]:not([disabled])"));
        const at = options.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === "Escape") {
            shut();
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            options[at < 0 ? e.key === "ArrowDown" ? 0 : options.length - 1 : (at + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length]?.focus();
        } else {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
    };
    const close = () => shut();
    document.addEventListener("mousedown", outside, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("blur", close);
    shut = () => {
        document.removeEventListener("mousedown", outside, true);
        document.removeEventListener("keydown", key, true);
        window.removeEventListener("blur", close);
        el.remove();
        open = null;
        shut = () => undefined;
    };
    return el;
}

function place(el: HTMLElement, x: number, y: number): void {
    const box = el.getBoundingClientRect();
    el.style.left = Math.max(4, Math.min(x, window.innerWidth - box.width - 4)) + "px";
    el.style.top = Math.max(4, Math.min(y, window.innerHeight - box.height - 4)) + "px";
}

function ownMenu(items: MenuItem[], x: number, y: number): void {
    const el = popup(items.map((item, n) => "<button type='button' role='menuitem' data-n='" + n + "'" + (item.disabled ? " disabled title='" + esc(item.disabled) + "'" : "") + ">" +
        (item.more ? ICON_PROJECT : ICON_COPY) + "<span>" + esc(item.title) + "</span></button>").join("") +
        "<div class='twu-Projects-popupHint'>Shift + right-click: browser menu</div>", "is-menu", x, y);
    el.setAttribute("role", "menu");
    el.querySelectorAll<HTMLElement>("[data-n]").forEach((b) => b.addEventListener("click", () => {
        shut();
        items[Number(b.dataset.n)].run(x, y);
    }));
    el.querySelector<HTMLElement>("[data-n]:not([disabled])")?.focus();
}

// ------------------------------------------------------------------ the values that fit

interface Choice {
    field: Field;
    from: string;
    same: boolean;
}

async function picker(form: HTMLFormElement, spot: Spot, x: number, y: number, openPanel: () => void): Promise<void> {
    const el = popup("<div class='twu-Projects-popupHead'><strong>Paste into " + esc(spot.label) + "</strong></div>" +
        "<input type='search' class='twu-Projects-input' placeholder='Search values, components and pages' aria-label='Search values, components and pages'>" +
        "<div class='twu-Projects-popupList'><p class='twu-Projects-none'>Loading…</p></div>" +
        "<div class='twu-Projects-popupFoot'><span>Replaces what is in the field</span><button type='button' class='twu-Copy-link' data-do='panel'>All content projects</button></div>", "is-picker", x, y);
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Paste into " + spot.label);
    const search = el.querySelector("input")!;
    search.focus();
    el.querySelector("[data-do=panel]")!.addEventListener("click", () => {
        shut();
        openPanel();
    });
    const type = dialogComponent(form)?.type || "";
    const entries = (await get<{ entries: Entry[] }>({ entries: "true", type, others: "true" })).entries;
    if (open !== el) {
        return;
    }
    const all = choices(spot, entries.map((e) => ({ copy: e as Copy, from: e.projectTitle })).concat(copies().map((copy) => ({ copy, from: "Copied values" }))));
    const list = el.querySelector<HTMLElement>(".twu-Projects-popupList")!;
    const draw = () => {
        const q = search.value.trim();
        const found = all.filter((c) => !q || wordsIn(fieldText(c.field) + "\n" + c.from, q));
        let group = "";
        list.innerHTML = found.slice(0, MOST).map((c) => {
            const title = c.same ? "Same field" : "Other values that fit";
            const head = title === group ? "" : "<div class='twu-Projects-popupGroup'>" + (group = title) + "</div>";
            return head + "<button type='button' data-n='" + all.indexOf(c) + "'><span class='twu-Projects-popupText'>" + esc(textOf(c.field, 140)) + "</span>" +
                "<span class='twu-Projects-popupFrom'>" + esc([c.field.label, c.from].join(" · ")) + "</span></button>";
        }).join("") + (found.length > MOST ? "<p class='twu-Projects-none'>" + (found.length - MOST) + " more: search to find them</p>" : "") ||
            "<p class='twu-Projects-none'>" + (all.length ? "Nothing matches the search." : "Nothing that was copied or is in a project fits this field.") + "</p>";
    };
    list.addEventListener("click", (e) => {
        const b = (e.target as Element).closest<HTMLElement>("[data-n]");
        if (b) {
            shut();
            pasteAt(form, spot, all[Number(b.dataset.n)].field);
        }
    });
    search.addEventListener("input", draw);
    search.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            list.querySelector<HTMLElement>("[data-n]")?.click();
        }
    });
    draw();
    place(el, x, y);
}

function choices(spot: Spot, sources: { copy: Copy; from: string }[]): Choice[] {
    const out: Choice[] = [];
    const seen = new Set<string>();
    sources.forEach(({ copy, from }) => copy.fields.filter(fieldIsSet).forEach((whole) => {
        // a multifield as it is, and each value in it
        [whole, ...partsOf(whole)].forEach((field) => {
            const where = [copy.title, copy.pageTitle, from].filter(Boolean).join(" · ");
            const key = JSON.stringify([field.label, field.values, where]);
            if (!seen.has(key) && !spot.fit(field).issue) {
                seen.add(key);
                out.push({ field, from: where, same: field.name === spot.name });
            }
        });
    }));
    return out.filter((c) => c.same).concat(out.filter((c) => !c.same));
}
