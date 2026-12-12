import type { Live2DModel } from "@/Live2DModel";
import { ModelSettings } from "@/cubism-common";
import type { Live2DFactoryContext } from "@/factory/Live2DFactory";
import { Live2DFactory } from "@/factory/Live2DFactory";
import { Live2DLoader } from "@/factory/Live2DLoader";
import { createTexture } from "@/factory/texture";
import { logger } from "@/utils";
import type { Middleware } from "@/utils/middleware";

const TAG = "Live2DFactory";

/**
 * Throws if the model was destroyed before its loading finished, so resources that arrive late
 * are neither published to nor created for a released model.
 */
export function assertNotDestroyed(live2dModel: Live2DModel): void {
    if (live2dModel.destroyed) {
        throw new Error("Live2DModel was destroyed while loading.");
    }
}

/**
 * A middleware that converts the source from a URL to a settings JSON object.
 */
export const urlToJSON: Middleware<Live2DFactoryContext> = async (context, next) => {
    if (typeof context.source === "string") {
        const textData = await Live2DLoader.load({
            url: context.source,
            type: "text",
            target: context.live2dModel,
        });

        const data = JSON.parse(textData);
        data.url = context.source;

        context.source = data;

        context.live2dModel.emit("settingsJSONLoaded", data);
    }

    return next();
};

/**
 * A middleware that converts the source from a settings JSON object to a ModelSettings instance.
 */
export const jsonToSettings: Middleware<Live2DFactoryContext> = async (context, next) => {
    if (context.source instanceof ModelSettings) {
        context.settings = context.source;

        return next();
    } else if (typeof context.source === "object") {
        const runtime = Live2DFactory.findRuntime(context.source);

        if (runtime) {
            const settings = runtime.createModelSettings(context.source);

            context.settings = settings;
            context.live2dModel.emit("settingsLoaded", settings);

            return next();
        }
    }

    throw new TypeError("Unknown settings format.");
};

export const waitUntilReady: Middleware<Live2DFactoryContext> = (context, next) => {
    if (context.settings) {
        const runtime = Live2DFactory.findRuntime(context.settings);

        if (runtime) {
            return runtime.ready().then(next);
        }
    }

    return next();
};

/**
 * A middleware that populates the Live2DModel with optional resources.
 * Requires InternalModel in context when all the subsequent middlewares have finished.
 */
export const setupOptionals: Middleware<Live2DFactoryContext> = async (context, next) => {
    // wait until all has finished
    await next();

    const internalModel = context.internalModel;

    if (internalModel) {
        const live2dModel = context.live2dModel;

        assertNotDestroyed(live2dModel);

        const settings = context.settings!;
        const runtime = Live2DFactory.findRuntime(settings);

        if (runtime) {
            const tasks: Promise<void>[] = [];

            // Load pose and physics as JSON for all runtimes
            const loadType = "json";

            if (settings.pose) {
                tasks.push(
                    Live2DLoader.load({
                        settings,
                        url: settings.pose,
                        type: loadType,
                        target: internalModel,
                    })
                        .then((data: ArrayBuffer) => {
                            if (live2dModel.destroyed) return;

                            internalModel.pose = runtime.createPose(internalModel.coreModel, data);
                            live2dModel.emit("poseLoaded", internalModel.pose);
                        })
                        .catch((e: Error) => {
                            if (live2dModel.destroyed) return;

                            live2dModel.emit("poseLoadError", e);
                            logger.warn(TAG, "Failed to load pose.", e);
                        }),
                );
            }

            if (settings.physics) {
                tasks.push(
                    Live2DLoader.load({
                        settings,
                        url: settings.physics,
                        type: loadType,
                        target: internalModel,
                    })
                        .then((data: ArrayBuffer) => {
                            if (live2dModel.destroyed) return;

                            internalModel.physics = runtime.createPhysics(
                                internalModel.coreModel,
                                data,
                            );
                            live2dModel.emit("physicsLoaded", internalModel.physics);
                        })
                        .catch((e: Error) => {
                            if (live2dModel.destroyed) return;

                            live2dModel.emit("physicsLoadError", e);
                            logger.warn(TAG, "Failed to load physics.", e);
                        }),
                );
            }

            if (tasks.length) {
                await Promise.all(tasks);
            }
        }
    }
};

/**
 * A middleware that populates the Live2DModel with essential resources.
 * Requires ModelSettings in context immediately, and InternalModel in context
 * when all the subsequent middlewares have finished.
 */
export const setupEssentials: Middleware<Live2DFactoryContext> = async (context, next) => {
    if (context.settings) {
        const live2DModel = context.live2dModel;

        assertNotDestroyed(live2DModel);

        const controller = new AbortController();
        const { signal } = controller;
        live2DModel.once("destroy", () =>
            controller.abort(new Error("Live2DModel was destroyed while loading.")),
        );

        const loads = new Map<string, ReturnType<typeof createTexture>>();
        const loadingTextures = Promise.all(
            context.settings.textures.map(async (tex) => {
                const url = context.settings!.resolveURL(tex);
                if (!loads.has(url)) {
                    loads.set(
                        url,
                        createTexture(url, {
                            crossOrigin: context.options.crossOrigin,
                            uploaded: context.uploadedURLs?.has(url),
                            signal,
                        }),
                    );
                }
                return loads.get(url)!;
            }),
        );

        // we'll handle the error later (using await), this catch() is to suppress the unhandled rejection warning
        loadingTextures.catch(() => {});

        // wait for the internal model to be created
        await next();

        const internalModel = context.internalModel;

        if (!internalModel) {
            throw new TypeError("Missing internal model.");
        }

        if (live2DModel.destroyed) {
            // never transferred to the public model, so nothing else will release it
            internalModel.destroy();
            assertNotDestroyed(live2DModel);
        }

        live2DModel.internalModel = internalModel;
        live2DModel.emit("modelLoaded", internalModel);
        assertNotDestroyed(live2DModel);

        // Do not wait for a stalled shared request after this model has gone away.
        const textures = await Promise.race([
            loadingTextures,
            new Promise<never>((_, reject) => {
                signal.addEventListener("abort", () => reject(signal.reason), { once: true });
            }),
        ]);
        assertNotDestroyed(live2DModel);

        live2DModel.textures = textures;
        live2DModel.emit("textureLoaded", textures);
        assertNotDestroyed(live2DModel);
    } else {
        throw new TypeError("Missing settings.");
    }
};

/**
 * A middleware that creates the InternalModel. Requires ModelSettings in context.
 */
export const createInternalModel: Middleware<Live2DFactoryContext> = async (context, next) => {
    const settings = context.settings;

    if (settings instanceof ModelSettings) {
        const runtime = Live2DFactory.findRuntime(settings);

        if (!runtime) {
            throw new TypeError("Unknown model settings.");
        }

        assertNotDestroyed(context.live2dModel);

        const modelData = await Live2DLoader.load<ArrayBuffer>({
            settings,
            url: settings.moc,
            type: "arraybuffer",
            target: context.live2dModel,
        });

        assertNotDestroyed(context.live2dModel);

        if (!runtime.isValidMoc(modelData)) {
            throw new Error("Invalid moc data");
        }

        const coreModel = runtime.createCoreModel(modelData, context.options);

        context.internalModel = runtime.createInternalModel(coreModel, settings, context.options);

        return next();
    }

    throw new TypeError("Missing settings.");
};
