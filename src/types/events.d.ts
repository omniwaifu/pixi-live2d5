import type { InternalModel, ModelSettings } from "@/cubism-common";
import type { Texture } from "pixi.js";
import type { JSONObject } from "./helpers";

export interface Live2DModelEvents {
    /**
     * @event - One or more hit areas are hit.
     * @param - The names of *hit* hit areas.
     */
    hit: [string[]];
    destroy: [];
    poseLoadError: [Error];
    physicsLoadError: [Error];

    /**
     * @event - The settings JSON has been loaded.
     * @param - The settings JSON object.
     */
    settingsJSONLoaded: [JSONObject];

    /**
     * @event - The ModelSettings has been loaded.
     * @param - The ModelSettings instance.
     */
    settingsLoaded: [ModelSettings];

    /**
     * @event - The textures have all been loaded.
     * @param - The texture array.
     */
    textureLoaded: [Texture[]];

    /**
     * @event - The InternalModel has been loaded.
     * @param - The InternalModel instance.
     */
    modelLoaded: [InternalModel];

    /**
     * @event - The Pose has been loaded.
     * @param - The Pose instance, varies in different Cubism version.
     */
    poseLoaded: [unknown];

    /**
     * @event - The Physics has been loaded.
     * @param - The Physics instance, varies in different Cubism version.
     */
    physicsLoaded: [unknown];

    /**
     * @event - All the essential resources have been loaded.
     */
    ready: [];

    /**
     * @event - All the resources have been loaded.
     */
    load: [];
}

export interface MotionManagerEvents<Motion = any> {
    motionLoaded: [group: string, index: number, motion: Motion];
    motionLoadError: [group: string, index: number, error: unknown];
    motionStart: [group: string, index: number, audio: HTMLAudioElement | undefined];
    motionFinish: [];
    [event: `motion:${string}`]: [];
    destroy: [];
}

export interface ExpressionManagerEvents<Expression = any> {
    expressionLoaded: [index: number, expression: Expression];
    expressionLoadError: [index: number, error: unknown];
    destroy: [];
}

export interface InternalModelEvents {
    shaderLoadError: [Error];
    /**
     * @event - Before the model's parameters are updated by the motion.
     */
    beforeMotionUpdate: [];

    /**
     * @event - After the model's parameters are updated by the motion.
     */
    afterMotionUpdate: [];

    /**
     * @event - Before the model is updated with its parameters applied.
     */
    beforeModelUpdate: [];

    /**
     * @event - Before destroyed.
     */
    destroy: [];
}
