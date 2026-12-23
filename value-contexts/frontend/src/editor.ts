/*
 * The text of a field that holds references, editable with each reference kept as its value.
 *
 * The editor is a contenteditable laid over the field. The field stays the source of what is
 * saved: every edit writes the text, with the references as ${namespace:key}, to the field and
 * fires its "input" event. A token is one unit: the caret steps over it, Backspace and Delete
 * take all of it, copying it copies the reference.
 *
 * Edits are applied to the text (not to the DOM), then drawn again. Only an input method's
 * composition edits the DOM first, and is read back when it ends.
 */
import { parseReferences } from "@shared/references";

export type TextField = HTMLInputElement | HTMLTextAreaElement;

/** Gives the caret a place where a token has no text next to it. Never part of the text. */
const FILLER = "\u200b";
const UNDO_LIMIT = 200;

interface State { text: string; anchor: number; focus: number; }

/** Draws a text as HTML: text, and one a.twu-Ctx-token[data-ref] per reference. */
export type Draw = (text: string, values: Record<string, string>) => string;

export class TokenEditor {
    readonly el: HTMLElement;
    text = "";
    private anchor = 0;
    private focusAt = 0;
    /** The values known so far; a reference that was asked for and is not here has none. */
    private values: Record<string, string> = {};
    private asked = new Set<string>();
    private fillers = new WeakSet<Node>();
    /** What the field held when the two last agreed. */
    private synced: string | null = null;
    /** What the field held when editing began, for "change". */
    private before: string | null = null;
    private undos: State[] = [];
    private redos: State[] = [];
    private typing = { at: -1, time: 0 };
    private composing = false;
    /** Focus that places its own caret (a click, or select()); tabbing in selects everything. */
    private placed = false;

    constructor(private field: TextField, private draw: Draw, private refresh: () => void) {
        this.el = document.createElement("span");
        this.el.className = "twu-Ctx-overlayText";
        this.el.spellcheck = field.spellcheck;
        this.listen();
    }

    get multiline(): boolean {
        return this.field instanceof HTMLTextAreaElement;
    }

    get active(): boolean {
        return document.activeElement === this.el;
    }

    get editable(): boolean {
        return !this.field.readOnly && !this.field.disabled;
    }

    /** Take the field's text when it changed outside the editor, and draw it. */
    pull(): void {
        this.setUp();
        if (this.composing || this.synced === this.field.value) {
            return;
        }
        this.text = this.synced = this.field.value;
        this.undos = [];
        this.redos = [];
        const end = this.text.length;
        this.anchor = Math.min(end, this.field.selectionStart ?? end);
        this.focusAt = Math.min(end, this.field.selectionEnd ?? end);
        this.render();
    }

    /** The values of the references asked for arrived. */
    setValues(refs: string[], values: Record<string, string>): void {
        const changed = refs.some((r) => !this.asked.has(r) || this.values[r] !== values[r]);
        refs.forEach((r) => {
            this.asked.add(r);
            if (r in values) {
                this.values[r] = values[r];
            } else {
                delete this.values[r];
            }
        });
        if (changed && !this.composing) {
            this.read();
            this.render();
        }
    }

    /** Focus the editor with a selection (positions in the field's text). */
    select(anchor: number, focus: number): void {
        this.anchor = anchor;
        this.focusAt = focus;
        this.placed = true;
        this.el.focus({ preventScroll: true });
        this.placed = false;
        this.showSelection();
    }

    /** The selection, in the field's text: [start, end]. */
    selection(): [number, number] {
        this.read();
        return [Math.min(this.anchor, this.focusAt), Math.max(this.anchor, this.focusAt)];
    }

    /** Replace a part of the text, as one step to undo. */
    replace(from: number, to: number, insert: string, typed = false): void {
        // never a part of a token
        this.tokens().forEach((t) => {
            if (from > t.start && from < t.end) {
                from = t.start;
            }
            if (to > t.start && to < t.end) {
                to = t.end;
            }
        });
        if (!this.multiline) {
            insert = insert.replace(/[\r\n]+/g, " ");
        }
        insert = insert.replace(/\r\n?/g, "\n");
        const max = this.field.maxLength;
        if (max >= 0) {
            insert = insert.slice(0, Math.max(0, max - (this.text.length - (to - from))));
        }
        if (from === to && !insert) {
            return;
        }
        const now = Date.now();
        if (!(typed && from === to && this.typing.at === from && now - this.typing.time < 1000)) {
            this.undos.push(this.state());
            this.undos.splice(0, this.undos.length - UNDO_LIMIT);
        }
        this.redos = [];
        const caret = from + insert.length;
        this.typing = { at: typed ? caret : -1, time: now };
        this.apply({ text: this.text.slice(0, from) + insert + this.text.slice(to), anchor: caret, focus: caret });
    }

