/// <reference types="vitest" />
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/**
 * Two self-contained files (IIFE, script and stylesheet), one per run ("npm run build" does both):
 *   dist/twu-content-projects.js          the Tools > Content Projects console                 (vite build)
 *   dist/twu-content-projects-editor.js   copy mode in dialogs, and the page editor's panel    (vite build --mode editor)
 */
const BUNDLES: Record<string, { entry: string; name: string; file: string }> = {
    main: { entry: "src/console.ts", name: "TwuContentProjects", file: "twu-content-projects.js" },
    editor: { entry: "src/editor.ts", name: "TwuContentProjectsEditor", file: "twu-content-projects-editor.js" }
};

export default defineConfig(({ mode }) => {
    const key = Object.keys(BUNDLES).find((k) => mode.indexOf(k) === 0) || "main";
    const bundle = BUNDLES[key];
    return {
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
