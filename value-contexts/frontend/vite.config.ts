/// <reference types="vitest" />
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/**
 * One self-contained file (script and stylesheet): dist/twu-value-contexts.js, exposes window.ValueContexts.
 */
const BUNDLES: Record<string, { entry: string; name: string; file: string }> = {
    main: { entry: "src/index.ts", name: "TwuValueContexts", file: "twu-value-contexts.js" }
};

export default defineConfig(({ mode }) => {
    const key = Object.keys(BUNDLES).find((k) => mode.indexOf(k) === 0) || "main";
    const bundle = BUNDLES[key];
    return {
        // code the products share; compiled into each bundle
        resolve: { alias: { "@shared": fileURLToPath(new URL("../../shared/frontend", import.meta.url)) } },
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
