# Commands — Description

An action with a public meaning is a **command**: it is named and described, its
parameters are declared, it can be listed, and it is safe to run from a script.
The **registry** in the backend holds the commands of the process. Other
processes reach them through the
[control endpoint](../control-endpoint/description.md).

## A command

A command is defined by data, so that a client can show it, check it and offer
it without knowing it beforehand:

| Field         | Holds                                                                               |
| ------------- | ----------------------------------------------------------------------------------- |
| `id`          | The dotted name, such as `tabs.select`                                              |
| `description` | What the command does, in a sentence                                                |
| `scope`       | `workspace`: it has no target. `node`: it acts on one node of the layout            |
| `nodeTypes`   | The types of node that a `node` command applies to; empty for a `workspace` command |
| `params`      | The parameters, each with `name`, `type`, `required` and `description`              |
| `runsIn`      | `backend` or `frontend`: the process that carries the command out                   |

The `type` of a parameter is `string`, `number` or `boolean`. The list of
parameters is flat: no parameter holds others.

An id names no fixed level of the layout, such as an outer or inner row. A
command gets the node it acts on, so `tabs.select` serves either row of tabs.

## The registry

Commands are registered and unregistered while the process runs, and a request
sees the registry as it is at that moment. The registry does not know where a
command comes from, nor anything about layouts: the layout's commands are
registered in the same way as any other source's. To learn the type of a node,
it asks a function that it is given.

`ping`, `commands.list` and `commands.run` are requests of the protocol and not
commands. No command can have one of these names.

## Listing

`commands.list` answers with an array of definitions. Without a node, it holds
all commands. With the id of a node, it holds those that can be run there: the
`workspace` commands, and the `node` commands that apply to the node's type.

```
> {"id":1,"command":"commands.list","args":{"node":"tabs-1"}}
< {"id":1,"ok":true,"result":[{"id":"tabs.select","description":"...","scope":"node","nodeTypes":["tabs"],"params":[{"name":"child","type":"string","required":true,"description":"..."}],"runsIn":"backend"}, ...]}
```

## Running

`commands.run` takes `{ command, node?, args }`: the id of the command, the id
of the target node for a `node` command, and the arguments by name.

```
> {"id":2,"command":"commands.run","args":{"command":"sections.add","node":"sections-2","args":{"type":"terminal"}}}
< {"id":2,"ok":true,"result":{"changed":true,"created":"terminal-5"}}
> {"id":3,"command":"commands.run","args":{"command":"tabs.select","node":"sections-2","args":{"child":"x"}}}
< {"id":3,"ok":false,"error":{"code":"wrong-node-type","message":"..."}}
```

A `workspace` command can also be requested by its own id, as in
`{"id":4,"command":"window.focus","args":{}}`. A `node` command cannot, because
such a request names no node.

A request is checked in this order, and the first check that fails gives the
error code:

| Check                                                                    | Code              |
| ------------------------------------------------------------------------ | ----------------- |
| The command is registered                                                | `unknown-command` |
| A node is given for a `node` command, and none for a `workspace` command | `invalid-args`    |
| The node exists                                                          | `unknown-node`    |
| The command applies to the node's type                                   | `wrong-node-type` |
| The arguments match the declared parameters                              | `invalid-args`    |

A command that passes the checks can still fail:

| Code             | Meaning                                                                  |
| ---------------- | ------------------------------------------------------------------------ |
| `refused`        | The layout refused the operation (RWB-26). The message is the reason.    |
| `not-shown`      | A window-only command names a `sections` node that is not the shown one. |
| `timeout`        | The window did not answer a window-only command within 5 seconds.        |
| `quitting`       | The process is quitting, or started to before the window answered.       |
| `command-failed` | The command failed in a way that has no code of its own (RCE-24).        |

## The commands

### Of the workspace

| Command           | Parameters | Runs in   | Effect                                                 | Answer     |
| ----------------- | ---------- | --------- | ------------------------------------------------------ | ---------- |
| `workspace.close` | None       | `backend` | Closes the workspace, which quits the process (RCE-17) | `null`     |
| `window.focus`    | None       | `backend` | Brings the window of the process to the front (RCE-16) | `null`     |
| `layout.get`      | None       | `backend` | None                                                   | The layout |

