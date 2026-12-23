/*
 * Copy mode of a dialog: an icon in its header, then every field is something to select instead of something to edit.
 */
import { dialogComponent, pageTitle } from "./author";
import { keep } from "./buffer";
import { button, esc, failed, field as formField, inputValue, modal, notify, plural, post, projectFields, projects } from "./common";
import { cover, headerIcon, leaveModes, onLeave, toolbar } from "./dialogmodes";
import { dialogFields, readField } from "./form";
import type { DialogField } from "./form";
import { fieldIsSet } from "./model";
import type { Copy, Project } from "./model";

const ICON = "<svg viewBox='0 0 18 18' width='18' height='18' aria-hidden='true' focusable='false'><g fill='none' stroke='currentColor' stroke-width='1.6'>" +
    "<path d='M12 5V3.800a1 1 0 0 0-1-1H3.800a1 1 0 0 0-1 1V11a1 1 0 0 0 1 1H5' stroke-dasharray='2 1.300'/><rect x='6.200' y='6.200' width='9.300' height='9.300' rx='1'/>" +
    "<path d='M8.500 11l1.700 1.700 3.200-3.500'/></g></svg>";

interface Choice {
    field: DialogField;
    box: HTMLButtonElement;
    remove: () => void;
}

/** Add the icon to a dialog; `changed` is called when something was added to a project. */
export function addCopyMode(form: HTMLFormElement, changed: () => void): void {
    const toggle = headerIcon(form, "twu-Copy-toggle", "Copy values", ICON);
    if (!toggle) {
        return;
    }
    toggle.setAttribute("aria-pressed", "false");

    let mode: { choices: Choice[]; bar: HTMLElement } | null = null;

    const stop = () => leaveModes(form);

    const left = () => {
        if (!mode) {
            return;
        }
        mode.choices.forEach((choice) => choice.remove());
        mode.bar.remove();
        mode = null;
        form.classList.remove("twu-Copy");
        toggle.setAttribute("aria-pressed", "false");
    };

    const start = () => {
        leaveModes(form);
        const choices: Choice[] = [];
        dialogFields(form).forEach((field) => {
            // before the field is covered
            const empty = !Object.keys(readField(form, field).values).length;
            const { box, remove } = cover(field.el);
            box.setAttribute("role", "checkbox");
            box.setAttribute("aria-checked", "false");
            box.setAttribute("aria-label", "Copy " + field.label);
            if (empty) {
                box.disabled = true;
                box.title = "This field saves nothing now";
            }
            box.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                select(box, box.getAttribute("aria-checked") !== "true");
                count();
            });
            choices.push({ field, box, remove });
        });
        const bar = toolbar(form, "Copy values", "<span class='twu-Copy-count' role='status'></span>" +
            "<button type='button' class='twu-Copy-link' data-do='all'>Select all with a value</button>" +
            "<button type='button' class='twu-Copy-link' data-do='none'>Clear</button><span class='twu-Copy-space'></span>" +
            button("Exit", "data-do='exit'") + button("Add to project…", "data-do='project'") + button("Copy", "data-do='copy'", "cta"));
        onLeave(form, left);
        mode = { choices, bar };
        bar.addEventListener("click", (e) => {
            const what = (e.target as Element).closest<HTMLElement>("[data-do]")?.dataset.do;
            if (what === "all" || what === "none") {
                choices.filter((c) => !c.box.disabled)
                    .forEach((c) => select(c.box, what === "all" && fieldIsSet(readField(form, c.field))));
                count();
            } else if (what === "exit") {
                stop();
            } else if (what === "copy") {
                copy().catch(failed);
            } else if (what === "project") {
                toProject().catch(failed);
            }
        });
        form.classList.add("twu-Copy");
        toggle.setAttribute("aria-pressed", "true");
        count();
    };

    const select = (box: HTMLElement, on: boolean) => box.setAttribute("aria-checked", String(on));

    const selected = () => mode!.choices.filter((c) => c.box.getAttribute("aria-checked") === "true");

    const count = () => {
        const n = selected().length;
        mode!.bar.querySelector(".twu-Copy-count")!.textContent = n ? plural(n, "field") + " selected" : "Click the fields to copy";
        mode!.bar.querySelectorAll<HTMLButtonElement>("[data-do=copy], [data-do=project], [data-do=none]").forEach((b) => (b.disabled = !n));
    };

    const collect = (): Copy => {
        const component = dialogComponent(form);
        if (!component) {
            throw new Error("This dialog does not belong to a component on a page");
        }
        return {
            ...component, pageTitle: pageTitle(), origin: window.location.origin,
            fields: selected().map((c) => readField(form, c.field)).filter((f) => Object.keys(f.values).length)
        };
    };

    const copy = async () => {
        const values = collect();
        const everywhere = await keep(values);
        notify(plural(values.fields.length, "field") + " copied. " + (everywhere
            ? "Apply them to a component here, or paste them into the Content projects panel of another site."
            : "Apply them to a component of this site. (The browser did not allow the clipboard, which other sites need.)"));
        stop();
    };

    const toProject = async () => {
        const values = collect();
        chooseProject(values, await projects(), (project) => {
            notify(plural(values.fields.length, "field") + " added to \"" + project.title + "\"");
            stop();
            changed();
        });
    };

    toggle.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (mode) {
            stop();
        } else {
            start();
        }
    });
}

let lastProject = "";

function chooseProject(copy: Copy, all: { id: string; title: string }[], done: (project: Project) => void): void {
    const first = all.some((p) => p.id === lastProject) ? lastProject : all[0]?.id;
    const el = modal("Add to a content project", "<p>" + esc(plural(copy.fields.length, "field")) + " of " + esc(copy.title) + ": " +
        esc(copy.fields.map((f) => f.label).join(", ")) + "</p>" +
        formField("Project", "<select name='project' class='twu-Projects-input'>" + all.map((p) =>
            "<option value='" + esc(p.id) + "'" + (p.id === first ? " selected" : "") + ">" + esc(p.title) + "</option>").join("") +
            "<option value=''>New project…</option></select>") +
        "<div class='twu-Projects-new'>" + projectFields() + "</div>", [{ text: "Cancel" }, {
        text: "Add", variant: "cta", run: async (root) => {
            const id = root.querySelector<HTMLSelectElement>("[name=project]")!.value;
            const entry = JSON.stringify(copy);
            const project = await post<Project>(id ? { action: "add", project: id, entry }
                : { action: "create", title: inputValue(root, "title"), description: inputValue(root, "description"), entry });
            lastProject = project.id;
            done(project);
        }
    }]);
    const select = el.querySelector<HTMLSelectElement>("[name=project]")!;
    const show = () => (el.querySelector<HTMLElement>(".twu-Projects-new")!.hidden = !!select.value);
    select.addEventListener("change", () => {
        show();
        if (!select.value) {
            el.querySelector<HTMLElement>("[name=title]")!.focus();
        }
    });
    show();
    (all.length ? select : el.querySelector<HTMLElement>("[name=title]")!).focus();
}
