import { config } from "@/config";
import type { MotionManagerOptions } from "@/cubism-common";
import { ExpressionManager } from "@/cubism-common/ExpressionManager";
import type { Cubism5ModelSettings } from "@/cubism5/Cubism5ModelSettings";
import type { CubismModel } from "@cubism/model/cubismmodel";
import { CubismExpressionMotion } from "@cubism/motion/cubismexpressionmotion";
import { CubismExpressionMotionManager } from "@cubism/motion/cubismexpressionmotionmanager";
import { toCubismJsonBuffer } from "./serialization";
import type { Cubism5ExpressionDefinition } from "./types";

export class Cubism5ExpressionManager extends ExpressionManager<any, Cubism5ExpressionDefinition> {
    readonly queueManager = new CubismExpressionMotionManager();

    readonly definitions: Cubism5ExpressionDefinition[];

    private lastUpdateTimeSeconds?: DOMHighResTimeStamp;

    constructor(settings: Cubism5ModelSettings, options?: MotionManagerOptions) {
        super(settings, options);

        this.definitions = settings.expressions ?? [];

        this.init();
    }

    isFinished(): boolean {
        return this.queueManager.isFinished();
    }

    getExpressionIndex(name: string): number {
        return this.definitions.findIndex((def) => def.Name === name);
    }

    getExpressionFile(definition: Cubism5ExpressionDefinition): string {
        return definition.File;
    }

    createExpression(data: object | string, definition: Cubism5ExpressionDefinition | undefined) {
        const { buffer, byteLength } = toCubismJsonBuffer(data);

        const expression = CubismExpressionMotion.create(buffer, byteLength);
        const json = typeof data === "string" ? JSON.parse(data) : data;
        const fade = config.expressionFadingDuration / 1000;
        if (json.FadeInTime === undefined) expression.setFadeInTime(fade);
        if (json.FadeOutTime === undefined) expression.setFadeOutTime(fade);
        return expression;
    }

    protected _setExpression(motion: any): number {
        return this.queueManager.startMotion(motion, false);
    }

    protected stopAllExpressions(): void {
        this.queueManager.stopAllMotions();
        this.lastUpdateTimeSeconds = undefined;
    }

    protected updateParameters(model: CubismModel, now: DOMHighResTimeStamp): boolean {
        const elapsedSeconds = Math.max(0, now - (this.lastUpdateTimeSeconds ?? now));

        this.lastUpdateTimeSeconds = now;

        return this.queueManager.updateMotion(model, elapsedSeconds);
    }

    override destroy(): void {
        if (this.destroyed) return;
        this.stopAllExpressions();
        this.queueManager.release();

        super.destroy();
    }
}
