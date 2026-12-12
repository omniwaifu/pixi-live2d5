import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { build } from "vite";
import { existsSync, copyFileSync, writeFileSync } from "fs";

const __dirname = dirname(fileURLToPath(import.meta.url));

const entries = [
    { entry: "src/index.ts", name: "index" },
    { entry: "src/extra.ts", name: "extra" },
];

const profiles = entries
    .filter(({ entry }) => existsSync(resolve(__dirname, "..", entry)))
    .flatMap(({ entry, name }) =>
        [false, true].map((minify) => ({
            build: {
                emptyOutDir: false,
                minify: minify && "terser",
                lib: {
                    formats: minify ? ["umd"] : ["es", "cjs", "umd"],
                    entry: resolve(__dirname, "..", entry),
                    fileName: (format) =>
                        format === "cjs"
                            ? `${name}.cjs`
                            : `${name}${format === "umd" ? (minify ? ".min" : "") : "." + format}.js`,
                },
            },
        })),
    );

async function main() {
    for (const profile of profiles) {
        console.log("\n" + `Building profile: ${profile.build.lib.fileName("umd")}`);

        await build(profile);
    }

    // Keep legacy filenames while sharing a single runtime per module format.
    const dist = resolve(__dirname, "../dist");
    writeFileSync(resolve(dist, "cubism5.es.js"), 'export * from "./index.es.js";\n');
    writeFileSync(resolve(dist, "cubism5.cjs"), 'module.exports = require("./index.cjs");\n');
    for (const suffix of [".js", ".min.js"]) {
        copyFileSync(resolve(dist, "index" + suffix), resolve(dist, "cubism5" + suffix));
    }
}

main();
