/*
 * Pasting into an open dialog: an icon in its header opens the panel; there, a value or a whole component is chosen. A
 * value goes into the field that is clicked, if its structure fits. The dialog is not saved: that stays the author's step.
 */
import { button, bindDiff, changeHtml, chosen, diffHtml, esc, modal, notify, plural } from "./common";
import { cover, headerIcon, leaveModes, onLeave, toolbar } from "./dialogmodes";
import { dialogFields, fieldOf, readField } from "./form";
import type { DialogField } from "./form";
import type { Component } from "./author";
import type { Copy, Field, Match, Preview, PreviewField, Value } from "./model";
import { changesBetween, fit, isMultifield, targetOf, textsOf, withDefaults } from "./shape";
import type { Fit, Prop, Target } from "./shape";
import { restoreField, writeField } from "./write";

const ICON = "<svg viewBox='0 0 18 18' width='18' height='18' aria-hidden='true' focusable='false'><g fill='none' stroke='currentColor' stroke-width='1.6'>" +
    "<path d='M6 3.500H4a1 1 0 0 0-1 1V15a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V4.500a1 1 0 0 0-1-1h-2'/><rect x='6' y='2' width='6' height='3' rx='.8'/><path d='M9 7.500v5.500M6.700 10.800L9 13.100l2.300-2.300'/></g></svg>";

/** Add the icon to a dialog; `open` shows the panel. */
export function addPasteMode(form: HTMLFormElement, open: () => void): void {
    headerIcon(form, "twu-Paste-toggle", "Paste values", ICON)?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        leaveModes(form);
        open();
    });
}

// ------------------------------------------------------------------ one value

interface Place {
    target: Target;
    fit: Fit;
}

/** The fields to choose from. A multifield that cannot take the value itself offers the fields in its items. */
function places(form: HTMLElement, source: Field, fields: DialogField[]): Place[] {
    const out: Place[] = [];
    fields.forEach((field) => {
        const target = targetOf(form, field);
        const place = { target, fit: fit(source, target) };
        if (place.fit.issue && isMultifield(field)) {
            const items = Array.from(field.el.querySelectorAll<HTMLElement>(":scope > coral-multifield > coral-multifield-item"));
            const inner = ([] as Place[]).concat(...items.map((item) => places(form, source, dialogFields(item))));
            if (inner.some((p) => !p.fit.issue)) {
                out.push(...inner);
                return;
            }
        }
        out.push(place);
    });
    return out;
}

/** Let the author click the field that gets a value. */
export function pasteField(form: HTMLFormElement, source: Field): void {
    leaveModes(form);
    const all = places(form, source, dialogFields(form));
    const fitting = all.filter((p) => !p.fit.issue);
    const same = all.filter((p) => p.target.field.name === source.name)[0];
    const likely = same && !same.fit.issue ? same : fitting.length === 1 ? fitting[0] : null;
    const bar = toolbar(form, "Paste a value", "<span class='twu-Copy-count' role='status'></span><span class='twu-Copy-space'></span>" +
        button("Cancel", "data-do='cancel'") + (likely ? button("Paste into " + likely.target.field.label, "data-do='likely'", "cta") : ""));
    const say = (text: string, problem = false) => {
        const el = bar.querySelector<HTMLElement>(".twu-Copy-count")!;
        el.textContent = text;
        el.classList.toggle("is-problem", problem);
    };
    say((fitting.length ? "Click the field for \"" + source.label + "\"" : "No field here can take \"" + source.label + "\". Click one to see why") + (same?.fit.issue ? ". The field with the same name cannot take it: " + same.fit.issue : ""), !fitting.length);
    const covers = all.map((place) => {
        const { field } = place.target;
        const { box, remove } = cover(field.el);
        box.classList.add("twu-Paste-box");
        box.classList.toggle("is-likely", place === likely);
        box.setAttribute("aria-label", "Paste into " + field.label);
        if (place.fit.issue) {
            box.setAttribute("aria-disabled", "true");
            box.title = "Does not fit: " + place.fit.issue;
        } else {
            box.title = "Paste into " + field.label;
        }
        box.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (place.fit.issue) {
                say("\"" + field.label + "\" cannot take it: " + place.fit.issue, true);
            } else {
                paste(place);
            }
        });
        return remove;
    });
    onLeave(form, () => {
        covers.forEach((remove) => remove());
        bar.remove();
    });
    const paste = (place: Place) => confirmPaste(form, place.target.field.label, source, place);
    bar.addEventListener("click", (e) => {
        const what = (e.target as Element).closest<HTMLElement>("[data-do]")?.dataset.do;
        if (what === "cancel") {
            leaveModes(form);
        } else if (what === "likely") {
            paste(likely!);
        }
    });
}

