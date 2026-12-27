import {
    registerWebGLContextLifecycleListener,
    type WebGLContextEpoch,
} from "@/WebGLContextLifecycle";
import { CubismWebGLOffscreenManager } from "@cubism/rendering/cubismoffscreenmanager";
import {
    CubismShaderManager_WebGL,
    CubismShaderSet,
    type CubismShader_WebGL,
} from "@cubism/rendering/cubismshader_webgl";
import shaderFiles from "./shader-files.json";

type ShaderSourceField = Extract<keyof CubismShader_WebGL, `_${"vert" | "frag"}ShaderSrc${string}`>;
export const CUBISM5_SHADER_FILES = Object.values(
    shaderFiles satisfies Record<ShaderSourceField, string>,
);
const shaderFields = Object.keys(shaderFiles) as (keyof typeof shaderFiles)[];

const SHADER_LOAD_TIMEOUT = 30_000;

interface ShaderLoadRecord {
    epoch: WebGLContextEpoch;
    path: string;
    task: Promise<void>;
    valid: boolean;
    controller: AbortController;
}

interface Cubism5ContextUsage {
    references: number;
    epoch?: WebGLContextEpoch;
    frameStarted: boolean;
}

const shaderLoadRecords = new WeakMap<CubismShader_WebGL, ShaderLoadRecord>();
const contextUsages = new WeakMap<WebGL2RenderingContext, Cubism5ContextUsage>();
let activeContextCount = 0;

export class Cubism5ShaderLoadCancelledError extends Error {
    constructor() {
        super("Cubism 5 shader loading was superseded by a newer WebGL context.");
        this.name = "Cubism5ShaderLoadCancelledError";
    }
}

export function normalizeCubism5ShaderPath(path: string): string {
    if (!path) {
        throw new Error("config.cubism5ShaderPath must be a non-empty shader directory URL.");
    }

    return path.endsWith("/") ? path : path + "/";
}

async function fetchShaderSource(url: string, signal: AbortSignal): Promise<string> {
    let response: Response;

    try {
        response = await fetch(url, { signal });
    } catch (cause) {
        throw new Error(`Failed to fetch Cubism 5 shader ${url}.`, { cause });
    }

    if (!response.ok) {
        throw new Error(
            `Failed to fetch Cubism 5 shader ${url}: HTTP ${response.status} ${response.statusText}.`,
        );
    }

    const source = await response.text().catch((cause) => {
        throw new Error(`Failed to read Cubism 5 shader ${url}.`, { cause });
    });

    if (!source.trim()) {
        throw new Error(`Cubism 5 shader ${url} was empty.`);
    }
    return source;
}

/** Retains the shared R5 state for one model using a WebGL context. */
export function retainCubism5Context(gl: WebGL2RenderingContext): void {
    let usage = contextUsages.get(gl);

    if (!usage) {
        usage = { references: 0, frameStarted: false };
        contextUsages.set(gl, usage);
        activeContextCount++;
    }

    usage.references++;
}

/** Releases one model's ownership of the shared R5 state for a WebGL context. */
export function releaseCubism5Context(gl: WebGL2RenderingContext): void {
    const usage = contextUsages.get(gl);

    if (!usage || usage.references === 0) return;

    usage.references--;
    endCubism5Frame(gl, usage);
    usage.frameStarted = false;

    // Cubism's renderer release deletes render targets that are also cached by the
    // shared offscreen manager. Drop that context's cache after every model release,
    // including when sibling models still use the same context, so the survivor
    // recreates valid targets on its next frame.
    CubismWebGLOffscreenManager.getInstance().removeContext(gl);

    if (usage.references > 0) return;

    contextUsages.delete(gl);
    activeContextCount--;

    retireShader(gl);
    if (activeContextCount === 0) {
        CubismWebGLOffscreenManager.getInstance().release();
    }
}

/**
 * Starts or reuses one shader initialization task for a WebGL context epoch.
 * The shared task deliberately has no model-specific cancellation callback: destroying one
 * model must not cancel shader compilation required by other models on the same context.
 */
