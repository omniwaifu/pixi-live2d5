import type { Live2DModel, Live2DModelOptions } from "@/Live2DModel";
import type { InternalModel, ModelSettings } from "@/cubism-common";
import {
    assertNotDestroyed,
    createInternalModel,
    jsonToSettings,
    setupEssentials,
    setupOptionals,
    urlToJSON,
    waitUntilReady,
} from "@/factory/model-middlewares";
import { logger } from "@/utils";
import type { Middleware } from "@/utils/middleware";
import { runMiddlewares } from "@/utils/middleware";
import { animationTasks, loadExpression, loadMotion, releaseTasks } from "./animation-loader";
import { runtimeRegistry, type Live2DRuntime } from "./runtime";
import { FileLoader } from "./FileLoader";
import { ZipLoader } from "./ZipLoader";

export type { AnimationLoadTasks } from "./animation-loader";
export type { Live2DRuntime } from "./runtime";

export interface Live2DFactoryOptions extends Live2DModelOptions {
    /**
     * Whether to check the consistency of the moc file. It's an internal
     * function of Cubism core and available in the Cubism 5 runtime used by this fork.
     * @default false
     */
    checkMocConsistency?: boolean;

    /**
     * String to use for crossOrigin properties on `<img>` elements when loading textures.
     * @default undefined
     */
    crossOrigin?: string;

    /**
     * Callback invoked when the model has been loaded.
     * @default undefined
     */
    onLoad?(): void;

    /**
     * Callback invoked when error occurs while loading the model.
     * @default undefined
     */
    onError?(e: Error): void;
}

/**
 * The context transferred through the model creation middlewares.
 */
export interface Live2DFactoryContext {
    source: any;
    options: Live2DFactoryOptions;
    live2dModel: Live2DModel;
    internalModel?: InternalModel;
    settings?: ModelSettings;
    uploadedURLs?: Set<string>;
}

/**
 * Handles all the network load tasks.
 *
 * - Model creation: requested by {@link Live2DModel.from}.
 * - Motion loading: implements the load method of MotionManager.
 * - Expression loading: implements the load method of ExpressionManager.
 */
export class Live2DFactory {
    /**
     * All registered runtimes, sorted by versions in descending order.
     */
    static get runtimes(): Live2DRuntime[] {
        return runtimeRegistry.runtimes;
    }

    static set runtimes(runtimes: Live2DRuntime[]) {
        runtimeRegistry.runtimes = runtimes;
    }

    static urlToJSON = urlToJSON;
    static jsonToSettings = jsonToSettings;
    static waitUntilReady = waitUntilReady;
    static setupOptionals = setupOptionals;
    static setupEssentials = setupEssentials;
    static createInternalModel = createInternalModel;

    /**
     * Middlewares to run through when setting up a Live2DModel.
     * @internal
     * @ignore
     */
    static live2DModelMiddlewares: Middleware<Live2DFactoryContext>[] = [
        ZipLoader.factory,
        FileLoader.factory,
        urlToJSON,
        jsonToSettings,
        waitUntilReady,
        setupOptionals,
        setupEssentials,
        createInternalModel,
    ];

    /** Registers a runtime, giving higher versions priority. */
    static registerRuntime(runtime: Live2DRuntime): void {
        runtimeRegistry.register(runtime);
    }

    /** Finds the runtime for a settings JSON object or ModelSettings instance. */
    static findRuntime(source: unknown): Live2DRuntime | undefined {
        return runtimeRegistry.find(source);
    }

    /**
     * Sets up a Live2DModel, populating it with all defined resources.
     * @param live2dModel - The Live2DModel instance.
     * @param source - Can be one of: settings file URL, settings JSON object, ModelSettings instance.
     * @param options - Options for the process.
     * @return Promise that resolves when all resources have been loaded, rejects when error occurs.
     */
    static async setupLive2DModel<IM extends InternalModel>(
        live2dModel: Live2DModel<IM>,
        source: string | object | IM["settings"],
        options?: Live2DFactoryOptions,
    ): Promise<void> {
        const textureLoaded = new Promise((resolve) => live2dModel.once("textureLoaded", resolve));
        const modelLoaded = new Promise((resolve) => live2dModel.once("modelLoaded", resolve));

        // because the "ready" event is supposed to be emitted after
        // both the internal model and textures have been loaded,
        // we should here wrap the emit() in a then() so it'll
        // be executed after all the handlers of "modelLoaded" and "textureLoaded"
        const readyEventEmitted = Promise.all([textureLoaded, modelLoaded]).then(() => {
            if (!live2dModel.destroyed) live2dModel.emit("ready");
        });

        try {
            await runMiddlewares(Live2DFactory.live2DModelMiddlewares, {
                live2dModel: live2dModel as Live2DModel<InternalModel>,
                source:
                    typeof FileList !== "undefined" && source instanceof FileList
                        ? Array.from(source)
                        : source,
                options: options || {},
            });

            // destruction removes the listeners above, so readiness would never settle
            assertNotDestroyed(live2dModel);

            // the "load" event should never be emitted before "ready"
            await readyEventEmitted;

            // a "ready" listener may have destroyed the model
            assertNotDestroyed(live2dModel);

            live2dModel.emit("load");
        } catch (error) {
            if (!live2dModel.destroyed) {
                try {
                    live2dModel.destroy();
                } catch (cleanupError) {
                    logger.warn(
                        live2dModel.tag,
                        "Failed to clean up after model creation failed.",
                        cleanupError,
                    );
                }
            }

            throw error;
        }
    }

    /** Loads a motion, sharing pending work with the manager for the same group and index. */
    static loadMotion = loadMotion;
    /** Loads an expression, sharing pending work with the manager for the same index. */
    static loadExpression = loadExpression;
    static releaseTasks = releaseTasks;

    /** Pending motion requests by manager, group and index. */
    static get motionTasksMap() {
        return animationTasks.motions;
    }

    static set motionTasksMap(map: typeof animationTasks.motions) {
        animationTasks.motions = map;
    }

    /** Pending expression requests by manager and index. */
    static get expressionTasksMap() {
        return animationTasks.expressions;
    }

    static set expressionTasksMap(map: typeof animationTasks.expressions) {
        animationTasks.expressions = map;
    }
}
