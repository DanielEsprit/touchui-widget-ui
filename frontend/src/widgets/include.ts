/*
 * Includes: render another resource in place.
 *
 *   granite/ui/components/coral/foundation/include   path, resourceType
 *   granite/ui/components/foundation/include         older alias of the same
 *   acs-commons/granite/ui/components/include        ACS Commons parameterised include:
 *   acs-commons/components/authoring/include           "namespace" and a "parameters" child
 *
 * With the server resolver (.twu.json) includes arrive already inlined. This renderer is for
 * dialogs loaded from .infinity.json: the target is fetched as JSON and rendered with the same
 * context. For the ACS include, ${{name}} / ${{name:default}} / ${{(Boolean)name:false}}
 * placeholders are filled and field names move under the namespace, as ACS Commons does.
 */
import { normalizeType, register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import { loadDialog } from "../core/data";
import type { DialogNode } from "../core/types";

export const INCLUDE_TYPES = [
    "granite/ui/components/coral/foundation/include",
    "granite/ui/components/foundation/include"
];
export const ACS_INCLUDE_TYPES = [
    "acs-commons/granite/ui/components/include",
    "acs-commons/components/authoring/include"
];

export interface IncludeScope {
    parameters: Record<string, unknown>;
    namespace: string;
}

const PLACEHOLDER = /\$\{\{(?:\((\w+)\))?([\w.:-]+?)(?::([^}]*))?\}\}/g;
const WHOLE_PLACEHOLDER = new RegExp("^" + PLACEHOLDER.source + "$");
/** non-enumerable marker: the scope a node was included under */
const SCOPE = "__twuScope";

function cast(value: unknown, type: string | undefined): unknown {
    if (!type) {
        return value === undefined || value === null ? "" : value;
    }
    const s = String(value === undefined || value === null ? "" : value).trim();
    if (type === "Boolean") {
        return s.toLowerCase() === "true";
    }
    if (type === "Long" || type === "Integer" || type === "Double") {
        const n = Number(s);
        return s !== "" && !isNaN(n) ? n : s;
    }
    return s;
}

function lookup(scope: IncludeScope, name: string, fallback: string | undefined): unknown {
    const v = scope.parameters[name];
    return v !== undefined && v !== null ? v : fallback;
}

/** Fill placeholders in one property value. A value that is a single placeholder keeps its type. */
export function resolveValue(value: unknown, scope: IncludeScope): unknown {
    if (Array.isArray(value)) {
        return value.map((v) => (typeof v === "string" ? String(resolveValue(v, scope)) : v));
    }
    if (typeof value !== "string" || value.indexOf("${{") < 0) {
        return value;
    }
    const whole = WHOLE_PLACEHOLDER.exec(value);
    if (whole) {
        return cast(lookup(scope, whole[2], whole[3]), whole[1]);
    }
    return value.replace(PLACEHOLDER, (_m, _type, name: string, fallback: string | undefined) => {
        const v = lookup(scope, name, fallback);
        return v === undefined || v === null ? "" : String(v);
    });
}

/** The scope inside an ACS include: its parameters over the outer ones, its namespace under the outer one. */
export function enterScope(include: DialogNode, outer: IncludeScope): IncludeScope {
    const parameters: Record<string, unknown> = Object.assign({}, outer.parameters);
    const params = include.parameters;
    if (util.isNode(params)) {
        Object.keys(params).forEach((k) => {
            if (k.indexOf("jcr:") !== 0 && !util.isNode(params[k])) {
                parameters[k] = resolveValue(params[k], outer);
            }
        });
    }
    const ns = String(resolveValue(include.namespace || "", outer) || "");
    return { parameters, namespace: ns ? (outer.namespace ? outer.namespace + "/" + ns : ns) : outer.namespace };
}

/**
 * A copy of an included tree with the scope applied. Every copied node remembers the scope
 * (non-enumerable), so nested includes inside it pass it on.
 */
export function applyScope(node: DialogNode, scope: IncludeScope): DialogNode {
    const out: DialogNode = {};
    Object.keys(node).forEach((key) => {
        const v = node[key];
        if (util.isNode(v)) {
            out[key] = applyScope(v, scope);
            return;
        }
        let resolved = resolveValue(v, scope);
        if (key === "name" && typeof resolved === "string" && scope.namespace && resolved.indexOf("./") === 0) {
            resolved = "./" + scope.namespace + "/" + resolved.substring(2);
        }
        out[key] = resolved;
    });
    (["__path", "__name"] as const).forEach((k) => {
        if (node[k] !== undefined) {
            Object.defineProperty(out, k, { value: node[k], enumerable: false, configurable: true });
        }
    });
    Object.defineProperty(out, SCOPE, { value: scope, enumerable: false, configurable: true });
    return out;
}

async function include(node: DialogNode, ctx: Context): Promise<string> {
    const outer: IncludeScope | undefined = node[SCOPE];
    const acs = ACS_INCLUDE_TYPES.indexOf(normalizeType(node["sling:resourceType"])) >= 0;
    const scope = acs ? enterScope(node, outer || { parameters: {}, namespace: "" }) : outer;
    const path = node.path ? String(outer ? resolveValue(node.path, outer) : node.path) : "";
    if (!path) {
        return "";
    }
    let target = await loadDialog(path);
    if (node.resourceType) {
        target = Object.assign({}, target, { "sling:resourceType": node.resourceType });
        util.annotate(target, util.toRepoPath(path), path.split("/").pop() || "");
    }
    return ctx.render(scope ? applyScope(target, scope) : target);
}

register(INCLUDE_TYPES.concat(ACS_INCLUDE_TYPES), include);