export function loadCubism5Shaders(
    gl: WebGL2RenderingContext,
    shaderPath: string,
    epoch: WebGLContextEpoch,
    isCurrent: () => boolean,
): Promise<void> {
    assertCurrent(isCurrent);
    prepareCubism5Context(gl, epoch);

    const normalizedPath = normalizeCubism5ShaderPath(shaderPath);
    const manager = CubismShaderManager_WebGL.getInstance();
    manager.setGlContext(gl);
    const shader = manager.getShader(gl);

    if (!shader) {
        return Promise.reject(
            new Error("Cubism 5 did not register a shader manager for the active WebGL context."),
        );
    }

    const existing = shaderLoadRecords.get(shader);
    if (existing?.valid && existing.epoch === epoch) {
        if (existing.path !== normalizedPath) {
            return Promise.reject(
                new Error(
                    `Cubism 5 shaders for this WebGL context are already loading from ${existing.path}; cannot also use ${normalizedPath}.`,
                ),
            );
        }

        return observeSharedTask(existing.task, isCurrent);
    }

    if (existing) invalidateShaderRecord(shader);

    const record: ShaderLoadRecord = {
        epoch,
        path: normalizedPath,
        task: Promise.resolve(),
        valid: true,
        controller: new AbortController(),
    };
    record.task = initializeSharedShaders(gl, shader, record).catch((error) => {
        if (shaderLoadRecords.get(shader) === record) {
            // A retry must not inherit partially linked programs from a failed attempt.
            retireShader(gl);
        }
        throw error;
    });
    shaderLoadRecords.set(shader, record);

    return observeSharedTask(record.task, isCurrent);
}

async function initializeSharedShaders(
    gl: WebGL2RenderingContext,
    shader: CubismShader_WebGL,
    record: ShaderLoadRecord,
): Promise<void> {
    const deadline = performance.now() + SHADER_LOAD_TIMEOUT;
    const { controller, path } = record;
    const timeout = setTimeout(() => controller.abort(), SHADER_LOAD_TIMEOUT);
    shader._isShaderLoading = true;
    shader._isShaderLoaded = false;

    try {
        const sources = await Promise.all(
            shaderFields.map(async (field) => {
                const source = await fetchShaderSource(
                    path + shaderFiles[field],
                    controller.signal,
                );
                return [field, source] as const;
            }),
        );
        assertSharedRecord(shader, record);

        if (controller.signal.aborted || performance.now() >= deadline) {
            throw shaderTimeoutError(path);
        }
        if (gl.isContextLost()) {
            throw new Error("The WebGL 2 context was lost while Cubism 5 shaders were loading.");
        }

        // R5's generateShaders() fetches its own sources and swallows load errors.
        // Give its registration methods the checked sources and the same program slots.
        shader.setShaderPath(path);
        for (const [field, source] of sources) shader[field] = source;
        shader._shaderSets = Array.from(
            { length: shader._shaderCount },
            () => new CubismShaderSet(),
        );

        try {
            shader.registerShader();
            shader.registerBlendShader();
            validateShaderPrograms(gl, shader);
        } catch (cause) {
            const detail = cause instanceof Error ? cause.message : String(cause);
            throw new Error(`Cubism 5 shader compilation or linking failed: ${detail}`, { cause });
        }

        shader._isShaderLoaded = true;
    } catch (cause) {
        if (!record.valid) throw new Cubism5ShaderLoadCancelledError();
        if (controller.signal.aborted) throw shaderTimeoutError(path);
        throw cause;
    } finally {
        shader._isShaderLoading = false;
        clearTimeout(timeout);
    }
}

function observeSharedTask(task: Promise<void>, isCurrent: () => boolean): Promise<void> {
    return task.then(() => assertCurrent(isCurrent));
}

function prepareCubism5Context(gl: WebGL2RenderingContext, epoch: WebGLContextEpoch): void {
    const usage = contextUsages.get(gl);
    if (!usage) {
        throw new Error("Cubism 5 WebGL context ownership was not registered.");
    }

    if (usage.epoch !== epoch) {
        if (usage.epoch) resetCubism5Context(gl);
        usage.epoch = epoch;
    }

    // The first model can appear after Pixi's prerender hook in this same render pass.
    if (!usage.frameStarted) beginCubism5Frame(gl, usage);
}

function resetCubism5Context(gl: WebGL2RenderingContext): void {
    retireShader(gl);

    CubismWebGLOffscreenManager.getInstance().removeContext(gl);
}

