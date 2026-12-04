/// <reference types="vitest" />
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

/**
 * One self-contained file: dist/touch-widget-ui.js (IIFE, exposes window.TouchWidgetUI).
 * The stylesheet is compiled by Tailwind and imported as a string (?inline), then injected
 * at runtime, so there is no separate CSS file to deploy.
 */
export default defineConfig(({ mode }) => ({
    plugins: [tailwindcss()],
    build: {
        outDir: "dist",
        emptyOutDir: true,
        target: "es2019",
        sourcemap: "hidden",
        minify: mode !== "development",
        lib: {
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
}));
