/*
 * cq/gui/components/coral/common/form/templatefield - editable template picker.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import { foundationAutocomplete } from "../core/picker";
import type { DialogNode } from "../core/types";

let BASE = "/mnt/overlay/cq/gui/content/coral/common/form/templatefield/";

register("cq/gui/components/coral/common/form/templatefield", function templatefield(node: DialogNode, ctx: Context) {
    let root = util.encodeParam(node.rootPath || "/");
    return foundationAutocomplete(node, ctx, {
        multiple: true,
        forceSelection: true,
        pickerSrc: node.pickerSrc || (BASE + "picker.html?root=" + root + "&selectionCount=multiple"),
        suggestionSrc: node.suggestionSrc || (BASE + "suggestion{.offset,limit}.html{?query}")
    });
});
