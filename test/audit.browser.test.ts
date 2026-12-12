import "./load-cores";
import * as PIXI from "pixi.js";
import { afterEach, it, vi, expect } from "vitest";
import { CubismShaderManager_WebGL } from "@cubism/rendering/cubismshader_webgl";
import { CubismMoc } from "@cubism/model/cubismmoc";
import {
    Live2DModel,
    MotionPriority,
    MotionPreloadStrategy,
    config,
    Live2DLoader,
    FileLoader,
    Cubism5ModelSettings,
    resolveUrl,
} from "../src";
import { Cubism5InternalModel } from "../src";
const url = "/test/assets/Mao/Mao.model3.json";
const options = {
    autoUpdate: false,
    autoFocus: false,
    autoHitTest: false,
    motionPreload: MotionPreloadStrategy.NONE,
};
const models: Live2DModel[] = [];
let app: PIXI.Application | undefined;
const defaults = { ...config };

async function load() {
    const m = (await Live2DModel.from(url, options)) as Live2DModel<Cubism5InternalModel>;
    models.push(m);
    return m;
}
async function scene() {
    const m = await load();
    app = new PIXI.Application();
    await app.init({
        width: 960,
        height: 720,
        autoStart: false,
        preference: "webgl",
        preferWebGLVersion: 2,
        backgroundAlpha: 0,
    });
    m.scale.set(0.06);
    m.position.set(540, 140);
    app.stage.addChild(m);
    m.update(16);
    app.render();
    await m.internalModel.shaderReady;
    return m;
}
function pixels() {
    app!.render();
    const gl = (app!.renderer as PIXI.WebGLRenderer).gl;
    const buf = new Uint8Array(960 * 720 * 4);
    gl.readPixels(0, 0, 960, 720, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let visible = 0,
        alpha = 0;
    for (let i = 3; i < buf.length; i += 4)
        if (buf[i]) {
            visible++;
            alpha += buf[i]!;
        }
    return { visible, alpha };
}
afterEach(() => {
    vi.restoreAllMocks();
    for (const m of models.splice(0)) if (!m.destroyed) m.destroy();
    app?.destroy(true);
    app = undefined;
    Object.assign(config, defaults);
});
it("keeps a translated model visible under an identity filter", async () => {
    const m = await scene();
    const before = pixels().visible;
    expect(before).toBeGreaterThan(1000);
    m.filters = [new PIXI.ColorMatrixFilter()];
    expect(pixels().visible).toBeGreaterThan(before * 0.95);
});
it("applies fractional Pixi alpha", async () => {
    const m = await scene();
    const before = pixels().alpha;
    expect(before).toBeGreaterThan(0);
    m.alpha = 0.5;
    const half = pixels().alpha;
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(before);
    const parent = new PIXI.Container();
    app!.stage.addChild(parent);
    parent.addChild(m);
    parent.alpha = 0.5;
    m.alpha = 1;
    expect(pixels().alpha).toBe(half);
    m.alpha = 0.5;
    expect(pixels().alpha).toBeLessThan(half);
});
it("keeps the surviving model renderable when a sibling releases textures", async () => {
    await scene();
    const other = await load();
    const shared = await PIXI.Assets.load(
        other.internalModel.settings.resolveURL(other.internalModel.settings.textures[0]!),
    );
    expect(shared).toBe(other.textures[0]);
    other.destroy({ texture: true, textureSource: true });
    expect(pixels().visible).toBeGreaterThan(1000);
    models[0]!.destroy(true);
    expect(shared.destroyed).toBe(false);
});
it("deletes the Core model before releasing its moc", async () => {
    const m = await load();
    const moc = (m.internalModel as any).__moc as CubismMoc;
    const counts: number[] = [];
    const release = moc.release.bind(moc);
    vi.spyOn(moc, "release").mockImplementation(() => {
        counts.push(moc._modelCount);
        release();
    });
    m.destroy();
    expect(counts).toEqual([0]);
});
it("tolerates repeated teardown", async () => {
    const m = await load();
    const destroy = vi.spyOn(m.internalModel, "destroy");
    m.once("destroy", () => m.destroy());
    m.destroy();
    expect(() => m.destroy()).not.toThrow();
    expect(destroy).toHaveBeenCalledOnce();
});
it("rejects malformed groups before allocating Core resources", async () => {
    const s = await (await fetch(url)).json();
    s.url = url;
    s.Groups = [{ Name: "EyeBlink" }];
    const create = vi.spyOn(CubismMoc.prototype, "createModel");
    await expect(Live2DModel.from(s, options)).rejects.toThrow(/Groups/);
    expect(create).not.toHaveBeenCalled();
});
it("deletes the Core model and releases the moc when wrapper setup throws", async () => {
    vi.spyOn(Cubism5InternalModel.prototype, "getDrawableIDs").mockImplementationOnce(() => {
        throw new Error("failed to inspect drawables");
    });
    const remove = vi.spyOn(CubismMoc.prototype, "deleteModel");
    const release = vi.spyOn(CubismMoc.prototype, "release");
    await expect(Live2DModel.from(url, options)).rejects.toThrow("failed to inspect drawables");
    expect(remove).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledBefore(release);
});
it("does not restart an idle request after stopAllMotions", async () => {
    const mm = (await load()).internalModel.motionManager;
    const pending = mm.startMotion("Idle", 0, MotionPriority.IDLE);
    mm.stopAllMotions();
    await expect(pending).resolves.toBe(false);
});
it("does not start a cached idle request on a destroyed queue", async () => {
    const m = await load();
    const mm = m.internalModel.motionManager;
    await mm.loadMotion("Idle", 0);
    const pending = mm.startMotion("Idle", 0, MotionPriority.IDLE);
    m.destroy();
    await expect(pending).resolves.toBe(false);
});
it("honors the newest reservation even when it reuses an older index", async () => {
    const mm = (await load()).internalModel.motionManager;
    const a = mm.startMotion("TapBody", 0, MotionPriority.NORMAL);
    const b = mm.startMotion("TapBody", 1, MotionPriority.FORCE);
    const c = mm.startMotion("TapBody", 0, MotionPriority.FORCE);
    expect(await Promise.all([a, b, c])).toEqual([false, false, true]);
    expect(mm.state.currentPriority).toBe(MotionPriority.FORCE);
});
it("respects stopAllMotions in a motionStart listener", async () => {
    const mm = (await load()).internalModel.motionManager;
    mm.once("motionStart", () => mm.stopAllMotions());
    await mm.startMotion("TapBody", 0);
    expect(mm.isFinished()).toBe(true);
});
it("never plays the soundtrack of a failed motion", async () => {
    const mm = (await load()).internalModel.motionManager;
    mm.definitions.TapBody![0]!.Sound = "sound.wav";
    vi.spyOn(Live2DLoader, "load").mockRejectedValueOnce(new Error("motion missing"));
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
    expect(await mm.startMotion("TapBody", 0)).toBe(false);
    expect(play).not.toHaveBeenCalled();
});
it("cancels even a cached expression on destruction", async () => {
    const m = await load();
    await m.expression(0);
    await m.expression(1);
    const pending = m.expression(0);
    m.destroy();
    await expect(pending).resolves.toBe(false);
});
it("applies configured expression fades when the file omits them", async () => {
    config.expressionFadingDuration = 123;
    const em = (await load()).internalModel.motionManager.expressionManager!;
    const exp = em.createExpression({ Parameters: [] }, undefined);
    expect(exp.getFadeInTime()).toBeCloseTo(0.123);
    expect(exp.getFadeOutTime()).toBeCloseTo(0.123);
    const explicit = em.createExpression('{"FadeInTime":0,"Parameters":[]}', undefined);
    expect(explicit.getFadeInTime()).toBe(0);
    expect(explicit.getFadeOutTime()).toBeCloseTo(0.123);
});
it("retries a transient shader failure on a new model in the same context", async () => {
    const m = await load();
    app = new PIXI.Application();
    await app.init({
        width: 600,
        height: 600,
        autoStart: false,
        preference: "webgl",
        preferWebGLVersion: 2,
    });
    app.stage.addChild(m);
    const spy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
    app.render();
    await expect(m.internalModel.shaderReady).rejects.toThrow(/503/);
    spy.mockRestore();
    app.stage.removeChild(m);
    const n = await load();
    app.stage.addChild(n);
    app.render();
    await expect(n.internalModel.shaderReady).resolves.toBeUndefined();
    config.cubism5ShaderPath = "";
    await expect(m.internalModel.retryShaderLoad()).rejects.toThrow(/non-empty/);
    expect(m.internalModel.shaderState).toBe("error");
    config.cubism5ShaderPath = defaults.cubism5ShaderPath;
    await m.internalModel.retryShaderLoad();
    expect(m.internalModel.shaderState).toBe("ready");
    app.stage.addChild(m);
    expect(() => app!.render()).not.toThrow();
});
async function uploadFiles() {
    const s = await (await fetch(url)).json();
    const { Moc, Textures } = s.FileReferences;
    const files = [
        new File(
            [JSON.stringify({ Version: 3, FileReferences: { Moc, Textures } })],
            "Mao.model3.json",
        ),
    ];
    for (const f of [Moc, ...Textures])
        files.push(
            new File([await (await fetch(new URL(f, new URL(url, location.href)))).blob()], f),
        );
    for (const f of files)
        Object.defineProperty(f, "webkitRelativePath", { value: "Mao/" + f.name });
    return files;
}
it("accepts the directory picker FileList used by the docs", async () => {
    const dt = new DataTransfer();
    for (const f of await uploadFiles()) dt.items.add(f);
    models.push(await Live2DModel.from(dt.files, options));
});
it("accepts explicitly selected settings as shown in the docs", async () => {
    const files = await uploadFiles();
    const s = JSON.parse(await files[0]!.text());
    s.url = files[0]!.webkitRelativePath;
    const settings = new Cubism5ModelSettings(s);
    Object.assign(files, { settings });
    const [first, second] = await Promise.all([
        Live2DModel.from(files, options),
        Live2DModel.from(files, options),
    ]);
    models.push(first, second);
    const path = settings.textures[0]!;
    const secondKey = second.internalModel.settings.resolveURL(path);
    expect(first.internalModel.settings.resolveURL(path)).not.toBe(secondKey);
    first.destroy();
    expect(second.internalModel.settings.resolveURL(path)).toBe(secondKey);
    expect(PIXI.Assets.get(secondKey)).toBe(second.textures[0]);
    expect(settings.resolveURL(path)).toBe("Mao/" + path);
});
it("releases unique upload textures from Pixi Assets", async () => {
    const m = await Live2DModel.from(await uploadFiles(), options);
    const settings = m.internalModel.settings;
    const key = settings.resolveURL(settings.textures[0]!);
    expect(PIXI.Assets.cache.has(key)).toBe(true);
    m.destroy();
    expect(PIXI.Assets.cache.has(key)).toBe(false);
});
it("releases every object URL when a file is referenced twice", async () => {
    const files = await uploadFiles();
    const s = await FileLoader.createSettings(files);
    s.textures.push(s.textures[0]!);
    const create = vi.spyOn(URL, "createObjectURL");
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const m = await Live2DModel.from(Object.assign(files, { settings: s }), options);
    m.destroy();
    for (const r of create.mock.results) expect(revoke).toHaveBeenCalledWith(r.value);
});
it("resolves a parent-relative model under a nested document", () => {
    const doc = "https://example.test/app/index.html";
    const base = "../models/mao.model3.json";
    expect(new URL(resolveUrl(base, "mao.moc3"), doc).href).toBe(
        new URL("mao.moc3", new URL(base, doc)).href,
    );
});
it("uses compatible settings across the public entrypoint sources", async () => {
    const a = await import("../src/index");
    const b = await import("../src/csm5");
    const json = await (await fetch(url)).json();
    json.url = url;
    const settings = new a.Cubism5ModelSettings(json);
    models.push(await b.Live2DModel.from(settings, options));
});

it("retires preview shader contexts without disturbing the main canvas", async () => {
    await scene();
    const manager = CubismShaderManager_WebGL.getInstance();
    const mainGL = (app!.renderer as PIXI.WebGLRenderer).gl;
    const original = manager.getShader(mainGL);
    expect(original).toBeDefined();
    for (let i = 0; i < 2; i++) {
        const preview = new PIXI.Application();
        await preview.init({
            width: 64,
            height: 64,
            autoStart: false,
            preference: "webgl",
            preferWebGLVersion: 2,
        });
        const gl = (preview.renderer as PIXI.WebGLRenderer).gl;
        const model = await load();
        try {
            preview.stage.addChild(model);
            preview.render();
            await model.internalModel.shaderReady;
            const program = manager.getShader(gl)._shaderSets[0]!.shaderProgram;
            expect(gl.isProgram(program)).toBe(true);
            model.destroy();
            expect(manager.getShader(gl)).toBeUndefined();
            expect(gl.isProgram(program)).toBe(false);
            expect(manager.getShader(mainGL)).toBe(original);
            expect(pixels().visible).toBeGreaterThan(1000);
        } finally {
            preview.destroy(true, { children: true });
        }
    }
});

it("loads a credentialed image separately from concurrent host Assets loads", async () => {
    const settings = await (await fetch(url)).json();
    const textureURL = new URL(settings.FileReferences.Textures[0], new URL(url, location.href))
        .href;
    const [model, host] = await Promise.all([
        Live2DModel.from(url, { ...options, crossOrigin: "use-credentials" }),
        PIXI.Assets.load<PIXI.Texture>(textureURL),
    ]);
    const privateTexture = model.textures[0]!;
    expect(privateTexture).not.toBe(host);
    expect(privateTexture.source.resource.crossOrigin).toBe("use-credentials");
    model.destroy();
    expect(privateTexture.destroyed).toBe(true);
    expect(host.destroyed).toBe(false);
});

it("preloads only the idle group when motionPreload is omitted", async () => {
    const loadSpy = vi.spyOn(Live2DLoader, "load");
    const model = await Live2DModel.from(url, { autoUpdate: false });
    models.push(model);
    const paths = loadSpy.mock.calls
        .map(([request]) => request.url)
        .filter((path) => path.endsWith(".motion3.json"));
    expect(paths).toEqual(["motions/mtn_01.motion3.json", "motions/sample_01.motion3.json"]);
});

it("stops the render when a motionFinish listener destroys its model", async () => {
    const model = await scene();
    const manager = model.internalModel.motionManager;
    expect(await model.motion("TapBody", 0, MotionPriority.FORCE)).toBe(true);
    vi.spyOn(manager, "isFinished").mockReturnValue(true);
    manager.once("motionFinish", () => model.destroy());
    model.update(16);
    expect(() => app!.render()).not.toThrow();
    expect(model.destroyed).toBe(true);
});