/** What is under the pointer: a field, also one in an item of a multifield, or an item that is a single value. */
export interface Spot {
    name: string;
    label: string;
    fit(source: Field): Fit;
    target: Target;
}

export function spotAt(form: HTMLFormElement, el: Element): Spot | null {
    const item = el.closest("coral-multifield-item");
    for (let at = el.closest<HTMLElement>(".coral-Form-fieldwrapper"); at && form.contains(at); at = at.parentElement!.closest<HTMLElement>(".coral-Form-fieldwrapper")) {
        const field = fieldOf(at);
        if (!field) {
            continue;
        }
        const target = targetOf(form, field);
        const list = target.shape.lists[field.name];
        const { props } = target.shape;
        if (!list && Object.keys(props).every((name) => !!props[name].locked || props[name].kind === "flag")) {
            return null;
        }
        if (list?.single && item && item.parentElement!.parentElement === at) {
            return inList(target, list.single, item);
        }
        return { name: field.name, label: field.label, target, fit: (source) => fit(source, target) };
    }
    return null;
}

/** One value of a simple multifield: the others stay as they are. */
function inList(target: Target, single: Prop, item: Element): Spot {
    const { name, label } = target.field;
    const items = Array.from(item.parentElement!.querySelectorAll(":scope > coral-multifield-item"));
    const one: Target = { field: target.field, shape: { props: { [name]: single }, lists: {} } };
    return {
        name, label: label + ", item " + (items.indexOf(item) + 1), target, fit: (source) => {
            const result = fit(source, one);
            const value = result.values?.[name];
            if (result.issue || !value || value.type === "Node") {
                return result.issue ? result : { issue: "there is no value to paste" };
            }
            const texts = items.map((other) => other === item ? textsOf(value)[0] : valueIn(other));
            return { values: { [name]: { type: value.type, value: texts } } };
        }
    };
}

function valueIn(item: Element): string {
    return Array.from(item.querySelectorAll<HTMLInputElement>("[name]")).filter((c) => c.getAttribute("name")!.indexOf("@") < 0)
        .map((c) => c.value).filter((v) => typeof v === "string" && v !== "")[0] || "";
}

export function pasteAt(form: HTMLFormElement, spot: Spot, source: Field): void {
    const result = spot.fit(source);
    if (result.issue) {
        notify("\"" + spot.label + "\" cannot take it: " + result.issue, "error");
        return;
    }
    confirmPaste(form, spot.label, source, { target: spot.target, fit: result });
}

/** Show what the field has now and what it would have; the dialog is only changed after that. */
function confirmPaste(form: HTMLFormElement, label: string, source: Field, place: Place): void {
    const { target, fit: { values } } = place;
    const before = readField(form, target.field).values;
    const changes = changesBetween(before, withDefaults(values!, target.shape));
    if (!changes.length) {
        leaveModes(form);
        notify("\"" + label + "\" has this value already");
        return;
    }
    const el = modal("Paste into " + label, (source.label && source.label !== label ? "<p class='twu-Projects-muted'>From \"" + esc(source.label) + "\"</p>" : "") +
        changeHtml(changes, target.field.name), [{ text: "Cancel" }, {
        text: "Paste", variant: "cta", run: () => {
            leaveModes(form);
            // after the window has closed, which gives the focus back to the dialog
            setTimeout(() => pasteInto(form, [place]), 0);
        }
    }], true);
    el.querySelector<HTMLElement>("[data-button='1']")!.focus();
}

