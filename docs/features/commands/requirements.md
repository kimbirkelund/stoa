# Commands — Requirements

Behavioral requirements for commands (feature code `CM`). See
[conventions](../../conventions.md) for the ID scheme and
[foundations](../../_index.md#foundations) for `C-*`/`X-*`. Terms (command,
scope, registry, window-only command, key command) are defined in
[description](description.md); node, operation, shown `sections` node and add
section in [Workbench](../workbench/description.md).

## Registry

- **RCM-1 (ubiquitous) — Definition.** The system shall define each command by
  an `id`, a `description`, a `scope` (`workspace` or `node`), the `nodeTypes`
  it applies to, its `params` and where it `runsIn` (`backend` or `frontend`).
  Each parameter shall have a `name`, a `type` (`string`, `number` or
  `boolean`), whether it is `required`, and a `description`.
- **RCM-2 (event) — Changes while running.** When a command is registered or
  unregistered while the process runs, the system shall list and run commands
  accordingly from the next request on.
- **RCM-3 (unwanted) — Name not available.** If a command is registered with the
  id `ping`, `commands.list` or `commands.run`, or with the id of a command that
  is registered already, then the registry shall refuse it with an error to the
  one who registers it, and keep what it has.
- **RCM-4 (ubiquitous) — Independent of layouts.** The registry shall treat the
  commands of the layout like those of any other source, and shall learn the
  type of a node only through a function that it is given.

## Listing

- **RCM-5 (event) — List all.** When the endpoint receives `commands.list`
  without a node id, it shall answer with an array of the definitions (RCM-1) of
  all registered commands.
- **RCM-6 (event) — List for a node.** When the endpoint receives
  `commands.list` with a `node`, it shall answer with an array of the
  definitions of the `workspace` commands, and of the `node` commands whose
  `nodeTypes` hold the type of that node.

## Running

- **RCM-7 (event) — Run a command.** When the endpoint receives `commands.run`
  with `{ command, node?, args }`, the system shall run the command with that id
  on that node with those arguments, and answer with the command's result, or
  `null` if it has none.
- **RCM-8 (event) — Workspace command by its id.** When the endpoint receives a
  request that names a `workspace` command directly, the system shall run that
  command with the `args` of the request, as `commands.run` does.
- **RCM-9 (unwanted) — Unknown command.** If `commands.run` names a command that
  is not registered, then the endpoint shall answer with the error code
  `unknown-command`.
- **RCM-10 (unwanted) — Unknown node.** If `commands.list` or `commands.run`
  names a node that does not exist, then the endpoint shall answer with the
  error code `unknown-node`.
- **RCM-11 (unwanted) — Wrong node type.** If a `node` command is run on a node
  whose type is not one of the command's `nodeTypes`, then the endpoint shall
  answer with the error code `wrong-node-type`.
- **RCM-12 (unwanted) — Invalid arguments.** If the arguments of a command do
  not match its declared parameters, a `node` command is requested without a
  node, a `workspace` command is requested with one, or the `args` of
  `commands.list` or `commands.run` do not have their documented form, then the
  endpoint shall answer with the error code `invalid-args`.
- **RCM-13 (ubiquitous) — Order of the checks.** The system shall check that the
  command is registered, that a node is given exactly when the command takes
  one, that the node exists, that its type fits and that the arguments match, in
  this order. It shall answer with the code of the first check that fails, and
  shall run a command only when all of them pass.

## Commands of the workspace

- **RCM-14 (ubiquitous) — Workspace commands.** The system shall have the
  `workspace` commands `workspace.close` (RCE-17), `window.focus` (RCE-16) and
  `layout.get`.
- **RCM-15 (event) — `layout.get`.** When `layout.get` is run, the system shall
  answer with the root node of the layout that the backend holds (RWB-22), with
  its children nested in it as the tree holds them. The answer shall not have
  what the backend keeps beside the tree to give out ids.

