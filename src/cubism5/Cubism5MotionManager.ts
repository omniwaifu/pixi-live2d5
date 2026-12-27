import { config } from "@/config";
import type { MotionManagerOptions } from "@/cubism-common/MotionManager";
import { MotionManager } from "@/cubism-common/MotionManager";
import { Cubism5ExpressionManager } from "@/cubism5/Cubism5ExpressionManager";
import type { Cubism5ModelSettings } from "@/cubism5/Cubism5ModelSettings";
import type { CubismIdHandle } from "@cubism/id/cubismid";
import { CubismFramework } from "@cubism/live2dcubismframework";
import type { CubismModel } from "@cubism/model/cubismmodel";
import { CubismMotion } from "@cubism/motion/cubismmotion";
import { CubismMotionJson } from "@cubism/motion/cubismmotionjson";
import { CubismMotionQueueManager } from "@cubism/motion/cubismmotionqueuemanager";
import { toCubismJsonBuffer } from "./serialization";
import type { Cubism5MotionDefinition } from "./types";
import type { Mutable } from "../types/helpers";

export class Cubism5MotionManager extends MotionManager<any, Cubism5MotionDefinition> {
    readonly definitions: Partial<Record<string, Cubism5MotionDefinition[]>>;

    readonly groups = { idle: "Idle" } as const;

    readonly motionDataType = "text";

    readonly queueManager = new CubismMotionQueueManager();

    declare readonly settings: Cubism5ModelSettings;

    expressionManager?: Cubism5ExpressionManager;

    eyeBlinkIds: CubismIdHandle[];
    lipSyncIds: CubismIdHandle[];

    constructor(settings: Cubism5ModelSettings, options?: MotionManagerOptions) {
        super(settings, options);

        const idManager = CubismFramework.getIdManager();

        this.definitions = settings.motions ?? {};
        this.eyeBlinkIds = settings.getEyeBlinkParameters().map((id) => idManager.getId(id));
        this.lipSyncIds = settings.getLipSyncParameters().map((id) => idManager.getId(id));

        this.init(options);
    }

    protected init(options?: MotionManagerOptions) {
        super.init(options);

        if (this.settings.expressions) {
            this.expressionManager = new Cubism5ExpressionManager(this.settings, options);
        }

        this.queueManager.setEventCallback((_caller, eventValue) => {
            this.emit(`motion:${eventValue}`);
        });
    }

    isFinished(): boolean {
        return this.queueManager.isFinished();
    }

    protected _startMotion(motion: any, onFinish?: (motion: any) => void): number {
        motion.setFinishedMotionHandler(onFinish as ((motion: unknown) => void) | undefined);

        this.queueManager.stopAllMotions();

        return this.queueManager.startMotion(motion, false, performance.now());
    }

    protected _stopAllMotions(): void {
        this.queueManager.stopAllMotions();
    }

    createMotion(data: object | string, group: string, definition: Cubism5MotionDefinition): any {
        const { buffer: arrayBuffer, byteLength } = toCubismJsonBuffer(data);
        const motion = CubismMotion.create(arrayBuffer, byteLength);
        const json = new CubismMotionJson(arrayBuffer, byteLength);

        const defaultFadingDuration =
            (group === this.groups.idle
                ? config.idleMotionFadingDuration
                : config.motionFadingDuration) / 1000;

        // fading duration priorities: model.json > motion.json > config (default);
        // negative model.json values defer to the next source
        if (definition.FadeInTime !== undefined && definition.FadeInTime >= 0) {
            motion.setFadeInTime(definition.FadeInTime);
        } else if (!json.isExistMotionFadeInTime()) {
            motion.setFadeInTime(defaultFadingDuration);
        }

        if (definition.FadeOutTime !== undefined && definition.FadeOutTime >= 0) {
            motion.setFadeOutTime(definition.FadeOutTime);
        } else if (!json.isExistMotionFadeOutTime()) {
            motion.setFadeOutTime(defaultFadingDuration);
        }

        motion.setEffectIds(this.eyeBlinkIds, this.lipSyncIds);

        return motion;
    }

    getMotionFile(definition: Cubism5MotionDefinition): string {
        return definition.File;
    }

    protected getMotionName(definition: Cubism5MotionDefinition): string {
        return definition.File;
    }

    protected getSoundFile(definition: Cubism5MotionDefinition): string | undefined {
        return definition.Sound;
    }

    protected updateParameters(model: CubismModel, now: DOMHighResTimeStamp): boolean {
        return this.queueManager.doUpdateMotion(model, now);
    }

    destroy() {
        if (this.destroyed) return;
        super.destroy();

        this.queueManager.release();
        (this as Partial<Mutable<this>>).queueManager = undefined;
    }
}
