/*
 * References in a dialog's rich text fields, shown as their values.
 *
 * AEM's rich text editor (CUI.rte) owns the content of these fields, so nothing here changes it:
 * a reference stays in the content as its text, ${namespace:key}, and is only wrapped, for
 * display, in a <twu-token> that hides that text and shows the value (CSS, data-value):
 *
 *     Hello <twu-token contenteditable="false" data-value="Home">${page:title}</twu-token>
 *
 * The wrapper is taken off wherever the editor reads the content: what it saves and its source
 * view (cleanDom), its undo steps, before its commands run, when it starts, and on copy and cut.
 * The text is the same with and without it, so the editor's positions in the text stay right.
 */
import { parseReferences, referencePattern } from "@shared/references";

export const RICH_TOKEN = "twu-token";

interface Point { node: Node; offset: number; }

/** Sets what a token shows: called for each new one, and again when values arrive. */
export type Paint = (token: HTMLElement) => void;

interface Rich { observer: MutationObserver; paint: Paint; held: boolean; }

const richFields = new WeakMap<HTMLElement, Rich>();

/** A rich text field of a dialog. */
export function isRichField(el: Element | null): el is HTMLElement {
    return el instanceof HTMLElement && el.classList.contains("cq-RichText-editable");
}

export function richTokens(root: ParentNode): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>(RICH_TOKEN));
}

/** Show the references of a rich text field as their values, now and as it is edited. */
export function attachRich(root: HTMLElement, paint: Paint): void {
    if (richFields.has(root)) {
        return;
    }
    const rich: Rich = { observer: new MutationObserver(() => decorate(root)), paint, held: false };
    richFields.set(root, rich);
    watch(root, rich);
    // the clipboard gets the references, not the wrappers
    ["copy", "cut"].forEach((type) => root.addEventListener(type, () => hold(root), true));
    root.addEventListener("keydown", (e) => {
        if (e.isComposing) {
            return;
        }
        leaveToken(root);
        // the editor splits and joins paragraphs itself, by the text nodes it finds
        if (e.key === "Enter" || ((e.key === "Backspace" || e.key === "Delete") && crossesText(root, e.key === "Delete"))) {
            hold(root);
        }
    }, true);
    decorate(root);
}

function watch(root: HTMLElement, rich: Rich): void {
    rich.observer.observe(root, { childList: true, characterData: true, subtree: true });
}

/** Plain references for the event being handled; the values are back before the next frame. */
function hold(root: HTMLElement): void {
    const rich = richFields.get(root);
    if (!rich || rich.held || !richTokens(root).length) {
        return;
    }
    rich.held = true;
    plain(root);
    const release = () => {
        if (rich.held) {
            rich.held = false;
            decorate(root);
        }
    };
    requestAnimationFrame(release);
    setTimeout(release, 50);
}

const BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, td, th, div, pre, blockquote, dt, dd";

/** True when deleting takes a selection, or joins this block with its neighbour. */
function crossesText(root: HTMLElement, forward: boolean): boolean {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.focusNode || !root.contains(sel.focusNode)) {
        return false;
    }
    if (!sel.isCollapsed) {
        return true;
    }
    const at = sel.focusNode instanceof Element ? sel.focusNode : sel.focusNode.parentElement!;
    const block = at.closest(BLOCKS) || root;
    const range = document.createRange();
    range.selectNodeContents(block);
    forward ? range.setStart(sel.focusNode, sel.focusOffset) : range.setEnd(sel.focusNode, sel.focusOffset);
    return range.toString() === "";
}

/** The editor can put the caret in a token, where nothing can be typed: move it beside it. */
function leaveToken(root: HTMLElement): void {
    const sel = window.getSelection();
    if (sel && sel.isCollapsed && sel.anchorNode && (isToken(sel.anchorNode) || isToken(sel.anchorNode.parentNode))) {
        keepingSelection(root, () => undefined);
    }
}

// ------------------------------------------------------------------ wrapping and unwrapping

