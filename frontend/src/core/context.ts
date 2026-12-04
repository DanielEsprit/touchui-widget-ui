/*
 * The render context handed to every widget function.
 *
 * A context knows the content being edited (the data scope), the dialog it came from and
 * how to render child nodes. Multifield items get a child context with a narrower scope.
 */
import { config, log, normalizeType, warn, widgets } from "./namespace";
import { util } from "./util";
import { renderOnServer } from "./fallback";
import type { AttrMap, ContentData, DialogNode } from "./types";

export interface ContextOptions {
    /** content JSON for the current scope */
    data?: ContentData;
    /** repository path of the resource being edited */
    contentPath: string;
    /** repository path of the dialog root (e.g. /mnt/override/apps/x/cq:dialog) */
    dialogPath: string;
    /** true inside a composite multifield item/template */
    inComposite?: boolean;
    root?: Context;
}

export interface FieldOptions {
    forceWrap?: boolean;
    tooltipPlacement?: string;
}

export interface FieldParts {
    wrapped: boolean;
    labelId: string | null;
    descriptionId: string | null;
    /** Space separated ids for labelledby / aria-labelledby. */
    labelledby: string | undefined;
    /** Class to add to the field element; only wrapped fields get it. */
    fieldClass: string | undefined;
    required: boolean;
    /** Wrap the field markup with its label and description tooltip. */
    wrap(fieldHtml: string, extraWrapperClass?: string): string;
}

/** Thrown when a dialog needs the server to decide what it shows (see config.unresolvedConditions). */
export class UnresolvedConditionError extends Error {
    constructor(readonly conditionType: string, readonly path?: string) {
        super("Render condition needs the server: " + conditionType + " (" + path + ")");
        this.name = "UnresolvedConditionError";
        Object.setPrototypeOf(this, UnresolvedConditionError.prototype);
    }
}

export class Context {
    data: ContentData;
    contentPath: string;
    dialogPath: string;
    inComposite: boolean;
    root: Context;
    /** sling:resourceType of the component being edited (root context only). */
    resourceType?: string;

    constructor(opts: ContextOptions) {
        this.data = opts.data || {};
        this.contentPath = opts.contentPath;
        this.dialogPath = opts.dialogPath;
        this.inComposite = !!opts.inComposite;
        this.root = opts.root || this;
    }

    /** A copy of this context with a different data scope (multifield items, templates). */
    withData(data: ContentData, extra?: Partial<ContextOptions>): Context {
        return new Context(Object.assign({
            data,
            contentPath: this.contentPath,
            dialogPath: this.dialogPath,
            inComposite: this.inComposite,
            root: this.root
        }, extra || {}));
    }

    /** Render one node with the widget registered for its sling:resourceType. */
    render(node: unknown): Promise<string> {
        if (!util.isNode(node) || !isRendered(node, this)) {
            return Promise.resolve("");
        }
        const type = normalizeType(node["sling:resourceType"]);
        const fn = widgets[type];

        // Datasources run on the server, so the field is rendered there unless the widget opts in.
        const usesDatasource = util.isNode(node.datasource) && !(fn && fn.handlesDatasource);

        if (!fn || usesDatasource) {
            if (!type) {
                // Untyped nodes (granite:data, parentConfig, ...) are configuration, not markup.
                return Promise.resolve("");
            }
            const served = renderOnServer(node, this, usesDatasource ? "datasource" : "unsupported");
            return isRenderHidden(node) ? served.then(hideMarkup) : served;
        }
        const recover = (err: unknown): Promise<string> => {
            if (err instanceof UnresolvedConditionError) {
                throw err; // the whole dialog goes to the server, not just this field
            }
            warn("Renderer failed for", type, node.__path, err);
            return renderOnServer(node, this, "error");
        };
        let html: Promise<string>;
        try {
            html = Promise.resolve(fn(node, this)).catch(recover);
        } catch (err) {
            html = Promise.resolve().then(() => recover(err));
        }
        return isRenderHidden(node) ? html.then(hideMarkup) : html;
    }

