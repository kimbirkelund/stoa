# Installing a plugin

No released app loads plugins yet; see
[App releases](manifest-and-versioning.md#app-releases). This page describes the app as it is in
the repository, where you start it with `./build.ps1 -DoRun` in a checkout.

## Install, update and remove

There is no command or window for it. The user copies a **built** plugin into the `plugins`
directory of the app's user data directory (RPL-31), and restarts the app:

| System  | Directory                                    |
| ------- | -------------------------------------------- |
| macOS   | `~/Library/Application Support/stoa/plugins` |
| Windows | `%APPDATA%\stoa\plugins`                     |
| Linux   | `~/.config/stoa/plugins`                     |

On Linux, `$XDG_CONFIG_HOME` takes the place of `~/.config` when it is set.

The app does not make the directory; create it the first time. Each plugin has a directory of its
own in it, with `stoa-plugin.json` directly inside:

```text
plugins/
  hello-plugin/
    stoa-plugin.json
    main.js
    …
```

The name of that directory is free, since the app goes by the id in the manifest.

- **To update**, quit the app, replace the plugin's directory and start the app again. Do not leave
  the old version beside the new one: only one of the two is loaded, and not by its version
  (RPL-43).
- **To remove**, quit the app and delete the directory.
- **To try a plugin** without installing it, start the app with `--plugin-dir`, or
  `./build.ps1 -DoRun -PluginDir` in a checkout, and name the directory that holds the plugin's
  directory (RPL-32).

If the plugin does not appear, see [Troubleshooting](troubleshooting.md).

## What you trust

**A plugin's main half runs with the user's full privileges.** It is not sandboxed (RPL-39). It can
read, change and delete every file the user can, start programs and use the network, from the moment
the app starts, whether or not one of its sections is open.

**Trust a plugin with only a renderer half just as much.** It has no Node access itself, but it runs
in the same page as the app and the other plugins. It can see and change what they show, and it can
call their main halves: the `channel` it is given reaches only its own, but the app's bridge in the
page takes the id of any plugin. The main half of the built-in terminal starts whatever command it is
asked to. So a plugin without a main half can run any command as the user too.

The app does not ask before it loads a plugin, does not show what one can do, and does not check who
made it. Whatever is in the plugins directory runs at the next start.

So install only plugins from people you would let run a program on your computer. As an author:

- Say what your main half does, and why the plugin needs one.
- Leave the main half out if you do not need it. That leaves less to go wrong, although it does not
  limit what a plugin could do.
- Treat what arrives over the channel as untrusted, and check it before you use it as a path or a
  command.
