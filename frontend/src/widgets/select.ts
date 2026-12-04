/*
 * granite/ui/components/coral/foundation/form/select - dropdown from items/*.
 * Supports multiple, variant, emptyText, emptyOption. A select with a datasource child is
 * rendered on the server (see core/fallback.js) because the options come from server code.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { hiddenHint, isRendered, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/select", function select(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let hasValue = ctx.hasValue(node);
    let values = util.toArray(ctx.value(node));
    let options = "";
    if (util.bool(node.emptyOption)) {
        options += "<coral-select-item value=\"\"></coral-select-item>\n";
    }
    util.children(node.items).filter(function (i) { return isRendered(i, ctx); }).forEach(function (item) {
        let value = item.value === undefined ? "" : String(item.value);
        options += "<coral-select-item" + util.attrs(ctx.commonAttrs(item, {
            value: value,
            icon: item.icon,
            disabled: util.bool(item.disabled),
            selected: hasValue ? values.indexOf(value) >= 0 : util.bool(item.selected)
        })) + ">" + util.esc(util.t(item.text || "")) + "</coral-select-item>\n";
    });

    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass],
        name: node.name,
        placeholder: util.t(node.emptyText),
        multiple: util.bool(node.multiple),
        variant: node.variant,
        labelledby: f.labelledby,
        disabled: util.bool(node.disabled),
        required: f.required
    }, ctx.validationAttrs(node)));
    let hint = node.name && util.bool(node.deleteHint, true) ? hiddenHint(node.name, "@Delete") : "";
    return f.wrap("<coral-select" + util.attrs(attrs) + ">" + options + hint + "</coral-select>");
});
