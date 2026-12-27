import type { ModelSettings } from "@/cubism-common";
import type { Live2DFactoryContext } from "./Live2DFactory";
import { normalizePath, resolveUrl } from "@/utils/url";
import type { Middleware } from "@/utils/middleware";
import { runtimeRegistry } from "./runtime";

declare global {
    interface File {
        readonly webkitRelativePath: string;
    }
}

declare module "@/cubism-common/ModelSettings" {
    interface ModelSettings {
        /** @ignore */
        _objectURL?: string;
    }
}

export type ExtendedFileList = File[] & { settings?: ModelSettings };

/**
 * Experimental loader to load resources from uploaded files.
 *
 * This loader relies on
 * [webkitRelativePath](https://developer.mozilla.org/en-US/docs/Web/API/File/webkitRelativePath)
 * to recognize the file path.
 *
 * Though named as a "Loader", this class has nothing to do with Live2DLoader,
 * it only contains a middleware for the Live2DFactory.
 */
export class FileLoader {
    private static nextUpload = 0;

    /**
     * Stores all the object URLs of uploaded files.
     */
    static filesMap: {
        [settingsFileURL: string]: {
            [resourceFileURL: string]: string;
        };
    } = {};

    /**
     * Resolves the path of a resource file to the object URL.
     * @param settingsURL - Object URL of the settings file.
     * @param filePath - Resource file path.
     * @return Resolved object URL.
     */
    static resolveURL(settingsURL: string, filePath: string): string {
        const resolved = FileLoader.filesMap[settingsURL]?.[filePath];

        if (resolved === undefined) {
            throw new Error("Cannot find this file from uploaded files: " + filePath);
        }

        return resolved;
    }

    /**
     * Middleware for Live2DFactory.
     * @internal
     * @ignore
     */
    static factory: Middleware<Live2DFactoryContext> = async (context, next) => {
        if (Array.isArray(context.source) && context.source[0] instanceof File) {
            const files = context.source as File[];
            const supplied = (files as ExtendedFileList).settings;
            // Never replace a caller's resolver. The same selection can be loaded
            // concurrently, and each model needs its own map and lifetime.
            const settings: ModelSettings = supplied
                ? Object.assign(Object.create(Object.getPrototypeOf(supplied)), supplied)
                : await FileLoader.createSettings(files);

            if (!settings._objectURL || FileLoader.filesMap[settings._objectURL]) {
                settings._objectURL = "upload://" + FileLoader.nextUpload++;
            }
            const objectURL = settings._objectURL;
            let cleaned = false;
            const cleanup = () => {
                if (cleaned) return;
                cleaned = true;
                FileLoader.cleanup(objectURL);
            };

            // Register cleanup before validation or upload so every subsequent failure path
            // releases both the settings URL and any resource URLs created along the way.
            context.live2dModel.once("destroy", cleanup);

            try {
                settings.validateFiles(files.map((file) => normalizePath(file.webkitRelativePath)));

                await FileLoader.upload(files, settings);
                context.uploadedURLs = new Set(Object.values(FileLoader.filesMap[objectURL]!));

                // override the default method to resolve URL from uploaded files
                settings.resolveURL = function (url) {
                    return FileLoader.resolveURL(this._objectURL!, url);
                };

                context.source = settings;

                return await next();
            } catch (error) {
                cleanup();
                throw error;
            }
        }

        return next();
    };

    private static cleanup(objectURL: string): void {
        if (objectURL.startsWith("blob:")) {
            URL.revokeObjectURL(objectURL);
        }

        const fileMap = FileLoader.filesMap[objectURL];
        if (fileMap) {
            for (const resourceObjectURL of Object.values(fileMap)) {
                URL.revokeObjectURL(resourceObjectURL);
            }
        }

        delete FileLoader.filesMap[objectURL];
    }

    /**
     * Consumes the files by storing their object URLs. Files not defined in the settings will be ignored.
     */
    static async upload(files: File[], settings: ModelSettings): Promise<void> {
        const fileMap: Record<string, string> = {};
        const filesByPath = new Map<string, File>();

        for (const file of files) {
            const path = normalizePath(file.webkitRelativePath);

            if (!filesByPath.has(path)) {
                filesByPath.set(path, file);
            }
        }

        try {
            // only consume the files defined in settings
            for (const definedFile of new Set(settings.getDefinedFiles())) {
                const actualFile = filesByPath.get(resolveUrl(settings.url, definedFile));

                if (actualFile) {
                    fileMap[definedFile] = URL.createObjectURL(actualFile);
                }
            }
        } catch (error) {
            for (const resourceObjectURL of Object.values(fileMap)) {
                URL.revokeObjectURL(resourceObjectURL);
            }
            throw error;
        }

        FileLoader.filesMap[settings._objectURL!] = fileMap;
    }

    /**
     * Creates a ModelSettings by given files.
     * @return Promise that resolves with the created ModelSettings.
     */
    static async createSettings(files: File[]): Promise<ModelSettings> {
        const settingsFile = files.find(
            (file) => file.name.endsWith("model.json") || file.name.endsWith("model3.json"),
        );

        if (!settingsFile) {
            throw new TypeError("Settings file not found");
        }

        const settingsText = await FileLoader.readText(settingsFile);
        const settingsJSON = JSON.parse(settingsText);

        settingsJSON.url = settingsFile.webkitRelativePath;

        const runtime = runtimeRegistry.find(settingsJSON);

        if (!runtime) {
            throw new Error("Unknown settings JSON");
        }

        const settings = runtime.createModelSettings(settingsJSON);

        settings._objectURL = URL.createObjectURL(settingsFile);

        return settings;
    }

    /**
     * Reads a file as text in UTF-8.
     */
    static async readText(file: File): Promise<string> {
        return new Promise<string>((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsText(file, "utf8");
        });
    }
}
