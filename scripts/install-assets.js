// @ts-check
import fs from "node:fs";
import { dirname } from "node:path";

/** @param {string} path */
function removeTemporaryFile(path) {
    try {
        fs.rmSync(path, { force: true });
    } catch (error) {
        console.warn("Could not remove temporary file", path, error);
    }
}

/**
 * Stage beside each target so renames stay on the same filesystem.
 * @param {{ outputFile: string, data: string | Uint8Array }[]} files
 */
export function installAssets(files) {
    const token = `${process.pid}-${Date.now()}`;
    const staged = files.map(({ outputFile, data }, index) => ({
        outputFile,
        data,
        tempFile: `${outputFile}.tmp-${token}-${index}`,
        backupFile: `${outputFile}.bak-${token}-${index}`,
        backedUp: false,
        committed: false,
    }));

    try {
        for (const item of staged) {
            fs.mkdirSync(dirname(item.outputFile), { recursive: true });
            fs.writeFileSync(item.tempFile, item.data);
        }

        for (const item of staged) {
            if (fs.existsSync(item.outputFile)) {
                fs.renameSync(item.outputFile, item.backupFile);
                item.backedUp = true;
            }
            fs.renameSync(item.tempFile, item.outputFile);
            item.committed = true;
        }
    } catch (error) {
        for (const item of staged.reverse()) {
            try {
                if (item.backedUp) {
                    fs.renameSync(item.backupFile, item.outputFile);
                } else if (item.committed) {
                    fs.rmSync(item.outputFile);
                }
            } catch (rollbackError) {
                console.warn(
                    "Rollback failed. Retaining any backup at",
                    item.backupFile,
                    rollbackError,
                );
            }
        }
        throw error;
    } finally {
        for (const item of staged) removeTemporaryFile(item.tempFile);
    }

    // Beyond this point the new set is committed. Cleanup failures must never
    // initiate rollback once any of the original files have been discarded.
    for (const item of staged) {
        if (item.backedUp) removeTemporaryFile(item.backupFile);
    }
}
