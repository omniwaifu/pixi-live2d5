import { Cubism5InternalModel } from "@/cubism5/Cubism5InternalModel";
import { Cubism5ModelSettings } from "@/cubism5/Cubism5ModelSettings";
import { toCubismJsonBuffer } from "@/cubism5/serialization";
import { cubism5Ready } from "@/cubism5/setup";
import type { Live2DFactoryOptions } from "@/factory/Live2DFactory";
import { Live2DFactory } from "@/factory/Live2DFactory";
import { CubismPose } from "@cubism/effect/cubismpose";
import { CubismMoc } from "@cubism/model/cubismmoc";
import type { CubismModel } from "@cubism/model/cubismmodel";
import { CubismPhysics } from "@cubism/physics/cubismphysics";
import type { Cubism5ModelJSON } from "./types";

Live2DFactory.registerRuntime({
    version: 5,
    expressionDataType: "text",

    ready: cubism5Ready,

    test(source: any): boolean {
        return source instanceof Cubism5ModelSettings || Cubism5ModelSettings.isValidJSON(source);
    },

    isValidMoc(modelData: ArrayBuffer): boolean {
        if (modelData.byteLength < 4) {
            return false;
        }

        const view = new Int8Array(modelData, 0, 4);

        return String.fromCharCode(...view) === "MOC3";
    },

    createModelSettings(json: object): Cubism5ModelSettings {
        return new Cubism5ModelSettings(json as Cubism5ModelJSON);
    },

    createCoreModel(data: ArrayBuffer, options?: Live2DFactoryOptions): CubismModel {
        const moc = CubismMoc.create(data, !!options?.checkMocConsistency);

        if (!moc) throw new Error("Cubism could not create the moc.");

        try {
            const model = moc.createModel();
            if (!model) throw new Error("Cubism could not create the model.");
            return Object.assign(model, { __moc: moc });
        } catch (error) {
            moc.release();
            throw error;
        }
    },

    createInternalModel(
        coreModel: CubismModel & { __moc?: CubismMoc },
        settings: Cubism5ModelSettings,
        options?: Live2DFactoryOptions,
    ): Cubism5InternalModel {
        // The factory owns the allocation until the wrapper finishes construction.
        try {
            const model = new Cubism5InternalModel(coreModel, settings, options);
            delete coreModel.__moc;
            return model;
        } catch (error) {
            if (coreModel.__moc) {
                coreModel.__moc.deleteModel(coreModel);
                coreModel.__moc.release();
            } else {
                coreModel.release();
            }
            throw error;
        }
    },

    createPhysics(coreModel: CubismModel, data: any): CubismPhysics {
        const { buffer, byteLength } = toCubismJsonBuffer(data);

        return CubismPhysics.create(buffer, byteLength);
    },

    createPose(coreModel: CubismModel, data: any): CubismPose {
        const { buffer, byteLength } = toCubismJsonBuffer(data);

        return CubismPose.create(buffer, byteLength);
    },
});
