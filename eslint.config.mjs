import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import prettier from 'eslint-config-prettier'
import globals from 'globals'

// React code: the app's frontend, and the frontend, renderer and react
// directories of the platform and plugin packages.
const reactFiles = [
  'src/frontend/**/*.{ts,tsx}',
  '{platform,plugins/*}/src/{frontend,renderer,react}/**/*.{ts,tsx}'
]

// Import boundaries between the app, the platform and the plugins; see docs/architecture.md. When
// several blocks configure a rule for the same file, the last one replaces the others, so each file
// must match only one of the boundary blocks below.
const leavesPackage = {
  regex: String.raw`^(?:\./)?\.\./(?:.*/)?(?:src|plugins|platform)/`,
  message:
    'Package boundary: a relative import must stay inside its package. Import the platform by package name; the app and other plugins are off limits. See docs/architecture.md.'
}
const pluginFromPackage = {
  regex: '^stoa-plugin-',
  message:
    'Plugin boundary: neither the platform nor a plugin may import a plugin package. See docs/architecture.md.'
}
const packageByPath = {
  regex: String.raw`^(?:\./)?\.\./(?:.*/)?(?:plugins|platform)/`,
  message:
    'Package boundary: the app imports the platform by package name, never by relative path. See docs/architecture.md.'
}
const pluginFromApp = {
  regex: '^stoa-plugin-',
  message:
    'Plugin boundary: the app imports no plugin package; it loads plugins at runtime. See docs/architecture.md.'
}

const restrictImports = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns }]
})

export default tseslint.config(
  // The projects in examples/ stand alone, with checks of their own.
  {
    ignores: ['out/', 'dist/', '.features-gen/', 'node_modules/', 'storybook-static/', 'examples/']
  },

  // Plain JS recommended for any .js (e.g. this config file).
  js.configs.recommended,

  // Type-aware linting for all TypeScript. projectService resolves each file to
  // the nearest tsconfig (src/, platform/, plugins/, tests/, and the *.config.ts files are covered).
  {
    files: ['**/*.{ts,tsx}'],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ]
    }
  },

  // Frontend: React (browser environment).
  {
    files: reactFiles,
    ...react.configs.flat.recommended,
    settings: { react: { version: 'detect' } },
    languageOptions: {
      ...react.configs.flat.recommended.languageOptions,
      globals: globals.browser
    }
  },
  {
    files: reactFiles,
    ...react.configs.flat['jsx-runtime']
  },
  {
    files: reactFiles,
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs['recommended-latest'].rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }]
    }
  },

  // Backend and preload run in Node.
  {
    files: [
      'src/backend/**/*.ts',
      'src/preload/**/*.ts',
      '{platform,plugins/*}/src/{backend,main}/**/*.ts'
    ],
    languageOptions: { globals: globals.node }
  },

  // Tests run in Node (Playwright host process). Playwright fixtures require
  // the first argument to be a destructuring pattern, which is empty when a
  // fixture uses no other fixtures — allow that specific case.
  {
    files: ['tests/**/*.{ts,cjs}'],
    languageOptions: { globals: globals.node },
    rules: {
      'no-empty-pattern': ['error', { allowObjectPatternsAsParameters: true }]
    }
  },

  // Import boundaries.
  {
    // A fixture plugin stands for a third party's, so it is bound like the built-in ones.
    files: ['{platform,plugins,tests/acceptance/fixtures/*-plugin}/**/*.{js,mjs,cjs,ts,tsx}'],
    rules: restrictImports(leavesPackage, pluginFromPackage)
  },
  {
    files: ['src/**/*.{js,mjs,cjs,ts,tsx}'],
    rules: restrictImports(packageByPath, pluginFromApp)
  },

  // Keep ESLint formatting rules out of the way; Prettier owns formatting.
  prettier
)
