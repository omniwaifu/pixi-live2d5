import type { InternalModel, ModelSettings } from "@/cubism-common";
import type { JSONObject } from "../types/helpers";
import type { Live2DFactoryOptions } from "./Live2DFactory";

/**
 * Represents a Cubism version.
 */
export interface Live2DRuntime {
    /**
     * The version number. Higher version takes priority when matching the runtime.
     */
    version: number;

    /**
     * Checks if the source belongs to this runtime.
     * @param source - Either a settings JSON object or a ModelSettings instance.
     * @return True if the source belongs to this runtime.
     */
    test(source: any): boolean;

    ready(): Promise<void>;

    /**
     * Indicates how expression files should be loaded.
     * @default "json"
     */
    expressionDataType?: "json" | "text";

    /**
     * Checks if the data is a valid moc to create the core model.
     * @param modelData - The moc content.
     * @return True if the data is valid.
     */
    isValidMoc(modelData: ArrayBuffer): boolean;

    /**
     * Creates a ModelSettings.
     * @param json - The settings JSON object.
     * @return Created ModelSettings.
     */
    createModelSettings(json: JSONObject): ModelSettings;

    /**
     * Creates a core model.
     * @param data - Content of the moc file.
     * @return Created core model.
     */
    createCoreModel(data: ArrayBuffer, options?: Live2DFactoryOptions): any;

    /**
     * Creates an InternalModel.
     * @param coreModel - Core model that *must* belong to this runtime.
     * @param settings - ModelSettings of this model.
     * @param options - Options that will be passed to the InternalModel's constructor.
     * @return Created InternalModel.
     */
    createInternalModel(
        coreModel: any,
        settings: ModelSettings,
        options?: Live2DFactoryOptions,
    ): InternalModel;

    /**
     * Creates a pose.
     * @param coreModel - Core model that *must* belong to this runtime.
     * @param data - Content of the pose file.
     * @return Created pose.
     */
    createPose(coreModel: any, data: any): any;

    /**
     * Creates a physics.
     * @param coreModel - Core model that *must* belong to this runtime.
     * @param data - Content of the physics file.
     * @return Created physics.
     */
    createPhysics(coreModel: any, data: any): any;
}

// Loaders and runtime adapters can use the registry without evaluating the model pipeline.
export const runtimeRegistry = {
    runtimes: [] as Live2DRuntime[],

    register(runtime: Live2DRuntime): void {
        this.runtimes.push(runtime);
        this.runtimes.sort((a, b) => b.version - a.version);
    },

    find(source: unknown): Live2DRuntime | undefined {
        return this.runtimes.find((runtime) => runtime.test(source));
    },
};
