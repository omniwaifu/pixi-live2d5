import { Assets, Texture } from "pixi.js";
import { afterEach, expect, it, vi } from "vitest";
import { createTexture } from "../src/factory/texture";

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it("isolates explicit credentials while host and other model loads run concurrently", async () => {
    const decoded = Promise.withResolvers<void>();
    const image = { crossOrigin: "", src: "", decode: () => decoded.promise };
    vi.stubGlobal(
        "Image",
        class {
            constructor() {
                return image;
            }
        },
    );
    const preferences = vi.spyOn(Assets, "setPreferences");
    const hostTexture = new Texture();
    const privateTexture = new Texture();
    vi.spyOn(Assets, "load").mockImplementation((async () => hostTexture) as typeof Assets.load);
    vi.spyOn(Texture, "from").mockReturnValue(privateTexture);
    const controller = new AbortController();
    const pending = createTexture("private.png", {
        crossOrigin: "use-credentials",
        signal: controller.signal,
    });
    expect(image.crossOrigin).toBe("use-credentials");
    expect(image.src).toBe("private.png");
    expect(await Assets.load("host.png")).toBe(hostTexture);
    expect(await createTexture("other.png")).toBe(hostTexture);
    decoded.resolve();
    expect(await pending).toBe(privateTexture);
    expect(preferences).not.toHaveBeenCalled();
    controller.abort();
    expect(privateTexture.destroyed).toBe(true);
    expect(hostTexture.destroyed).toBe(false);
    hostTexture.destroy();
});

it("unloads an uploaded texture that finished after cancellation", async () => {
    const deferred = Promise.withResolvers<Texture>();
    vi.spyOn(Assets, "load").mockImplementation((() => deferred.promise) as typeof Assets.load);
    const unload = vi.spyOn(Assets, "unload").mockResolvedValue();
    const controller = new AbortController();
    const key = "blob:late-upload";
    const texture = new Texture();
    const pending = createTexture(key, { uploaded: true, signal: controller.signal });
    controller.abort();
    vi.spyOn(Assets.cache, "has").mockReturnValue(true);
    vi.spyOn(Assets, "get").mockImplementation((() => texture) as typeof Assets.get);
    deferred.resolve(texture);
    await pending;
    expect(unload).toHaveBeenCalledExactlyOnceWith(key);
});
