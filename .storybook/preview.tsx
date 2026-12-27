import type { Preview, Decorator } from '@storybook/react-vite'
import '@stoa/plugin-api/theme.css'
import { sampleTheme } from './sampleTheme'

// Theme toolbar (X-3): shows every story with the tokens' defaults, or with a sample
// theme's values assigned over them, so components can be reviewed against both.
const withTheme: Decorator = (Story, context) => {
  const theme = context.globals.theme === 'dark' ? sampleTheme : {}
  return (
    <div
      style={{
        ...theme,
        background: 'var(--color-bg)',
        color: 'var(--color-text)',
        padding: 'var(--space-4)',
        minHeight: '100vh',
        fontFamily: 'var(--font-sans)'
      }}
    >
      <Story />
    </div>
  )
}

const preview: Preview = {
  decorators: [withTheme],
  globalTypes: {
    theme: {
      description: 'Active theme',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        items: [
          { value: 'none', title: 'No theme' },
          { value: 'dark', title: 'Sample dark theme' }
        ],
        dynamicTitle: true
      }
    }
  },
  initialGlobals: { theme: 'none' },
  parameters: {
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    a11y: { test: 'todo' },
    // For stories that change the theme while they run.
    sampleTheme
  }
}

export default preview
