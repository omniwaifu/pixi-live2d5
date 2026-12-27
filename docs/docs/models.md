## Class diagram

!!! tip
Zoom in the webpage if diagram is too small.

```mermaid
classDiagram
direction LR
class Live2DModel{
  internalModel: InternalModel
}
class InternalModel{
  <<abstract>>
  coreModel: unknown
  settings: ModelSettings
  motionManager: MotionManager
  focusController: FocusController
}
class ModelSettings{
  <<abstract>>
}
class MotionManager{
  <<abstract>>
  expressionManager: ExpressionManager
}
class ExpressionManager{
  <<abstract>>
}
class FocusController
class CubismModel
class Cubism5InternalModel{
  coreModel: CubismModel
}
class Cubism5ModelSettings
class Cubism5MotionManager
class Cubism5ExpressionManager

InternalModel <|-- Cubism5InternalModel
ModelSettings <|-- Cubism5ModelSettings
MotionManager <|-- Cubism5MotionManager
ExpressionManager <|-- Cubism5ExpressionManager

Live2DModel *-- InternalModel
Cubism5InternalModel *-- CubismModel
InternalModel *-- ModelSettings
InternalModel *-- MotionManager
MotionManager *-- ExpressionManager
InternalModel *-- FocusController
```

## Creating model

Models can be created by an async method: `Live2DModel.from(source, options)`.

### Source

Source can be one of the following types:

-   A URL of the model settings file, which typically ends with `.model3.json` for Cubism 5.

    ```js
    const model = await Live2DModel.from("path/to/shizuku.model3.json");
    ```

-   A JSON object of the model settings. Note that you still need to specify the URL by a `url` property of the JSON object, it's for the resource loaders to know where to load files from.

    ```js
    const url = "path/to/shizuku.model3.json";
    const json = await fetch(url).then((res) => res.json());

    json.url = url;

    const model = await Live2DModel.from(json);
    ```

-   An instance of `ModelSettings`. For this fork, that means `Cubism5ModelSettings`.

    ```js
    const url = "path/to/shizuku.model3.json";
    const json = await fetch(url).then((res) => res.json());

    json.url = url;

    const settings = new Cubism5ModelSettings(json);
    const model = await Live2DModel.from(settings);
    ```

!!! note
URL is required in all cases, because resource loaders rely on the model's URL to resolve its resource files. For example, for a model with URL `path/to/shizuku.model3.json`, its texture image `textures/01.png` will be resolved to `path/to/textures/01.png`.

### Options

`options` is a combination of the options for multiple components. For field-level details, see the generated
`Live2DFactoryOptions` API page in this fork's local API documentation.

## Creating model synchronously

In case you want to participate in the creation, there's a synchronous creation
method: `Live2DModel.fromSync(source, options)`.

This method immediately returns a `Live2DModel` instance, whose resources have **not** been loaded yet. Wait for `ready` before rendering, or `load` to include optional resources.

```js
// no `await` here since it's not a Promise
const model = Live2DModel.fromSync("shizuku.model3.json", { onError: console.warn });

// these will cause errors!
// app.stage.addChild(model);
// model.motion('tap_body');

model.once("load", () => {
    // now it's safe
    app.stage.addChild(model);
    model.motion("tap_body");
});
```

With this method, you're able to do extra works when certain resources have been loaded.

```js
const model = Live2DModel.fromSync("shizuku.model3.json");

model.once("settingsJSONLoaded", (json) => {
    // e.g. customize the layout before it's applied to the model
    json.Layout = {
        ...json.Layout,
        Width: 2,
        Height: 2,
    };
});

model.once("settingsLoaded", (settings) => {
    // e.g. set another URL to the model
    settings.url = "alternative/path/to/model";
});
```

When all essential resources have been loaded, a `ready` event is emitted. Then it's safe to render this model if you want it to show up as soon as possible.

After that, when all resources, including the optional resources, have been loaded, a `load` event is emitted.

```js
const model = Live2DModel.fromSync("shizuku.model3.json");

model.once("ready", () => {
    // now it's safe to display the model, though not recommended because
    // it's likely to look weird due to missing optional resources
    app.stage.addChild(model);
    model.motion("tap_body");
});
```

