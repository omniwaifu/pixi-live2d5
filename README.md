# pixi-live2d5

![GitHub package.json version](https://img.shields.io/github/package-json/v/omniwaifu/pixi-live2d5?style=flat-square)
![Cubism version](https://img.shields.io/badge/Cubism-5-ff69b4?style=flat-square)
![GitHub Workflow Status](https://img.shields.io/github/actions/workflow/status/omniwaifu/pixi-live2d5/test.yml?style=flat-square)

English | [中文](README.zh.md)

Live2D integration for [PixiJS](https://github.com/pixijs/pixi.js) v8.

This fork focuses on the Cubism 5 web runtime and PixiJS 8. It keeps the original high-level API, but narrows the
supported surface down to the production path this repo actually builds, types, and tests.

#### Features

- Supports Cubism 5 Live2D models
- Best-effort compatibility for older `.moc3` / `.model3.json` models that still load through the Cubism 5 SDK
- Supports PIXI.RenderTexture and PIXI.Filter
- Pixi-style transform APIs: position, scale, rotation, skew, anchor
- Automatic interactions: focusing, hit-testing
- Enhanced motion reserving logic compared to the official framework
- Loading from uploaded files / zip files (experimental)
- Fully typed - we all love types!

#### Requirements

- PixiJS: 8.21.0 or newer within the 8.x line
- Cubism SDK for Web: R5 (Framework 5-r.5, Core 6.0.1)
- Browser: WebGL 2, ES6

#### Model asset trust

This library is designed to render model resources selected by the application developer. It does not sandbox
models, restrict the number or size of referenced resources, limit archive expansion, or impose network policy.
Applications that accept third-party or user-provided models must establish their own trust, download, archive,
and resource-budget controls before passing those assets to `Live2DModel`.

The optional `checkMocConsistency` load option asks Cubism Core to validate a `.moc3` file's consistency. It is
an additional integrity check, not a sandbox or a substitute for application-level controls.

#### Documentations

- [Documentation](docs/docs/index.md)
- [API Documentation](docs/docs/api_index.md)
- [Development Notes](DEVELOPMENT.md)

## Cubism

Cubism is the name of Live2D SDK. This fork ships a Cubism 5 integration only.

#### Cubism Core

Before using the plugin, you'll need to include the Cubism runtime library, aka Cubism Core.

For Cubism 5, you need `live2dcubismcore.min.js` or `live2dcubismcore.js` from
the [Cubism 5 SDK](https://www.live2d.com/download/cubism-sdk/download-web/).

R5 also loads 13 GLSL files at runtime. Serve the tracked `public/cubism5/shaders` directory at
`/cubism5/shaders/`, or configure a different public directory before the first model is rendered:

```javascript
import { config } from "pixi-live2d5";

config.cubism5ShaderPath = "/assets/cubism5/shaders/";
```

#### Bundle

The package exposes the root entrypoint and `pixi-live2d5/cubism5`. Legacy `cubism2` / `cubism4` subpaths are
not part of this fork.

## Installation

This repository is maintained as the `omniwaifu/pixi-live2d5` fork of the original `pixi-live2d-display`
project. Use it from a local checkout:

#### Local Checkout

```sh
git clone --recursive https://github.com/omniwaifu/pixi-live2d5.git
cd pixi-live2d5
bun install --ignore-scripts
bun run setup
bun run prepare
```

`bun run setup` downloads Core 6.0.1 and the matching shaders from the Cubism SDK for Web R5 archive for use by
the playground and browser smoke tests. The install uses `--ignore-scripts` because the package's `prepare`
step needs those Core files to exist first.

Then link it to your project:

```sh
bun link
# In your project directory:
bun link pixi-live2d5
```

## Basic usage

```javascript
import * as PIXI from "pixi.js";
import { Live2DModel } from "pixi-live2d5";

// expose PIXI to window so that this plugin is able to
// reference window.PIXI.Ticker to automatically update Live2D models
window.PIXI = PIXI;

(async function () {
    const app = new PIXI.Application();

    await app.init({
        canvas: document.getElementById("canvas"),
        resizeTo: window,
        preference: "webgl",
        preferWebGLVersion: 2,
    });

    const model = await Live2DModel.from("mao.model3.json");

    app.stage.addChild(model);

    // transforms
    model.x = 100;
    model.y = 100;
    model.rotation = Math.PI;
    model.skew.x = Math.PI;
    model.scale.set(2, 2);
    model.anchor.set(0.5, 0.5);

    // interaction
    model.on("hit", (hitAreas) => {
        if (hitAreas.includes("Body")) {
            model.motion("TapBody");
        }
    });
})();
```

`Live2DModel.from()` expects a Cubism 5-compatible `model3.json` model. Older Cubism 3/4-era `.moc3` models may still
work if the Cubism 5 SDK accepts them, but Cubism 2 `.model.json` / `.moc` assets are not supported by this fork.

## Package importing

When importing Pixi packages on-demand, you may need to manually register the Ticker to enable automatic Live2D model updates.

```javascript
import { Application } from "pixi.js";
import { Ticker } from "pixi.js";
import { Live2DModel } from "pixi-live2d5";

// register Ticker for Live2DModel
Live2DModel.registerTicker(Ticker);

(async function () {
    const app = new Application();

    await app.init({
        canvas: document.getElementById("canvas"),
        resizeTo: window,
        preference: "webgl",
        preferWebGLVersion: 2,
    });

    const model = await Live2DModel.from("mao.model3.json");

    app.stage.addChild(model);
})();
```

---

The example Live2D model, Mao (Cubism 5), is redistributed under
Live2D's [Free Material License](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html).

Original project credit: [guansss/pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)