    /** Fire the field's "change" when its value changed since editing began (or since the last call). */
    commit(): void {
        if (this.before !== null && this.before !== this.field.value) {
            this.before = this.field.value;
            this.field.dispatchEvent(new Event("change", { bubbles: true }));
        }
    }

    /** The change was announced by someone else. */
    committed(): void {
        this.before = this.field.value;
    }

    // -------------------------------------------------------------- text

    private state(): State {
        return { text: this.text, anchor: this.anchor, focus: this.focusAt };
    }

    private apply(state: State): void {
        this.text = state.text;
        this.anchor = state.anchor;
        this.focusAt = state.focus;
        this.render();
        this.push();
    }

    private push(): void {
        this.field.value = this.text;
        this.synced = this.field.value;
        this.field.dispatchEvent(new Event("input", { bubbles: true }));
    }

    private history(from: State[], to: State[]): void {
        const state = from.pop();
        if (state) {
            to.push(this.state());
            this.typing.at = -1;
            this.apply(state);
        }
    }

    private tokens(): { start: number; end: number }[] {
        return parseReferences(this.text).map((r) => ({ start: r.index, end: r.index + r.raw.length }));
    }

    /** The position one step from another: over a token, or over one character as the reader sees it. */
    private step(at: number, back: boolean): number {
        const token = this.tokens().find((t) => (back ? t.end : t.start) === at);
        if (token) {
            return back ? token.start : token.end;
        }
        const Segmenter = (Intl as any).Segmenter;
        const part = back ? this.text.slice(0, at) : this.text.slice(at);
        if (!part) {
            return at;
        }
        const chars: string[] = Segmenter
            ? Array.from(new Segmenter().segment(part.slice(back ? -64 : 0, back ? undefined : 64)), (s: any) => s.segment)
            : Array.from(part);
        return back ? at - chars[chars.length - 1].length : at + chars[0].length;
    }

    // -------------------------------------------------------------- drawing

    private setUp(): void {
        const on = this.editable;
        const el = this.el;
        el.setAttribute("contenteditable", String(on));
        if (on) {
            el.tabIndex = 0;
            el.setAttribute("role", "textbox");
            el.setAttribute("aria-multiline", String(this.multiline));
        } else {
            ["tabindex", "role", "aria-multiline"].forEach((a) => el.removeAttribute(a));
        }
        const by = this.field.getAttribute("aria-labelledby");
        const label = this.field.getAttribute("aria-label") ||
            Array.from(this.field.labels || []).map((l) => (l.textContent || "").trim()).join(" ");
        by ? el.setAttribute("aria-labelledby", by) : el.removeAttribute("aria-labelledby");
        label ? el.setAttribute("aria-label", label) : el.removeAttribute("aria-label");
    }

    private render(): void {
        this.el.innerHTML = this.draw(this.text, this.values);
        const filler = (before: Node | null) => {
            const node = document.createTextNode(FILLER);
            this.fillers.add(node);
            this.el.insertBefore(node, before);
        };
        this.el.querySelectorAll<HTMLElement>(".twu-Ctx-token").forEach((t) => {
            t.setAttribute("contenteditable", "false");
            t.draggable = false;
            const ref = t.getAttribute("data-ref") || "";
            if (!this.asked.has(ref)) {
                // not known yet: its key, never the raw reference
                t.classList.remove("is-missing");
                t.classList.add("is-pending");
                t.textContent = parseReferences(ref)[0].key;
            }
            if (!(t.previousSibling instanceof Text)) {
                filler(t);
            }
        });
        const last = this.el.lastChild;
        if (!last || !(last instanceof Text) || /\n$/.test(last.data)) {
            filler(null);
        }
        this.showSelection();
    }

    private showSelection(): void {
        const sel = window.getSelection();
        if (!this.active || !sel) {
            return;
        }
        const a = this.point(this.anchor);
        const f = this.point(this.focusAt);
        sel.setBaseAndExtent(a.node, a.offset, f.node, f.offset);
        this.reveal(f);
    }

