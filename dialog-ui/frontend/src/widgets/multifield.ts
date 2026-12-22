/*
 * granite/ui/components/coral/foundation/form/multifield - repeatable field.
 *
 *   composite=false: the "field" child is one input; values come from a multi-valued property.
 *   composite=true:  the "field" child is a container named e.g. ./links; every child node of
 *                    links (item0, item1, ...) becomes an item rendered with that node as scope.
 *
 * Field names inside items stay relative ("./label"); Granite's multifield JS rewrites them
 * to ./links/item0/label on submit, exactly as with server-rendered dialogs.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { hiddenHint, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

function item(content: string) {
    return "<coral-multifield-item><coral-multifield-item-content>" + content +
        "</coral-multifield-item-content></coral-multifield-item>";
}

register("granite/ui/components/coral/foundation/form/multifield", async function multifield(node: DialogNode, ctx: Context) {
    let field = node.field;
    if (!util.isNode(field)) {
        return "";
    }
    let f = ctx.field(node);
    let composite = util.bool(node.composite);
    let name = field.name;
    let items: string[] = [];
    let template: string;

    if (composite) {
        let holder = util.getByName(ctx.data, name);
        let childCtx = function (scope: Record<string, any>) { return ctx.withData(scope, { inComposite: true }); };
        // The container's own name is the collection, not an input; render it as a plain container.
        let itemNode = Object.assign(Object.create(Object.getPrototypeOf(field)), field);
        Object.defineProperty(itemNode, "__path", { value: field.__path });
        delete itemNode.name;
        items = await Promise.all(util.children(holder).map(function (scope) {
            return childCtx(scope).render(itemNode).then(item);
        }));
        template = await childCtx({}).render(itemNode);
    } else {
        let values = util.toArray(ctx.value(field));
        items = await Promise.all(values.map(function (v) {
            return ctx.withData(util.scopeFor(name, v)).render(field).then(item);
        }));
        template = await ctx.withData({}).render(field);
    }

    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass],
        "aria-labelledby": f.labelledby
    }, ctx.validationAttrs(node), {
        min: node.min !== undefined ? node.min : "0",
        max: node.max,
        disabled: util.bool(node.disabled),
        required: f.required,
        "data-granite-coral-multifield-name": name,
        "data-granite-coral-multifield-composite": composite
    }));
    let html = "<coral-multifield" + util.attrs(attrs) + ">" + items.join("") +
        "<button type=\"button\" is=\"coral-button\" coral-multifield-add>" + util.esc(util.t("Add")) + "</button>" +
        "<template coral-multifield-template>" + template + "</template>" +
        (name && !ctx.inComposite && util.bool(node.deleteHint, true) ? hiddenHint(name, "@Delete") : "") +
        "</coral-multifield>";
    return f.wrap(html);
});
