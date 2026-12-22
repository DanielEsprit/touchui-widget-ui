import type { Context } from "./context";

/**
 * A node of the dialog structure as Sling's JSON writer returns it: properties and child
 * nodes side by side. annotate() adds the node's repository path and name.
 */
export interface DialogNode {
    [key: string]: any;
    __path?: string;
    __name?: string;
}

/** Authored values for the resource being edited (its .infinity.json). */
export type ContentData = Record<string, any>;

/** What a widget returns: markup, now or later. */
export type Html = string | Promise<string>;

/** Renders one dialog node. Set handlesDatasource when the widget reads its own datasource. */
export type WidgetFn = ((node: DialogNode, ctx: Context) => Html) & { handlesDatasource?: boolean };

/** HTML attribute values accepted by util.attrs(). */
export type AttrValue = string | number | boolean | null | undefined | Array<string | number | null | undefined | false>;
export type AttrMap = Record<string, AttrValue>;
