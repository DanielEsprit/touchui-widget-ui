/*
 * What a dialog's field can hold, and whether a copied value has the same structure. The structure of a multifield's items
 * is in its template, so it is also known when there are no items.
 */
import { isColorValue } from "@shared/values";
import { binaryPath, isCopied, multifieldOf, split } from "./form";
import type { DialogField } from "./form";
import { leaves } from "./model";
import type { Field, Single, Tree, Value } from "./model";

export type PropKind = "text" | "rich" | "number" | "date" | "check" | "choice" | "color" | "asset" | "hidden" | "flag";

export interface Prop {
    kind: PropKind;
    /** It takes several values. */
    many: boolean;
    /** The type it is saved with, from its @TypeHint. */
    type: string;
    /** The values to choose from; for a checkbox, the values for checked and not checked. */
    options?: string[];
    min?: number;
    max?: number;
    maxLength?: number;
    /** Why it cannot be changed. */
    locked?: string;
}

/** The properties of a component, or of an item, and the multifields in it. */
export interface Shape {
    props: Record<string, Prop>;
    lists: Record<string, ListShape>;
}

/** A multifield: of one value per item, or of nodes. */
export interface ListShape {
    single?: Prop;
    item?: Shape;
    max?: number;
}

export interface Target {
    field: DialogField;
    shape: Shape;
}

const RICH_FLAG = /(?:^|\/)textIsRich$/;
const HTML = /^\s*<(?:p|ul|ol|h[1-6]|table|div|blockquote|pre)[\s>]/i;
const lastPart = (path: string) => path.slice(path.lastIndexOf("/") + 1);

// ------------------------------------------------------------------ the dialog's side

export function targetOf(form: HTMLElement, field: DialogField): Target {
    return { field, shape: shapeOf(field.el, hintsIn(form)) };
}

function hintsIn(root: ParentNode): Map<string, string> {
    const hints = new Map<string, string>();
    root.querySelectorAll<HTMLInputElement>("input[name*='@']").forEach((c) => {
        const { path, instruction } = split(c);
        if (path) {
            hints.set(path + "@" + instruction, c.getAttribute("value") ?? c.value);
        }
    });
    return hints;
}

/** The multifield an element is an item's part of, inside `root`. */
export function listAround(el: Element, root: ParentNode): Element | null {
    const list = el.parentElement?.closest("coral-multifield") || null;
    return list && list !== root && root.contains(list) ? list : null;
}

function shapeOf(root: ParentNode, hints: Map<string, string>): Shape {
    const shape: Shape = { props: {}, lists: {} };
    root.querySelectorAll("coral-multifield[data-granite-coral-multifield-name]").forEach((list) => {
        if (!listAround(list, root)) {
            const path = split(list, "data-granite-coral-multifield-name").path;
            if (path) {
                shape.lists[path] = listShape(list);
            }
        }
    });
    root.querySelectorAll("[name]").forEach((el) => {
        const { path, instruction } = split(el);
        if (instruction || !isCopied(path) || binaryPath(el) || path in shape.lists || el.closest("coral-multifield") && listAround(el, root)) {
            return;
        }
        const known = shape.props[path];
        if (!known) {
            shape.props[path] = propOf(el, path, hints);
        } else if (known.kind === "check" && el.matches("coral-checkbox, coral-switch")) {
            // several checkboxes for one property
            known.many = true;
            known.options!.push(checkedValue(el));
        } else if (known.kind === "choice" && el.matches("coral-radio")) {
            known.options!.push(el.getAttribute("value") || "");
        }
    });
    return shape;
}

function listShape(list: Element): ListShape {
    const max = Number(list.getAttribute("max")) || undefined;
    const template = list.querySelector<HTMLTemplateElement>(":scope > template");
    if (!template) {
        return { max };
    }
    const item = shapeOf(template.content, hintsIn(template.content));
    if (list.hasAttribute("data-granite-coral-multifield-composite")) {
        return { item, max };
    }
    const names = Object.keys(item.props);
    return names.length === 1 ? { single: item.props[names[0]], max } : { max };
}

function checkedValue(el: Element): string {
    return el.getAttribute("value") || (el as HTMLInputElement).value || "on";
}

function numberOf(el: Element, name: string): number | undefined {
    const text = el.getAttribute(name);
    return text === null || text === "" || isNaN(Number(text)) ? undefined : Number(text);
}

