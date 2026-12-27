import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        alias: {
            "@": path.resolve(import.meta.dirname, "src"),
            "@cubism": path.resolve(import.meta.dirname, "cubism/src"),
        },
    },
    test: {
        environment: "node",
        include: ["**/*.node.test.ts"],
        setupFiles: ["./test/setup.ts"],
    },
});
