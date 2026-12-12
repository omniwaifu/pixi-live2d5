import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installAssets } from "../scripts/install-assets.js";

let dir: string;
let files: { outputFile: string; data: string }[];

beforeEach(() => {
    dir = fs.mkdtempSync(join(tmpdir(), "pixi-assets-"));
    files = ["a", "b", "c"].map((name) => ({ outputFile: join(dir, name), data: "new" }));
    for (const file of files) fs.writeFileSync(file.outputFile, "old");
    vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
});

it("keeps all committed outputs if removing the second backup fails", () => {
    const remove = fs.rmSync;
    vi.spyOn(fs, "rmSync").mockImplementation((path, options) => {
        if (String(path).startsWith(join(dir, "b.bak-"))) throw new Error("busy");
        remove(path, options);
    });
    installAssets(files);
    expect(files.map((file) => fs.readFileSync(file.outputFile, "utf8"))).toEqual([
        "new",
        "new",
        "new",
    ]);
    expect(fs.readdirSync(dir).filter((name) => name.includes(".bak-"))).toHaveLength(1);
});

it("preserves an unrestorable backup and rolls back the other files", () => {
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
        if (String(from).startsWith(join(dir, "c.tmp-"))) throw new Error("commit failed");
        if (String(from).startsWith(join(dir, "b.bak-"))) throw new Error("restore failed");
        rename(from, to);
    });
    expect(() => installAssets(files)).toThrow("commit failed");
    expect(files.map((file) => fs.readFileSync(file.outputFile, "utf8"))).toEqual([
        "old",
        "new",
        "old",
    ]);
    const backup = fs.readdirSync(dir).find((name) => name.startsWith("b.bak-"));
    expect(fs.readFileSync(join(dir, backup!), "utf8")).toBe("old");
});
