import { attachRich, patchEditor, plain, richTokens, unwrap } from "../src/richtext";
import { openMenu, scanValues } from "../src/contextmenu";

const settle = async () => { for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, 0)); } };

/** The parts of AEM's rich text editor that hand over content, with its own order of steps. */
class EditorKernel {
    constructor(public root: HTMLElement) {}
    seen = "";
    getEditContext() { return { root: this.root }; }
    execContentInterception(_type: string, _defs: unknown): unknown { return null; }
    getProcessedHtml(): string {
        const root = this.root.cloneNode(true) as HTMLElement;
        this.execContentInterception("cleanDom", { editContext: this.getEditContext(), root });
        return root.innerHTML;
    }
    execCmd(_cmd: string): void { this.seen = this.root.innerHTML; }
}
class Step {
    html: string;
    constructor(root: HTMLElement) {
        const copy = root.cloneNode(true) as HTMLElement;
        this.cleanup(copy);
        this.html = copy.innerHTML;
    }
    cleanup(_dom: Node): void { /* AEM removes its own helpers here */ }
}
class RichText {
    started = "";
    $element: HTMLElement[];
    constructor(el: HTMLElement) { this.$element = [el]; }
    startEditing(): void { this.started = this.$element[0].innerHTML; }
}

function field(html: string): HTMLElement {
    document.body.innerHTML = "<form class='cq-dialog' action='/content/site/en/_jcr_content/text'><div class='cq-RichText'>" +
        "<div class='cq-RichText-editable' contenteditable='true' tabindex='0'>" + html + "</div></div></form>";
    return document.querySelector<HTMLElement>(".cq-RichText-editable")!;
}

const HTML = "<p>Hello <b>${page:title}</b>, see ${page:description|upper}.</p><p><a href=\"${page:path}\">link</a></p>";

beforeAll(() => {
    expect(patchEditor()).toBe(false); // no editor on the page: nothing is wrapped
    (window as any).CUI = { RichText, rte: { EditorKernel, UndoManager: { Step } } };
    expect(patchEditor()).toBe(true);
});

describe("references in rich text", () => {
    it("are wrapped, one token each, and leave attributes alone", () => {
        const root = field(HTML);
        attachRich(root, () => undefined);
        expect(richTokens(root).map((t) => t.textContent)).toEqual(["${page:title}", "${page:description|upper}"]);
        expect(root.querySelector("a")!.getAttribute("href")).toBe("${page:path}");
        unwrap(root);
        expect(root.innerHTML).toBe(HTML);
    });

    it("are plain wherever the editor reads the content", () => {
        const root = field(HTML);
        attachRich(root, () => undefined);
        const kernel = new EditorKernel(root);
        expect(kernel.getProcessedHtml()).toBe(HTML);
        expect(richTokens(root)).toHaveLength(2); // the field keeps its tokens
        expect(new Step(root).html).toBe(HTML);
        kernel.execCmd("bold");
        expect(kernel.seen).toBe(HTML);
        const other = field(HTML);
        attachRich(other, () => undefined);
        const editor = new RichText(other);
        editor.startEditing();
        expect(editor.started).toBe(HTML);
    });

    it("become tokens again after a command, and when typed or pasted", async () => {
        const root = field(HTML);
        attachRich(root, () => undefined);
        new EditorKernel(root).execCmd("bold");
        await settle();
        expect(richTokens(root)).toHaveLength(2);
        root.querySelector("p")!.append("and ${page:", "name}");
        await settle();
        expect(richTokens(root).map((t) => t.textContent)).toContain("${page:name}");
        // text that got into a token is text, and a reference that lost a part is not one
        richTokens(root)[0].firstChild!.nodeValue = "${page:tit";
        await settle();
        expect(richTokens(root)).toHaveLength(2);
        expect(root.querySelector("b")!.innerHTML).toBe("${page:tit");
    });

    it("keep the caret where it was in the text", async () => {
        const root = field("<p>ab ${page:title} cd</p>");
        root.focus();
        const text = root.querySelector("p")!.firstChild!;
        window.getSelection()!.setBaseAndExtent(text, text.nodeValue!.length - 1, text, text.nodeValue!.length - 1);
        attachRich(root, () => undefined);
        const sel = window.getSelection()!;
        expect([sel.anchorNode!.nodeValue, sel.anchorOffset]).toEqual([" cd", 2]);
        plain(root);
        expect(sel.anchorNode!.parentNode).toBe(root.querySelector("p"));
        expect(root.querySelector("p")!.textContent).toBe("ab ${page:title} cd");
    });

    it("stay the same elements while the editor records an undo step, so a click on one arrives", () => {
        const root = field(HTML);
        attachRich(root, () => undefined);
        const first = richTokens(root)[0];
        new EditorKernel(root).execCmd("addundostep");
        expect(richTokens(root)[0]).toBe(first);
    });

    it("join paragraphs as plain text, and never keep the caret inside", () => {
        const root = field("<p>one</p><p>${page:title} two</p>");
        attachRich(root, () => undefined);
        root.focus();
        const token = richTokens(root)[0];
        let seen = "";
        root.addEventListener("keydown", () => { seen = root.innerHTML; });
        const press = (key: string) => root.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        window.getSelection()!.setBaseAndExtent(token.firstChild!, 0, token.firstChild!, 0);
        press("ArrowUp");
        expect(token.contains(window.getSelection()!.anchorNode)).toBe(false);
        expect(seen).toContain("twu-token");
        press("Backspace");
        expect(seen).toBe("<p>one</p><p>${page:title} two</p>");
    });

    it("are copied as references", async () => {
        const root = field(HTML);
        attachRich(root, () => undefined);
        let copied = "";
        root.addEventListener("copy", () => { copied = root.innerHTML; });
        root.dispatchEvent(new Event("copy", { bubbles: true }));
        expect(copied).toBe(HTML);
        await new Promise((r) => setTimeout(r, 80));
        expect(richTokens(root)).toHaveLength(2);
    });

    it("show their values, and say when there is none", async () => {
        const values: Record<string, string> = { "${page:title}": "Home", "${page:description}": "", "${page:brand}": "#1d4ed8" };
        vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ values }), { status: 200 }))));
        const root = field("<p>${page:title} ${page:description} ${page:brand} ${page:nope}</p>");
        const before = root.innerHTML;
        scanValues(document);
        await settle();
        const [title, empty, colour, missing] = richTokens(root);
        expect(title.getAttribute("data-value")).toBe("Home");
        expect(empty.classList.contains("is-empty")).toBe(true);
        expect(colour.classList.contains("is-color")).toBe(true);
        expect(missing.classList.contains("is-missing")).toBe(true);
        expect(missing.getAttribute("data-value")).toBe("${page:nope}");
        expect(new EditorKernel(root).getProcessedHtml()).toBe(before);
    });

    it("the menu keeps its keys from the editor, which listens on the document", () => {
        const root = field(HTML);
        const heard = vi.fn();
        document.addEventListener("keydown", heard);
        openMenu(root, 10, 10);
        document.querySelector(".twu-Ctx-item")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        document.removeEventListener("keydown", heard);
        expect(heard).not.toHaveBeenCalled();
        document.querySelector(".twu-Ctx")!.remove();
    });

    it("stay as text where values are switched off", () => {
        const root = field("<p>${page:title}</p>");
        root.parentElement!.setAttribute("data-twu-values", "off");
        scanValues(document);
        expect(richTokens(root)).toHaveLength(0);
    });
});