/** `el` is the outermost element with the property's name: the widget, not the input in it. */
function propOf(el: Element, path: string, hints: Map<string, string>): Prop {
    const hint = hints.get(path + "@TypeHint") || "";
    const prop: Prop = { kind: "text", many: /\[\]$/.test(hint), type: hint.replace("[]", "") };
    const upload = el.closest("coral-fileupload");
    if (RICH_FLAG.test(path)) {
        prop.kind = "flag";
        return prop;
    }
    if (upload) {
        prop.kind = lastPart(path) === "fileReference" ? "asset" : "hidden";
        // its inputs are always disabled until something is chosen
        prop.locked = upload.hasAttribute("disabled") ? "it is disabled" : undefined;
        return prop;
    }
    if (el.closest(".cq-RichText")) {
        prop.kind = "rich";
        return prop;
    }
    if (el.matches("coral-checkbox, coral-switch, input[type=checkbox]")) {
        prop.kind = "check";
        prop.options = [checkedValue(el)];
        const off = hints.get(path + "@DefaultValue");
        if (off !== undefined) {
            prop.options.push(off);
        }
    } else if (el.matches("coral-radio, input[type=radio]")) {
        prop.kind = "choice";
        prop.options = [el.getAttribute("value") || ""];
    } else if (el.matches("coral-select, coral-buttongroup, select")) {
        prop.kind = "choice";
        prop.many = prop.many || el.hasAttribute("multiple") || el.getAttribute("selectionmode") === "multiple";
        prop.options = Array.from(el.querySelectorAll("coral-select-item, option, button[value]")).map((o) => o.getAttribute("value") ?? o.textContent!.trim());
    } else if (el.matches("coral-numberinput, input[type=number]")) {
        prop.kind = "number";
        prop.min = numberOf(el, "min");
        prop.max = numberOf(el, "max");
    } else if (el.matches("coral-colorinput")) {
        prop.kind = "color";
    } else if (el.matches("coral-datepicker")) {
        prop.kind = "date";
    } else if (el.matches("input[type=hidden]") && !el.closest(".granite-autocomplete")) {
        prop.kind = "hidden";
    } else {
        prop.many = prop.many || el.matches("foundation-autocomplete[multiple]") || !!el.closest(".granite-autocomplete[multiple], .granite-autocomplete[data-multiple]");
        prop.maxLength = numberOf(el, "maxlength");
    }
    if (el.hasAttribute("disabled")) {
        prop.locked = "it is disabled";
    } else if (el.hasAttribute("readonly")) {
        prop.locked = "it is read only";
    }
    return prop;
}

// ------------------------------------------------------------------ comparing

/** The copied values by the names of the target's properties, or why they do not fit. */
export type Fit = { values: Record<string, Value>; issue?: undefined } | { issue: string; values?: undefined };

/** Whether a copied field (or one value of it) can go into a field of the dialog. */
export function fit(source: Field, target: Target): Fit {
    const { shape, field } = target;
    const all = Object.keys(source.values);
    const isRich = all.some((name) => RICH_FLAG.test(name));
    let names = all.filter((name) => !RICH_FLAG.test(name));
    const list = shape.lists[field.name];
    const to: Record<string, string> = {};
    if (list) {
        const main = names.indexOf(source.name) >= 0 ? source.name : names[0];
        if (names.length > 1) {
            return { issue: "it is a multifield, and this is several properties" };
        }
        to[main] = field.name;
    } else {
        const open = Object.keys(shape.props).filter((name) => shape.props[name].kind !== "flag");
        if (!open.length) {
            return { issue: "it saves nothing" };
        }
        if (!names.every((name) => open.indexOf(name) >= 0)) {
            // another name: what is not set does not count
            names = names.filter((name) => source.values[name] !== null);
        }
        const several = open.filter((name) => shape.props[name].kind !== "hidden");
        const used = new Set<string>();
        for (const name of names) {
            const same = open.indexOf(name) >= 0 ? name : open.filter((n) => lastPart(n) === lastPart(name))[0];
            const other = same || (names.length === 1 && several.length <= 1 ? field.name : "");
            if (!other || used.has(other)) {
                return { issue: "its properties are different (" + several.map(lastPart).join(", ") + ")" };
            }
            used.add(other);
            to[name] = other;
        }
        if (!names.length) {
            return { issue: "there is no value to paste" };
        }
    }
    const values: Record<string, Value> = {};
    for (const name of names) {
        const value = renumber(source.values[name]);
        const issue = list ? listIssue(value, list, isRich) : valueIssue(value, shape.props[to[name]], isRich);
        if (issue) {
            return { issue };
        }
        values[to[name]] = value;
    }
    return { values };
}

