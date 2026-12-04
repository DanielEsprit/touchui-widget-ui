/*
 * granite/ui/components/coral/foundation/form/switch - on/off toggle.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { hiddenHint, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/switch", function switchField(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let value = node.value === undefined ? "true" : String(node.value);
    let checked = ctx.hasValue(node) ?
        util.toArray(util.getByName(ctx.data, node.name)).indexOf(value) >= 0 :
        util.bool(node.checked);
    let attrs = ctx.commonAttrs(node, Object.assign({
        name: node.name,
        value: value,
        checked: checked,
        disabled: util.bool(node.disabled),
        labelledby: f.labelledby
    }, ctx.validationAttrs(node), { "class": ["coral-Form-field"] }));

    let labels = "";
    if (node.onText || node.offText) {
        labels = "<coral-switch-label>" + util.esc(util.t(checked ? node.onText : node.offText) || "") + "</coral-switch-label>";
    }
    let html = "<coral-switch" + util.attrs(attrs) + ">" + labels + "</coral-switch>";
    if (node.name) {
        html += hiddenHint(node.name, "@Delete");
        if (node.uncheckedValue !== undefined) {
            html += hiddenHint(node.name, "@DefaultValue", String(node.uncheckedValue)) +
                hiddenHint(node.name, "@UseDefaultWhenMissing", "true");
        }
    }
    return f.wrap(html);
});
