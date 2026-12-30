# Cross-cutting requirements

Behavioral requirements that apply to every feature, not just one. These drive
acceptance tests at the feature level.

- **X-1 (ubiquitous) — Full keyboard navigability.** The system shall be fully
  keyboard-navigable: every operation shall be performable using the keyboard
  alone, except for the rare operation that is inherently graphical in nature.
  Any such exemption shall be explicitly justified. Selection of non-editable
  text is **not** a valid exemption — it shall be keyboard-operable.
- **X-2 (ubiquitous) — Mouse support.** The system shall also support the mouse
  for operations that are not inherently textual in nature.
- **X-3 (event) — Theming.** When the user selects a visual theme, the system
  shall apply it consistently across all views. Components shall derive their
  colors from theme tokens, for which the app or the plugin that owns them
  defines defaults, rather than from hard-coded values; a theme is a set of
  assignments to those tokens, so a theme change requires no per-component work
  in components styled in CSS. Content that reads token values in script may
  keep the earlier ones until it is shown again (RTM-26); see
  [announcing a theme change](#open-seeds-not-yet-specified). _Deferred: themes
  and how they are loaded, selected and persisted are not yet specified (see
  [open seeds](#open-seeds-not-yet-specified)); the token system (defaults under
  `:root`, the shared ones in `platform/src/theme.css`) is the foundation, and
  Storybook exposes a theme toolbar for reviewing components against its sample
  theme._

## Open seeds (not yet specified)

- **Third-party themes** — a theme supplied as a list of key-to-colour mappings.
- **Full restyling** — a supplied stylesheet that restyles the app.
- **Themeable CSS as a public surface** — the app and each plugin documenting
  the variables, classes and structure a theme may rely on.
- **Loading, selecting and persisting themes** — how it is done, and how a theme
  takes precedence over the defaults of the app and of plugins regardless of
  load order.
- **Announcing a theme change** — how the app tells content that reads colours
  in script, such as the [terminal](features/terminal/requirements.md), that the
  theme has changed.
