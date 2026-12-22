/// <reference types="vitest" />
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

/**
 * Two self-contained files (IIFE, stylesheets compiled and inlined as strings, injected at runtime),
 * one per run ("npm run build" does both):
 *   dist/touch-widget-ui.js         the library; exposes window.TouchWidgetUI         (vite build)
 *   dist/touch-widget-ui-config.js  the Tools settings console; uses window.TouchWidgetUI
 *                                   (vite build --mode config, or --mode config-development)
 */
const BUNDLES: Record<string, { entry: string; name: string; file: string }> = {
    main: { entry: "src/index.ts", name: "TouchWidgetUI", file: "touch-widget-ui.js" },
    config: { entry: "src/config/app.ts", name: "TouchWidgetUIConfig", file: "touch-widget-ui-config.js" }
};

export default defineConfig(({ mode }) => {
    const key = Object.keys(BUNDLES).find((k) => mode.indexOf(k) === 0) || "main";
    const bundle = BUNDLES[key];
    return {
        plugins: [tailwindcss()],
        // code the products share; compiled into each bundle
        resolve: { alias: { "@shared": fileURLToPath(new URL("../../shared/frontend", import.meta.url)) } },
        // the tests read the shared stylesheet through the dev server, which only serves this folder by default
        server: { fs: { allow: [".", "../../shared/frontend"] } },
        build: {
            outDir: "dist",
            emptyOutDir: key === "main",
            target: "es2019",
            sourcemap: "hidden",
            minify: !/development/.test(mode),
            lib: { entry: bundle.entry, name: bundle.name, formats: ["iife"], fileName: () => bundle.file }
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
