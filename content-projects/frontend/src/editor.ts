/*
 * The page editor (dist/twu-content-projects-editor.js): copy mode and hints in dialogs, marks on components, and the
 * Content projects panel. Works with AEM's own dialogs; nothing else of Touch UI + Plus has to be installed.
 */
import css from "./editor.css?inline";
import { author, dialogComponent, isComponentPath, toComponent } from "./author";
import type { Editable } from "./author";
import { addStyles, commonStyles, ICON_PROJECT } from "./common";
import { addCopyMode } from "./copymode";
import { dialogFields } from "./form";
import { addPasteMode } from "./pastemode";
import { installPasteMenu } from "./pastemenu";
import { forgetUsage, markComponents, markFields, onHint } from "./hints";
import { onPanelChange, openPanel, panelContentChanged, targetChanged, togglePanel } from "./panel";

const ACTION = "TWU_CONTENT_PROJECTS";

function scan(): void {
    document.querySelectorAll<HTMLFormElement>("form.cq-dialog:not([data-twu-projects])").forEach((form) => {
        if (dialogComponent(form)) {
            form.setAttribute("data-twu-projects", "");
            addPasteMode(form, () => openPanel({ paste: true }));
            addCopyMode(form, projectsChanged);
            markFields(form, dialogFields(form));
            targetChanged();
        }
    });
}

function projectsChanged(): void {
    forgetUsage();
    markComponents();
    document.querySelectorAll<HTMLFormElement>("form.cq-dialog[data-twu-projects]").forEach((form) => markFields(form, dialogFields(form)));
    panelContentChanged();
}

/** The button in the editor's top bar, before the mode switcher. */
function addBarButton(): void {
    const mode = document.querySelector(".js-editor-PanelHeader .js-editor-GlobalBar-layerCurrent");
    const item = mode && mode.closest("coral-actionbar-item");
    if (!item || document.querySelector(".twu-Projects-open")) {
        return;
    }
    const holder = document.createElement("coral-actionbar-item");
    holder.innerHTML = "<button type='button' class='twu-Projects-open' title='Content projects' aria-label='Content projects'>" + ICON_PROJECT + "</button>";
    item.before(holder);
    holder.querySelector("button")!.addEventListener("click", togglePanel);
}

/** "Apply from a content project" in the toolbar of a component. */
let registered = false;

function addToolbarAction(): void {
    const A = author();
    // there once the editor has started
    const toolbar = A?.EditorFrame?.editableToolbar;
    if (!registered && toolbar?.registerAction && A.ui?.ToolbarAction) {
        registered = true;
        toolbar.registerAction(ACTION, new A.ui.ToolbarAction({
            name: ACTION,
            icon: "collection",
            text: "Apply from a content project",
            execute: (editable: Editable) => openPanel({ target: toComponent(editable) }),
            condition: (editable: Editable) => !!A.pageInfoHelper?.canModify?.() && !!editable.config?.dialog && isComponentPath(editable.path),
            isNonMulti: true
        }));
    }
}

function start(): void {
    const $ = (window as any).jQuery || (window as any).$;
    if (!$) {
        return;
    }
    commonStyles();
    addStyles("twu-projects-editor", css);
    onHint((use) => openPanel({ use }));
    onPanelChange(projectsChanged);
    installPasteMenu(() => openPanel({ paste: true }));
    const $doc = $(document);
    $doc.on("foundation-contentloaded.twuProjects dialog-ready.twuProjects", () => setTimeout(scan, 0));
    $doc.on("cq-overlays-create.twuProjects cq-overlays-created.twuProjects cq-editables-loaded.twuProjects cq-editables-updated.twuProjects cq-editor-loaded.twuProjects cq-layer-activated.twuProjects", () => {
        addBarButton();
        addToolbarAction();
        markComponents();
    });
    $doc.on("cq-interaction-focus.twuProjects cq-overlay-click.twuProjects click.twuProjects dialog-closed.twuProjects", () => setTimeout(targetChanged, 0));
    // saving a dialog can change whether a component still has the values of a project
    $doc.on("cq-persistence-after-update.twuProjects", () => setTimeout(projectsChanged, 0));
    $(addBarButton);
    $(addToolbarAction);
    scan();
}

start();
