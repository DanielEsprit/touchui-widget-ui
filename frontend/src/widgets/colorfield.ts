/*
 * granite/ui/components/coral/foundation/form/colorfield - colour input with swatches.
 * Child items/<n>@value become custom swatches.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

function onOff(value: unknown, fallback?: boolean) {
    return util.bool(value, fallback) ? "on" : "off";
}

register("granite/ui/components/coral/foundation/form/colorfield", function colorfield(node: DialogNode, ctx: Context) {
    let f = ctx.field(node, { forceWrap: false });
    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass],
        value: util.first(ctx.value(node)) || "",
        name: node.name,
        placeholder: util.t(node.emptyText),
        labelledby: f.labelledby,
        variant: node.variant || "default",
        autoGenerateColors: node.autogenerateColors || "off",
        showSwatches: onOff(node.showSwatches, true),
        showProperties: onOff(node.showProperties, true),
        showDefaultColors: onOff(node.showDefaultColors, true),
        disabled: util.bool(node.disabled),
        readonly: util.bool(node.readOnly),
        required: f.required
    }, ctx.validationAttrs(node)));
    let swatches = util.children(node.items).map(function (item) {
        return "<coral-colorinput-item" + util.attrs({ value: item.value }) + "></coral-colorinput-item>";
    }).join("");
    return f.wrap("<coral-colorinput" + util.attrs(attrs) + ">" + swatches + "</coral-colorinput>");
});
