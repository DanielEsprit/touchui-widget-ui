/// <reference types="vitest" />
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

/**
 * Two self-contained files (IIFE, stylesheets compiled and inlined as strings, injected at runtime):
 *   dist/touch-widget-ui.js         the library; exposes window.TouchWidgetUI         (vite build)
 *   dist/touch-widget-ui-config.js  the Tools settings console; uses window.TouchWidgetUI
 *                                   (vite build --mode config, or --mode config-development)
 * IIFE builds take one entry each, hence the two runs ("npm run build" does both).
 */
export default defineConfig(({ mode }) => {
    const configApp = mode.indexOf("config") === 0;
    return {
        plugins: [tailwindcss()],
        build: {
            outDir: "dist",
            emptyOutDir: !configApp,
            target: "es2019",
            sourcemap: "hidden",
            minify: !/development/.test(mode),
            lib: configApp ? {
                entry: "src/config/app.ts",
                name: "TouchWidgetUIConfig",
                formats: ["iife"],
                fileName: () => "touch-widget-ui-config.js"
            } : {
                entry: "src/index.ts",
                name: "TouchWidgetUI",
                formats: ["iife"],
                fileName: () => "touch-widget-ui.js"
            }
        },
    test: {
        globals: true,
        environment: "jsdom",
        include: ["test/**/*.test.ts"],
        // compile the stylesheet in tests too (vitest skips CSS by default)
        css: { include: [/.+/] }
    }
    };
});
