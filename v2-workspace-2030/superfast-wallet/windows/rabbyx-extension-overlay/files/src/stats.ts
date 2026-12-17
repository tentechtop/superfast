// Preserve callers without constructing an upstream analytics client.
export default { report: async (..._args: any[]) => undefined };