    /** Scroll the caret into view (browsers only do that for edits of their own). */
    private reveal(at: { node: Node; offset: number }): void {
        const range = document.createRange();
        if (typeof range.getBoundingClientRect !== "function") {
            return;
        }
        range.setStart(at.node, at.offset);
        const r = range.getBoundingClientRect();
        const box = this.multiline ? this.el.parentElement : this.el;
        if (!box || (!r.height && !r.width)) {
            return;
        }
        const b = box.getBoundingClientRect();
        if (this.multiline) {
            box.scrollTop += r.bottom > b.bottom ? r.bottom - b.bottom + 4 : r.top < b.top ? r.top - b.top - 4 : 0;
        } else {
            box.scrollLeft += r.right > b.right - 2 ? r.right - b.right + 12 : r.left < b.left ? r.left - b.left - 12 : 0;
        }
    }

    // -------------------------------------------------------------- positions: DOM <-> text

    private textOf(node: Node): string {
        if (node instanceof Text) {
            return this.fillers.has(node) ? node.data.split(FILLER).join("") : node.data;
        }
        if (node instanceof HTMLElement && node.classList.contains("twu-Ctx-token")) {
            return node.getAttribute("data-ref") || "";
        }
        return node.nodeName === "BR" ? "\n" : Array.from(node.childNodes).map((n) => this.textOf(n)).join("");
    }

    private point(at: number): { node: Node; offset: number } {
        let left = at;
        for (const node of Array.from(this.el.childNodes)) {
            const length = this.textOf(node).length;
            if (node instanceof Text && left <= length) {
                return { node, offset: this.fillers.has(node) ? node.data.length : left };
            }
            left -= length;
            if (left < 0) {
                break;
            }
        }
        return { node: this.el, offset: this.el.childNodes.length };
    }

    private position(node: Node, offset: number): number {
        const token = (node instanceof Element ? node : node.parentElement)?.closest(".twu-Ctx-token");
        if (token && this.el.contains(token)) {
            const start = this.position(token.parentNode!, Array.from(token.parentNode!.childNodes).indexOf(token));
            const atStart = offset === 0 && (node === token || node === token.firstChild);
            return start + (atStart ? 0 : this.textOf(token).length);
        }
        let at = node instanceof Text
            ? (this.fillers.has(node) ? node.data.slice(0, offset).split(FILLER).join("") : node.data.slice(0, offset)).length
            : Array.from(node.childNodes).slice(0, offset).reduce((n, c) => n + this.textOf(c).length, 0);
        for (let n: Node = node; n !== this.el && n.parentNode; n = n.parentNode) {
            for (let p = n.previousSibling; p; p = p.previousSibling) {
                at += this.textOf(p).length;
            }
        }
        return at;
    }

    /** Take the selection from the page, while it is in the editor. */
    private read(): void {
        const sel = window.getSelection();
        if (this.active && sel && sel.anchorNode && sel.focusNode && this.el.contains(sel.anchorNode) && this.el.contains(sel.focusNode)) {
            this.anchor = this.position(sel.anchorNode, sel.anchorOffset);
            this.focusAt = this.position(sel.focusNode, sel.focusOffset);
        }
    }

    // -------------------------------------------------------------- events

    private listen(): void {
        const el = this.el;
        let away = false; // the window lost the focus, not the field
        el.addEventListener("mousedown", () => {
            this.placed = true;
            document.addEventListener("mouseup", () => { this.placed = false; }, { once: true });
        });
        el.addEventListener("focus", () => {
            if (away) {
                away = false;
                return;
            }
            this.before = this.field.value;
            this.pull();
            this.refresh();
            if (!this.placed) {
                this.anchor = 0;
                this.focusAt = this.text.length;
                this.showSelection();
            }
        });
        el.addEventListener("blur", () => {
            away = this.active;
            if (!away) {
                this.typing.at = -1;
                this.commit();
                el.scrollLeft = 0;
                this.refresh();
            }
        });
        el.addEventListener("beforeinput", (e) => this.onBeforeInput(e as InputEvent));
        // the field speaks for the editor
        el.addEventListener("input", (e) => {
            e.stopPropagation();
            if (!this.composing && !(e as InputEvent).isComposing) {
                this.adopt();
            }
        });
        el.addEventListener("compositionstart", () => {
            this.read();
            this.undos.push(this.state());
            this.composing = true;
        });
        el.addEventListener("compositionend", () => {
            this.composing = false;
            this.adopt();
        });
        el.addEventListener("keydown", (e) => this.onKey(e));
        el.addEventListener("copy", (e) => this.onCopy(e, false));
        el.addEventListener("cut", (e) => this.onCopy(e, true));
        el.addEventListener("paste", (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.replace(...this.selection(), e.clipboardData ? e.clipboardData.getData("text/plain") : "");
        });
        el.addEventListener("dragstart", (e) => e.preventDefault());
    }

