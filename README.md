# bio-tools

A toolbench of small apps for work on biological voxel models. Each app is a
plain web page that runs on its own, and can also be hosted as an app inside
[Bldrs Share](https://github.com/bldrs-ai/Share). It follows the layout of
[aec-tools](https://github.com/bldrs-ai/aec-tools).

## Apps

| App | What it does |
|---|---|
| [Xenobot](apps/xenobot/) | Views xenobot designs (`.vxa`) as voxels and plays back simulations (`.history`), reading them with [biovox-vxa](https://github.com/bldrs-ai/biovox-vxa) into [voxgrid](https://github.com/bldrs-ai/voxgrid) data. |

## Layout

```
apps/<id>/
  app.json     the manifest: name, description, entry page, bridge version, permissions
  index.html   the page
  src/main.js  the page's script, bundled to dist/<id>/main.js
  src/*.test.js   unit tests (bun test)
  *.e2e.js        browser tests of the page (Playwright)
  fixtures/       tiny hand-made files for the tests (no lab samples)
tools/build.mjs   builds every app into dist/, with dist/apps.json listing them
tools/serve.mjs   serves dist/
```

## Develop

Needs [Bun](https://bun.sh). The `@bldrs-ai/voxgrid` and `biovox-vxa`
dependencies come from GitHub (`#main`), so `bun install` needs network access
to github.com.

```
bun install
bun run test       # unit tests
bun run serve      # build, then serve dist/ at http://localhost:8090/
bun run test-e2e   # browser tests, desktop and phone sizes
```

## Adding an app

Make `apps/<id>/` with the files above. `bun run build` picks it up by its
`app.json`, which has the same schema as aec-tools':

```json
{
  "name": "Xenobot",
  "description": "One line, shown in the list",
  "entry": "index.html",
  "bridge": 1,
  "permissions": []
}
```

Do not commit lab sample files; use small hand-made fixtures.

## Publishing

`.github/workflows/pages.yml` builds `dist/` and pushes it to the root of
the `gh-pages` branch on every push to `main`. Pages has to be turned on
once in the repository's settings: "Deploy from a branch", `gh-pages`,
`/ (root)`. The branch appears after the first run of either workflow.

`.github/workflows/pr-preview.yml` builds each pull request and serves it at
`https://bldrs-ai.github.io/bio-tools/pr-preview/pr-<number>/`, with the link
in a comment on the pull request.

## Licence

AGPL-3.0 (see LICENSE). The libraries it uses, `@bldrs-ai/voxgrid` and `biovox-vxa`, are MIT. Sample data from other labs keeps its own terms; see the app READMEs.
