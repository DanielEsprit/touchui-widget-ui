/*
 * What a dialog's fields would save. A dialog is a form for the Sling POST servlet: properties by name, with instructions
 * in names such as "./date@TypeHint" and "./checkbox@Delete". The values are read as they are now, saved or not.
 */
import type { Field, Single, Tree, Value, ValueType } from "./model";

const TYPES = ["String", "Long", "Double", "Decimal", "Boolean", "Date"];
const PROTECTED = /^(?:jcr:(?:primaryType|mixinTypes|uuid|created|createdBy|lastModified|lastModifiedBy)|sling:resource(?:Type|SuperType)|rep:.*|cq:Live.*)$/;

/** A field of the dialog on screen. */
export interface DialogField {
    el: HTMLElement;
    name: string;
    label: string;
}

/** "./links/item0/./label" and "links/item0/label" are the same property. "" for what is not one of the component. */
export function propertyPath(name: string | null): string {
    const parts = String(name || "").split("/").filter((part) => part !== ".");
    return !parts.length || parts.some((part) => !part || part === ".." || part.charAt(0) === ":") || parts[0] === "_charset_" ? "" : parts.join("/");
}

export function split(control: Element, attribute = "name"): { path: string; instruction: string } {
    const name = control.getAttribute(attribute) || "";
    const at = name.indexOf("@");
    return { path: propertyPath(at < 0 ? name : name.slice(0, at)), instruction: at < 0 ? "" : name.slice(at + 1) };
}

export function multifieldOf(wrapper: Element): Element | null {
    return wrapper.querySelector(":scope > coral-multifield[data-granite-coral-multifield-name]");
}

/** The fields of a dialog, or of an item of a multifield: not those in the items of a multifield in it, which are part of that. */
export function dialogFields(root: HTMLElement): DialogField[] {
    const out: DialogField[] = [];
    const around = root.closest(".coral-Form-fieldwrapper, coral-multifield");
    root.querySelectorAll<HTMLElement>(".coral-Form-fieldwrapper").forEach((el) => {
        if (el.parentElement!.closest(".coral-Form-fieldwrapper, coral-multifield") === around) {
            const field = fieldOf(el);
            if (field) {
                out.push(field);
            }
        }
    });
    return out;
}

/** The field in a wrapper; null when it has nothing to copy. */
export function fieldOf(el: HTMLElement): DialogField | null {
    const name = nameOf(el);
    return name ? { el, name, label: labelOf(el) || name } : null;
}

function nameOf(wrapper: Element): string {
    const multifield = multifieldOf(wrapper);
    if (multifield) {
        return propertyPath(multifield.getAttribute("data-granite-coral-multifield-name"));
    }
    if (wrapper.querySelector("input[type=password]")) {
        return "";
    }
    const names = Array.from(wrapper.querySelectorAll("[name]"))
        .filter((c) => !binaryPath(c)).map((c) => split(c)).filter((n) => !n.instruction && isCopied(n.path)).map((n) => n.path);
    // an image: what it shows, not the name of the uploaded file
    return names.filter((name) => /(?:^|\/)fileReference$/.test(name))[0] || names[0] || "";
}

function labelOf(wrapper: Element): string {
    const label = wrapper.querySelector(":scope > .coral-Form-fieldlabel, :scope > label") ||
        wrapper.querySelector("coral-checkbox-label, coral-switch-label");
    const copy = label && label.cloneNode(true) as Element;
    copy?.querySelectorAll(".twu-Projects-hint").forEach((hint) => hint.remove());
    return (copy?.textContent || "").replace(/\s+/g, " ").replace(/\s*\*\s*$/, "").trim();
}

export function binaryPath(control: Element): boolean {
    return control.matches("input[type=file], coral-fileupload");
}

export function isCopied(path: string): boolean {
    return !!path && !path.split("/").some((part) => PROTECTED.test(part));
}

/** The values a control sends; null when it sends nothing. */
function sent(control: Element): string[] | null {
    const c = control as HTMLInputElement;
    if (c.disabled || !c.matches("input, select, textarea") || c.matches("[type=file], [type=button], [type=submit], [type=password]")) {
        return null;
    }
    if (c.matches("select")) {
        const options = Array.from((control as HTMLSelectElement).selectedOptions).map((o) => o.value);
        return options.length ? options : null;
    }
    return (c.type === "checkbox" || c.type === "radio") && !c.checked ? null : [c.value];
}

