import { clearContexts } from "../src/server";
import { installContextMenu, openMenu, showValues, textControl } from "../src/contextmenu";

const VALUES: Record<string, string> = { "${page:title}": "Home", "${page:name}": "en" };

const settle = async () => { for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 0)); } };

describe("editing the text around tokens", () => {
    let field: HTMLInputElement | HTMLTextAreaElement;
    let editor: HTMLElement;
    let events: string[];

    beforeEach(() => {
        clearContexts();
        vi.stubGlobal("fetch", vi.fn((input: string) => {
            const refs = new URL(String(input), "http://localhost").searchParams.getAll("ref");
            const values = Object.fromEntries(refs.filter((r) => r in VALUES).map((r) => [r, VALUES[r]]));
            return Promise.resolve(new Response(JSON.stringify({ values, contexts: [] }), { status: 200 }));
        }));
        installContextMenu();
    });
    afterEach(() => {
        document.body.innerHTML = "";
        vi.unstubAllGlobals();
    });

    async function open(value: string, html = "<input type='text' name='./t' aria-label='Title'>"): Promise<void> {
        document.body.innerHTML = "<form class='cq-dialog' action='/content/site/en/_jcr_content/x'>" + html + "<button type='submit'>Done</button></form>";
        field = document.querySelector<HTMLInputElement>("[name='./t']")!;
        field.value = value;
        events = [];
        ["input", "change"].forEach((t) => field.addEventListener(t, () => events.push(t)));
        showValues(field);
        await settle();
        editor = document.querySelector<HTMLElement>(".twu-Ctx-overlayText")!;
    }

    const shown = () => editor.textContent!.replace(/\u200b/g, "");
    const caret = (from: number, to = from) => {
        editor.blur();
        field.setSelectionRange(from, to);
        field.focus();
    };
    const edit = (inputType: string, data: string | null = null) =>
        editor.dispatchEvent(new InputEvent("beforeinput", { inputType, data, bubbles: true, cancelable: true }));
    const key = (k: string, init: KeyboardEventInit = {}) => {
        const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
        editor.dispatchEvent(e);
        return e;
    };

    it("keeps the token while typing before and after it; the field gets the reference", async () => {
        await open("Hi ${page:title}");
        caret(3);
        expect(document.activeElement).toBe(editor);
        edit("insertText", "a");
        edit("insertText", "b");
        expect(field.value).toBe("Hi ab${page:title}");
        expect(shown()).toBe("Hi abHome");
        caret(field.value.length);
        edit("insertText", "!");
        expect(field.value).toBe("Hi ab${page:title}!");
        expect(shown()).toBe("Hi abHome!");
        expect(document.querySelector<HTMLElement>(".twu-Ctx-overlay")!.hidden).toBe(false);
        expect(events.filter((e) => e === "input").length).toBe(3);
    });

    it("fires change once, when the field is left", async () => {
        await open("${page:title}");
        caret(13);
        edit("insertText", "x");
        expect(events).toEqual(["input"]);
        editor.blur();
        expect(events).toEqual(["input", "change"]);
        field.focus();
        editor.blur();
        expect(events).toEqual(["input", "change"]);
    });

    it("deletes a token as one unit, and undoes it", async () => {
        await open("a${page:title}${page:name}b");
        caret(14);
        edit("deleteContentBackward");
        expect(field.value).toBe("a${page:name}b");
        edit("deleteContentForward");
        expect(field.value).toBe("ab");
        expect(shown()).toBe("ab");
        // no token left: still the same editor until the field is left
        expect(document.activeElement).toBe(editor);
        key("z", { ctrlKey: true });
        key("z", { ctrlKey: true });
        expect(field.value).toBe("a${page:title}${page:name}b");
        expect(shown()).toBe("aHomeenb");
        key("y", { ctrlKey: true });
        expect(field.value).toBe("a${page:name}b");
        key("y", { ctrlKey: true });
        editor.blur();
        await settle();
        expect(document.querySelector<HTMLElement>(".twu-Ctx-overlay")!.hidden).toBe(true);
        expect(field.hasAttribute("tabindex")).toBe(false);
        expect(field.hasAttribute("aria-hidden")).toBe(false);
    });

    it("steps over a token with the arrow keys, and selects it with Shift", async () => {
        await open("a${page:title}b");
        caret(1);
        expect(key("ArrowRight").defaultPrevented).toBe(true);
        edit("insertText", "-");
        expect(field.value).toBe("a${page:title}-b");
        caret(14);
        key("ArrowLeft", { shiftKey: true });
        edit("insertText", "x");
        expect(field.value).toBe("ax-b");
    });

    it("deletes a word up to a token, then the token", async () => {
        await open("one ${page:title} two");
        const word = (type: string, at: number) => {
            caret(at);
            const e = new InputEvent("beforeinput", { inputType: type, bubbles: true, cancelable: true });
            const range = document.createRange(); // what a browser may answer: past the token
            range.setStart(editor, 0);
            range.setEnd(editor, editor.childNodes.length);
            Object.defineProperty(e, "getTargetRanges", { value: () => [range] });
            editor.dispatchEvent(e);
        };
        word("deleteWordForward", 0);
        expect(field.value).toBe("${page:title} two");
        word("deleteWordBackward", 17);
        expect(field.value).toBe("${page:title}");
        word("deleteWordBackward", 13);
        expect(field.value).toBe("");
    });

    it("hides the hint while typing, until the mouse moves", async () => {
        await open("${page:title}");
        const token = () => editor.querySelector<HTMLElement>(".twu-Ctx-token")!;
        const mouse = (type: string, clientX: number) => token().dispatchEvent(new MouseEvent(type, { bubbles: true, clientX }));
        mouse("mousemove", 5);
        mouse("mouseover", 5);
        expect(document.querySelector(".twu-Ctx-tip")).not.toBeNull();
        caret(0);
        key("a");
        edit("insertText", "a");
        mouse("mouseover", 5);
        expect(document.querySelector(".twu-Ctx-tip")).toBeNull();
        mouse("mousemove", 6);
        expect(document.querySelector(".twu-Ctx-tip")).not.toBeNull();
        mouse("mouseout", 6);
    });

    it("copies references, and pastes them as tokens on one line", async () => {
        await open("a ${page:title}");
        caret(0, field.value.length);
        const data: Record<string, string> = {};
        const clip = (type: string, text = "") => {
            const e = new Event(type, { bubbles: true, cancelable: true });
            Object.defineProperty(e, "clipboardData", { value: { setData: (_: string, v: string) => { data.text = v; }, getData: () => text } });
            editor.dispatchEvent(e);
        };
        clip("cut");
        expect(data.text).toBe("a ${page:title}");
        expect(field.value).toBe("");
        clip("paste", "x\r\n${page:name}");
        await settle();
        expect(field.value).toBe("x ${page:name}");
        expect(shown()).toBe("x en");
    });

    it("takes new lines in a textarea; in an input, Enter submits", async () => {
        await open("${page:title}", "<textarea name='./t'></textarea>");
        caret(13);
        edit("insertParagraph");
        edit("insertText", "x");
        expect(field.value).toBe("${page:title}\nx");
        await open("${page:title}");
        const submitted = vi.fn((e: Event) => e.preventDefault());
        document.querySelector("form")!.addEventListener("submit", submitted);
        caret(13);
        edit("insertParagraph");
        expect(submitted).toHaveBeenCalledTimes(1);
        expect(field.value).toBe("${page:title}");
    });

    it("respects maxlength and read-only fields", async () => {
        await open("${page:title}", "<input type='text' name='./t' maxlength='15'>");
        caret(13);
        edit("insertText", "abcd");
        expect(field.value).toBe("${page:title}ab");
        await open("${page:title}", "<input type='text' name='./t' readonly>");
        expect(editor.getAttribute("contenteditable")).toBe("false");
        expect(shown()).toBe("Home");
    });

    it("reads a composition back from the page", async () => {
        await open("a${page:title}");
        caret(1);
        editor.dispatchEvent(new CompositionEvent("compositionstart"));
        (editor.firstChild as Text).data = "a\u00e9";
        editor.dispatchEvent(new CompositionEvent("compositionend"));
        expect(field.value).toBe("a\u00e9${page:title}");
    });

    it("takes a value set by a script, stands for the field in the menu, and is its one tab stop", async () => {
        await open("${page:title}");
        expect(field.getAttribute("tabindex")).toBe("-1");
        expect(editor.getAttribute("aria-label")).toBe("Title");
        expect(textControl(editor)).toBe(field);
        field.value = "New ${page:name}";
        editor.focus();
        await settle();
        expect(shown()).toBe("New en");
        caret(4);
        openMenu(field, 0, 0);
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        expect(document.activeElement).toBe(editor);
        edit("insertText", "z");
        expect(field.value).toBe("New z${page:name}");
    });
});
