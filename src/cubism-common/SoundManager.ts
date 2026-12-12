import { logger, remove } from "@/utils";

const TAG = "SoundManager";
const VOLUME = 0.5;

/**
 * Manages all the sounds.
 */
export class SoundManager {
    /**
     * Audio elements playing or pending to play. Finished audios will be removed automatically.
     */
    static audios: HTMLAudioElement[] = [];

    protected static _volume = VOLUME;

    /**
     * Global volume that applies to all the sounds.
     */
    static get volume(): number {
        return this._volume;
    }

    static set volume(value: number) {
        this._volume = (value > 1 ? 1 : value < 0 ? 0 : value) || 0;
        this.audios.forEach((audio) => (audio.volume = this._volume));
    }

    // TODO: return an ID?
    /**
     * Creates an audio element and adds it to the {@link audios}.
     * @param file - URL of the sound file.
     * @param onFinish - Callback invoked when the playback has finished.
     * @param onError - Callback invoked when error occurs.
     * @return Created audio element.
     */
    static add(
        file: string,
        onFinish?: () => void,
        onError?: (e: Error) => void,
    ): HTMLAudioElement {
        const audio = new Audio(file);

        audio.volume = this._volume;
        audio.preload = "auto";

        audio.addEventListener("ended", () => {
            this.dispose(audio);
            onFinish?.();
        });

        audio.addEventListener("error", (e: ErrorEvent) => {
            this.dispose(audio);
            logger.warn(TAG, `Error occurred on "${file}"`, e.error);
            onError?.(e.error);
        });

        this.audios.push(audio);

        return audio;
    }

    private static pending = new WeakMap<HTMLAudioElement, () => void>();

    /** Wait for preloading without starting playback. Disposal also releases the waiter. */
    static waitUntilReady(audio: HTMLAudioElement): Promise<void> {
        if (audio.readyState === audio.HAVE_ENOUGH_DATA || audio.error) return Promise.resolve();

        return new Promise((resolve) => {
            const finish = () => {
                audio.removeEventListener("canplaythrough", finish);
                this.pending.delete(audio);
                resolve();
            };
            this.pending.set(audio, finish);
            audio.addEventListener("canplaythrough", finish);
        });
    }

    /** Start playback and propagate any browser playback error. */
    static async play(audio: HTMLAudioElement): Promise<void> {
        try {
            await audio.play();
        } catch (error) {
            if (this.audios.includes(audio)) {
                audio.dispatchEvent(new ErrorEvent("error", { error }));
            }
            throw error;
        }
    }

    /** Disposes an audio element and removes it from {@link audios}. */
    static dispose(audio: HTMLAudioElement): void {
        this.pending.get(audio)?.();
        audio.pause();
        audio.removeAttribute("src");

        remove(this.audios, audio);
    }

    /**
     * Destroys all managed audios.
     */
    static destroy(): void {
        // dispose() removes given audio from the array, so the loop must be backward
        for (let i = this.audios.length - 1; i >= 0; i--) {
            this.dispose(this.audios[i]!);
        }
    }
}
