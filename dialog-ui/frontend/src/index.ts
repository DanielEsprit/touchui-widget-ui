/*
 * touch-widget-ui bundle entry: dist/touch-widget-ui.js
 *
 * Loading this one file (clientlib category "touch-widget-ui", pulled into the page editor by
 * "cq.authoring.editor.hook") gives you:
 *   - client-side rendering of component dialogs (all registered Granite UI widgets)
 *   - the page editor hook that serves CONFIGURE dialogs from that renderer
 *   - property search, resizable dialogs and the header layout
 *   - the cards theme stylesheet, injected into the page
 *
 * It stands alone. With the twu-value-contexts product also installed, theme colours and sizes can be
 * value references (core/valuecontexts.ts).
 *
 * Everything is published as window.TouchWidgetUI.
 */
import { TWU, config } from "./core/namespace";
import { util, FetchError } from "./core/util";
import { Context, UnresolvedConditionError, evalCondition, fieldInfo, hiddenHint, isRendered } from "./core/context";
import { applyValues, renderOnServer } from "./core/fallback";
import { data } from "./core/data";
import { clientlibs } from "./core/clientlibs";
import { foundationAutocomplete } from "./core/picker";
import { renderDialog, renderDialogFromJson } from "./core/dialog";
import { tagTitle } from "./widgets/tagfield";
import "./widgets";
import { DialogSearch, attachSearch, installSearch } from "./features/search";
import { DialogResize, attachResize, installResize } from "./features/resize";
import { attachHeaderLayout, installHeaderLayout } from "./features/header";
import { installTooltips, fieldHelp, richTooltipContent } from "./core/tooltip";
import { installEditorHook, isEnabledFor, matchDialogRequest } from "./editor/hook";
import { injectStyles } from "./styles/inject";
import { DEFAULT_SETTINGS, SECTION_COLORS, SECTION_IDS, SECTION_SCOPES, SECTION_SIZES, applySettings, applyTheme, currentSettings, editorRules,
    inheritedValue, kindOf, loadSettings, resolveReferences, sectionKey, settingsReferences, themeCss, withDefaults } from "./core/settings";
import { valueContexts } from "./core/valuecontexts";

const api = Object.assign(TWU, {
    util,
    FetchError,
    Context,
    UnresolvedConditionError,
    evalCondition,
    isRendered,
    fieldInfo,
    fieldHelp,
    richTooltipContent,
    hiddenHint,
    foundationAutocomplete,
    tagTitle,
    fallback: { render: renderOnServer, applyValues },
    data,
    clientlibs,
    renderDialog,
    renderDialogFromJson,
    DialogSearch,
    DialogResize,
    attachSearch,
    attachResize,
    attachHeaderLayout,
    isEnabledFor,
    matchDialogRequest,
    installEditorHook,
    valueContexts,
    settings: { defaults: DEFAULT_SETTINGS, load: loadSettings, apply: applySettings, current: currentSettings,
        applyTheme, themeCss, withDefaults, resolveReferences, references: settingsReferences, editorRules, kindOf,
        sections: { ids: SECTION_IDS, colors: SECTION_COLORS, sizes: SECTION_SIZES, scopes: SECTION_SCOPES, key: sectionKey, inherited: inheritedValue } }
});

export type TouchWidgetUIApi = typeof api;

(window as any).TouchWidgetUI = api;

if (config.injectStyles) {
    injectStyles();
}
loadSettings();
installSearch();
installResize();
installHeaderLayout();
installTooltips();
installEditorHook();
