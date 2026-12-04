/*
 * granite/ui/components/coral/foundation/form/fileupload - plain file upload button.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/fileupload", function fileupload(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass],
        name: node.name,
        labelledby: f.labelledby,
        accept: node.mimeTypes ? [].concat(node.mimeTypes).join(",") : undefined,
        action: node.uploadUrl ? String(node.uploadUrl).replace("${suffix.path}", util.toUrlPath(ctx.root.contentPath)) : undefined,
        async: util.bool(node.async),
        multiple: util.bool(node.multiple),
        sizelimit: node.sizeLimit,
        disabled: util.bool(node.disabled),
        required: f.required
    }, ctx.validationAttrs(node)));
    let button = "<button" + util.attrs({
        type: "button",
        is: "coral-button",
        icon: node.icon,
        variant: node.variant,
        "coral-fileupload-select": true,
        "coral-fileupload-dropzone": true
    }) + ">" + util.esc(util.t(node.text || "Upload")) + "</button>";
    return f.wrap("<coral-fileupload" + util.attrs(attrs) + ">" + button + "</coral-fileupload>");
});
