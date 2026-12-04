/*
 * Loads the two JSON documents a dialog needs.
 *
 *   dialog structure: <dialogPath>.twu.json<contentPath>   resolved by the core bundle's servlet
 *                     <dialogPath>.infinity.json             when the servlet is not installed
 *   content values:   <contentPath>.infinity.json            always fresh
 *
 * Structures are cached per session when config.cacheDialogs is on. The resolved form depends
 * on the content (render conditions, policies), so it is cached per dialog and content path.
 */
import { config, log } from "./namespace";
import { util } from "./util";
import type { ContentData, DialogNode } from "./types";

let cache: Record<string, Promise<DialogNode>> = {};
/** Set once the resolver answered 404/400, so later dialogs go straight to .infinity.json. */
let resolverMissing = false;

function repoPathOf(dialogPath: string): string {
    return util.toRepoPath(util.toUrlPath(dialogPath));
}

function cached(key: string, load: () => Promise<DialogNode>): Promise<DialogNode> {
    if (config.cacheDialogs && key in cache) {
        return cache[key];
    }
    const promise = load();
    if (config.cacheDialogs) {
        cache[key] = promise;
        promise.catch(() => { delete cache[key]; });
    }
    return promise;
}

/** The raw dialog structure (<dialog>.infinity.json), annotated with __path/__name. */
function loadRaw(dialogPath: string): Promise<DialogNode> {
    const url = util.toUrlPath(dialogPath) + ".infinity.json";
    return cached(url, async () => {
        const json = await util.fetchJson<DialogNode>(url);
        if (!json) {
            throw new Error("Dialog not found: " + url);
        }
        const repoPath = repoPathOf(dialogPath);
        return util.annotate(json, repoPath, repoPath.split("/").pop() || "");
    });
}

/** The dialog with render conditions, datasources and includes resolved for one resource. */
function loadResolved(dialogPath: string, contentPath: string, resourceType?: string): Promise<DialogNode> {
    const url = util.toUrlPath(dialogPath) + ".twu.json" + util.toUrlPath(contentPath) +
        (resourceType ? "?resourceType=" + util.encodeParam(resourceType) : "");
    return cached(url, async () => {
        const json = await util.fetchJson<DialogNode>(url).catch((err) => {
            if (err && (err.status === 400 || err.status === 403)) {
                return null;
            }
            throw err;
        });
        if (!json) {
            resolverMissing = true;
            log("Dialog resolver not available, using .infinity.json:", url);
            return loadRaw(dialogPath);
        }
        const repoPath = repoPathOf(dialogPath);
        return util.annotate(json, repoPath, repoPath.split("/").pop() || "");
    });
}

/**
 * Fetch the dialog structure. Paths may use cq:dialog or _cq_dialog.
 * @param dialogPath   e.g. /mnt/override/apps/mysite/components/x/_cq_dialog
 * @param contentPath  the resource being edited; needed for the resolved form
 */
export function loadDialog(dialogPath: string, contentPath?: string, resourceType?: string): Promise<DialogNode> {
    if (config.resolver === "server" && !resolverMissing && contentPath) {
        return loadResolved(dialogPath, contentPath, resourceType);
    }
    return loadRaw(dialogPath);
}

/**
 * Fetch the authored values for the resource being edited. A resource that does not
 * exist yet (new component) yields an empty object, so defaults apply.
 */
export async function loadContent(contentPath?: string): Promise<ContentData> {
    if (!contentPath) {
        return {};
    }
    return (await util.fetchJson(util.toUrlPath(contentPath) + ".infinity.json")) || {};
}

/** Drop cached dialog structures (all, or those of one dialog). */
export function clearCache(dialogPath?: string): void {
    if (!dialogPath) {
        cache = {};
        resolverMissing = false;
        return;
    }
    const prefix = util.toUrlPath(dialogPath) + ".";
    Object.keys(cache).forEach((key) => {
        if (key.indexOf(prefix) === 0) {
            delete cache[key];
        }
    });
}

export const data = { loadDialog, loadContent, clearCache };
