/// <reference types="vitest" />
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

/**
 * Two self-contained files (IIFE, stylesheets compiled and inlined as strings, injected at runtime):
 *   dist/touch-widget-ui.js         the library; exposes window.TouchWidgetUI         (vite build)
 *   dist/touch-widget-ui-config.js  the Tools settings console; uses window.TouchWidgetUI
 *                                   (vite build --mode config, or --mode config-development)
 *   dist/touch-widget-ui-tokens.js  the Tools design tokens console; stands alone
 *                                   (vite build --mode tokens, or --mode tokens-development)
 * IIFE builds take one entry each, hence the two runs ("npm run build" does both).
 */
export default defineConfig(({ mode }) => {
    const configApp = mode.indexOf("config") === 0;
    const tokensApp = mode.indexOf("tokens") === 0;
    return {
        plugins: [tailwindcss()],
        build: {
            outDir: "dist",
            emptyOutDir: !configApp && !tokensApp,
            target: "es2019",
            sourcemap: "hidden",
            minify: !/development/.test(mode),
            lib: tokensApp ? {
                entry: "src/tokens/app.ts",
                name: "TouchWidgetUITokens",
                formats: ["iife"],
                fileName: () => "touch-widget-ui-tokens.js"
            } : configApp ? {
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
