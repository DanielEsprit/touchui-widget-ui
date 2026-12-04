describe("bundle entry", () => {
    it("publishes window.TouchWidgetUI, keeps preset config and injects the stylesheet once", async () => {
        (window as any).TouchWidgetUI = { config: { debug: true, settingsUrl: "" }, editorConfig: { disabledResourceTypes: ["x/"] } };
        await import("../src/index");
        const api = (window as any).TouchWidgetUI;

        expect(api.config.debug).toBe(true);
        expect(api.config.theme).toBe("cards");
        expect(api.editorConfig.disabledResourceTypes).toEqual(["x/"]);
        expect(typeof api.renderDialog).toBe("function");
        expect(typeof api.register).toBe("function");
        expect(Object.keys(api.widgets).length).toBeGreaterThanOrEqual(37);

        const styles = document.querySelectorAll("#touch-widget-ui-styles");
        expect(styles).toHaveLength(1);
        expect(styles[0].textContent).toContain(".twu-theme-cards");
    });
});
