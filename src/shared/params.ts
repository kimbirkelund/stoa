// The declaration of an operation's parameters, and the check of arguments against it (RWB-26).
// Unit-tested in params.test.ts; no DOM, no React.

export interface ParamSpec {
  name: string
  type: 'string' | 'number' | 'boolean'
  required: boolean
  description: string
}

/** Arguments by parameter name; an optional one that was not given is absent. */
export type Args = Record<string, string | number | boolean>

export type ArgsValidation = { ok: true; args: Args } | { ok: false; message: string }

/** Checks `args`, which may come from another process, against the declared parameters. */
export function validateArgs(params: readonly ParamSpec[], args: unknown): ArgsValidation {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    return { ok: false, message: 'The arguments are not an object.' }
  }
  const given = new Map<string, Args[string]>(
    Object.entries(args).filter(([, value]) => value !== undefined)
  )

  for (const name of given.keys()) {
    if (!params.some((param) => param.name === name)) {
      return { ok: false, message: `There is no parameter "${name}".` }
    }
  }
  for (const { name, type, required } of params) {
    const value: unknown = given.get(name)
    if (value === undefined) {
      if (required) return { ok: false, message: `The argument "${name}" is missing.` }
    } else if (typeof value !== type || (type === 'number' && !Number.isFinite(value))) {
      return { ok: false, message: `The argument "${name}" is not a ${type}.` }
    }
  }
  return { ok: true, args: Object.fromEntries<Args[string]>(given) }
}