function valueIssue(value: Value, prop: Prop | undefined, isRich: boolean): string {
    if (!prop) {
        return "it has no such property";
    }
    if (prop.locked) {
        return prop.locked;
    }
    if (!value) {
        return "";
    }
    if (value.type === "Node") {
        return "it holds one value, and this is a multifield with items";
    }
    const texts = textsOf(value);
    if (texts.length > 1 && !prop.many) {
        return "it holds one value, and this is " + texts.length + " values";
    }
    for (const text of texts) {
        const issue = textIssue(text, value.type, prop, isRich);
        if (issue) {
            return issue;
        }
    }
    return "";
}

const short = (text: string) => "\"" + (text.length > 40 ? text.slice(0, 40) + "…" : text) + "\"";

function textIssue(text: string, type: string, prop: Prop, isRich: boolean): string {
    switch (prop.kind) {
        case "number":
            if (!/^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?\s*$/i.test(text)) {
                return "it takes a number, not " + short(text);
            }
            if (prop.type === "Long" && !/^\s*[-+]?\d+\s*$/.test(text)) {
                return "it takes a whole number, not " + short(text);
            }
            if (prop.min !== undefined && Number(text) < prop.min || prop.max !== undefined && Number(text) > prop.max) {
                return text + " is outside its range (" + (prop.min ?? "…") + " to " + (prop.max ?? "…") + ")";
            }
            return "";
        case "date":
            return type === "Date" || /^\d{4}-\d\d(?:-\d\d)?(?:[T ]|$)|^\d\d:\d\d/.test(text) ? "" : "it takes a date, not " + short(text);
        case "check":
            return prop.options!.indexOf(text) >= 0 ? "" : "it is a checkbox for " + prop.options!.map(short).join(" or ") + ", not " + short(text);
        case "choice":
            return !prop.options!.length || prop.options!.indexOf(text) >= 0 ? "" : short(text) + " is not one of its options";
        case "color":
            return isColorValue(text) || text.indexOf("${") >= 0 ? "" : "it takes a colour, not " + short(text);
        case "asset":
            return /^\/content\/dam\/./.test(text) ? "" : "it takes an asset, not " + short(text);
        case "text":
            if (isRich && HTML.test(text)) {
                return "it is plain text, and this is rich text";
            }
            if (type === "Date" || type === "Boolean" && prop.type !== "Boolean") {
                return "it is a text field, and this is a " + (type === "Date" ? "date" : "yes/no value");
            }
            return prop.maxLength && text.length > prop.maxLength ? "it takes at most " + prop.maxLength + " characters, and this has " + text.length : "";
        default:
            return "";
    }
}

function listIssue(value: Value, list: ListShape, isRich: boolean): string {
    if (!list.item && !list.single) {
        return "the structure of its items is not known";
    }
    if (!value) {
        return "";
    }
    const tooMany = (n: number) => list.max && n > list.max ? "it takes at most " + list.max + " items, and this has " + n : "";
    if (value.type !== "Node") {
        if (!list.single) {
            return "its items have several properties (" + propertyNames(list.item!) + "), and this is a single value";
        }
        return tooMany(textsOf(value).length) || valueIssue(value, { ...list.single, many: true }, isRich);
    }
    if (!list.item) {
        return "its items are single values, and these have properties";
    }
    if (Object.keys(value.props).length) {
        return "this is not a list of items";
    }
    const items = Object.keys(value.nodes);
    for (let i = 0; i < items.length; i++) {
        const issue = nodeIssue(value.nodes[items[i]], list.item, "");
        if (issue) {
            return "item " + (i + 1) + " does not fit: " + issue;
        }
    }
    return tooMany(items.length);
}

export function propertyNames(shape: Shape): string {
    return Object.keys(shape.props).filter((name) => shape.props[name].kind !== "flag").concat(Object.keys(shape.lists)).join(", ");
}

/** Every property of an item has to be one of the target's items. Those that only the target has stay empty: a copy has no empty ones. */
function nodeIssue(node: Tree, shape: Shape, prefix: string): string {
    const isRich = Object.keys(node.props).some((name) => RICH_FLAG.test(name));
    for (const name of Object.keys(node.props)) {
        const path = prefix + name;
        if (RICH_FLAG.test(name)) {
            continue;
        }
        const issue = path in shape.lists ? listIssue(node.props[name], shape.lists[path], isRich)
            : path in shape.props ? valueIssue(node.props[name], shape.props[path], isRich) : "";
        if (!(path in shape.lists) && !(path in shape.props)) {
            return "there is no \"" + path + "\" in its items (" + propertyNames(shape) + ")";
        }
        if (issue) {
            return "\"" + path + "\": " + issue;
        }
    }
    for (const name of Object.keys(node.nodes)) {
        const path = prefix + name;
        const issue = path in shape.lists ? listIssue(node.nodes[name], shape.lists[path], false) : nodeIssue(node.nodes[name], shape, path + "/");
        if (issue) {
            return path in shape.lists ? "\"" + path + "\": " + issue : issue;
        }
    }
    return "";
}

