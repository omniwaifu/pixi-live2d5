import "./load-cores";
import { expect, it, vi } from "vitest";
import { CubismFramework } from "@cubism/live2dcubismframework";
import { cubism5Ready } from "../src/cubism5/setup";

it("initializes alongside a host that already registered the Core logger", async () => {
    await vi.waitFor(() => Live2DCubismCore.Version.csmGetVersion());
    const hostLogger = vi.fn();
    Live2DCubismCore.Logging.csmSetLogFunction(hostLogger);

    await cubism5Ready();

    expect(CubismFramework.isInitialized()).toBe(true);
    expect(Live2DCubismCore.Logging.csmGetLogFunction()).toBe(hostLogger);
});