/** Everything a field saves. Empty when it saves nothing now (it is disabled, or a password). */
export function readField(form: HTMLElement, field: DialogField): Field {
    const multifield = multifieldOf(field.el);
    const instructions = new Map<string, string>();
    form.querySelectorAll<HTMLInputElement>("input[name*='@']").forEach((control) => {
        const { path, instruction } = split(control);
        if (path && !control.disabled) {
            instructions.set(path + "@" + instruction, control.value);
        }
    });
    const binaries = new Set(Array.from(field.el.querySelectorAll("[name]")).filter(binaryPath).map((c) => split(c).path));
    const controls = (root: Element) => Array.from(root.querySelectorAll<HTMLInputElement>("input[name], select[name], textarea[name]"));
    const paths = new Set<string>();
    controls(field.el).forEach((control) => {
        const { path } = split(control);
        if (isCopied(path) && !binaries.has(path) && !control.disabled && control.type !== "password") {
            paths.add(path);
        }
    });
    const found = new Map<string, string[]>();
    // from the whole form: a dialog can send the same property from more than one place, and all of it is saved
    controls(form).forEach((control) => {
        const { path, instruction } = split(control);
        if (!paths.has(path) || control.disabled || control.type === "password") {
            return;
        }
        // "@Delete" alone: the property is removed unless something else is sent
        const values = instruction ? null : sent(control);
        if (values || !instruction || instruction === "Delete") {
            found.set(path, (found.get(path) || []).concat(values || []));
        }
    });
    const values: Record<string, Value> = {};
    if (multifield && multifield.hasAttribute("data-granite-coral-multifield-composite")) {
        values[field.name] = tree(field.name, found, instructions);
    } else {
        found.forEach((texts, path) => (values[path] = single(path, texts, instructions)));
    }
    // an image that was not changed is not sent, but it is there
    const asset = !Object.keys(values).length && /(?:^|\/)fileReference$/.test(field.name) && assetOf(field.el);
    if (asset) {
        values[field.name] = { type: "String", value: asset };
    }
    return { name: field.name in values ? field.name : Object.keys(values)[0] || field.name, label: field.label, values };
}

/** The asset an upload field shows. */
function assetOf(wrapper: Element): string {
    const edit = wrapper.querySelector(".cq-FileUpload-edit");
    const w = window as any;
    return String(edit && ((w.jQuery || w.$)?.(edit).data("cqFileuploadFilereference") || edit.getAttribute("data-cq-fileupload-filereference")) || "");
}

/** What the Sling POST servlet makes of the texts sent for a property. */
function single(path: string, sentTexts: string[], instructions: Map<string, string>): Single | null {
    let texts = sentTexts;
    const hint = instructions.get(path + "@TypeHint") || "";
    if (instructions.get(path + "@IgnoreBlanks") === "true") {
        texts = texts.filter((t) => t !== "");
    }
    const fallback = instructions.get(path + "@DefaultValue");
    if (fallback !== undefined && (texts.length ? texts.every((t) => t === "") : instructions.get(path + "@UseDefaultWhenMissing") === "true")) {
        texts = [fallback];
    }
    if (!texts.length || texts.length === 1 && texts[0] === "") {
        return null;
    }
    const name = hint.replace("[]", "");
    const type = (TYPES.indexOf(name) >= 0 ? name : "String") as ValueType;
    return { type, value: texts.length > 1 || /\[\]$/.test(hint) ? texts : texts[0] };
}

/** The items of a composite multifield are nodes: "links/item0/label". */
function tree(base: string, found: Map<string, string[]>, instructions: Map<string, string>): Tree | null {
    const root: Tree = { type: "Node", props: {}, nodes: {} };
    found.forEach((texts, path) => {
        if (path.indexOf(base + "/") !== 0) {
            return;
        }
        const parts = path.slice(base.length + 1).split("/");
        const name = parts.pop()!;
        let node: Tree = root;
        parts.forEach((part) => (node = node.nodes[part] = node.nodes[part] || { type: "Node", props: {}, nodes: {} }));
        const value = single(path, texts, instructions);
        if (value) {
            node.props[name] = value;
        }
    });
    return prune(root) ? root : null;
}

/** Nested multifields without items leave a name that is neither a property nor a node; nodes stay, for empty items. */
function prune(node: Tree): boolean {
    return Object.keys(node.props).length + Object.keys(node.nodes).length > 0;
}
