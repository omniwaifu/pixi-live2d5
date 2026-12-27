import type { InternalModel, ModelSettings } from "@/cubism-common";
import type { ContainerChild, ContainerEvents, EventEmitter, Texture } from "pixi.js";
import type { JSONObject } from "./helpers";

/** Event payloads emitted by a Live2D model. */
export interface Live2DModelEvents<IM extends InternalModel = InternalModel> {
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
    modelLoaded: [IM];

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

/** Model and Pixi events, with the same custom event support as Pixi's Container. */
export type Live2DModelEventMap<IM extends InternalModel = InternalModel> = Live2DModelEvents<IM> &
    ContainerEvents<ContainerChild> &
    Record<string | symbol, any>;

/** Listener methods that preserve the concrete model type when chained. */
export interface Live2DModelEventMethods<Self, IM extends InternalModel = InternalModel> {
    on<T extends keyof Live2DModelEventMap<IM>>(
        event: T,
        fn: EventEmitter.EventListener<Live2DModelEventMap<IM>, T>,
        context?: unknown,
    ): Self;
    off<T extends keyof Live2DModelEventMap<IM>>(
        event: T,
        fn?: EventEmitter.EventListener<Live2DModelEventMap<IM>, T>,
        context?: unknown,
        once?: boolean,
    ): Self;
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
