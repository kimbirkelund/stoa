# Troubleshooting

The app never shows in its window that it refused a plugin. The plugin's "Add"
button is missing, and the reason is in one of two logs. The other plugins are
not affected.

## Where to look

| What was refused                                        | Where it is logged                                                |
| ------------------------------------------------------- | ----------------------------------------------------------------- |
| A plugins directory, a manifest, an id or the main half | The app's main process: the terminal in which you started the app |
| The renderer half or the stylesheet                     | The console of the window's DevTools                              |

There is no log file. To read the first log, start the app from a terminal. The
second is under "Toggle Developer Tools" in the View menu; reload the window if
the message is no longer there.

Every message about a refused plugin begins with `Skipped the plugin`, then
names the plugin's directory in the first log and its id in the second. The
reason follows.

If there is **no message in either**, the app did not find the plugin:

- `--plugin-dir` and `-PluginDir` take the directory that holds the built
  plugin, not the plugin itself. The app says nothing about a directory in which
  it finds no plugin.
- A child directory without a `stoa-plugin.json` is ignored (RPL-33).
- A plugin without a renderer half has no "Add" button to show.

## Messages in the main process

| Message                                                                 | Meaning                                                                                                                                             |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Could not read the plugins directory <path>.`                          | A directory given with `--plugin-dir` does not exist, or cannot be read (RPL-46)                                                                    |
| `Plugin manifest "<field>" …`                                           | The manifest is not valid (RPL-40). For `apiVersion`, see [When the version does not fit](manifest-and-versioning.md#when-the-version-does-not-fit) |
| `Plugin manifest must be a JSON object.`                                | `stoa-plugin.json` is JSON, but holds something else, such as a list                                                                                |
| `Plugin manifest must have "main", "renderer" or both.`                 | The manifest names no half                                                                                                                          |
| A `SyntaxError` about JSON                                              | `stoa-plugin.json` is not JSON                                                                                                                      |
| `The plugin id "<id>" is already in use.`                               | Another plugin with this id came first; see [Two plugins with one id](#two-plugins-with-one-id)                                                     |
| `Cannot find module …`                                                  | The file that `main` names is not there, or the main half imports something that is not (RPL-44)                                                    |
| `Cannot find package '<name>'` …                                        | The main half needs a package that is not in the built plugin. For what a native package needs, see [Native packages](packaging.md#native-packages) |
| `… was compiled against a different Node.js version …`                  | A native package was built for another runtime than Electron; see [Native packages](packaging.md#native-packages)                                   |
| `The main half of plugin "<id>" is not the default export of <file>.`   | Export the plugin with `export default`                                                                                                             |
| `The main half with id "<other>" belongs to a manifest with id "<id>".` | The two must state the same id (RPL-23)                                                                                                             |
| `The activate of plugin "<id>" did not return a contribution.`          | It returned nothing or a promise. Return an object, and do not make `activate` async (RPL-28)                                                       |
| `Plugin "<id>" already has a handler for "<name>".`, or `a listener`    | `activate` registers the same name twice (RPL-24)                                                                                                   |
| `The main half of plugin "<id>" did not load within 10 seconds.`        | See [The 10 second limit](#the-10-second-limit)                                                                                                     |

Any other text is usually an error from your own code, or from Node while it
loaded it.

When one of these happens, the whole plugin is skipped, its renderer half
included.

### While the plugin runs

These are logged in the same place, but the plugin stays loaded:

| Message                                              | Meaning                                                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `Plugin "<id>" has no listener for "<name>".`        | The renderer half used `send` with a name for which the main half has no `host.on`. The message is dropped (RPL-13) |
| `Plugin "<id>" failed in its listener for "<name>".` | The listener threw, or its promise rejected (RPL-25). The error follows                                             |
| `Plugin "<id>" failed to handle a closed window.`    | The same, in a callback given to `host.onClientGone` (RPL-25)                                                       |
| `Could not quit normally.`                           | A `shutdown` rejected, and the app ends its process by force (RPL-20). The errors that follow name the plugin       |

A failed `invoke` is not logged: its promise rejects in the renderer half.

## Messages in the window

| Message                                                                     | Meaning                                                                                                          |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `Failed to fetch dynamically imported module: …`                            | The file that `renderer` names is not there (RPL-45)                                                             |
| `The stylesheet … could not be loaded.`                                     | The file that `stylesheet` names is not there (RPL-45)                                                           |
| `The renderer half of plugin "<id>" is not a default export.`               | Export the plugin with `export default`                                                                          |
| `The renderer half with id "<other>" belongs to a manifest with id "<id>".` | The two must state the same id (RPL-23)                                                                          |
| `The activate of plugin "<id>" did not return a contribution.`              | It returned no object with a `sectionTypes` array, for example because it is async                               |
| `Plugin "<id>" contributes something that is not a section type.`           | One of its section types lacks a string `id` or `label`, a finite `defaultWidth` or a `create` function (RPL-49) |
| `The section type id "<id>" is already in use.`                             | See [Two section types with one id](#two-section-types-with-one-id)                                              |
| `The renderer half of plugin "<id>" did not load within 10 seconds.`        | See [The 10 second limit](#the-10-second-limit)                                                                  |

Then none of the plugin's section types are offered in that window. Its main
half stays active: it was activated before the window opened.

For errors after that, in a section that is already there, see
[When something fails](section-content.md#when-something-fails).

## Two plugins with one id

One is loaded: the first the app comes to (RPL-42, RPL-43). It looks in this
order:

1. the built-in plugins;
2. the `plugins` directory in the user data directory;
3. each `--plugin-dir`, in the order of the arguments.

Within one directory it goes by the names of the child directories. The others
are skipped with a message, whatever their versions. An id stays taken even if
the plugin that has it then fails to load its main half.

If the message is about the plugin you are working on, an installed copy is the
likely cause.

## Two section types with one id

A section type's id must differ from those of all plugins, the built-in ones
included. The renderer half of the later plugin is refused as a whole, with all
its section types (RPL-50). Built-in plugins use `placeholder` and `terminal`.
The ids `tabs` and `sections` are reserved for the app itself, and a renderer
half that uses one is refused in the same way (RPL-57). Begin yours with your
plugin's id to stay clear of others.

## The 10 second limit

Each half has 10 seconds to load (RPL-47, RPL-48). For the main half that is
importing its module; for the renderer half, importing its module and loading
its stylesheet. What usually takes too long is an `await` at the top level of a
module. Start slow work in a handler or in `create` instead.

A slow half also holds up the app. Main halves are imported one after the other
before the first window opens, so each one that hangs delays it by 10 seconds.
Renderer halves load at the same time, and an opened workspace shows nothing
until all of them are done or given up on.

The limit does not cover `activate` itself. That is synchronous, and one that
does not return hangs the app or the window.

## Known limits

These are limits of the app as it is now. The first seven are
[open seeds](../features/plugins/requirements.md#open-seeds-not-yet-specified)
of plugins: nothing is decided about them.

- The user is not told when a plugin is rejected.
- A plugin cannot be reloaded without restarting the app.
- A plugin cannot contribute commands or key bindings.
- Content cannot set its section's title, and is not told when the section is
  collapsed or visible.
- A plugin has no place in the workspace to keep data. What you want to keep,
  your main half has to store itself.
- Main halves are not sandboxed; see
  [What you trust](installing.md#what-you-trust).
- A window keeps its client id when its page is reloaded, so the main half
  cannot tell the new page from the old one.
- Content that reads colours in script is not told that the theme has changed.
  This is an [open seed](../cross-cutting.md#open-seeds-not-yet-specified) of
  theming; see [Read colours in script](theming.md#read-colours-in-script).
- Content cannot ask for another width for its section. This is an
  [open seed](../features/section-deck/requirements.md#open-seeds-not-yet-specified)
  of the section deck; see [A section type](section-content.md#a-section-type).
- Renderer halves are not isolated from each other, from the app, or from the
  main halves of other plugins; see
  [What you trust](installing.md#what-you-trust).
- `shutdown` has no time limit: one that never settles keeps the app from
  quitting. See
  [When the app quits](main-half-and-channel.md#when-the-app-quits).