`layout.get` is how a script finds the ids of the nodes. It answers with the
root node of the layout tree, and each
[container](../workbench/description.md#the-layout) holds its children in its
own entries for them:

```
{"type":"tabs","id":"tabs-0","selectedId":"tabs-1","newTab":{...},"tabs":[
  {"title":"Project 1","node":{"type":"tabs","id":"tabs-1", ...}}]}
```

What the backend keeps beside the tree to give out ids is not in the answer.

### Of the layout

Every [operation](../workbench/description.md#operations) of a layout type is a
command, `<type>.<operation>`. It applies to nodes of that type, runs in the
backend and has the parameters of the operation.

| Command                  | Parameters                                                     | Effect                                                  |
| ------------------------ | -------------------------------------------------------------- | ------------------------------------------------------- |
| `tabs.select`            | `child` string                                                 | Select a tab                                            |
| `tabs.selectPrevious`    | None                                                           | Select the tab before the selected one                  |
| `tabs.selectNext`        | None                                                           | Select the tab after the selected one                   |
| `tabs.add`               | `title` string, optional; `id` string, optional                | Append a tab and select it                              |
| `tabs.close`             | `child` string                                                 | Remove a tab and everything in it                       |
| `tabs.move`              | `child` string; `index` number                                 | Move a tab within its row                               |
| `tabs.rename`            | `child` string; `title` string                                 | Change a tab's title                                    |
| `sections.focus`         | `child` string                                                 | Make a section the focused one                          |
| `sections.focusPrevious` | None                                                           | Make the section before the focused one the focused one |
| `sections.focusNext`     | None                                                           | Make the section after the focused one the focused one  |
| `sections.add`           | `type` string; `width` number, optional; `id` string, optional | Append a section and make it the focused one            |
| `sections.remove`        | `child` string                                                 | Remove a section                                        |
| `sections.move`          | `child` string; `index` number                                 | Move a section within its deck                          |
| `sections.resize`        | `child` string; `width` number                                 | Change a section's width                                |
| `sections.pin`           | `child` string; `pinned` boolean                               | Pin or unpin a section                                  |

The node does not have to be selected or shown. Each of these commands answers
`{ changed, created }`:

- `changed` tells whether the layout is different afterwards. It is `false` when
  there was nothing to do, such as selecting the selected tab.
- `created` is the id of the node that an `add` made, so that a script can
  address what it just added. It is absent for every other operation. For
  `tabs.add` it is the id of the node in the new tab, not of a node deeper
  inside it.

The relative commands stop at the first and the last child, and then answer
`changed: false`. `sections.focusNext` never reaches the
[add section](../workbench/description.md#the-add-section), which has no id and
is not in the layout.

`sections.add` accepts a section type that does not exist, because the backend
does not know the section types. The window then shows the section as one of
unknown type (RWB-19).

### Of the window only

These act on what the window shows and leave the layout unchanged. They apply to
`sections` nodes, run in the frontend and answer `null`.

| Command                 | Parameters                            | Effect                                                                        |
| ----------------------- | ------------------------------------- | ----------------------------------------------------------------------------- |
| `sections.scroll`       | `direction` string, `left` or `right` | Scroll the deck by one step, its smallest keyboard scroll of 40px (RSD-14)    |
| `sections.enterContent` | None                                  | Move focus into the content of the deck's focused section, as by key (RSD-30) |
| `sections.leaveContent` | None                                  | Move focus from that content back to the section, as by key (RSD-31)          |

The node must be the [shown](../workbench/description.md#the-shape-shown)
`sections` node, else the answer is `not-shown`. The focused section is the one
that the window treats as focused, which can be the
[add section](../workbench/description.md#the-add-section):
`sections.enterContent` then moves focus to its first button. If there is
nothing to do, such as content without anything to focus, or the end of the
scroll range, the command succeeds and changes nothing.

The backend waits until the window of the process has been created, sends it the
command and waits 5 seconds for its answer. It does not wait for the workbench
in the window to listen: a command sent before that gets no answer and ends in
`timeout`. A command that is still waiting when the process starts to quit is
answered with `quitting`.

## Key commands

Keys and clicks in the window do not go through the registry. They keep their
own path to the backend and end in the same operations. Each key command of the
[tab control](../tab-control/description.md) and the
[section deck](../section-deck/description.md) stands for a command, so whatever
the keyboard can do, a script can do too:

| Key command                                                                | Command                  |
| -------------------------------------------------------------------------- | ------------------------ |
| `previousOuter`, `previousInner`                                           | `tabs.selectPrevious`    |
| `nextOuter`, `nextInner`                                                   | `tabs.selectNext`        |
| `moveOuterPrevious`, `moveOuterNext`, `moveInnerPrevious`, `moveInnerNext` | `tabs.move`              |
| `close`                                                                    | `tabs.close`             |
| `add`                                                                      | `tabs.add`               |
| `focusPrevious`                                                            | `sections.focusPrevious` |
| `focusNext`                                                                | `sections.focusNext`     |
| `scrollLeft`, `scrollRight`                                                | `sections.scroll`        |
| `enterContent`                                                             | `sections.enterContent`  |
| `leaveContent`                                                             | `sections.leaveContent`  |

The window computes the target of a relative move itself, from what it renders,
and does not send the relative operations. That is why `focusNext` reaches the
add section by key and not by command.

## What is not a command

- **Drag gestures.** `tabs.move`, `sections.move` and `sections.resize` do the
  same.
- **Typing into a terminal.** That is for a command of the terminal plugin,
  later.
- **The default menu** that Electron provides.
- **Creating and opening a workspace.** No process holds the workspace yet, so
  there is no endpoint to ask.
- **Messages between a plugin's own frontend and backend.** They stay on the
  [plugin's channel](../plugins/description.md).
