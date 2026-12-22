describe("bundle entry", () => {
    it("publishes window.ValueContexts, takes contexts registered before it loaded and adds its styles once", async () => {
        vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ contexts: [], values: {} })))));
        (window as any).ValueContexts = { debug: false, register: [{ id: "early", title: "Early", load: () => Promise.resolve({ items: [] }) }] };
        await import("../src/index");
        const api = (window as any).ValueContexts;
        expect(typeof api.register).toBe("function");
        expect(typeof api.menu.open).toBe("function");
        expect(api.references.isReference("${page:title|upper}")).toBe(true);
        const contexts = await api.menu.contexts("/content/x");
        expect(contexts.map((c: any) => c.id)).toContain("early");
        expect(document.querySelectorAll("#twu-value-contexts-styles")).toHaveLength(1);
        expect(document.getElementById("twu-value-contexts-styles")!.textContent).toContain(".twu-Ctx-picker");
        expect((window as any).TouchWidgetUI).toBeUndefined();
        vi.unstubAllGlobals();
    });
});