/** Take the wrappers off a copy of the content, or off any content without a selection. */
export function unwrap(root: ParentNode): void {
    richTokens(root).forEach((t) => t.replaceWith(...Array.from(t.childNodes)));
}

/** Take the wrappers off a field, keeping the selection. */
export function plain(root: HTMLElement): void {
    if (richTokens(root).length) {
        keepingSelection(root, () => unwrap(root));
    }
}

function isToken(node: Node | null): node is HTMLElement {
    return node instanceof HTMLElement && node.localName === RICH_TOKEN;
}

/** A token as it was made: one text, one reference. */
function isWhole(token: HTMLElement): boolean {
    const text = token.textContent || "";
    const refs = parseReferences(text);
    return token.childNodes.length === 1 && token.firstChild instanceof Text && refs.length === 1 && refs[0].raw === text;
}

/** The runs of adjacent texts that hold a reference outside a token. */
function openRuns(root: HTMLElement): Text[][] {
    const runs: Text[][] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let run: Text[] = [];
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
        if (isToken(n.parentNode)) {
            continue;
        }
        if (run.length && run[run.length - 1].nextSibling === n) {
            run.push(n);
        } else {
            run = [n];
            runs.push(run);
        }
    }
    return runs.filter((r) => referencePattern().test(r.map((t) => t.data).join("")));
}

function decorate(root: HTMLElement): void {
    const rich = richFields.get(root);
    if (!rich || rich.held) {
        return;
    }
    const broken = richTokens(root).filter((t) => !isWhole(t));
    const made: HTMLElement[] = [];
    if (broken.length || openRuns(root).length) {
        rich.observer.disconnect();
        keepingSelection(root, () => {
            broken.forEach((t) => t.replaceWith(...Array.from(t.childNodes)));
            openRuns(root).forEach((run) => {
                const text = run.map((t) => t.data).join("");
                const parts: Node[] = [];
                let last = 0;
                parseReferences(text).forEach((r) => {
                    if (r.index > last) {
                        parts.push(document.createTextNode(text.slice(last, r.index)));
                    }
                    const token = document.createElement(RICH_TOKEN);
                    token.className = "twu-Ctx-token";
                    token.setAttribute("contenteditable", "false");
                    token.textContent = r.raw;
                    parts.push(token);
                    made.push(token);
                    last = r.index + r.raw.length;
                });
                if (last < text.length) {
                    parts.push(document.createTextNode(text.slice(last)));
                }
                run.slice(1).forEach((t) => t.remove());
                run[0].replaceWith(...parts);
            });
        });
        watch(root, rich);
    }
    made.forEach((t) => {
        // the text's own size: the token's is 0, to hide the reference
        t.style.setProperty("--twu-size", getComputedStyle(t.parentElement!).fontSize);
        t.setAttribute("data-ref", t.textContent || "");
        rich.paint(t);
    });
}

// ------------------------------------------------------------------ the selection

/**
 * Run a change that keeps the text and every element other than tokens, and put the selection
 * back. A place is remembered by its block-level surroundings: the nearest element that is not a
 * token, and how much text (and how many other elements) of it come before.
 */
function keepingSelection(root: HTMLElement, change: () => void): void {
    const again = document.activeElement === root ? richSelection(root) : null;
    change();
    if (again) {
        again();
    }
}

/** The selection in a field, as a function that selects it again, wrapped or not by then. */
export function richSelection(root: HTMLElement): (() => void) | null {
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode || !sel.focusNode || !root.contains(sel.anchorNode) || !root.contains(sel.focusNode)) {
        return null;
    }
    const anchor = locate(sel.anchorNode, sel.anchorOffset);
    const focus = sel.isCollapsed ? anchor : locate(sel.focusNode, sel.focusOffset);
    return () => {
        const a = place(anchor);
        const f = focus === anchor ? a : place(focus);
        sel.setBaseAndExtent(a.node, a.offset, f.node, f.offset);
    };
}

/** A place: after `chars` characters that follow the child `after` (null: the start) of `parent`. */
interface Place { parent: Node; after: Node | null; chars: number; }