function beginCubism5Frame(gl: WebGL2RenderingContext, usage: Cubism5ContextUsage): void {
    const manager = CubismWebGLOffscreenManager.getInstance();

    // Recover from a prior Pixi render that threw before its postrender lifecycle ran.
    if (usage.frameStarted) manager.endFrameProcess(gl);
    manager.beginFrameProcess(gl);
    usage.frameStarted = true;
}

function endCubism5Frame(gl: WebGL2RenderingContext, usage: Cubism5ContextUsage): void {
    if (!usage.frameStarted) return;

    const manager = CubismWebGLOffscreenManager.getInstance();
    manager.endFrameProcess(gl);
    manager.releaseStaleRenderTextures(gl);
    usage.frameStarted = false;
}

registerWebGLContextLifecycleListener({
    contextChange(gl, epoch) {
        const usage = contextUsages.get(gl as WebGL2RenderingContext);
        if (!usage) return;

        resetCubism5Context(gl as WebGL2RenderingContext);
        usage.epoch = epoch;
        usage.frameStarted = false;
    },
    prerender(gl) {
        const webGL2 = gl as WebGL2RenderingContext;
        const usage = contextUsages.get(webGL2);
        if (usage) beginCubism5Frame(webGL2, usage);
    },
    postrender(gl) {
        const webGL2 = gl as WebGL2RenderingContext;
        const usage = contextUsages.get(webGL2);
        if (usage) endCubism5Frame(webGL2, usage);
    },
});

function validateShaderPrograms(gl: WebGL2RenderingContext, shader: CubismShader_WebGL): void {
    if (!shader._shaderSets.length) {
        throw new Error("Cubism 5 reported shader readiness without creating shader programs.");
    }

    // R5 allocates three unused tail slots because its count formula does not account for the
    // skipped Normal + Over combination. Validate the compatibility/copy programs and every
    // three-program group that the renderer can actually select through its blend lookup map.
    const requiredIndices = new Set<number>(Array.from({ length: 11 }, (_, index) => index));
    for (const baseIndex of shader._blendShaderSetMap.values()) {
        requiredIndices.add(baseIndex);
        requiredIndices.add(baseIndex + 1);
        requiredIndices.add(baseIndex + 2);
    }

    const programs = new Set<WebGLProgram>();

    for (const index of requiredIndices) {
        const program = shader._shaderSets[index]?.shaderProgram;

        if (!program) {
            throw new Error(`Cubism 5 shader program ${index} failed to compile or link.`);
        }

        programs.add(program);
    }

    for (const program of programs) {
        if (!gl.isProgram(program) || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error("A Cubism 5 shader program failed WebGL link validation.");
        }
    }
}

function invalidateShaderRecord(shader: CubismShader_WebGL): void {
    const record = shaderLoadRecords.get(shader);
    if (record) {
        record.valid = false;
        record.controller.abort();
    }
    shaderLoadRecords.delete(shader);
}

function assertSharedRecord(shader: CubismShader_WebGL, record: ShaderLoadRecord): void {
    if (!record.valid || shaderLoadRecords.get(shader) !== record) {
        throw new Cubism5ShaderLoadCancelledError();
    }
}

function assertCurrent(isCurrent: () => boolean): void {
    if (!isCurrent()) throw new Cubism5ShaderLoadCancelledError();
}

function shaderTimeoutError(path: string): Error {
    return new Error(`Timed out while loading or compiling Cubism 5 shaders from ${path}.`);
}

function retireShader(gl: WebGL2RenderingContext): void {
    const manager = CubismShaderManager_WebGL.getInstance();
    const shader = manager.getShader(gl);
    if (!shader) return;
    invalidateShaderRecord(shader);

    // Pinned R5 has no per-context deletion method. Isolate the only access to
    // its private strong map here. Deleting the singleton would break other canvases.
    manager["_shaderMap"].delete(gl);
    releasePrograms(shader);
}

function releasePrograms(shader: CubismShader_WebGL): void {
    // R5 leaves unused slots and may reuse the same program in several slots.
    const programs = new Set<WebGLProgram>();
    for (const set of shader._shaderSets) {
        const program = set?.shaderProgram;
        if (program && typeof program === "object") programs.add(program);
    }
    for (const program of programs) shader.gl.deleteProgram(program);
    shader._shaderSets.length = 0;
}
