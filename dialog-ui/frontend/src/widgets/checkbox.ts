/*
 * granite/ui/components/coral/foundation/form/checkbox - single checkbox.
 * Emits @Delete and, with uncheckedValue, @DefaultValue/@UseDefaultWhenMissing like Granite.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { hiddenHint, fieldInfo, type Context } from "../core/context";
import { fieldHelp } from "../core/tooltip";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/checkbox", function checkbox(node: DialogNode, ctx: Context) {
    let value = node.value === undefined ? "true" : String(node.value);
    let checked = ctx.hasValue(node) ?
        util.toArray(util.getByName(ctx.data, node.name)).indexOf(value) >= 0 :
        util.bool(node.checked);
    let description = fieldHelp(node);
    let descId = description ? "description_" + util.uid() : undefined;

    let attrs = ctx.commonAttrs(node, Object.assign({
        name: node.name,
        value: value,
        checked: checked,
        disabled: util.bool(node.disabled),
        "aria-labelledby": descId,
        title: util.t(node.title)
    }, ctx.validationAttrs(node), { "class": ["coral-Form-field"] }));

    let html = "<coral-checkbox" + util.attrs(attrs) + "><coral-checkbox-label>" +
        util.esc(util.t(node.text || "")) + "</coral-checkbox-label></coral-checkbox>";
    if (node.name) {
        html += hiddenHint(node.name, "@Delete");
        if (node.uncheckedValue !== undefined) {
            html += hiddenHint(node.name, "@DefaultValue", String(node.uncheckedValue)) +
                hiddenHint(node.name, "@UseDefaultWhenMissing", "true");
        }
    }
    if (description) {
        html += fieldInfo(descId!, description, "right");
    }
    return "<div class=\"coral-Form-fieldwrapper coral-Form-fieldwrapper--singleline\">" + html + "</div>";
});