    /** Render every child of node.items (or of node[childName]), in order. */
    renderChildren(node: DialogNode | undefined, childName?: string): Promise<string> {
        const holder = node && node[childName || "items"];
        if (!util.isNode(holder)) {
            return Promise.resolve("");
        }
        return util.join(util.children(holder).map((child) => this.render(child)));
    }

    /** Stored value for a field, falling back to the node's own `value` default. Honors ignoreData. */
    value(node: DialogNode | undefined): any {
        if (!node || !node.name || util.bool(node.ignoreData)) {
            return node ? node.value : undefined;
        }
        const stored = util.getByName(this.data, node.name);
        return stored !== undefined ? stored : node.value;
    }

    /** True when the content has its own value for the field (so checked/selected defaults are ignored). */
    hasValue(node: DialogNode | undefined): boolean {
        return !!(node && node.name) && !util.bool(node.ignoreData) && util.getByName(this.data, node.name) !== undefined;
    }

    /**
     * granite:* common attributes (id, class, title, hidden, data, role...), merged with the
     * classes a widget adds itself.
     */
    commonAttrs(node: DialogNode, base?: AttrMap): AttrMap {
        const out: AttrMap = Object.assign({}, base || {});
        let classes = ([] as any[]).concat(out["class"] || []);
        if (node["granite:class"]) {
            classes = classes.concat(String(node["granite:class"]).split(/\s+/));
        }
        if (isRenderHidden(node)) {
            classes.push(RENDER_HIDDEN_CLASS);
            out.hidden = true;
        }
        out["class"] = classes.length ? classes : undefined;
        if (node["granite:id"]) { out.id = node["granite:id"]; }
        if (node["granite:title"]) { out.title = util.t(node["granite:title"]); }
        if (node["granite:hidden"] !== undefined && util.bool(node["granite:hidden"])) { out.hidden = true; }
        if (node["granite:role"]) { out.role = node["granite:role"]; }
        if (node["granite:itemscope"]) { out.itemscope = true; }
        if (node["granite:itemtype"]) { out.itemtype = node["granite:itemtype"]; }
        if (node["granite:itemprop"]) { out.itemprop = node["granite:itemprop"]; }
        if (node["granite:rel"]) { out.rel = node["granite:rel"]; }
        const data = node["granite:data"];
        if (util.isNode(data)) {
            Object.keys(data).forEach((k) => {
                if (k.indexOf("jcr:") === 0 || util.isNode(data[k])) {
                    return;
                }
                out["data-" + k] = Array.isArray(data[k]) ? data[k].join(",") : data[k];
            });
        }
        return out;
    }

    /** Validation attributes every Granite form field carries. */
    validationAttrs(node: DialogNode): AttrMap {
        const v = node.validation ? ([] as string[]).concat(node.validation).join(" ") : "";
        return { "data-foundation-validation": v || true, "data-validation": v || true };
    }

    /**
     * Label/description handling shared by all form fields (Granite's Field wrapper).
     * Returns ids to reference from the field and a wrap() that adds the wrapper markup.
     */
    field(node: DialogNode, options?: FieldOptions): FieldParts {
        const opts = options || {};
        const label = util.t(node.fieldLabel);
        const description = util.t(node.fieldDescription);
        const required = util.bool(node.required);
        const wrapped = !!(label || description || node.wrapperClass || opts.forceWrap);
        const id = util.uid();
        const labelId = label ? "label_" + id : null;
        const descId = description ? "description_" + id : null;

        return {
            wrapped,
            labelId,
            descriptionId: descId,
            labelledby: [labelId, descId].filter(Boolean).join(" ") || undefined,
            fieldClass: wrapped ? "coral-Form-field" : undefined,
            required,
            wrap(fieldHtml: string, extraWrapperClass?: string): string {
                if (!wrapped) {
                    return fieldHtml;
                }
                let html = "<div" + util.attrs({
                    "class": ["coral-Form-fieldwrapper", extraWrapperClass, node.wrapperClass]
                }) + ">";
                if (label) {
                    html += "<label" + util.attrs({ id: labelId, "class": "coral-Form-fieldlabel" }) + ">" +
                        util.esc(label) + (required ? " *" : "") + "</label>";
                }
                html += fieldHtml;
                if (description) {
                    html += fieldInfo(descId!, description, opts.tooltipPlacement || "left");
                }
                return html + "</div>";
            }
        };
    }
}

