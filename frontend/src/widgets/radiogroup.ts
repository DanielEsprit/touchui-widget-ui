/*
 * granite/ui/components/coral/foundation/form/radiogroup - one-of-many radios from items/*.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { hiddenHint, isRendered, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/radiogroup", function radiogroup(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let hasValue = ctx.hasValue(node);
    let current = util.first(ctx.value(node));
    let radios = util.children(node.items).filter(function (i) { return isRendered(i, ctx); }).map(function (item) {
        let value = item.value === undefined ? "" : String(item.value);
        let checked = hasValue ? value === current : util.bool(item.checked);
        return "<coral-radio" + util.attrs(ctx.commonAttrs(item, {
            name: node.name,
            value: value,
            "class": ["coral-Form-field"],
            checked: checked,
            disabled: util.bool(item.disabled) || util.bool(node.disabled)
        })) + "><coral-radio-label>" + util.esc(util.t(item.text || "")) + "</coral-radio-label></coral-radio>";
    }).join("");

    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": ["coral-Form-field", "coral-RadioGroup", util.bool(node.vertical) ? "coral-RadioGroup--vertical" : null],
        role: "radiogroup",
        "aria-labelledby": f.labelledby
    }, ctx.validationAttrs(node)));
    let hint = node.name && util.bool(node.deleteHint, true) ? hiddenHint(node.name, "@Delete") : "";
    return f.wrap("<div" + util.attrs(attrs) + ">" + radios + hint + "</div>");
});