Destroying a model before it finishes loading cancels the creation: resources that arrive later are not attached
to the model (shared textures stay in the Pixi `Assets` cache), an internal model that was created but not yet
handed to the destroyed model is destroyed, no further `ready` or `load` event is emitted, and
`Live2DModel.from()` rejects (or `fromSync()` calls `onError`) with `Live2DModel was destroyed while loading.`
If an in-flight request is aborted first, its network error is reported instead.

The following diagram represents the procedure of model creation.

```mermaid
flowchart TD
subgraph middlewares
  urlToJSON
  jsonToSettings
  setupOptionals
  setupEssentials
  createInternalModel
end

fromSync(["Live2DModel.from(source)"])

source{Type of source?}

URL[/URL/]
JSON[/JSON/]

subgraph Live2DModel
  ModelSettings[/ModelSettings/]
  Texture[/"Texture[]"/]
  InternalModel[/InternalModel/]
  subgraph "(Optional)"
    Pose[/Pose/]
    Physics[/Physics/]
  end
end

urlToJSON ==> jsonToSettings ==> setupOptionals ==> setupEssentials ==> createInternalModel

fromSync --> source
source --> URL --> urlToJSON
source --> JSON --> jsonToSettings

source --> ModelSettings
ModelSettings --> setupOptionals

urlToJSON -.-> |"#quot;settingsJSONLoaded#quot;"| JSON
jsonToSettings -.-> |"#quot;settingsLoaded#quot;"| ModelSettings
setupOptionals -.-> |"#quot;poseLoaded#quot;"| Pose
setupOptionals -.-> |"#quot;physicsLoaded#quot;"| Physics
setupEssentials -.-> |"#quot;textureLoaded#quot;"| Texture
createInternalModel -.-> |"#quot;modelLoaded#quot;"| InternalModel

fromSync --> new["new Live2DModel()"] ------> Live2DModel

Live2DModel --> isReady{All but optional resources loaded?} --> |"#quot;ready#quot;"| isLoaded{All resources loaded?} --> |"#quot;loaded#quot;"| Finish([Finish])
```

## Rendering and resource ownership

The model applies its own alpha and inherited Pixi alpha through Cubism's model color. Cubism
applies this during drawing, so overlapping drawables can look different from a fade of the final
composite. Use a Pixi alpha filter for a single fade of the flattened model.

The first render fetches each shader file once. Models on the same WebGL context share the downloads
and compiled programs. Restoring a lost context starts one new load for all its models.

A failed asynchronous load rejects `internalModel.shaderReady`
and emits `shaderLoadError` on the Cubism 5 internal model. Subsequent draws report the error until
you retry. After correcting the shader path or network problem, call
`await model.internalModel.retryShaderLoad()` on that Cubism 5 instance before rendering again.
A new model on the same context can also retry.

Calling `model.destroy()` multiple times is safe. The model releases textures from uploaded files,
ZIP archives and explicit `crossOrigin` image loads. The latter use a private image per URL and
model so they do not change Pixi's global loader preferences. Other textures belong to Pixi
`Assets`, including caller-supplied blob URLs. Even `destroy({ texture: true })` leaves those
textures available to other models and sprites. The host can use `Assets.unload(url)` once all
consumers are finished. Pixi's destruction options still apply to children.

## Updating a model

To make a Live2D model "live", it needs to be updated at every frame. This is done by calling `model.update(deltaTime)` and there are two ways to do it.

### Updating automatically

This is the default behavior. Model will use `PIXI.Ticker.shared` to automatically update themselves.

The easiest way to achieve this is to import a full build of Pixi and expose `PIXI` to global scope, so that the model can access Ticker from `window.PIXI.Ticker`:

```js
import * as PIXI from "pixi.js";

window.PIXI = PIXI;
```

Alternatively, pass the application's ticker directly.

```js
const model = await Live2DModel.from("shizuku.model3.json", { ticker: app.ticker });
```

### Updating manually

To manually update the model, you need to first disable the `autoUpdate` option, and then call `model.update(deltaTime)` at every frame.

Using Ticker:

```js
import { Ticker } from "pixi.js";

const model = await Live2DModel.from("shizuku.model3.json", { autoUpdate: false });

const ticker = new Ticker();

ticker.add(() => model.update(ticker.elapsedMS));
ticker.start();
```

Using `requestAnimationFrame()`:

```js
const model = await Live2DModel.from("shizuku.model3.json", { autoUpdate: false });

let then = performance.now();

function tick(now) {
    model.update(now - then);

    then = now;

    requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
```
