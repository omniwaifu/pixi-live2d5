Configs are applied to all models.

```js
import { config } from "pixi-live2d5";

// log level
config.logLevel = config.LOG_LEVEL_WARNING; // LOG_LEVEL_VERBOSE, LOG_LEVEL_ERROR, LOG_LEVEL_NONE

// play sound for motions
config.sound = true;

// defer the playback of a motion and its sound until both are loaded
config.motionSync = true;

// default fade-in/fade-out durations in milliseconds, applied to motions/expressions
// that don't specify these values. For motions, a nonnegative FadeInTime/FadeOutTime
// in model3.json takes precedence (including 0), then the fade in the motion3.json,
// then these defaults.
config.motionFadingDuration = 500;
config.idleMotionFadingDuration = 2000;
config.expressionFadingDuration = 500;

// Public URL for the 13 external GLSL files required by Cubism SDK for Web R5.
// Configure this before the first Cubism 5 model is rendered.
config.cubism5ShaderPath = "/cubism5/shaders/";
```

Cubism Core shares one logging callback across the page. If the host has already registered one,
`startUpCubism5()` preserves it. Set the Core logging options on the first startup.
