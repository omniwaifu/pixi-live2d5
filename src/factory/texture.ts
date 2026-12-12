import { Assets, Texture } from "pixi.js";
import { logger } from "@/utils";

interface TextureOptions {
    crossOrigin?: string;
    uploaded?: boolean;
    signal?: AbortSignal;
}

export async function createTexture(url: string, options: TextureOptions = {}): Promise<Texture> {
    const { crossOrigin, signal, uploaded } = options;
    if (crossOrigin !== undefined) {
        // Pixi's parser preference is process-wide, and its bitmap path ignores
        // crossOrigin. Keep explicit credentials local to this image and model.
        const image = new Image();
        image.crossOrigin = crossOrigin;
        const cancel = () => image.removeAttribute("src");
        signal?.addEventListener("abort", cancel, { once: true });
        try {
            image.src = url;
            await image.decode();
            signal?.throwIfAborted();
            const texture = Texture.from(image, true);
            signal?.addEventListener("abort", () => texture.destroy(true), { once: true });
            return texture;
        } finally {
            signal?.removeEventListener("abort", cancel);
        }
    }

    // Only FileLoader's unique object URLs belong to this model. Network URLs
    // and caller-supplied blob URLs can have other consumers outside this library.
    const texture = await Assets.load<Texture>({ src: url, parser: "texture" });
    if (uploaded && signal) {
        const unload = () => {
            if (Assets.cache.has(url) && Assets.get(url) === texture) {
                Assets.unload(url).catch((error) =>
                    logger.warn("FileLoader", "Failed to unload texture", error),
                );
            }
        };
        if (signal.aborted) unload();
        else signal.addEventListener("abort", unload, { once: true });
    }
    return texture;
}
