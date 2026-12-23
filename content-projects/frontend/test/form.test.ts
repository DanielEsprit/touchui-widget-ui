import { dialogFields, propertyPath, readField } from "../src/form";
import type { Field } from "../src/model";

const wrap = (label: string, html: string) => "<div class='coral-Form-fieldwrapper'>" + (label ? "<label class='coral-Form-fieldlabel'>" + label + "</label>" : "") + html + "</div>";

function read(html: string): Record<string, Field> {
    document.body.innerHTML = "<form>" + html + "</form>";
    const form = document.querySelector("form")!;
    const out: Record<string, Field> = {};
    dialogFields(form).forEach((f) => (out[f.name] = readField(form, f)));
    return out;
}

describe("reading a dialog's fields", () => {
    it("knows the property behind a name", () => {
        expect(propertyPath("./links/item0/./label")).toBe("links/item0/label");
        expect(propertyPath("../x")).toBe("");
        expect(propertyPath("/etc/x")).toBe("");
        expect(propertyPath(":operation")).toBe("");
        expect(propertyPath("_charset_")).toBe("");
    });

    it("reads texts, and takes an empty one as not set", () => {
        const f = read(wrap("Title *", "<input name='./jcr:title' value='Hello'>") + wrap("Text", "<textarea name='./text'></textarea>"));
        expect(f["jcr:title"]).toEqual({ name: "jcr:title", label: "Title", values: { "jcr:title": { type: "String", value: "Hello" } } });
        expect(f.text.values).toEqual({ text: null });
    });

    it("uses the type hints, also those elsewhere in the form", () => {
        const f = read("<input type='hidden' name='./n@TypeHint' value='Long'>" + wrap("N", "<input name='./n' value='5'>") +
            wrap("Tags", "<div><input type='hidden' name='./cq:tags' value='a:b'><input type='hidden' name='./cq:tags@TypeHint' value='String[]'><input type='hidden' name='./cq:tags@Delete'></div>"));
        expect(f.n.values.n).toEqual({ type: "Long", value: "5" });
        expect(f["cq:tags"].values["cq:tags"]).toEqual({ type: "String", value: ["a:b"] });
    });

    it("reads checkboxes with their value for unchecked", () => {
        const box = (name: string, checked: string, rest = "") => wrap("", "<coral-checkbox><input type='checkbox' name='./" + name + "' value='true' " + checked + "><coral-checkbox-label>On</coral-checkbox-label></coral-checkbox>" +
            "<input type='hidden' name='./" + name + "@Delete'>" + rest);
        const fallback = "<input type='hidden' name='./b@DefaultValue' value='false'><input type='hidden' name='./b@UseDefaultWhenMissing' value='true'><input type='hidden' name='./b@TypeHint' value='Boolean'>";
        const f = read(box("a", "checked") + box("b", "", fallback) + box("c", ""));
        expect(f.a.values.a).toEqual({ type: "String", value: "true" });
        expect(f.a.label).toBe("On");
        expect(f.b.values.b).toEqual({ type: "Boolean", value: "false" });
        expect(f.c.values.c).toBeNull();
    });

    it("reads several values, and none", () => {
        const f = read(wrap("Many", "<select name='./m' multiple><option selected>a<option selected>b<option>c</select>") +
            wrap("None", "<input type='hidden' name='./none@Delete'>"));
        expect(f.m.values.m).toEqual({ type: "String", value: ["a", "b"] });
        // no control that sends a value: found by what it would delete
        expect(f.none).toBeUndefined();
    });

    it("reads a composite multifield as nodes, with its nested ones", () => {
        const item = (path: string, inner: string) => "<coral-multifield-item>" + wrap("Label", "<input name='" + path + "/./label' value='L'>") + inner + "</coral-multifield-item>";
        const f = read(wrap("Links", "<coral-multifield data-granite-coral-multifield-name='./links' data-granite-coral-multifield-composite><input type='hidden' name='./links@Delete'>" +
            item("./links/item0", wrap("Sub", "<coral-multifield data-granite-coral-multifield-name='./sub'><input type='hidden' name='./links/item0/./sub@Delete'>" + item("./links/item0/./sub/item0", "") + "</coral-multifield>")) +
            item("./links/item1", "") + "</coral-multifield>"));
        expect(Object.keys(f)).toEqual(["links"]);
        const label = { label: { type: "String", value: "L" } };
        expect(f.links.values.links).toEqual({
            type: "Node", props: {}, nodes: {
                item0: { type: "Node", props: label, nodes: { sub: { type: "Node", props: {}, nodes: { item0: { type: "Node", props: label, nodes: {} } } } } },
                item1: { type: "Node", props: label, nodes: {} }
            }
        });
    });

    it("leaves out passwords, uploaded files and protected properties", () => {
        const f = read(wrap("Secret", "<input type='password' name='./secret' value='x'>") +
            wrap("Image", "<coral-fileupload name='./file'><input type='file' name='./file'><input type='hidden' name='./file@Delete'><input name='./fileName' value='a.png'>" +
                "<input name='./fileReference' value='/content/dam/a.png'><input name='./jcr:lastModified'></coral-fileupload>") +
            wrap("Type", "<input name='./sling:resourceType' value='x'>") + wrap("Off", "<input name='./off' value='x' disabled>"));
        expect(Object.keys(f)).toEqual(["fileReference", "off"]);
        expect(Object.keys(f.fileReference.values)).toEqual(["fileName", "fileReference"]);
        expect(f.off.values).toEqual({});
    });
});
