/*
 * twu-value-contexts bundle entry: dist/twu-value-contexts.js
 *
 * Loading this one file (clientlib category "twu-value-contexts", pulled into the page editor by
 * "cq.authoring.editor.hook") adds "Insert value from context" to the text fields of every dialog,
 * and shows the values behind the references fields hold. It works with AEM's own dialogs and
 * needs nothing else in the page.
 *
 * Published as window.ValueContexts.
 */
import css from "./styles/contextmenu.css?inline";
import { bindTokenLinks, contextsFor, installContextMenu, openPicker, referenceValues, registerContext, resolvedHtml, scanValues, showValues } from "./contextmenu";
import { REFERENCE_SOURCE, baseReference, contextReference, isContextReference, isTransformChain, parseReferences, parseTransforms,
    replaceReferences, transformText } from "@shared/references";
import { clearContexts, listContexts, listTransforms, loadListing, resolveValues } from "./server";

const STYLE_ID = "twu-value-contexts-styles";

/** Contexts registered before the bundle loaded: window.ValueContexts = { debug: true, register: [ {...} ] } */
const preset = (window as any).ValueContexts || {};

const api = {
    version: "1.0.0",
    debug: !!preset.debug,
    /** Add or override a context in the browser. */
    register: registerContext,
    menu: { install: installContextMenu, open: openPicker, contexts: contextsFor, values: referenceValues, showValues, scanValues,
        resolvedHtml, bindTokenLinks },
    references: { pattern: REFERENCE_SOURCE, reference: contextReference, isReference: isContextReference, parse: parseReferences,
        base: baseReference, parseTransforms, transformText, isTransformChain, replace: replaceReferences },
    contexts: { list: listContexts, transforms: listTransforms, listing: loadListing, resolve: resolveValues, clear: clearContexts }
};

export type ValueContextsApi = typeof api;

(window as any).ValueContexts = api;

if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
}
if (Array.isArray(preset.register)) {
    preset.register.forEach(registerContext);
}
installContextMenu();