const isInline = (n: Node | null): boolean => n instanceof Text || isToken(n);

function locate(node: Node, offset: number): Place {
    let chars = 0;
    let at: Node | null;
    let parent: Node;
    const token = isToken(node) ? node : isToken(node.parentNode) ? node.parentNode : null;
    if (token) {
        // never inside one: before it at its start, otherwise after it
        parent = token.parentNode!;
        at = offset === 0 ? token.previousSibling : token;
    } else if (node instanceof Text) {
        chars = offset;
        parent = node.parentNode!;
        at = node.previousSibling;
    } else {
        parent = node;
        at = offset > 0 ? node.childNodes[offset - 1] : null;
    }
    for (; at && isInline(at); at = at.previousSibling) {
        chars += (at.textContent || "").length;
    }
    return { parent, after: at, chars };
}

function place(p: Place): Point {
    let left = p.chars;
    let last = p.after;
    for (let n = p.after ? p.after.nextSibling : p.parent.firstChild; n && isInline(n); n = n.nextSibling) {
        const length = (n.textContent || "").length;
        if (n instanceof Text && left <= length && (left > 0 || length > 0)) {
            return { node: n, offset: left };
        }
        if (left < length || left === 0) {
            break;
        }
        left -= length;
        last = n;
    }
    return { node: p.parent, offset: last ? Array.prototype.indexOf.call(p.parent.childNodes, last) + 1 : 0 };
}

/** Select a token, for what is inserted to replace it. */
export function selectToken(root: HTMLElement, token: HTMLElement): void {
    root.focus();
    const parent = token.parentNode!;
    const at = Array.prototype.indexOf.call(parent.childNodes, token);
    window.getSelection()?.setBaseAndExtent(parent, at, parent, at + 1);
}

/** Put text (a reference) in place of the selection. */
export function insertRich(root: HTMLElement, text: string): void {
    root.focus();
    plain(root);
    document.execCommand("insertText", false, text);
}

// ------------------------------------------------------------------ AEM's editor

let patched = false;

/** Commands that only record the content: an undo step takes the wrappers off its own copy. */
const RECORDING = ["addundostep", "initializeundo", "getundoconfig", "undoconfig", "clearredohistory", "dumpundohistory"];

/** Call `before` ahead of a method of one of the editor's classes. */
function ahead(type: any, method: string, before: (self: any, args: any[]) => void): void {
    const original = type && type.prototype && type.prototype[method];
    if (typeof original !== "function") {
        return;
    }
    type.prototype[method] = function (this: any, ...args: any[]) {
        before(this, args);
        return original.apply(this, args);
    };
}

/** True when this page's editor hands over its content where the wrappers can be taken off. */
export function patchEditor(): boolean {
    const CUI = (window as any).CUI;
    const kernel = CUI && CUI.rte && CUI.rte.EditorKernel;
    if (patched) {
        return true;
    }
    if (!CUI || !CUI.RichText || !kernel || !kernel.prototype.execContentInterception || !kernel.prototype.execCmd) {
        return false;
    }
    patched = true;
    // the copy it is about to save, or show as source
    ahead(kernel, "execContentInterception", (_self, [type, defs]) => {
        if (type === "cleanDom" && defs && defs.root) {
            unwrap(defs.root);
        }
    });
    // bold, link, list...: they work on plain text
    ahead(kernel, "execCmd", (self, [command]) => {
        if (RECORDING.indexOf(String(command).toLowerCase()) >= 0) {
            return;
        }
        const context = self.getEditContext && self.getEditContext();
        if (context && richFields.has(context.root)) {
            plain(context.root);
        }
    });
    ahead(CUI.rte.UndoManager && CUI.rte.UndoManager.Step, "cleanup", (_self, [dom]) => {
        if (dom instanceof Element) {
            unwrap(dom);
        }
    });
    // it keeps the content it starts with, for Cancel
    ahead(CUI.RichText, "startEditing", (self) => {
        const el = self.$element && self.$element[0];
        if (el && richFields.has(el)) {
            plain(el);
        }
    });
    return true;
}
