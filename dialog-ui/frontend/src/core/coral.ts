/*
 * The small part of the Coral 3 / Granite browser API this library touches. Coral and Granite
 * are not bundled: every AEM author instance ships them (cq.authoring.dialog), so they are
 * declared as clientlib dependencies instead.
 */

export interface CoralTab extends HTMLElement {
    selected: boolean;
    label: HTMLElement;
}

export interface CoralPanel extends HTMLElement {
    content: HTMLElement;
}

interface CoralCollection<T> {
    first(): T | null;
    add(config: Record<string, unknown>, before?: T | null): T;
}

export interface CoralTabList extends HTMLElement {
    items: CoralCollection<CoralTab>;
    selectedItem: CoralTab | null;
}

export interface CoralTabView extends HTMLElement {
    tabList?: CoralTabList;
    panelStack?: HTMLElement & { items: CoralCollection<CoralPanel> };
}

export interface CoralAccordionItem extends HTMLElement {
    selected: boolean;
}

interface CoralGlobal {
    commons?: { ready(el: Element, cb: () => void): void };
}

/** window.Coral, when the page has it. */
export function coral(): CoralGlobal | undefined {
    return (window as any).Coral;
}

/** window.jQuery (or Granite.$), when the page has it. */
export function jquery(): any {
    const w = window as any;
    return w.jQuery || (w.Granite && w.Granite.$);
}

/**
 * Run fn for every touch-widget-ui dialog form not yet marked with `attr`, now and whenever
 * Granite announces new content (the editor fires foundation-contentloaded / dialog-ready).
 */
export function onDialogForms(attr: string, fn: (form: HTMLFormElement) => void): void {
    const scan = () => {
        document.querySelectorAll<HTMLFormElement>("form.cq-dialog[data-touch-widget-ui]:not([" + attr + "])").forEach(fn);
    };
    const $ = jquery();
    if ($) {
        $(document).on("foundation-contentloaded dialog-ready", () => setTimeout(scan, 0));
    }
}
