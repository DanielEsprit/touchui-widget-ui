import { installContextMenu } from "../src/contextmenu";

installContextMenu();

const rightClick = (el: Element) => el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
const titles = () => Array.from(document.querySelectorAll(".twu-Ctx-menu .twu-Ctx-item")).map((b) => b.textContent);

describe("items of other products in the right-click menu", () => {
    it("shows them after its own, and alone where there is no text field", () => {
        document.body.innerHTML = "<form class='cq-dialog'><input name='a'><select name='b'></select></form>";
        const [a, b] = [document.querySelector("input")!, document.querySelector("select")!];
        rightClick(a);
        expect(titles()).toEqual(["Insert value from context"]);
        // without items a select keeps the browser's menu
        expect(rightClick(b)).toBe(true);
        const run = vi.fn();
        const add = (e: Event) => (e as CustomEvent).detail.items.push({ icon: "paste", title: "Paste <x>", run }, { icon: "x", title: "Off", disabled: "why", run });
        document.addEventListener("twu-context-menu", add);
        rightClick(a);
        expect(titles()).toEqual(["Insert value from context", "Paste <x>", "Off"]);
        expect(rightClick(b)).toBe(false);
        expect(titles()).toEqual(["Paste <x>", "Off"]);
        document.querySelector<HTMLElement>(".twu-Ctx-item")!.click();
        expect(run).toHaveBeenCalledTimes(1);
        expect(document.querySelector(".twu-Ctx-menu")).toBeNull();
        document.removeEventListener("twu-context-menu", add);
    });
});