/** Class on everything rendered for a node with renderHidden (the stylesheet hides it). */
export const RENDER_HIDDEN_CLASS = "twu-renderHidden";

/**
 * renderHidden: the node is rendered (so its value is still loaded and submitted with the
 * form) but not shown. The dialog root itself is never hidden.
 */
export function isRenderHidden(node: DialogNode | undefined): boolean {
    return !!node && util.bool(node.renderHidden) &&
        normalizeType(node["sling:resourceType"]) !== "cq/gui/components/authoring/dialog";
}

/** Mark every top-level element of rendered markup as hidden. */
export function hideMarkup(html: string): string {
    if (!html || typeof document === "undefined") {
        return html;
    }
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const elements = Array.from(tpl.content.children);
    if (!elements.length) {
        return html;
    }
    elements.forEach((el) => {
        el.classList.add(RENDER_HIDDEN_CLASS);
        el.setAttribute("hidden", "");
    });
    return tpl.innerHTML;
}

/** Attributes that hide an element built for a renderHidden node (for wrappers a widget builds itself). */
export function renderHiddenAttrs(node: DialogNode): { "class"?: string; hidden?: boolean } {
    return isRenderHidden(node) ? { "class": RENDER_HIDDEN_CLASS, hidden: true } : {};
}

/** The info icon + tooltip Granite renders for fieldDescription. */
export function fieldInfo(descId: string, description: string, placement?: string): string {
    return "<coral-icon" + util.attrs({
        "class": "coral-Form-fieldinfo", icon: "infoCircle", tabindex: "0",
        "aria-labelledby": descId, "aria-describedby": descId, alt: "description"
    }) + "></coral-icon><coral-tooltip" + util.attrs({ target: "_prev", placement: placement || "left", id: descId }) +
        "><coral-tooltip-content>" + util.esc(description) + "</coral-tooltip-content></coral-tooltip>";
}

/** Hidden helper inputs (foundation-field-related) for Sling POST hints. */
export function hiddenHint(name: string, suffix: string, value?: string): string {
    return "<input" + util.attrs({
        "class": "foundation-field-related", type: "hidden", name: name + suffix, value
    }) + ">";
}

/**
 * Decide whether a node renders: sling:hideResource, granite:hide and the render conditions
 * that can be evaluated without the server (simple/not/and/or with literal expressions).
 */
export function isRendered(node: DialogNode, ctx: Context): boolean {
    if (util.bool(node["sling:hideResource"]) || util.bool(node["granite:hide"])) {
        return false;
    }
    const cond = node["granite:rendercondition"] || node.rendercondition;
    return util.isNode(cond) ? evalCondition(cond, ctx) : true;
}

const CONDITION_BASES = [
    "granite/ui/components/coral/foundation/renderconditions/",
    "granite/ui/components/foundation/renderconditions/"
];

export function evalCondition(cond: DialogNode, ctx: Context): boolean {
    const type = normalizeType(cond["sling:resourceType"]);
    let name = type;
    CONDITION_BASES.forEach((base) => {
        if (type.indexOf(base) === 0) {
            name = type.substring(base.length);
        }
    });
    const kids = util.children(cond).filter((c) => c["sling:resourceType"]);
    switch (name) {
        case "simple":
            if (typeof cond.expression === "boolean" || /^(true|false)$/.test(String(cond.expression))) {
                return util.bool(cond.expression);
            }
            break; // an EL expression (${cqDesign...}, ${granite:...}) needs the server
        case "not":
            return !kids.every((c) => evalCondition(c, ctx));
        case "and":
            return kids.every((c) => evalCondition(c, ctx));
        case "or":
            return kids.some((c) => evalCondition(c, ctx));
    }
    // Policy, privilege, feature-flag and EL conditions are decided on the server. Guessing
    // "true" would show authors fields the server hides, so by default the whole dialog goes
    // back to the server render instead.
    if (config.unresolvedConditions !== "render") {
        throw new UnresolvedConditionError(type, cond.__path);
    }
    log("Render condition not evaluated client-side, rendering anyway:", type, cond.__path);
    return true;
}