## Commands of the layout

- **RCM-16 (ubiquitous) — One command per operation.** The system shall have,
  for each operation of each layout type, a `node` command with the id
  `<type>.<operation>` that applies to nodes of that type, runs in the backend
  and has the description and the parameters of the operation.
- **RCM-17 (event) — Run on the layout.** When a layout command is run, the
  backend shall apply its operation to the layout (RWB-25), whether or not the
  node is selected or shown, and the window shall show the result (RWB-28).
- **RCM-18 (event) — Answer of a layout command.** When a layout command has
  been carried out, the endpoint shall answer `{ changed, created }`: whether
  the layout changed, and the id of the node that the operation added (RWB-33).
  `created` shall be absent when the operation adds none.
- **RCM-19 (unwanted) — Refused operation.** If the layout refuses the operation
  of a layout command (RWB-26), then the endpoint shall answer with the error
  code `refused` and the reason as the message, and the layout shall stay
  unchanged.
- **RCM-20 (event) — Section type not checked.** When `sections.add` is run with
  a section type that does not exist, the system shall add the section, which
  the window shows as one of unknown type (RWB-19).

## Window-only commands

- **RCM-21 (ubiquitous) — Window-only commands.** The system shall have the
  `node` commands `sections.scroll`, `sections.enterContent` and
  `sections.leaveContent`, which apply to `sections` nodes, run in the frontend
  and leave the layout unchanged.
- **RCM-22 (event) — `sections.scroll`.** When `sections.scroll` is run with the
  `direction` `left` or `right`, the window shall scroll the deck once by 40px
  in that direction, or by what is left of its scroll range. If the `direction`
  is another string, then the endpoint shall answer with the error code
  `invalid-args`.
- **RCM-23 (event) — `sections.enterContent`.** When `sections.enterContent` is
  run, the window shall move focus into the content of the deck's focused
  section, to the element that RSD-30 gives. The focused section is here, and in
  RCM-24 and RCM-25, the one that the window treats as focused, which can be the
  add section (RWB-31).
- **RCM-24 (event) — `sections.leaveContent`.** When `sections.leaveContent` is
  run while focus is inside the content of the deck's focused section, the
  window shall move focus to that section's element.
- **RCM-25 (event) — Nothing to do.** When a window-only command finds nothing
  to act on, because the content of the focused section has nothing to enter,
  focus is not inside it or the scroll range ends, the window shall change
  nothing and the endpoint shall answer that the request succeeded.
- **RCM-26 (event) — Before the window is there.** When a window-only command is
  run before the window of the process (RWS-15) is there, the backend shall send
  it to the window as soon as the window has been created, without waiting for
  the workbench in it to listen.
- **RCM-27 (unwanted) — Deck not shown.** If a window-only command names a
  `sections` node that is not the shown one, then the endpoint shall answer with
  the error code `not-shown`.
- **RCM-28 (unwanted) — No answer.** If the window does not answer a window-only
  command within 5 seconds after it was sent to the window, then the endpoint
  shall answer with the error code `timeout`. A command that is sent before the
  workbench in the window listens gets no answer, and so ends this way.
- **RCM-29 (state) — While quitting.** While the process is quitting, the
  endpoint shall answer a window-only command with the error code `quitting`,
  also one that was waiting for the window or for its answer when the process
  started to quit.

## Coverage

- **RCM-30 (ubiquitous) — Key commands have a command.** The system shall map
  each key command of the tab control (RTC-8) and of the section deck (RSD-15)
  to a registered command that stands for the same action.

## Open seeds (not yet specified)

- **Commands from plugins**, which need an agreed addition to the plugin
  contract (see the
  [Plugins](../plugins/requirements.md#open-seeds-not-yet-specified) seeds).
- **Checking the section type** in `sections.add`, which needs the backend to
  know the section types.
- **A command line** that lists and runs commands, and that creates and opens
  workspaces.
