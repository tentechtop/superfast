// Keep the original call sites without creating the upstream analytics client.
export const stats = { report(..._args: unknown[]) {} };
