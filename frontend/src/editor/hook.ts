/*
 * Page editor integration.
 *
 * The page editor opens a component dialog (toolbar CONFIGURE action) through
 * Granite.author.DialogFrame, which GETs
 *     /mnt/override/apps/<component>/_cq_dialog.html<content path>?resourceType=...
 * and parses the HTML it gets back.
 *
 * For enabled components this hook answers that request in the browser instead: a jQuery
 * ajax transport loads the dialog structure and the content as JSON, renders the dialog and
 * returns the HTML. Everything after that (opening, fullscreen toggle, validation, submit,
 * multifield, RTE) is the editor's own code.
 *
 * Which components: TouchWidgetUI.editorConfig (see core/namespace.ts).
 */
import { editorConfig, log, warn } from "../core/namespace";
import { util } from "../core/util";
import { UnresolvedConditionError } from "../core/context";
import { renderDialog, type DialogRequest } from "../core/dialog";
import { jquery } from "../core/coral";

const DIALOG_URL = /^(.*\/(?:_cq_dialog|cq:dialog))\.html(\/[^?#]*)?(?:\?([^#]*))?/;

function queryParam(query: string | undefined, key: string): string | undefined {
    const m = new RegExp("(?:^|&)" + key + "=([^&]*)").exec(query || "");
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : undefined;
}

/** "/mnt/override/apps/mysite/components/x/_cq_dialog" -> "mysite/components/x" */
export function typeFromDialogPath(dialogPath: string): string | undefined {
    const m = /^(?:\/mnt\/(?:override|overlay))?\/(?:apps|libs)\/(.*)\/(?:_cq_dialog|cq:dialog)$/.exec(dialogPath);
    return m ? m[1] : undefined;
}

/** "*" matches everything, "a/b/" every type under a/b/, anything else one exact type. */
export function matchesRule(resourceType: string, rule: string): boolean {
    if (rule === "*") {
        return true;
    }
    if (rule.charAt(rule.length - 1) === "/") {
        return resourceType.indexOf(rule) === 0;
    }
    return rule === resourceType;
}

function matchesAny(resourceType: string, rules: string[] | undefined): boolean {
    return (rules || []).some((rule) => matchesRule(resourceType, rule));
}

/** Is client rendering switched on for this component type? */
export function isEnabledFor(resourceType: string | undefined): boolean {
    if (!resourceType) {
        return false;
    }
    return matchesAny(resourceType, editorConfig.enabledResourceTypes) &&
        !matchesAny(resourceType, editorConfig.disabledResourceTypes);
}

/** Parse a dialog request URL; null when it is not a component dialog we handle. */
export function matchDialogRequest(url: string): DialogRequest | null {
    const path = String(url || "").replace(/^https?:\/\/[^/]+/, "");
    const m = DIALOG_URL.exec(path);
    if (!m || !m[2]) {
        return null;
    }
    const dialogPath = m[1];
    const resourceType = queryParam(m[3], "resourceType") || typeFromDialogPath(dialogPath);
    if (!isEnabledFor(resourceType)) {
        return null;
    }
    return {
        dialogPath,
        contentPath: decodeURIComponent(m[2]),
        resourceType: queryParam(m[3], "resourceType")
    };
}

/** Client render, or the server's own dialog HTML when that fails and fallbackToServer is on. */
export async function dialogHtml(request: DialogRequest, serverUrl: string): Promise<string> {
    try {
        return await renderDialog(request);
    } catch (err) {
        if (!editorConfig.fallbackToServer) {
            throw err;
        }
        if (err instanceof UnresolvedConditionError) {
            log("Server-rendering this dialog:", err.message);
        } else {
            warn("Client render failed, using the server-rendered dialog.", err);
        }
        return util.fetchText(serverUrl);
    }
}

let installed = false;

/** Register the jQuery transport. Safe to call more than once; needs jQuery on the page. */
export function installEditorHook(): boolean {
    const $ = jquery();
    if (installed || !$ || !$.ajaxTransport || !editorConfig.enabled) {
        return installed;
    }
    installed = true;

    // "+*" puts this transport ahead of jQuery's own XHR transport for every data type.
    $.ajaxTransport("+*", (options: { type?: string; url: string }) => {
        if ((options.type || "GET").toUpperCase() !== "GET" || !editorConfig.enabled) {
            return undefined;
        }
        const request = matchDialogRequest(options.url);
        if (!request) {
            return undefined;
        }
        let aborted = false;
        return {
            send(_headers: unknown, complete: (status: number, text: string, responses: Record<string, string>, headers?: string) => void) {
                dialogHtml(request, options.url).then((html) => {
                    if (!aborted) {
                        complete(200, "success", { text: html, html }, "Content-Type: text/html; charset=utf-8");
                    }
                }, (err) => {
                    if (!aborted) {
                        complete(500, "error", { text: String((err && err.message) || err) });
                    }
                });
            },
            abort() {
                aborted = true;
            }
        };
    });

    log("Editor hook installed for", editorConfig.enabledResourceTypes);
    return true;
}