    /** The browser edited the DOM itself (a composition): read the text back. */
    private adopt(): void {
        const text = this.textOf(this.el);
        this.read();
        if (text !== this.text) {
            this.redos = [];
            this.typing.at = -1;
            this.apply({ text, anchor: Math.min(this.anchor, text.length), focus: Math.min(this.focusAt, text.length) });
        } else {
            this.render();
        }
    }

    private onBeforeInput(e: InputEvent): void {
        if (this.composing || e.isComposing || e.inputType === "insertCompositionText") {
            return;
        }
        e.preventDefault();
        let [from, to] = this.selection();
        const type = e.inputType;
        const range = typeof e.getTargetRanges === "function" ? e.getTargetRanges()[0] : undefined;
        const target = (): void => {
            if (range && this.el.contains(range.startContainer) && this.el.contains(range.endContainer)) {
                from = this.position(range.startContainer, range.startOffset);
                to = this.position(range.endContainer, range.endOffset);
            }
        };
        if (type === "insertParagraph" || type === "insertLineBreak") {
            this.multiline ? this.replace(from, to, "\n") : this.submit();
        } else if (type.indexOf("insert") === 0) {
            if (type === "insertReplacementText" || type === "insertFromDrop") {
                target();
            }
            const data = e.data !== null && e.data !== undefined ? e.data : e.dataTransfer ? e.dataTransfer.getData("text/plain") : "";
            this.replace(from, to, data, type === "insertText");
        } else if (type.indexOf("delete") === 0) {
            const back = type.indexOf("Forward") < 0;
            if (from === to && !/^deleteContent/.test(type)) {
                const at = from;
                target(); // a word or a line: the browser knows how far
                if (/Word/.test(type)) {
                    // a token is a word of its own: never taken together with the text beside it
                    this.tokens().forEach((t) => {
                        if (back && t.end <= at && t.end > from) {
                            from = t.end === at ? t.start : t.end;
                        } else if (!back && t.start >= at && t.start < to && to > at) {
                            to = t.start === at ? t.end : t.start;
                        }
                    });
                }
            }
            if (from === to) {
                back ? from = this.step(from, true) : to = this.step(to, false);
            }
            this.replace(from, to, "");
        } else if (type === "historyUndo") {
            this.history(this.undos, this.redos);
        } else if (type === "historyRedo") {
            this.history(this.redos, this.undos);
        }
    }

    private onKey(e: KeyboardEvent): void {
        if (e.isComposing) {
            return;
        }
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if (mod && !e.altKey && (key === "z" || key === "y")) {
            e.preventDefault();
            e.stopPropagation();
            this.read();
            key === "y" || e.shiftKey ? this.history(this.redos, this.undos) : this.history(this.undos, this.redos);
        } else if (!mod && !e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
            this.read();
            this.typing.at = -1;
            const back = e.key === "ArrowLeft";
            if (this.anchor !== this.focusAt && !e.shiftKey) {
                return; // to the edge of the selection
            }
            const to = this.step(this.focusAt, back);
            if (Math.abs(to - this.focusAt) > 1 || this.text[back ? to : this.focusAt] === "\n") {
                e.preventDefault();
                this.focusAt = to;
                if (!e.shiftKey) {
                    this.anchor = to;
                }
                this.showSelection();
            }
        }
    }

    private onCopy(e: ClipboardEvent, cut: boolean): void {
        const [from, to] = this.selection();
        e.preventDefault();
        e.stopPropagation();
        if (from !== to && e.clipboardData) {
            e.clipboardData.setData("text/plain", this.text.slice(from, to));
            if (cut) {
                this.replace(from, to, "");
            }
        }
    }

    /** Enter in a one-line field: what the browser does for an input, the form's submit button. */
    private submit(): void {
        this.commit();
        const form = this.field.form;
        const button = form && Array.from(form.elements).find((b): b is HTMLElement =>
            (b instanceof HTMLButtonElement || b instanceof HTMLInputElement) && (b.type === "submit" || b.type === "image"));
        button && button.click();
    }
}
