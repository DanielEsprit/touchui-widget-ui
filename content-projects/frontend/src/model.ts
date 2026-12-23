/*
 * What is copied and stored: the same JSON in the browser, on the server (Values.java, ProjectStore.java) and in files.
 */

export type ValueType = "String" | "Long" | "Double" | "Decimal" | "Boolean" | "Date";

/** The value of a property. */
export interface Single {
    type: ValueType;
    value: string | string[];
}

/** A child node: a composite multifield, or an item of one. */
export interface Tree {
    type: "Node";
    props: Record<string, Single>;
    nodes: Record<string, Tree>;
}

/** null: the property is not set. */
export type Value = Single | Tree | null;

/** A field of a dialog, and all the properties it saves (their paths in the component). */
export interface Field {
    name: string;
    label: string;
    values: Record<string, Value>;
}

/** Fields copied from one component. */
export interface Copy {
    type: string;
    title: string;
    path: string;
    page?: string;
    pageTitle: string;
    origin: string;
    fields: Field[];
}

export interface Applied {
    path: string;
    at: string;
    by: string;
    names: string[];
}

/** A copy that is stored in a project. */
export interface Entry extends Copy {
    id: string;
    project: string;
    projectTitle: string;
    page: string;
    modified: string | null;
    modifiedBy: string;
    applied: Applied[];
    /** Whether the component it was copied from is on this server, and per field whether it still has the value. */
    exists: boolean;
    states: Record<string, "same" | "changed"> | null;
    match?: Match;
}

export interface ProjectInfo {
    id: string;
    title: string;
    description: string;
    created: string | null;
    createdBy: string;
    modified: string | null;
    modifiedBy: string;
    components: number;
    pages: number;
}

export interface Deployment {
    /** Of its backup; those from before there were backups have none. */
    id?: string;
    rolledBack?: { at: string; by: string; partly: boolean };
    /** It is a roll back of this deployment. */
    rollbackOf?: string;
    rollbackOfAt?: string;
    at: string;
    by: string;
    components: number;
    fields: number;
    pages: string[];
}

export interface Project extends ProjectInfo {
    entries: Entry[];
    deployments: Deployment[];
}

export type Match = "exact" | "similar" | "different";
export type Kind = "added" | "changed" | "removed" | "same";

export interface PreviewField {
    name: string;
    label: string;
    kind: Kind;
    changes: { name: string; before: Single | null; after: Single | null }[];
    /** Why it cannot be applied. */
    problem?: string;
    /** In a backup: what the deployment changed, and whether it was changed again after that. */
    replaced?: PreviewField["changes"];
    since?: boolean;
}

/** What applying a component's fields would change, or has changed. */
export interface Preview {
    project?: string;
    entry?: string;
    title: string;
    type: string;
    source: string;
    target: string;
    page: string;
    pageTitle: string;
    status: "ready" | "create" | "noPage" | "noContainer" | "denied" | "gone" | "exists";
    /** Its name in a backup. */
    component?: string;
    targetType: string;
    match: Match;
    knownType: boolean;
    fields: PreviewField[];
    applied?: boolean;
}

/** What to apply where: an entry of a project, or copied values. */
export interface Item {
    project?: string;
    entry?: string;
    source?: Copy;
    target: string;
    names?: string[];
}

/** A component of a page that is in a project. */
export interface Use {
    project: string;
    title: string;
    entry: string;
    role: "source" | "applied";
    fields: Record<string, "same" | "changed">;
}

/** Every single value in a value, by its path in it ("" for the value itself). */
export function leaves(value: Value, path = ""): { path: string; value: Single }[] {
    if (!value) {
        return [];
    }
    if (value.type !== "Node") {
        return [{ path, value }];
    }
    const prefix = path ? path + "/" : "";
    const out: { path: string; value: Single }[] = [];
    [value.props, value.nodes].forEach((children: Record<string, Value>) => {
        Object.keys(children || {}).forEach((name) => out.push(...leaves(children[name], prefix + name)));
    });
    return out;
}

/** A value as the text to paste into a field; several values are lines. */
export function valueText(value: Single): string {
    return Array.isArray(value.value) ? value.value.join("\n") : value.value;
}

/** Whether a field has a value ("textIsRich" goes with every rich text, also an empty one). */
export function fieldIsSet(field: Field): boolean {
    return Object.keys(field.values).some((name) => field.values[name] !== null && !/(?:^|\/)textIsRich$/.test(name));
}

/** The values of a multifield, or of a field with several properties, each as a field of its own. None for a single value. */
export function partsOf(f: Field): Field[] {
    const flag = /(?:^|\/)textIsRich$/;
    const all = ([] as { path: string; value: Single }[]).concat(...Object.keys(f.values).map((name) => leaves(f.values[name], name)));
    const own = all.filter((leaf) => !flag.test(leaf.path));
    return own.length < 2 && own.every((leaf) => leaf.path in f.values) ? [] : own.map((leaf) => {
        const values: Field["values"] = { [leaf.path]: leaf.value };
        // whether it is rich text is said next to it
        all.filter((l) => l.path === leaf.path.replace(/[^/]+$/, "textIsRich")).forEach((l) => (values[l.path] = l.value));
        return { name: leaf.path, label: f.label + " (" + leaf.path.slice(leaf.path.indexOf("/") + 1) + ")", values };
    });
}

/** Every word is in the entry: its component, page, properties or values. As ProjectStore.matches on the server. */
export function entryMatches(entry: Copy & { projectTitle?: string }, query: string): boolean {
    const texts = [entry.projectTitle, entry.type, entry.title, entry.path, entry.pageTitle];
    entry.fields.forEach((field) => texts.push(fieldText(field)));
    return wordsIn(texts.join("\n"), query);
}

export function fieldText(field: Field): string {
    return [field.label, ...Object.keys(field.values).map((name) => name + "\n" +
        leaves(field.values[name]).map((leaf) => leaf.path + "\n" + valueText(leaf.value)).join("\n"))].join("\n");
}

export function wordsIn(text: string, query: string): boolean {
    const all = text.toLowerCase();
    return query.toLowerCase().split(/\s+/).every((word) => all.indexOf(word) >= 0);
}
