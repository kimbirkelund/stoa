# Control endpoint

Feature code: **`CE`** (requirement IDs `RCE-*`; see
[conventions](../../conventions.md)).

The **Control endpoint** is the local address on which a process that holds a
[workspace](../../definitions.md) listens. Its address follows from the
workspace name, so another process can tell whether the workspace is open and
send requests to the process that holds it. It is also what keeps a workspace
from being open in two processes at once
([RWS-6](../workspaces/requirements.md)).

- [Description](description.md) — how the endpoint works (prose, mental model,
  protocol examples).
- [Requirements](requirements.md) — behavioral requirements (`RCE-*`) and open
  seeds.
- [Acceptance scenarios](acceptance/_index.md) — which tier owns which
  requirement, and the system-tier BDD.

Honors the global [constraints](../../constraints.md) (notably C-1 portability),
[cross-cutting requirements](../../cross-cutting.md), and
[definitions](../../definitions.md).
