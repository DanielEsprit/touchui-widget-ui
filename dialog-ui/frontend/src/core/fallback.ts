/*
 * Server fallback for a single field.
 *
 * Used for fields whose options come from a datasource the resolver did not expand and for
 * resource types without a client renderer. Only that field is rendered on the server
 * (<field node>.html<content path>); a field rendered on its own has no form values, so the
 * stored value is applied to the returned markup here.
 */
import { config, log, warn } from "./namespace";
import { util } from "./util";
import type { Context } from "./context";
import type { DialogNode } from "./types";

/** Render one node on the server and apply its stored value. */
export async function renderOnServer(node: DialogNode, ctx: Context, reason: string): Promise<string> {
    const type = node["sling:resourceType"];
    if (config.unsupported === "skip" && reason !== "datasource") {
        warn("No renderer for", type, "- skipped", node.__path);
        return "";
    }
    if (!node.__path) {
        warn("Cannot render on the server without a node path:", type);
        return "";
    }
    const url = util.toUrlPath(node.__path) + ".html" + util.toUrlPath(ctx.root.contentPath);
    log("Server render (" + reason + "):", type, url);
    try {
        return applyValues(await util.fetchText(url), node, ctx);
    } catch (err) {
        warn("Server render failed for", node.__path, err);
        return "";
    }
}

/**
 * Set the stored value on server-rendered markup for a field named node.name.
 * Handles selects, radios, checkboxes/switches, button groups, pathfield-style
 * autocompletes, textareas and plain inputs/Coral value elements.
 */
export function applyValues(html: string, node: DialogNode, ctx: Context): string {
    if (!node.name || !ctx.hasValue(node)) {
        return html;
    }
    const values = util.toArray(ctx.value(node));
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const root = tpl.content;
    const sel = "[name=\"" + String(node.name).replace(/"/g, "\\\"") + "\"]";
    const has = (el: Element, attr = "value") => values.indexOf(el.getAttribute(attr) || "") >= 0;

    root.querySelectorAll("coral-select" + sel).forEach((el) => {
        el.querySelectorAll("coral-select-item").forEach((item) => setFlag(item, "selected", has(item)));
    });
    root.querySelectorAll("coral-buttongroup" + sel).forEach((el) => {
        el.querySelectorAll("button[value]").forEach((btn) => setFlag(btn, "selected", has(btn)));
    });
    root.querySelectorAll("coral-radio" + sel).forEach((el) => setFlag(el, "checked", has(el)));
    root.querySelectorAll("coral-checkbox" + sel + ", coral-switch" + sel).forEach((el) => {
        setFlag(el, "checked", values.indexOf(el.getAttribute("value") || "true") >= 0);
    });
    root.querySelectorAll("foundation-autocomplete" + sel).forEach((el) => {
        const list = el.querySelector("coral-taglist");
        if (list) {
            list.innerHTML = values.map((v) => "<coral-tag value=\"" + util.esc(v) + "\">" + util.esc(v) + "</coral-tag>").join("");
        }
    });
    root.querySelectorAll("textarea" + sel).forEach((el) => {
        el.textContent = values[0] || "";
    });
    root.querySelectorAll("input" + sel + ":not([type=hidden]), coral-numberinput" + sel +
        ", coral-datepicker" + sel + ", coral-colorinput" + sel).forEach((el) => {
        el.setAttribute("value", el.tagName === "CORAL-DATEPICKER" ? util.toIsoDate(values[0]) || "" : (values[0] || ""));
    });
    return tpl.innerHTML;
}

function setFlag(el: Element, attr: string, on: boolean): void {
    if (on) {
        el.setAttribute(attr, "");
    } else {
        el.removeAttribute(attr);
    }
}
