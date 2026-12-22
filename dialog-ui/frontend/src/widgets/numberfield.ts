/*
 * granite/ui/components/coral/foundation/form/numberfield - numeric input with min/max/step.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/numberfield", function numberfield(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let value = util.first(ctx.value(node));
    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass],
        name: node.name,
        value: value === undefined ? "" : value,
        min: node.min,
        max: node.max,
        step: node.step,
        placeholder: util.t(node.emptyText),
        labelledby: f.labelledby,
        disabled: util.bool(node.disabled),
        readonly: util.bool(node.readOnly),
        required: f.required
    }, ctx.validationAttrs(node)));
    return f.wrap("<coral-numberinput" + util.attrs(attrs) + "></coral-numberinput>");
});
