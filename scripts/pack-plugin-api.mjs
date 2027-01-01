// Builds the platform package, `@stoa/plugin-api`, and packs it into out/plugin-api/ as the tarball that
// a third party installs:
//
//   node scripts/pack-plugin-api.mjs [--version <semver>]
//
// Without `--version` the package gets the version 0.0.0-dev. Nothing is published.
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { parseArgs } from 'node:util'
import { Extractor, ExtractorConfig, ExtractorLogLevel } from '@microsoft/api-extractor'
import { build } from 'vite'

const repository = fileURLToPath(new URL('..', import.meta.url))
const platform = join(repository, 'platform')
const sourcePackage = JSON.parse(readFileSync(join(platform, 'package.json'), 'utf8'))

const DEFAULT_VERSION = '0.0.0-dev'
const VERSION_PATTERN = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/
const STYLESHEET = './theme.css'

/** The names of the entries that hold code, such as `backend` for `@stoa/plugin-api/backend`. */
export const CODE_ENTRIES = Object.keys(sourcePackage.exports)
  .filter((path) => path !== STYLESHEET)
  .map((path) => path.slice('./'.length))

/** Packs the platform into `outDir`, replacing an earlier tarball. Returns the path of the new one. */
export async function packPluginApi(outDir, { version = DEFAULT_VERSION } = {}) {
  // npm packs a version such as 1.x without complaint.
  if (!VERSION_PATTERN.test(version)) throw new Error(`"${version}" is not a semantic version.`)
  return withWorkDirectory(async (work) => {
    const root = join(work, 'package')
    await bundleEntries(join(root, 'dist'))
    rollUpDeclarations(join(root, 'dist'))
    copyFileSync(join(platform, sourcePackage.exports[STYLESHEET]), join(root, STYLESHEET))
    copyFileSync(join(repository, 'LICENSE'), join(root, 'LICENSE'))
    for (const path of Object.values(sourcePackage.bin)) {
      mkdirSync(dirname(join(root, path)), { recursive: true })
      copyFileSync(join(platform, path), join(root, path))
    }
    writeJson(join(root, 'package.json'), packedManifest(version))

    // Through a shell, because npm is a script on Windows; so nothing variable is on the command line.
    execFileSync('npm pack --ignore-scripts', { cwd: root, shell: true, stdio: 'pipe' })
    const tarball = tarballsIn(root)[0]

    mkdirSync(outDir, { recursive: true })
    for (const earlier of tarballsIn(outDir)) rmSync(join(outDir, earlier))
    copyFileSync(join(root, tarball), join(outDir, tarball))
    return join(outDir, tarball)
  })
}

/**
 * Writes the declarations of each code entry to one file, `<entry>.d.ts` in `outDir`.
 *
 * What an entry takes from another entry stays an import, by package name. With a copy in each file,
 * a type such as `ClientId`, which is unique to its declaration, would differ between the entries.
 *
 * With `reportDir`, also writes a report of the public API of each entry there, `<entry>.api.md`.
 */
export function rollUpDeclarations(outDir, { reportDir } = {}) {
  mkdirSync(outDir, { recursive: true })
  if (reportDir) mkdirSync(reportDir, { recursive: true })
  withWorkDirectory((work) => {
    const types = join(work, 'types')
    emitDeclarations(types)

    // The package as the imports by name find it, in place of the workspace's own.
    const installed = join(work, 'node_modules', sourcePackage.name)
    cpSync(types, join(installed, 'types'), { recursive: true })
    writeJson(join(installed, 'package.json'), {
      name: sourcePackage.name,
      exports: Object.fromEntries(
        CODE_ENTRIES.map((entry) => [`./${entry}`, { types: `./types/src/${entry}/index.d.ts` }])
      )
    })

    for (const entry of CODE_ENTRIES) {
      rollUpEntry(work, types, entry, resolve(outDir), reportDir && resolve(reportDir))
    }
  })
}

function emitDeclarations(outDir) {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
  const project = join(platform, 'tsconfig.build.json')
  execFileSync(process.execPath, [tsc, '-p', project, '--outDir', outDir], { stdio: 'inherit' })

  const entryDirectories = new Map(CODE_ENTRIES.map((entry) => [join(outDir, 'src', entry), entry]))
  for (const path of readdirSync(outDir, { recursive: true })) {
    if (!path.endsWith('.d.ts')) continue
    const file = join(outDir, path)
    const text = readFileSync(file, 'utf8').replace(/(?<=from ')\.[^']*(?=')/g, (specifier) => {
      const entry = entryDirectories.get(resolve(dirname(file), specifier))
      return entry ? `${sourcePackage.name}/${entry}` : specifier
    })
    writeFileSync(file, text)
  }
}

