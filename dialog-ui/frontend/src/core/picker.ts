/*
 * Shared markup for <foundation-autocomplete> pickers
 * (pathfield, pagefield, tagfield, templatefield and multifield items that use them).
 */
import { util } from "./util";
import { hiddenHint, type Context } from "./context";
import type { DialogNode } from "./types";

export interface PickerTag {
    value: string;
    text: string;
    multiline?: boolean;
}

export interface PickerOptions {
    pickerSrc?: string;
    suggestionSrc?: string;
    multiple?: boolean;
    forceSelection?: boolean;
    extraClass?: string;
    tags?: PickerTag[];
    /** markup placed inside the element, after the tag list */
    after?: string;
}

export function foundationAutocomplete(node: DialogNode, ctx: Context, opts: PickerOptions): string {
    const f = ctx.field(node);
    const multiple = !!opts.multiple;
    let tags = opts.tags || util.toArray(ctx.value(node)).map((v) => ({ value: v, text: v } as PickerTag));
    if (!multiple && !tags.length) {
        tags = [{ value: "", text: "" }];
    }
    const tagHtml = tags.map((tag) =>
        "<coral-tag" + util.attrs({ multiline: !!tag.multiline, value: tag.value }) + ">" + util.esc(tag.text) + "</coral-tag>"
    ).join("");

    const attrs = ctx.commonAttrs(node, {
        "class": [f.fieldClass, opts.extraClass],
        name: node.name,
        placeholder: util.t(node.emptyText),
        multiple,
        forceselection: !!opts.forceSelection,
        pickersrc: opts.pickerSrc,
        labelledby: f.labelledby,
        valuedisplaymode: multiple ? "block" : undefined,
        disabled: util.bool(node.disabled),
        required: f.required,
        "data-foundation-validation": node.validation ? ([] as string[]).concat(node.validation).join(" ") : true
    });
    const html = "<foundation-autocomplete" + util.attrs(attrs) + ">" +
        "<coral-overlay foundation-autocomplete-suggestion=\"\" class=\"foundation-picker-buttonlist\"" +
        util.attrs({ "data-foundation-picker-buttonlist-src": opts.suggestionSrc }) + "></coral-overlay>" +
        "<coral-taglist foundation-autocomplete-value=\"\"" + util.attrs({ name: node.name }) + ">" + tagHtml + "</coral-taglist>" +
        (opts.after || "") +
        (node.name && util.bool(node.deleteHint, true) ? hiddenHint(node.name, "@Delete") : "") +
        "</foundation-autocomplete>";
    return f.wrap(html);
}
