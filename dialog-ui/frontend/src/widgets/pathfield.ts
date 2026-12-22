/*
 * granite/ui/components/coral/foundation/form/pathfield - repository path picker.
 * Supports rootPath, filter, multiple, forceSelection, nodeTypes, pickerSrc, suggestionSrc.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import { foundationAutocomplete } from "../core/picker";
import type { DialogNode } from "../core/types";

let BASE = "/mnt/overlay/granite/ui/content/coral/foundation/form/pathfield/";

register("granite/ui/components/coral/foundation/form/pathfield", function pathfield(node: DialogNode, ctx: Context) {
    let multiple = util.bool(node.multiple);
    let root = util.encodeParam(node.rootPath || "/");
    let filter = node.filter || "hierarchyNotFile";
    return foundationAutocomplete(node, ctx, {
        multiple: multiple,
        forceSelection: util.bool(node.forceSelection),
        pickerSrc: node.pickerSrc || (BASE + "picker.html?_charset_=utf-8&path={value}&root=" + root +
            "&filter=" + filter + "&selectionCount=" + (multiple ? "multiple" : "single") +
            "&nodeTypes=" + [].concat(node.nodeTypes || []).join(",")),
        suggestionSrc: node.suggestionSrc || (BASE + "suggestion{.offset,limit}.html?_charset_=utf-8&root=" + root +
            "&filter=" + filter + "{&query}")
    });
});
