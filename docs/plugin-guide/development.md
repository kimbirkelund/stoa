# The development loop and debugging

During development, a watch build rebuilds the plugin after each change, and you
restart the app to see it. The commands run in two places:

- **In your project**: `npm` scripts. They need only the installed packages.
- **In the checkout of Stoa**: `./build.ps1`, in PowerShell. You need the
  checkout because no released app loads plugins yet; see
  [App releases](manifest-and-versioning.md#app-releases).

## The loop

1. **In your project**, start the watch build and leave it running:

   ```sh
   npm run watch
   ```

   Wait for the first line that says `Built` and the output directory. Until
   then there is no `dist/` for the next step.

2. **In the checkout**, start the app with your plugin:

   ```pwsh
   ./build.ps1 -DoRun -PluginDir <my-plugin>/dist
   ```

   To load several, separate the directories with commas.

3. Change the source. When the watch build says `Built` again, quit the app and
   repeat step 2.

Restart also when you changed only the renderer half. Reloading the window does
load the new `renderer.js`, but leaves the main half and the manifest as they
were, and your main half then has to cope with
[a page that started over](main-half-and-channel.md#when-the-page-is-reloaded).

When a build fails, the watch prints the error and
`Build failed; waiting for a change`, and leaves the last good build in place.
So if a change does not show in the app, look at the watch first. It does not
check types or run tests; `npm run typecheck` and `npm test` do.

The limits of the watch, such as directories behind a symbolic link, are in
[Where plugins come from](../features/plugins/description.md#where-plugins-come-from).

An app started this way uses the same user data directory as an installed one.
It therefore loads the plugins that are installed there too, and an installed
copy of your plugin **wins** from the one you name with `-PluginDir` (RPL-43).
Take the copy out while you work on the plugin; see
[Installing a plugin](installing.md).

## Debug the main half

**In the checkout**, add `-Inspect`:

```pwsh
./build.ps1 -DoRun -Inspect -PluginDir <my-plugin>/dist
```

It opens the inspector of the app's main process on port 5858. Attach a debugger
to `localhost:5858`:

- **Chrome**: open `chrome://inspect`, and add the address under "Configure".
- **VS Code**: use a launch configuration of type `node` with the request
  `attach` and that port.

The build writes source maps, so you set breakpoints in your own `src/main/`.
The app does not wait for a debugger: `activate` has run by the time you attach.
Set breakpoints in what runs later, such as a handler.

What the main half prints with `console.log` appears in the terminal in which
you started the app.

## Debug the renderer half

Open the DevTools of the app's window with "Toggle Developer Tools" in the View
menu. This needs no option. Your `src/renderer/` is under Sources, and what the
renderer half prints is in the Console.

If the plugin does not appear at all, go to
[Troubleshooting](troubleshooting.md).
