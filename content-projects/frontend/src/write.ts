/*
 * Put values into the fields of an open dialog, the way an author would: nothing is saved until the dialog is.
 */
import { propertyPath, readField } from "./form";
import type { DialogField } from "./form";
import type { Single, Tree, Value } from "./model";
import { changesBetween, listAround, textsOf } from "./shape";
import type { ListShape, Prop, Shape, Target } from "./shape";

const w = window as any;
const $ = (el: unknown) => (w.jQuery || w.$)?.(el);
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

async function until(ready: () => unknown, most = 3000): Promise<void> {
    for (const end = Date.now() + most; !ready() && Date.now() < end;) {
        await pause(15);
    }
}

function changed(el: Element): void {
    el.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Write values that fit (shape.ts) into a field. It is read again afterwards: when the field did not take them, it gets its
 * old values back and this fails.
 */
export async function writeField(form: HTMLElement, target: Target, values: Record<string, Value>): Promise<void> {
    const before = readField(form, target.field).values;
    try {
        await put(target, values);
        const refused = refusedBy(form, target.field, values);
        if (refused) {
            throw new Error("\"" + target.field.label + "\" did not accept " + refused);
        }
    } catch (err) {
        await put(target, before);
        throw err;
    }
}

/** Give a field back what readField returned before. */
export function restoreField(target: Target, values: Record<string, Value>): Promise<void> {
    return put(target, values);
}

function refusedBy(form: HTMLElement, field: DialogField, values: Record<string, Value>): string {
    const now = readField(form, field).values;
    // what is only there now is a default, such as a checkbox's value for unchecked
    const missing = changesBetween(now, values).filter((c) => c.after)[0];
    return missing ? "the value \"" + textsOf(missing.after!).join(", ").slice(0, 80) + "\"" : "";
}

async function put({ field, shape }: Target, values: Record<string, Value>): Promise<void> {
    const list = shape.lists[field.name];
    if (list) {
        await putList(field.el.querySelector(":scope > coral-multifield")!, list, values[field.name] || null);
        return;
    }
    for (const path of Object.keys(shape.props)) {
        if (path in values || shape.props[path].kind === "asset") {
            await putValue(field.el, path, shape.props[path], (values[path] || null) as Single | null);
        }
    }
}

// ------------------------------------------------------------------ multifields

async function putList(el: any, shape: ListShape, value: Value): Promise<void> {
    el.items.clear();
    if (value && value.type === "Node") {
        for (const name of Object.keys(value.nodes)) {
            await putNode(await addItem(el), shape.item!, value.nodes[name]);
        }
    } else if (value) {
        for (const text of textsOf(value)) {
            const item = await addItem(el);
            await putValue(item, "", shape.single!, { type: value.type, value: text });
        }
    }
    changed(el);
}

async function addItem(list: any): Promise<HTMLElement> {
    const item: HTMLElement = list.items.add(document.createElement("coral-multifield-item"));
    const has = !!list.querySelector(":scope > template")?.content.querySelector("[name], [data-granite-coral-multifield-name]");
    await until(() => !has || item.querySelector("[name], [data-granite-coral-multifield-name]"));
    if (w.Coral?.commons?.ready) {
        await Promise.race([new Promise<void>((done) => w.Coral.commons.ready(item, () => done())), pause(3000)]);
    }
    // AEM names the fields of a new item in a later step
    await pause(0);
    return item;
}

async function putNode(item: HTMLElement, shape: Shape, node: Tree): Promise<void> {
    const at = (path: string): Value => {
        const parts = path.split("/");
        const name = parts.pop()!;
        let n: Tree | undefined = node;
        parts.forEach((part) => (n = n?.nodes[part]));
        return n?.props[name] || n?.nodes[name] || null;
    };
    for (const path of Object.keys(shape.props)) {
        const value = at(path) as Single | null;
        // also what is not set: a new item can have defaults
        if (value || shape.props[path].kind !== "hidden") {
            await putValue(item, path, shape.props[path], value);
        }
    }
    for (const path of Object.keys(shape.lists)) {
        const list = Array.from(item.querySelectorAll("coral-multifield")).filter((el) => !listAround(el, item) &&
            isAt(propertyPath(el.getAttribute("data-granite-coral-multifield-name")), path))[0];
        if (list) {
            await putList(list, shape.lists[path], at(path));
        }
    }
}

// ------------------------------------------------------------------ one property

function isAt(name: string, path: string): boolean {
    return name === path || name.slice(-path.length - 1) === "/" + path;
}

/** The elements of a property. In an item its name starts with the item's; "" is the only property there. */
function elementsOf(root: Element, path: string): HTMLElement[] {
    const all = Array.from(root.querySelectorAll<HTMLElement>("[name]")).filter((el) => {
        const name = el.getAttribute("name")!;
        return name.indexOf("@") < 0 && propertyPath(name) && (!path || isAt(propertyPath(name), path)) &&
            (root.tagName === "CORAL-MULTIFIELD-ITEM" ? !listAround(el, root) : true);
    });
    // "title" is not "image/title"
    const shortest = Math.min(...all.map((el) => propertyPath(el.getAttribute("name")).length));
    return all.filter((el) => propertyPath(el.getAttribute("name")).length === shortest);
}

async function putValue(root: Element, path: string, prop: Prop, value: Single | null): Promise<void> {
    const elements = elementsOf(root, path);
    const el = elements[0] as any;
    const texts = value ? textsOf(value) : [];
    if (!el || prop.kind === "flag") {
        return;
    }
    if (prop.kind === "asset") {
        await putAsset(el.closest("coral-fileupload"), texts[0] || "");
    } else if (prop.kind === "rich") {
        await putRich(el.closest(".cq-RichText"), texts[0] || "");
    } else if (prop.kind === "check" || prop.kind === "choice" && el.matches("coral-radio, input[type=radio]")) {
        const widgets = elements.filter((e) => e.tagName.indexOf("CORAL-") === 0);
        (widgets.length ? widgets : elements).forEach((e: any) => {
            const on = texts.indexOf(e.getAttribute("value") || e.value) >= 0;
            if (e.checked !== on) {
                e.checked = on;
                changed(e);
            }
        });
    } else if (prop.kind === "hidden") {
        el.value = texts[0] || "";
        el.disabled = el.disabled && !texts.length;
    } else {
        // the older pickers have their name on the input only
        const host = el.closest(".granite-autocomplete, .coral-PathBrowser") || el;
        const api = $(host)?.adaptTo?.("foundation-field");
        if (prop.many && api?.setValues) {
            api.setValues(texts);
        } else if (api?.setValue) {
            api.setValue(texts[0] || "");
        } else if (prop.many && host.matches("select")) {
            Array.from((host as HTMLSelectElement).options).forEach((o) => (o.selected = texts.indexOf(o.value) >= 0));
        } else {
            host.value = texts[0] || "";
        }
        const id = host.querySelector(".js-coral-Autocomplete-hidden") as HTMLInputElement | null;
        if (id && id.value !== (texts[0] || "")) {
            // a picker (of users) that only takes what it has loaded: it shows the id then
            id.value = texts[0] || "";
            host.querySelector(".js-coral-Autocomplete-textfield").value = id.value;
        }
        if (prop.kind === "date" && texts[0] && !host.value && !isNaN(Date.parse(texts[0]))) {
            // in another format than the field's
            host.valueAsDate = new Date(texts[0]);
        }
        if (host.matches("input, textarea")) {
            host.dispatchEvent(new Event("input", { bubbles: true }));
        }
        changed(host);
    }
}

/** Markup without what could run: it can come from another site, and the editor puts it into this page. */
export function safeHtml(html: string): string {
    const body = new DOMParser().parseFromString(html, "text/html").body;
    body.querySelectorAll("script, style, iframe, object, embed, form, link, meta, base, svg, math, template").forEach((el) => el.remove());
    body.querySelectorAll("*").forEach((el) => Array.from(el.attributes).forEach((a) => {
        // eslint-disable-next-line no-control-regex
        if (/^on|^srcdoc$/i.test(a.name) || /^(?:javascript|vbscript|data:text)/i.test(a.value.replace(/[\u0000-\u0020]/g, ""))) {
            el.removeAttribute(a.name);
        }
    }));
    return body.innerHTML;
}

async function putRich(box: HTMLElement, text: string): Promise<void> {
    const plain = text && !/<[a-z][^>]*>/i.test(text);
    const holder = document.createElement("p");
    holder.textContent = text;
    const html = plain ? holder.outerHTML : safeHtml(text);
    const editable = box.querySelector<HTMLElement>(".cq-RichText-editable");
    const input = box.querySelector<HTMLInputElement>("input[data-cq-richtext-input]") || box.querySelector<HTMLInputElement>("input[type=hidden][name]");
    const editor = () => editable && $(editable)?.data?.("rteinstance");
    if (editable && $(editable)?.data) {
        await until(() => editor()?.editorKernel, 1500);
    }
    if (editor()?.editorKernel) {
        editor().setContent(html);
    } else if (editable) {
        editable.innerHTML = html;
    }
    if (editable) {
        changed(editable);
    }
    if (input && (!editor()?.editorKernel || !html)) {
        input.value = html;
    }
}

/** Choose an asset as if it was dropped on the field, which also makes it show the image. */
async function putAsset(upload: HTMLElement, path: string): Promise<void> {
    if (!path) {
        upload.querySelector<HTMLElement>("[coral-fileupload-clear]")?.click();
        return;
    }
    const url = path.split("/").map(encodeURIComponent).join("/");
    const metadata = await fetch(url + "/_jcr_content/metadata.json", { credentials: "same-origin" }).then((r) => r.ok ? r.json() : null, () => null);
    if (!metadata) {
        throw new Error("The asset " + path + " is not on this server");
    }
    const thumbnail = document.createElement("img");
    thumbnail.className = "cq-dd-image";
    thumbnail.alt = path;
    thumbnail.src = url + "/_jcr_content/renditions/cq5dam.thumbnail.319.319.png";
    const jq = w.jQuery || w.$;
    jq(upload).trigger(jq.Event("assetselected", { path, mimetype: metadata["dc:format"] || "", param: {}, thumbnail }));
}
