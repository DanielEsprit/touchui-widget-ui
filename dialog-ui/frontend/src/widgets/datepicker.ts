/*
 * granite/ui/components/coral/foundation/form/datepicker - date, datetime or time picker.
 * Stored values are converted to ISO 8601 and a @TypeHint is emitted like the server does.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { hiddenHint, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/datepicker", function datepicker(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass],
        type: node.type || "date",
        name: node.name,
        displayformat: node.displayedFormat,
        valueformat: node.valueFormat || "YYYY-MM-DD[T]HH:mm:ss.SSSZ",
        headerformat: "MMMM YYYY",
        min: util.toIsoDate(node.minDate),
        max: util.toIsoDate(node.maxDate),
        placeholder: util.t(node.emptyText),
        labelledby: f.labelledby,
        value: util.toIsoDate(ctx.value(node)) || "",
        disabled: util.bool(node.disabled),
        readonly: util.bool(node.readOnly),
        required: f.required
    }, ctx.validationAttrs(node)));
    let html = "<coral-datepicker" + util.attrs(attrs) + "></coral-datepicker>";
    if (node.name) {
        html += hiddenHint(node.name, "@TypeHint", node.typeHint || "Date");
    }
    return f.wrap(html);
});
