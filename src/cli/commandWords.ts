/**
 * The first words of the client's commands. They tell a client command from the arguments of the app:
 * in the app itself (RSH-4) and in the launchers in packaging/bin, which repeat them (RCL-36).
 */
export const COMMAND_WORDS: readonly string[] = ['workspaces', 'commands', 'run']
