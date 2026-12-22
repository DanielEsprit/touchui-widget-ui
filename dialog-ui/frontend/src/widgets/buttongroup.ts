/*
 * granite/ui/components/coral/foundation/form/buttongroup - segmented buttons,
 * selectionMode single | multiple | none.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { hiddenHint, isRendered, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/buttongroup", function buttongroup(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let hasValue = ctx.hasValue(node);
    let values = util.toArray(ctx.value(node));
    let buttons = util.children(node.items).filter(function (i) { return isRendered(i, ctx); }).map(function (item) {
        let value = item.value === undefined ? "" : String(item.value);
        let hideText = util.bool(item.hideText);
        let text = util.t(item.text || "");
        return "<button" + util.attrs(ctx.commonAttrs(item, {
            type: "button",
            autocomplete: "off",
            is: "coral-button",
            icon: item.icon,
            value: value,
            "aria-label": hideText ? text : undefined,
            title: hideText ? text : undefined,
            disabled: util.bool(item.disabled),
            selected: hasValue ? values.indexOf(value) >= 0 : util.bool(item.checked)
        })) + ">" + (hideText ? "" : util.esc(text)) + "</button>";
    }).join("");

    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass],
        name: node.name,
        selectionmode: node.selectionMode || "single",
        labelledby: f.labelledby,
        disabled: util.bool(node.disabled)
    }, ctx.validationAttrs(node)));
    let hint = node.name && util.bool(node.deleteHint, true) ? hiddenHint(node.name, "@Delete") : "";
    return f.wrap("<coral-buttongroup" + util.attrs(attrs) + ">" + buttons + hint + "</coral-buttongroup>");
});
