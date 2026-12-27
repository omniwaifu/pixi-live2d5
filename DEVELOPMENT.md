## Cloning the repo

#### Cloning via SSH

Run the following command to clone the repo with submodule:

```sh
git clone --recursive git@github.com:omniwaifu/pixi-live2d5.git
```

#### Cloning via HTTPS

Clone the repository and its submodule over HTTPS:

```sh
git clone --recursive https://github.com/omniwaifu/pixi-live2d5.git
```

#### Initializing the submodule in an existing checkout

If you already cloned the repository without `--recursive`, initialize the pinned submodule with:

```sh
git submodule sync
git submodule update --init
```

## Setup

CI uses Node 24 and Bun 1.3.14. Install the locked dependencies with Bun.

```sh
bun install --frozen-lockfile --ignore-scripts
```

Download Core 6.0.1 and the external shaders from the matching Cubism SDK for Web R5 archive:

```sh
bun run setup
```

Then generate declarations and bundles:

```sh
bun run prepare
```

The install must skip lifecycle scripts on a fresh checkout because `prepare` needs the ignored Core files
created by `bun run setup`.

### Cubism boundary

`bun run type:cubism` emits declarations into `build/cubism` using the pinned framework's compiler settings.
`typecheck`, `type` and `doc` run it automatically. Project code, tests and the playground use strict
TypeScript against those declarations. Vite and Vitest still load the framework from `cubism/src`.

When updating Cubism, check `src/cubism5/shader-files.json` against the SDK's WebGL shader loader.
Setup uses the filenames to extract the assets. The runtime uses the same mapping to pass the checked
sources to Cubism's shader registration methods.

## Testing

The main validation flow is:

```sh
bun run validate
```

This runs the TypeScript compiler and linter, generates declarations, builds the bundles, checks the packed package as a consumer installs it, and runs both the node and browser tests.

The package check (`bun run test:package`) needs a fresh build. It packs the checkout, installs the tarball with the minimum supported `pixi.js` version into a temporary project, type-checks every public entrypoint against the published declarations, and loads every entrypoint through `require` and `import` under Node with the downloaded Core preloaded. It checks version reporting, shared runtime and factory identity across imports, and typed model, Pixi, motion and expression listeners.

If you only want to run a subset while iterating:

```sh
bun run typecheck
bun run lint
bun run type
bun run typecheck:declarations
bun run build
bun run test:package
bun run test:node
bun run test:browser
```

## Documentation

Use a Python 3.13 virtual environment to build the guide and the API reference.

```sh
python -m pip install -r docs/requirements.txt
bun run doc
```

TypeDoc 0.28.20 calls `minimatch.matchOne`, which was removed in minimatch 11. The Bun patch in
`patches/` uses the public partial-match API during directory traversal. When upgrading TypeDoc,
remove the patch and the `minimatch` override once the new version supports a clean `bun audit`
and `bun run doc` on its own.

## Playground

The playground is both a debugging surface and a manual smoke test for the public API. To run it:

```sh
bun run playground
```

Changes to `playground/index.ts` should be intentional, because the playground is part of the fork's supported validation path.

## Contributing

Contributions are welcome! Please open an issue or submit a pull request if you have any ideas or suggestions.

Before contributing, or better yet, before each commit, please run the following command:

```sh
bun run validate
```
