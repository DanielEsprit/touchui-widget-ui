/*
 * cq/gui/components/coral/common/form/pagefield - page-only path picker.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import { foundationAutocomplete } from "../core/picker";
import type { DialogNode } from "../core/types";

let BASE = "/mnt/overlay/cq/gui/content/coral/common/form/pagefield/";

register("cq/gui/components/coral/common/form/pagefield", function pagefield(node: DialogNode, ctx: Context) {
    let multiple = util.bool(node.multiple);
    let root = util.encodeParam(node.rootPath || "/content");
    return foundationAutocomplete(node, ctx, {
        multiple: multiple,
        forceSelection: util.bool(node.forceSelection),
        pickerSrc: node.pickerSrc || (BASE + "picker.html?_charset_=utf-8&path={value}&root=" + root +
            "&selectionCount=" + (multiple ? "multiple" : "single")),
        suggestionSrc: node.suggestionSrc || (BASE + "suggestion{.offset,limit}.html?root=" + root + "{&query}")
    });
});
