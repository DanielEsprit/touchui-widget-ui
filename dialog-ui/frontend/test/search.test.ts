import { DialogSearch } from "../src/features/search";

/** A dialog without top-level tabs (results are listed above the content). */
function dialog(): HTMLFormElement {
    document.body.innerHTML =
        "<coral-dialog class='cq-dialog-floating'><form class='cq-dialog'><coral-dialog-header></coral-dialog-header>" +
        "<div class='cq-dialog-content'>" +
        "  <div class='coral-Form-fieldset'><h3 class='coral-Form-fieldset-legend'>Teaser</h3>" +
        "    <div class='coral-Form-fieldwrapper' id='title'><label class='coral-Form-fieldlabel'>Title</label><input name='./jcr:title'></div>" +
        "    <div class='coral-Form-fieldwrapper' id='link'><label class='coral-Form-fieldlabel'>Link</label><input name='./linkURL'>" +
        "      <coral-tooltip>Where the teaser points</coral-tooltip></div>" +
        "  </div>" +
        "  <div class='coral-Form-fieldwrapper' id='links'><label class='coral-Form-fieldlabel'>Links</label>" +
        "    <coral-multifield data-granite-coral-multifield-name='./links'>" +
        "      <coral-multifield-item><div class='coral-Form-fieldwrapper'><label class='coral-Form-fieldlabel'>Item title</label><input name='./text'></div></coral-multifield-item>" +
        "      <template coral-multifield-template><div class='coral-Form-fieldwrapper'><label class='coral-Form-fieldlabel'>Item title</label><input name='./text'></div></template>" +
        "    </coral-multifield></div>" +
        "</div></form></coral-dialog>";
    return document.querySelector("form")!;
}

describe("property search", () => {
    it("adds a search box to the header", () => {
        const form = dialog();
        new DialogSearch(form);
        expect(form.querySelector("coral-dialog-header .twu-Search input.twu-Search-input")).not.toBeNull();
    });

    it("sits left of the help icon, folded to its icon until clicked", () => {
        const form = dialog();
        form.querySelector("coral-dialog-header")!.innerHTML =
            "<div class='cq-dialog-actions'><button class='cq-dialog-header-action cq-dialog-help'></button></div>";
        const search = new DialogSearch(form);
        const actions = form.querySelector(".cq-dialog-actions")!;
        expect(actions.firstElementChild).toBe(search.box);
        expect(search.box.nextElementSibling!.classList.contains("cq-dialog-help")).toBe(true);
        expect(search.expanded).toBe(false);
        expect(search.input.tabIndex).toBe(-1);

        search.toggle.click();
        expect(search.expanded).toBe(true);
        expect(search.toggle.getAttribute("aria-expanded")).toBe("true");
        expect(document.activeElement).toBe(search.input);

        // Escape on an empty box folds it back to the icon
        search.input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        expect(search.expanded).toBe(false);
        expect(document.activeElement).toBe(search.toggle);
    });

    it("stays open while it holds a query, and opens for a search started from code", () => {
        const form = dialog();
        const search = new DialogSearch(form);
        search.search("title");
        expect(search.expanded).toBe(true);
        expect(search.input.value).toBe("title");
        search.collapse(false);
        expect(search.expanded).toBe(true);
    });

    it("finds fields by label, property name and description, and moves them into the results", () => {
        const form = dialog();
        const search = new DialogSearch(form);

        expect(search.search("title").map((r) => r.name)).toEqual(["./jcr:title", "./links"]);
        expect(search.list.querySelector("#title")).not.toBeNull();
        expect(search.list.hidden).toBe(false);

        expect(search.search("linkurl").map((r) => r.label)).toEqual(["Link"]);
        expect(search.search("points").map((r) => r.label)).toEqual(["Link"]);
        expect(search.search("teaser title").map((r) => r.label)).toEqual([]); // fieldset legend is a crumb, not a match
    });

    it("shows where a field lives and puts every field back", () => {
        const form = dialog();
        const search = new DialogSearch(form);
        const [title] = search.search("jcr:title");
        expect(title.crumbs.map((c) => c.label)).toEqual(["Teaser"]);
        expect(search.list.querySelector(".twu-SearchResult-crumbs")!.textContent).toBe("TeaserTitle");

        search.search("");
        const fieldset = form.querySelector(".coral-Form-fieldset")!;
        expect(fieldset.querySelector("#title")).not.toBeNull();
        expect(search.list.children).toHaveLength(0);
        expect(search.list.hidden).toBe(true);
    });

    it("lists a multifield, not the fields inside its items", () => {
        const form = dialog();
        const search = new DialogSearch(form);
        expect(search.search("item").map((r) => r.name)).toEqual(["./links"]);
    });
});
