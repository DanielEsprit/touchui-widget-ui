/*
 * Resolves a dialog's extraClientlibs to <script>/<link> tags.
 *
 * The server renders these with <ui:includeClientLib>. In the browser there is no category
 * lookup, so categories are resolved once per session with QueryBuilder and the folders are
 * requested through /etc.clientlibs (allowProxy) or their own path. Categories listed in
 * config.preloadedClientlibs are skipped because the page editor already has them.
 * A folder's "dependencies" are followed and come first; "embed" is not followed.
 */
import { config, warn } from "./namespace";
import { util } from "./util";

const cache: Record<string, Promise<string[]>> = {};

interface QueryHit {
    "jcr:path": string;
    allowProxy?: boolean | string;
    dependencies?: string | string[];
}

interface Folder {
    url: string;
    dependencies: string[];
}

const folders: Record<string, Promise<Folder[]>> = {};

function folderUrl(hit: QueryHit): string {
    const path = hit["jcr:path"];
    if (util.bool(hit.allowProxy) && /^\/(apps|libs)\//.test(path)) {
        return path.replace(/^\/(apps|libs)\//, "/etc.clientlibs/");
    }
    return path;
}

/** The folders of one category, with their declared dependencies. */
function foldersOf(category: string): Promise<Folder[]> {
    if (!folders[category]) {
        const url = "/bin/querybuilder.json?type=cq:ClientLibraryFolder&property=categories&property.value=" +
            encodeURIComponent(category) + "&p.limit=-1&p.hits=selective&p.properties=jcr:path%20allowProxy%20dependencies";
        folders[category] = util.fetchJson<{ hits?: QueryHit[] }>(url).then((res) =>
            ((res && res.hits) || []).map((hit) => ({
                url: folderUrl(hit),
                dependencies: ([] as string[]).concat(hit.dependencies || []).map((d) => String(d).trim()).filter(Boolean)
            }))
        ).catch((err) => {
            warn("Could not resolve clientlib category", category, err);
            return [];
        });
    }
    return folders[category];
}

/**
 * Category -> client library folder URLs (without extension), dependencies first. Categories
 * in config.preloadedClientlibs (and dependencies on them) are left out.
 */
export function resolve(category: string): Promise<string[]> {
    if (!cache[category]) {
        cache[category] = collect(category, {});
    }
    return cache[category];
}

async function collect(category: string, seen: Record<string, boolean>): Promise<string[]> {
    if (seen[category] || config.preloadedClientlibs.indexOf(category) >= 0) {
        return [];
    }
    seen[category] = true;
    const out: string[] = [];
    for (const folder of await foldersOf(category)) {
        for (const dep of folder.dependencies) {
            (await collect(dep, seen)).forEach((u) => out.indexOf(u) < 0 && out.push(u));
        }
        if (out.indexOf(folder.url) < 0) {
            out.push(folder.url);
        }
    }
    return out;
}

/** True when the page already has this folder's script (as folder.js or folder.<selectors>.js). */
function onPage(folder: string): boolean {
    if (typeof document === "undefined") {
        return false;
    }
    return Array.from(document.scripts).some((script) => {
        const src = (script.getAttribute("src") || "").replace(/^https?:\/\/[^/]+/, "");
        return src === folder + ".js" || src.indexOf(folder + ".") === 0;
    });
}

/** Markup for the head of the dialog document. */
export async function tags(categories: unknown): Promise<string> {
    const wanted = ([] as unknown[]).concat(categories || [])
        .map((c) => String(c).trim())
        .filter((c) => c && config.preloadedClientlibs.indexOf(c) < 0);
    const lists = await Promise.all(wanted.map(resolve));
    let html = "";
    const urls = ([] as string[]).concat(...lists).filter((u, i, all) => all.indexOf(u) === i && !onPage(u));
    urls.forEach((folder) => {
        html += "<link rel=\"stylesheet\" type=\"text/css\" href=\"" + util.esc(folder + ".css") + "\">";
        html += "<script src=\"" + util.esc(folder + ".js") + "\"></script>";
    });
    return html;
}

export const clientlibs = { tags, resolve };
