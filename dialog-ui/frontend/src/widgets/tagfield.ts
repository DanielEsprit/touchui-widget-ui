/*
 * cq/gui/components/coral/common/form/tagfield - tag picker.
 * Tag titles are looked up from /content/cq:tags so tags read "Namespace : Tag" like on the server.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { hiddenHint, type Context } from "../core/context";
import { foundationAutocomplete } from "../core/picker";
import type { DialogNode } from "../core/types";

let BASE = "/mnt/overlay/cq/gui/content/coral/common/form/tagfield/";
let TAG_ROOT = "/content/cq:tags";
const titleCache: Record<string, Promise<string>> = {};

/** "ns:a/b" or "/content/cq:tags/ns/a/b" -> ["ns", "a", "b"] */
function segments(tagId: string): string[] {
    if (tagId.indexOf(TAG_ROOT + "/") === 0) {
        return tagId.substring(TAG_ROOT.length + 1).split("/");
    }
    let i = tagId.indexOf(":");
    let ns = i >= 0 ? tagId.substring(0, i) : "default";
    return [ns].concat((i >= 0 ? tagId.substring(i + 1) : tagId).split("/").filter(Boolean));
}

function titleOf(path: string): Promise<string> {
    if (!titleCache[path]) {
        titleCache[path] = util.fetchJson(util.toUrlPath(path) + ".json").then(function (json): string {
            return json && json["jcr:title"] ? util.t(json["jcr:title"]) : path.split("/").pop() || path;
        }).catch(function () {
            return path.split("/").pop() || path;
        });
    }
    return titleCache[path];
}

/** Resolve a tag id to its display title, e.g. "workflow:wcm" -> "Workflow : WCM". */
export const tagTitle = function (tagId: string): Promise<string> {
    let segs = segments(tagId);
    return Promise.all(segs.map(function (_s: string, i: number) {
        return titleOf(TAG_ROOT + "/" + segs.slice(0, i + 1).join("/"));
    })).then(function (titles) {
        return titles.join(" : ");
    });
};

register("cq/gui/components/coral/common/form/tagfield", async function tagfield(node: DialogNode, ctx: Context) {
    let multiple = util.bool(node.multiple);
    let root = util.encodeParam(node.rootPath || TAG_ROOT);
    let values = util.toArray(ctx.value(node));
    let tags = await Promise.all(values.map(async function (v) {
        return { value: v, text: await tagTitle(v), multiline: true };
    }));
    return foundationAutocomplete(node, ctx, {
        multiple: multiple,
        extraClass: "cq-ui-tagfield",
        tags: tags,
        pickerSrc: node.pickerSrc || (BASE + "picker.html?root=" + root + "&selectionCount=" + (multiple ? "multiple" : "single")),
        suggestionSrc: node.suggestionSrc || (BASE + "suggestion{.offset,limit}.html?root=" + root + "{&query}"),
        after: multiple && node.name ? hiddenHint(node.name, "@TypeHint", "String[]") : ""
    });
});
