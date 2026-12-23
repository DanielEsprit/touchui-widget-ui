/*
 * The page editor's API (Granite.author), as far as it is used here. All of it is optional: a dialog can also be open
 * somewhere else.
 */

export interface Editable {
    path: string;
    type: string;
    config?: { dialog?: string };
    overlay?: { dom?: ArrayLike<HTMLElement> };
}

/** A component to copy from or to apply to. */
export interface Component {
    path: string;
    type: string;
    title: string;
}

export function author(): any {
    return (window as any).Granite?.author;
}

/** A component on a page (not a policy, or the page itself). */
export function isComponentPath(path: string): boolean {
    return /^\/(?:content|conf)\/.+\/jcr:content\/.+/.test(path || "");
}

export function pageOf(path: string): string {
    return path.replace(/\/jcr:content(?:\/.*)?$/, "");
}

function titleOf(type: string): string {
    let title = "";
    try {
        const found = author()?.components?.find({ resourceType: type });
        title = found && found[0] && found[0].getTitle ? found[0].getTitle() : "";
    } catch { /* not listed */ }
    return title || type.slice(type.lastIndexOf("/") + 1);
}

function component(editable: Editable | null | undefined): Component | null {
    return editable && isComponentPath(editable.path) ? { path: editable.path, type: editable.type, title: titleOf(editable.type) } : null;
}

export function editables(): Editable[] {
    const list = author()?.editables;
    return list ? Array.from(list as ArrayLike<Editable>).filter((e) => e && isComponentPath(e.path)) : [];
}

export function editableAt(path: string): Editable | undefined {
    return editables().filter((e) => e.path === path)[0];
}

export function toComponent(editable: Editable): Component | null {
    return component(editable);
}

export function dialogForm(): HTMLFormElement | null {
    return document.querySelector<HTMLFormElement>("form.cq-dialog");
}

/** The component whose dialog is open. */
export function dialogComponent(form: HTMLFormElement | null = dialogForm()): Component | null {
    if (!form) {
        return null;
    }
    const path = (form.getAttribute("action") || "").replace(/\/_([a-zA-Z0-9]+)_/g, "/$1:");
    const editable = author()?.DialogFrame?.currentDialog?.editable as Editable | undefined;
    if (editable && editable.path === path) {
        return component(editable);
    }
    const type = form.querySelector<HTMLInputElement>("input[name='./sling:resourceType']")?.value || "";
    return type && isComponentPath(path) ? { path, type, title: titleOf(type) } : null;
}

/** The dialog's component, else the selected one. */
export function currentComponent(): Component | null {
    return dialogComponent() || component(author()?.selection?.getCurrentActive?.());
}

export function pageTitle(): string {
    return document.querySelector(".editor-GlobalBar-pageTitle")?.textContent?.trim() || "";
}

/** Show a component as it is now: on the page, and in its dialog when that is open. */
export function reload(path: string): void {
    const A = author();
    const editable = editableAt(path);
    if (!A || !editable) {
        return;
    }
    const open = dialogComponent()?.path === path;
    A.history?.Manager?.getHistory?.()?.clear?.();
    if (open) {
        A.DialogFrame.closeDialog();
    }
    Promise.resolve(A.edit.EditableActions.REFRESH.execute(editable)).then(() => {
        const now = editableAt(path) || editable;
        A.selection?.select?.(now);
        if (open) {
            A.DialogFrame.openDialog(new A.edit.Dialog(now));
        }
    });
}
