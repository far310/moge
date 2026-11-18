// Never stringify database errors: they may contain resume bodies or encrypted secrets.
export function errorName(error: unknown) {
  return error instanceof Error ? error.name : "UnknownError";
}
