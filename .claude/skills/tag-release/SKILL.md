---
name: tag-release
description: Create and push a release tag for this repo, for the app or for the platform package `@stoa/plugin-api`. Use whenever the user asks to "tag", "cut a tag", "tag a release", "tag a version", or otherwise create a git tag for a release. Tags here are managed by Nerdbank.GitVersioning — never hand-write them.
---

# Tagging a release

This repo versions with Nerdbank.GitVersioning (nbgv). Do **not** hand-write
version tags — let nbgv create them so the name matches the version file + git
height and the tag format that the file sets.

There are two version files, each with its own tag:

| What                                          | Version file            | Command                              | Tag                     |
| --------------------------------------------- | ----------------------- | ------------------------------------ | ----------------------- |
| The app and the built-in plugins              | `version.json`          | `dotnet nbgv tag`                    | `releases/v{version}`   |
| `@stoa/plugin-api` and the plugin API version | `platform/version.json` | `dotnet nbgv tag --project platform` | `plugin-api/v{version}` |

"Tag a release" without more means the app. Tag the platform only when the user
asks for the platform or `@stoa/plugin-api`.

When asked to tag:

1. Ensure the commit to tag is the current `HEAD` and is already pushed. nbgv
   reads the **committed** version file, not your working tree — commit any
   change to it before tagging, or the old config/version is used.
2. If `dotnet nbgv` is not available, run `dotnet tool restore` first.
3. Create the tag with the command from the table. It prints the created tag
   name, e.g. `releases/v1.0.10-alpha tag created at <sha>.`
4. Push that exact tag:
   ```sh
   git push origin <tag-name>
   ```

To preview the tag name without creating it, add `--what-if` to the command.

## What a tag does

- **`releases/v*`** triggers the Release workflow, which builds and publishes
  installers to a GitHub Release. It gives the app and the manifests of the
  built-in plugins the version that nbgv computes.
- **`plugin-api/v*`** triggers nothing: no workflow packs or publishes the
  platform package. `npm run pack:plugin-api -- --version <version>` packs it
  into `out/plugin-api/`, and publishes nothing.

The height in the platform's version counts only commits that change `platform/`
(`pathFilters`), so the two versions move independently.

The `publicReleaseRefSpec` in `platform/version.json` matches `releases/v*` refs
only, like the one in `version.json`. So nbgv does not treat a `plugin-api/v*`
tag as a public release, and the version it computes there can carry a commit
suffix that the tag name lacks.