async function pasteInto(form: HTMLFormElement, list: Place[]): Promise<void> {
    const undo: { target: Target; before: Record<string, Value> }[] = [];
    const problems: string[] = [];
    form.classList.add("twu-Paste-busy");
    try {
        for (const { target, fit: { values } } of list) {
            const before = readField(form, target.field).values;
            try {
                await writeField(form, target, values!);
                undo.push({ target, before });
            } catch (err) {
                problems.push((err as Error).message);
            }
        }
    } finally {
        form.classList.remove("twu-Paste-busy");
    }
    if (problems.length) {
        notify(problems.join("\n"), "error");
    }
    if (undo.length) {
        offerUndo(form, undo);
    }
}

function offerUndo(form: HTMLFormElement, undo: { target: Target; before: Record<string, Value> }[]): void {
    const what = undo.length === 1 ? "\"" + undo[0].target.field.label + "\"" : plural(undo.length, "field");
    const bar = toolbar(form, "Pasted", "<span class='twu-Copy-count' role='status'>Pasted into " + esc(what) + "</span><span>Choose Done to save it.</span>" +
        "<span class='twu-Copy-space'></span>" + button("Undo", "data-do='undo'") + button("OK", "data-do='ok'"));
    onLeave(form, () => bar.remove());
    undo.forEach((u) => u.target.field.el.classList.add("twu-Paste-done"));
    setTimeout(() => undo.forEach((u) => u.target.field.el.classList.remove("twu-Paste-done")), 2500);
    if (undo.length === 1) {
        undo[0].target.field.el.scrollIntoView?.({ block: "nearest" });
    }
    bar.addEventListener("click", async (e) => {
        const b = (e.target as Element).closest<HTMLButtonElement>("[data-do]");
        if (b?.dataset.do === "undo") {
            b.disabled = true;
            for (const u of undo.reverse()) {
                await restoreField(u.target, u.before);
            }
            notify("Undone");
        }
        if (b) {
            leaveModes(form);
        }
    });
}

// ------------------------------------------------------------------ a whole component

/** Compare all fields of a copy with what the dialog has now, and fill in the chosen ones. */
export function pasteAll(form: HTMLFormElement, to: Component, copy: Copy, match: Match): void {
    leaveModes(form);
    const targets = new Map(dialogFields(form).map((field) => [field.name, targetOf(form, field)] as [string, Target]));
    const found = new Map<string, Place>();
    const fields = copy.fields.map((source): PreviewField => {
        const target = targets.get(source.name);
        const row = { name: source.name, label: source.label };
        if (!target) {
            return { ...row, kind: "same", changes: [], problem: "The dialog has no such field" };
        }
        const result = fit(source, target);
        if (result.issue) {
            return { ...row, kind: "changed", changes: changesBetween({}, source.values), problem: "Does not fit: " + result.issue };
        }
        found.set(source.name, { target, fit: result });
        const before = readField(form, target.field).values;
        const changes = changesBetween(before, withDefaults(result.values!, target.shape));
        return { ...row, changes, kind: !changes.length ? "same" : changes.every((c) => !c.before) ? "added" : changes.every((c) => !c.after) ? "removed" : "changed" };
    });
    if (!fields.some((f) => f.kind !== "same" || f.problem)) {
        notify("The dialog has these values already");
        return;
    }
    const preview: Preview = {
        title: copy.title, type: copy.type, source: copy.path, target: to.path, page: "", pageTitle: copy.pageTitle, status: "ready",
        targetType: to.type, match, knownType: true, fields
    };
    const items = [{ target: to.path }];
    const el = modal("Paste into " + to.title, "<p>The dialog is filled in, not saved: look it over, then choose Done in it.</p>" +
        diffHtml([preview], { create: false, targets: false }), [{ text: "Cancel" }, {
        text: "Paste", variant: "cta", run: (root) => {
            const names = chosen(root, items)[0].names!;
            // after the window has closed, which gives the focus back to the dialog
            setTimeout(() => pasteInto(form, names.map((name) => found.get(name)!)), 0);
        }
    }], true);
    const main = el.querySelector<HTMLButtonElement>("[data-button='1']")!;
    bindDiff(el, (n) => (main.disabled = !n));
}
