import type { ExpressionManager } from "@/cubism-common/ExpressionManager";
import type { MotionManager } from "@/cubism-common/MotionManager";
import { logger } from "@/utils";
import { Live2DLoader } from "./Live2DLoader";
import { runtimeRegistry } from "./runtime";

/** In-flight requests indexed by their position in a model's settings. */
export type AnimationLoadTasks<T = any> = (Promise<T> | undefined)[];

// Keep only in-flight requests here. Managers own the completed motions and expressions.
export const animationTasks = {
    motions: new WeakMap<MotionManager, Record<string, AnimationLoadTasks>>(),
    expressions: new WeakMap<ExpressionManager, AnimationLoadTasks>(),
};

export function releaseTasks(this: MotionManager | ExpressionManager): void {
    if ("motionGroups" in this) {
        animationTasks.motions.delete(this);
    } else {
        animationTasks.expressions.delete(this);
    }
}

function loadOnce<T>(
    tasks: AnimationLoadTasks<T>,
    index: number,
    load: () => Promise<T>,
): Promise<T> {
    return (tasks[index] ??= load().finally(() => {
        delete tasks[index];
    }));
}

/** Loads a motion once per manager, group and index. */
export function loadMotion<Motion, MotionSpec>(
    manager: MotionManager<Motion, MotionSpec>,
    group: string,
    index: number,
): Promise<Motion | undefined> {
    if (manager.destroyed) return Promise.resolve(undefined);
    const definition = manager.definitions[group]?.[index];
    if (!definition) return Promise.resolve(undefined);

    let groups = animationTasks.motions.get(manager);
    if (!groups) {
        groups = Object.create(null) as Record<string, AnimationLoadTasks>;
        animationTasks.motions.set(manager, groups);
        manager.once("destroy", releaseTasks);
    }

    return loadOnce((groups[group] ??= []), index, async () => {
        try {
            const data = await Live2DLoader.load({
                url: manager.getMotionFile(definition),
                settings: manager.settings,
                type: manager.motionDataType,
                target: manager,
            });
            if (manager.destroyed) return;
            const motion = manager.createMotion(data, group, definition);
            manager.emit("motionLoaded", group, index, motion);
            return motion;
        } catch (error) {
            if (manager.destroyed) return;
            logger.warn(manager.tag, `Failed to load motion at "${group}"[${index}]`, error);
            manager.emit("motionLoadError", group, index, error);
        }
    });
}

/** Loads an expression once per manager and index, using its runtime's data format. */
export function loadExpression<Expression, ExpressionSpec>(
    manager: ExpressionManager<Expression, ExpressionSpec>,
    index: number,
): Promise<Expression | undefined> {
    if (manager.destroyed) return Promise.resolve(undefined);
    const definition = manager.definitions[index];
    if (!definition) return Promise.resolve(undefined);

    let tasks = animationTasks.expressions.get(manager);
    if (!tasks) {
        tasks = [];
        animationTasks.expressions.set(manager, tasks);
        manager.once("destroy", releaseTasks);
    }

    return loadOnce(tasks, index, async () => {
        try {
            const data = await Live2DLoader.load({
                url: manager.getExpressionFile(definition),
                settings: manager.settings,
                type: runtimeRegistry.find(manager.settings)?.expressionDataType ?? "json",
                target: manager,
            });
            if (manager.destroyed) return;
            const expression = manager.createExpression(data, definition);
            manager.emit("expressionLoaded", index, expression);
            return expression;
        } catch (error) {
            if (manager.destroyed) return;
            logger.warn(manager.tag, `Failed to load expression at [${index}]`, error);
            manager.emit("expressionLoadError", index, error);
        }
    });
}