// ------------------------------------------------------------------ values

export function textsOf(value: Single): string[] {
    return Array.isArray(value.value) ? value.value : [value.value];
}

/** Items named as a dialog names them: item0, item1… */
function renumber(value: Value): Value {
    if (!value || value.type !== "Node") {
        return value;
    }
    const names = Object.keys(value.nodes);
    const items = names.length > 0 && names.every((name) => /^item\d+$/.test(name));
    const nodes: Record<string, Tree> = {};
    names.forEach((name, i) => (nodes[items ? "item" + i : name] = renumber(value.nodes[name]) as Tree));
    return { type: "Node", props: value.props, nodes };
}

const words = (html: string) => (new DOMParser().parseFromString(html, "text/html").body.textContent || "").replace(/\s+/g, " ").trim();

export function sameSingle(a: Single | null, b: Single | null): boolean {
    if (!a || !b) {
        return a === b;
    }
    const x = textsOf(a);
    const y = textsOf(b);
    return x.length === y.length && x.every((text, i) => text === y[i] || text.replace(/\r\n/g, "\n").trim() === y[i].replace(/\r\n/g, "\n").trim() ||
        a.type === "Date" && new Date(text).getTime() === new Date(y[i]).getTime() ||
        /^(?:Long|Double|Decimal)$/.test(b.type) && Number(text) === Number(y[i]) ||
        // the rich text editor writes markup its own way
        HTML.test(text) && HTML.test(y[i]) && words(text) === words(y[i]));
}

export interface Change {
    name: string;
    before: Single | null;
    after: Single | null;
}

/** What differs between two sets of values. */
export function changesBetween(before: Record<string, Value>, after: Record<string, Value>): Change[] {
    const flat = (values: Record<string, Value>) => {
        const out = new Map<string, Single>();
        Object.keys(values).forEach((name) => leaves(values[name], name).forEach((leaf) => out.set(leaf.path, leaf.value)));
        return out;
    };
    const a = flat(before);
    const b = flat(after);
    const names = Array.from(new Set([...Array.from(a.keys()), ...Array.from(b.keys())])).filter((name) => !RICH_FLAG.test(name));
    return names.map((name) => ({ name, before: a.get(name) || null, after: b.get(name) || null })).filter((c) => !sameSingle(c.before, c.after));
}

/** The values as the dialog will have them: a checkbox that a copy says nothing about has its value for not checked. */
export function withDefaults(values: Record<string, Value>, shape: Shape): Record<string, Value> {
    const off = (props: Record<string, Single>, of: Shape): Record<string, Single> => {
        const out = { ...props };
        Object.keys(of.props).forEach((name) => {
            const { kind, many, options } = of.props[name];
            if (kind === "check" && !many && options![1] !== undefined && !out[name] && name.indexOf("/") < 0) {
                out[name] = { type: "String", value: options![1] };
            }
        });
        return out;
    };
    const items = (value: Value, list: ListShape | undefined): Value => {
        if (!value || value.type !== "Node" || !list?.item) {
            return value;
        }
        const nodes: Record<string, Tree> = {};
        Object.keys(value.nodes).forEach((name) => {
            const node = value.nodes[name];
            const inner: Record<string, Tree> = {};
            Object.keys(node.nodes).forEach((n) => (inner[n] = items(node.nodes[n], list.item!.lists[n]) as Tree));
            nodes[name] = { type: "Node", props: off(node.props, list.item!), nodes: inner };
        });
        return { type: "Node", props: value.props, nodes };
    };
    const out: Record<string, Value> = {};
    Object.keys(values).forEach((name) => {
        const prop = shape.props[name];
        out[name] = !values[name] && prop?.kind === "check" && !prop.many && prop.options![1] !== undefined
            ? { type: "String", value: prop.options![1] } : items(values[name], shape.lists[name]);
    });
    return out;
}

export function isMultifield(field: DialogField): boolean {
    return !!multifieldOf(field.el);
}
