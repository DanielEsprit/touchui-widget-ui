/*
 * Public entry points.
 *
 *   TouchWidgetUI.renderDialog({ dialogPath, contentPath, resourceType })
 *       -> Promise<string>  full dialog document, same shape as <dialog>.html<content>
 *
 *   TouchWidgetUI.renderDialogFromJson(dialogJson, contentJson, { dialogPath, contentPath, resourceType })
 *       -> Promise<string>  same, from JSON you already have
 */
import { log } from "./namespace";
import { util } from "./util";
import { Context } from "./context";
import { loadContent, loadDialog } from "./data";
import type { ContentData, DialogNode } from "./types";

export interface DialogRequest {
    /** e.g. /mnt/override/apps/mysite/components/teaser/_cq_dialog */
    dialogPath: string;
    /** e.g. /content/site/en/jcr:content/root/teaser */
    contentPath?: string;
    /** sling:resourceType of the component (used for new components) */
    resourceType?: string;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export async function renderDialog(opts: DialogRequest): Promise<string> {
    const started = now();
    const [dialog, content] = await Promise.all([
        loadDialog(opts.dialogPath, opts.contentPath, opts.resourceType),
        loadContent(opts.contentPath)
    ]);
    const html = await renderDialogFromJson(dialog, content, opts);
    log("Rendered", opts.dialogPath, "for", opts.contentPath, "in", Math.round(now() - started) + "ms");
    return html;
}

export function renderDialogFromJson(dialogJson: DialogNode, contentJson: ContentData | null, opts: DialogRequest): Promise<string> {
    const dialogPath = util.toRepoPath(util.toUrlPath(opts.dialogPath));
    if (!dialogJson.__path) {
        util.annotate(dialogJson, dialogPath, dialogPath.split("/").pop() || "");
    }
    const ctx = new Context({
        data: contentJson || {},
        contentPath: util.toRepoPath(opts.contentPath || ""),
        dialogPath
    });
    ctx.resourceType = opts.resourceType;
    return ctx.render(dialogJson);
}