function rollUpEntry(work, types, entry, outDir, reportDir) {
  const config = ExtractorConfig.prepare({
    configObject: {
      projectFolder: work,
      mainEntryPointFilePath: join(types, 'src', entry, 'index.d.ts'),
      compiler: {
        overrideTsconfig: {
          extends: join(repository, 'tsconfig.json'),
          include: [join(types, '**/*.d.ts')]
        }
      },
      apiReport: reportDir
        ? {
            enabled: true,
            reportFileName: entry,
            reportFolder: reportDir,
            reportTempFolder: join(work, 'reports')
          }
        : { enabled: false },
      docModel: { enabled: false },
      tsdocMetadata: { enabled: false },
      dtsRollup: { enabled: true, untrimmedFilePath: join(outDir, `${entry}.d.ts`) },
      newlineKind: 'lf',
      messages: {
        compilerMessageReporting: { default: { logLevel: ExtractorLogLevel.Error } },
        extractorMessageReporting: {
          default: { logLevel: ExtractorLogLevel.Error },
          // The package marks nothing as alpha, beta or public.
          'ae-missing-release-tag': { logLevel: ExtractorLogLevel.None },
          // Found only when there is a report. A missing comment is no reason to have no report.
          'ae-undocumented': { logLevel: ExtractorLogLevel.None },
          // Likewise, and the report then shows it.
          'ae-forgotten-export': { logLevel: ExtractorLogLevel.Error, addToApiReportFile: true }
        },
        // The documentation comments are not written in strict TSDoc; `@since` is not part of it.
        tsdocMessageReporting: { default: { logLevel: ExtractorLogLevel.None } }
      }
    },
    configObjectFullPath: undefined,
    packageJsonFullPath: join(platform, 'package.json')
  })
  const { succeeded } = Extractor.invoke(config, {
    // Writes the report to its folder, instead of failing because it is not there yet.
    localBuild: true,
    messageCallback: (message) => {
      // Progress, and notes on the version of the compiler.
      if (message.category === 'console') message.handled = true
    }
  })
  if (!succeeded) throw new Error(`Rolling up the declarations of "${entry}" failed.`)
}

async function bundleEntries(outDir) {
  const external = ['react', 'react-dom', 'vite', '@vitejs/plugin-react']
  await build({
    root: platform,
    configFile: false,
    envDir: false,
    publicDir: false,
    // Not warnings: an entry with types only gives an empty module.
    logLevel: 'error',
    mode: 'production',
    // Whatever NODE_ENV is, as the development form needs a development build of React.
    oxc: { jsx: { runtime: 'automatic', development: false } },
    build: {
      outDir,
      emptyOutDir: false,
      // Whoever bundles a plugin does that; until then the code is to be read.
      minify: false,
      lib: {
        entry: Object.fromEntries(
          CODE_ENTRIES.map((entry) => [entry, join(platform, sourcePackage.exports[`./${entry}`])])
        ),
        formats: ['es'],
        fileName: (_format, name) => `${name}.js`
      },
      rolldownOptions: {
        external: (id) => external.some((name) => id === name || id.startsWith(`${name}/`))
      }
    }
  })
}

/** The package.json of the packed copy, which names built files where the source's names source. */
function packedManifest(version) {
  const manifest = {
    ...sourcePackage,
    version,
    exports: {
      ...Object.fromEntries(
        CODE_ENTRIES.map((entry) => [
          `./${entry}`,
          { types: `./dist/${entry}.d.ts`, default: `./dist/${entry}.js` }
        ])
      ),
      [STYLESHEET]: STYLESHEET
    }
  }
  delete manifest.private
  delete manifest.devDependencies
  return manifest
}

/**
 * Calls `action` with an empty directory that is removed afterwards. It is inside the repository, so
 * that the types of React are found from it.
 */
function withWorkDirectory(action) {
  const out = join(repository, 'out')
  mkdirSync(out, { recursive: true })
  const work = mkdtempSync(join(out, 'plugin-api-work-'))
  const remove = () => rmSync(work, { recursive: true, force: true })
  let result
  try {
    result = action(work)
  } catch (error) {
    remove()
    throw error
  }
  if (result instanceof Promise) return result.finally(remove)
  remove()
  return result
}

function tarballsIn(directory) {
  return readdirSync(directory).filter((name) => /^stoa-plugin-api-.*\.tgz$/.test(name))
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { version: { type: 'string' } } })
  const tarball = await packPluginApi(join(repository, 'out', 'plugin-api'), values)
  process.stdout.write(`${tarball}\n`)
}
