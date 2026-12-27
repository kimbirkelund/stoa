/**
 * A dark theme to review components in. A theme is no more than this: values for the custom properties
 * that the app and its plugins give a default under `:root` (X-3). One it leaves out keeps its default.
 */
export const sampleTheme: Readonly<Record<`--${string}`, string>> = {
  // The platform's tokens.
  '--color-bg': '#16191d',
  '--color-surface': '#1f242a',
  '--color-text': '#e8eaed',
  '--color-text-muted': '#9aa1a9',
  '--color-border': '#333a42',
  '--color-accent': '#5b8def',
  '--color-accent-text': '#0c0f12',
  '--color-danger': '#e06155',

  // The terminal's tokens.
  '--color-terminal-background': '#16191d',
  '--color-terminal-foreground': '#e8eaed',
  '--color-terminal-cursor': '#5b8def',
  '--color-terminal-selection': '#34507d',
  '--color-terminal-black': '#333a42',
  '--color-terminal-red': '#e06155',
  '--color-terminal-green': '#6cc07a',
  '--color-terminal-yellow': '#d9b25f',
  '--color-terminal-blue': '#5b8def',
  '--color-terminal-magenta': '#c58be0',
  '--color-terminal-cyan': '#5bbfcc',
  '--color-terminal-white': '#c9ced4',
  '--color-terminal-bright-black': '#7d858e',
  '--color-terminal-bright-red': '#f0877d',
  '--color-terminal-bright-green': '#8fdb9b',
  '--color-terminal-bright-yellow': '#f0cf86',
  '--color-terminal-bright-blue': '#86adf5',
  '--color-terminal-bright-magenta': '#dcaef0',
  '--color-terminal-bright-cyan': '#86dbe6',
  '--color-terminal-bright-white': '#ffffff'
}
