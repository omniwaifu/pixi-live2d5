import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
});

it.each([
    ["FileLoader", () => import("../src/factory/FileLoader")],
    ["model middleware", () => import("../src/factory/model-middlewares")],
    ["ZipLoader", () => import("../src/factory/ZipLoader")],
] as const)("assembles a complete factory when importing %s first", async (_, loadFirst) => {
    await loadFirst();
    const { Live2DFactory, FileLoader, ZipLoader } = await import("../src/factory");
    const middleware = await import("../src/factory/model-middlewares");

    expect(Live2DFactory.live2DModelMiddlewares).toEqual([
        ZipLoader.factory,
        FileLoader.factory,
        middleware.urlToJSON,
        middleware.jsonToSettings,
        middleware.waitUntilReady,
        middleware.setupOptionals,
        middleware.setupEssentials,
        middleware.createInternalModel,
    ]);
});

it("shares runtime priority and settings resolution across file, ZIP and JSON sources", async () => {
    const { Live2DFactory, FileLoader, ZipLoader } = await import("../src/factory");
    await import("../src/cubism5/factory");
    const json = { url: "m.model3.json", FileReferences: { Moc: "m.moc3", Textures: ["m.png"] } };
    const cubism = Live2DFactory.findRuntime(json)!;
    const createModelSettings = vi.fn(cubism.createModelSettings);
    const custom = { ...cubism, version: 6, createModelSettings };
    Live2DFactory.registerRuntime(custom);
    expect(Live2DFactory.findRuntime(json)).toBe(custom);

    const file = new File([JSON.stringify(json)], json.url);
    Object.defineProperty(file, "webkitRelativePath", { value: json.url });
    vi.spyOn(FileLoader, "readText").mockResolvedValue(await file.text());
    vi.spyOn(ZipLoader, "getFilePaths").mockResolvedValue([json.url]);
    vi.spyOn(ZipLoader, "readText").mockResolvedValue(await file.text());

    const uploaded = await FileLoader.createSettings([file]);
    URL.revokeObjectURL(uploaded._objectURL!);
    await ZipLoader.createSettings({});
    const { Live2DModel } = await import("../src/Live2DModel");
    const model = new Live2DModel({ autoUpdate: false });
    try {
        await Live2DFactory.jsonToSettings(
            { source: json, options: {}, live2dModel: model },
            async () => {},
        );
        expect(createModelSettings).toHaveBeenCalledTimes(3);
    } finally {
        model.destroy();
    }
});
