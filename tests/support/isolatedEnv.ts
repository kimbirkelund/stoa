import { join } from 'path'

/**
 * The environment for an app under test, which keeps its files in `directory`. Workspace storage goes
 * there, so tests never touch the real ~/.config/stoa. The XDG dirs keep a PowerShell started in the
 * app away from the user's profile and command history (macOS and Linux).
 */
export function isolatedEnv(directory: string) {
  return {
    ...process.env,
    STOA_CONFIG_DIR: directory,
    XDG_CONFIG_HOME: join(directory, 'xdg-config'),
    XDG_DATA_HOME: join(directory, 'xdg-data')
  }
}
