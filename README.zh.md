# pixi-live2d5

![GitHub package.json version](https://img.shields.io/github/package-json/v/omniwaifu/pixi-live2d5?style=flat-square)
![Cubism version](https://img.shields.io/badge/Cubism-5-ff69b4?style=flat-square)
![GitHub Workflow Status](https://img.shields.io/github/actions/workflow/status/omniwaifu/pixi-live2d5/test.yml?style=flat-square)

为 [PixiJS](https://github.com/pixijs/pixi.js) v8 提供的 Live2D 插件。

这个 fork 专注于 Cubism 5 Web runtime 和 PixiJS 8。它保留了原项目较高层次的模型 API，但把支持范围收敛到这个仓库真正会构建、生成类型并进行测试的生产路径。

#### 特性

- 支持 Cubism 5 Live2D 模型
- 对仍然能被 Cubism 5 SDK 加载的旧版 `.moc3` / `.model3.json` 模型提供 best-effort 兼容
- 支持 PIXI.RenderTexture 和 PIXI.Filter
- Pixi 风格的变换 API：position, scale, rotation, skew, anchor
- 自动交互：鼠标跟踪, 点击命中检测
- 比官方框架更好的动作预约逻辑
- 从上传的文件或 zip 文件中加载 (实验性功能)
- 完善的类型定义 - 我们都喜欢类型！

#### 要求

- PixiJS：8.21.0 或更高的 8.x 版本
- Cubism SDK for Web：R5（Framework 5-r.5，Core 6.0.1）
- 浏览器：WebGL 2，ES6

#### 模型资源的信任边界

本库用于渲染由应用开发者选择的模型资源。它不会对模型进行沙箱隔离，也不会限制模型引用资源的数量或大小、归档解压规模或网络访问策略。若应用允许加载第三方或用户提供的模型，应用必须在把资源交给 `Live2DModel` 之前，自行实施信任校验、下载策略、归档限制和资源预算。

可选的 `checkMocConsistency` 加载选项会请求 Cubism Core 检查 `.moc3` 文件的一致性。它只是额外的完整性检查，不是沙箱，也不能替代应用层控制。

#### 文档

- [文档](docs/docs/index.md)（暂无中文翻译）
- [API 文档](docs/docs/api_index.md)

## Cubism

Cubism 是 Live2D SDK 的名称。这个 fork 只提供 Cubism 5 的集成。

#### Cubism Core

在使用该插件之前，你需要加载 Cubism 运行时，也就是 Cubism Core。

Cubism 5 需要加载 `live2dcubismcore.min.js` 或 `live2dcubismcore.js`，可以从 [Cubism 5 SDK](https://www.live2d.com/download/cubism-sdk/download-web/) 里获取。

R5 还会在运行时加载 13 个 GLSL 文件。请把仓库中的 `public/cubism5/shaders` 目录作为
`/cubism5/shaders/` 提供，或者在第一次渲染模型前配置其他静态目录：

```javascript
import { config } from "pixi-live2d5";

config.cubism5ShaderPath = "/assets/cubism5/shaders/";
```

#### 打包文件

该包提供根入口和 `pixi-live2d5/cubism5` 两种入口。旧的 `cubism2` / `cubism4` 子路径不属于这个 fork 的公开支持范围。

## 安装

这个仓库是原始 `pixi-live2d-display` 项目的 `omniwaifu/pixi-live2d5` fork。请通过本地 checkout 使用：

#### 本地 checkout

```sh
git clone --recursive https://github.com/omniwaifu/pixi-live2d5.git
cd pixi-live2d5
bun install --ignore-scripts
bun run setup
bun run prepare
```

`bun run setup` 会从匹配的 Cubism SDK for Web R5 归档中下载 Core 6.0.1 和 shader 文件，供 playground 和浏览器 smoke test 使用。安装时使用 `--ignore-scripts`，因为该包的 `prepare` 步骤必须在 Core 文件存在后才能运行。

然后在你的项目里 link：

```sh
bun link
# 在你的项目目录下：
bun link pixi-live2d5
```

## 基础使用

```javascript
import * as PIXI from "pixi.js";
import { Live2DModel } from "pixi-live2d5";

// 将 PIXI 暴露到 window 上，这样插件就可以通过 window.PIXI.Ticker 来自动更新模型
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

    // 变换
    model.x = 100;
    model.y = 100;
    model.rotation = Math.PI;
    model.skew.x = Math.PI;
    model.scale.set(2, 2);
    model.anchor.set(0.5, 0.5);

    // 交互
    model.on("hit", (hitAreas) => {
        if (hitAreas.includes("Body")) {
            model.motion("TapBody");
        }
    });
})();
```

`Live2DModel.from()` 期望接收 Cubism 5 兼容的 `model3.json` 模型。较早的 Cubism 3/4 时代 `.moc3` 模型如果仍能被 Cubism 5 SDK 接受，通常也可以工作；但 Cubism 2 的 `.model.json` / `.moc` 资源不在这个 fork 的支持范围内。

## 按需导入 Pixi 包

```javascript
import { Application, Ticker } from "pixi.js";
import { Live2DModel } from "pixi-live2d5";

// 为 Live2DModel 注册 Ticker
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

示例的 Live2D 模型 Mao (Cubism 5) 遵守 Live2D 的
[Free Material License](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html)

原始项目致谢：[guansss/pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)
