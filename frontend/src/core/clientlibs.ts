/*
 * Resolves a dialog's extraClientlibs to <script>/<link> tags.
 *
 * The server renders these with <ui:includeClientLib>. In the browser there is no category
 * lookup, so categories are resolved once per session with QueryBuilder and the folders are
 * requested through /etc.clientlibs (allowProxy) or their own path. Categories listed in
 * config.preloadedClientlibs are skipped because the page editor already has them.
 * Dependencies/embeds of a category are not followed; include those categories explicitly.
 */
import { config, warn } from "./namespace";
import { util } from "./util";

const cache: Record<string, Promise<string[]>> = {};

interface QueryHit {
    "jcr:path": string;
    allowProxy?: boolean | string;
}

/** Category -> list of client library folder URLs (without extension). */
export function resolve(category: string): Promise<string[]> {
    if (!cache[category]) {
        const url = "/bin/querybuilder.json?type=cq:ClientLibraryFolder&property=categories&property.value=" +
            encodeURIComponent(category) + "&p.limit=-1&p.hits=selective&p.properties=jcr:path%20allowProxy";
        cache[category] = util.fetchJson<{ hits?: QueryHit[] }>(url).then((res) =>
            ((res && res.hits) || []).map((hit) => {
                const path = hit["jcr:path"];
                if (util.bool(hit.allowProxy) && /^\/(apps|libs)\//.test(path)) {
                    return path.replace(/^\/(apps|libs)\//, "/etc.clientlibs/");
                }
                return path;
            })
        ).catch((err) => {
            warn("Could not resolve clientlib category", category, err);
            return [];
        });
    }
    return cache[category];
}

/** Markup for the head of the dialog document. */
export async function tags(categories: unknown): Promise<string> {
    const wanted = ([] as unknown[]).concat(categories || [])
        .map((c) => String(c).trim())
        .filter((c) => c && config.preloadedClientlibs.indexOf(c) < 0);
    const lists = await Promise.all(wanted.map(resolve));
    let html = "";
    ([] as string[]).concat(...lists).forEach((folder) => {
        html += "<link rel=\"stylesheet\" type=\"text/css\" href=\"" + util.esc(folder + ".css") + "\">";
        html += "<script src=\"" + util.esc(folder + ".js") + "\"></script>";
    });
    return html;
}

export const clientlibs = { tags, resolve };
