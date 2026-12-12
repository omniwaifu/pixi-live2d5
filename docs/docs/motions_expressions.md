Motions are managed by the `MotionManager` of each model.

### Idle motions

When the model is not playing any motion, it's considered _idle_, and then its motion manager will randomly start an idle motion as "idle" priority.

Idle motions usually refer to the motions defined in the `"Idle"` group for Cubism 5 models. You can also specify a custom group to read idle motions from:

```js
model.internalModel.motionManager.groups.idle = "main_idle";
```

You can also specify it when creating the model, in order to preload this group according to the preload strategy.

```js
const model = await Live2DModel.from("shizuku.model3.json", { idleMotionGroup: "main_idle" });
```

### Preloading motions

Motions are separate files and will be lazy loaded, so when you start a motion for the first time, it will be fetched from server. Depending on the network speed, this may cause a noticeable delay.

Motion preloading is here to help. It preloads motion during model creation to ensure motions can be played seamlessly (except for the first played motion because it may not have been loaded as soon as the model creation completes).

By default, only idle motions will be preloaded. You can change this by setting the `motionPreload` option.

```js
import { MotionPreloadStrategy } from "pixi-live2d5";

// MotionPreloadStrategy.ALL
// MotionPreloadStrategy.IDLE
// MotionPreloadStrategy.NONE

const model = await Live2DModel.from("shizuku.model3.json", {
    motionPreload: MotionPreloadStrategy.NONE,
});
```

!!! caution
Be careful of using `MotionPreloadStrategy.ALL`. Loading too many motions at the same time will send a lot of HTTP requests that may block the network from loading other resources due to the browser's concurrent connection limit.

### Starting Motions

```js
// start the first motion in "tap_body" group
model.motion("tap_body", 0);

// start a random motion in "tap_body" group
model.motion("tap_body");

// the above calls are shorthands of these methods
model.internalModel.motionManager.startMotion("tap_body", 0);
model.internalModel.motionManager.startRandomMotion("tap_body");
```

These methods return a `Promise` that resolves with `true` when the motion is successfully started, and `false` otherwise.

### Priorities

A motion can be started as one of these priorities: `IDLE`, `NORMAL` and `FORCE`.

`IDLE`: Low priority. Each model typically has a set of idle motions, which will be automatically played as such priority when the model is idle.

`NORMAL`: Medium priority. This is the default value if you don't provide one.

`FORCE`: High priority. An explicit request can restart the same index and supersede another pending request, including a previous `FORCE`. Random selection continues to exclude active indices.

`NONE`: No priority. This cannot be assigned to a motion, it's internally used to represent the state that there's no any motion playing.

```js
import { MotionPriority } from "pixi-live2d5";

model.motion("tap_body", 0, MotionPriority.NORMAL);

// start a random motion
model.motion("tap_body", undefined, MotionPriority.NORMAL);
```

### State management

The current motion continues while the replacement loads. Only the latest accepted request can start,
even if several requests share a file download. Each call resolves to `true` once the SDK starts it.
Rejected, superseded, canceled and failed requests resolve to `false`. A failed replacement leaves any
still-playing motion in place and releases its reservation. An earlier superseded request stays canceled.

The table assumes three distinct motions, successful loads and no further requests. A is playing,
B is reserved and C is the new request. A dash means no motion.

| Playing A | Reserved B | C as NONE | C as IDLE | C as NORMAL | C as FORCE |
| --- | --- | --- | --- | --- | --- |
| — | — | — | C | C | C |
| — | IDLE | B | B | C | C |
| — | NORMAL | B | B | B | C |
| — | FORCE | B | B | B | C |
| IDLE | — | A | A | C | C |
| IDLE | NORMAL | B | B | B | C |
| IDLE | FORCE | B | B | B | C |
| NORMAL | — | A | A | A | C |
| NORMAL | FORCE | B | B | B | C |
| FORCE | — | A | A | A | C |
| FORCE | FORCE | B | B | B | C |

- Explicit `IDLE` and `NORMAL` requests for an already active index are rejected.
- `motionStart` runs after playback begins. A listener can immediately call `stopAllMotions()`.
- `motionFinish` runs on natural completion after clearing the current motion. A listener can replay
  that index or request a replacement before the manager selects an idle motion.
- `stopAllMotions()` clears pending requests and stops playback and audio without emitting
  `motionFinish`. A later update may select a new idle motion. Destruction permanently stops the manager.

### Sounds

The manager preloads the sound while loading the motion. Accepting a replacement stops the previous
sound, even if the replacement later fails. A failed motion never starts its sound. If the sound
cannot load, the motion can still start silently.

`<audio>` elements are all managed by the singleton `SoundManager`. During playback, you can access those audios from `SoundManager.audios`.

You can also set a global volume to all active audios, and it will also affect audios created in the future.

```js
import { SoundManager } from "pixi-live2d5";

SoundManager.volume = 0.5;
```

To handle the audios separately, you can listen for the `motionStart` event.

```js
model.internalModel.motionManager.on("motionStart", (group, index, audio) => {
    if (audio) {
        // e.g. show subtitle for this audio
        showSubtitle(group, index);

        audio.addEventListener("ended", () => dismissSubtitle());
    }
});
```

### Motion Sync

There are two concurrent tasks while starting a motion with sound:

```mermaid
flowchart LR
A[Load motion] --> B[Play motion]
C[Load sound]
B --> D[Request audio playback]
C --> D
```

With sync disabled, the manager requests audio playback when the motion starts. The browser may still be buffering the sound.

With motion sync, playbacks will be deferred until both the motion and sound have been loaded, looking like this:

```mermaid
flowchart LR
A[Load motion] & C[Load sound] --> B[Wait until both are done] --> D[Play motion and sound]
```

This feature is enabled by default and can be toggled via [global config](configs.md).

## Expressions

Expressions are managed by `ExpressionManager` inside `MotionManager`.

```javascript
// apply the first expression
model.expression(0);

// apply the expression named "smile"
model.expression("smile");

// when the argument is omitted, it applies a random expression
model.expression();

// the above calls are shorthands of these methods
model.internalModel.motionManager.expressionManager.setExpression(0);
model.internalModel.motionManager.expressionManager.setExpression("smile");
model.internalModel.motionManager.expressionManager.setRandomExpression();
```

!!! caution
If a model has no expression defined in its settings, `ExpressionManager` will not be created at all, meaning that `model.internalModel.motionManager.expressionManager` is undefined.
