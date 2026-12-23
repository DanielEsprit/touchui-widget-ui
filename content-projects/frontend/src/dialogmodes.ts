/*
 * What copying and pasting do to a dialog: an icon in its header, fields that are clicked instead of edited, and a bar at
 * the bottom. A dialog is in one mode at a time.
 */

const leaving = new WeakMap<HTMLElement, () => void>();

/** Leave the mode the dialog is in. */
export function leaveModes(form: HTMLElement): void {
    const leave = leaving.get(form);
    leaving.delete(form);
    leave?.();
}

/** Whether its fields are covered now. */
export function inMode(form: HTMLElement): boolean {
    return !!form.querySelector(".twu-Copy-box");
}

/** `leave` undoes the mode that starts now; the one before is left. */
export function onLeave(form: HTMLElement, leave: () => void): void {
    leaveModes(form);
    leaving.set(form, leave);
}

export function headerIcon(form: HTMLElement, name: string, title: string, icon: string): HTMLButtonElement | null {
    const actions = form.querySelector("coral-dialog-header .cq-dialog-actions") || form.querySelector(".cq-dialog-header .cq-dialog-actions");
    if (!actions || actions.querySelector("." + name)) {
        return null;
    }
    const el = document.createElement("button");
    el.type = "button";
    el.className = "cq-dialog-header-action twu-Copy-icon " + name;
    el.title = title;
    el.setAttribute("aria-label", title);
    el.innerHTML = icon;
    actions.prepend(el);
    return el;
}

/** Put a button over a field, which cannot be used meanwhile. */
export function cover(field: HTMLElement): { box: HTMLButtonElement; remove: () => void } {
    const box = document.createElement("button");
    box.type = "button";
    box.className = "twu-Copy-box";
    const children = Array.from(field.children);
    children.forEach((child) => child.setAttribute("inert", ""));
    field.classList.add("twu-Copy-field");
    field.appendChild(box);
    return {
        box, remove: () => {
            box.remove();
            children.forEach((child) => child.removeAttribute("inert"));
            field.classList.remove("twu-Copy-field");
        }
    };
}

export function toolbar(form: HTMLElement, label: string, html: string): HTMLElement {
    const bar = document.createElement("div");
    bar.className = "twu-Copy-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", label);
    bar.innerHTML = html;
    const content = form.querySelector("coral-dialog-content");
    if (content) {
        content.after(bar);
    } else {
        form.appendChild(bar);
    }
    return bar;
}
