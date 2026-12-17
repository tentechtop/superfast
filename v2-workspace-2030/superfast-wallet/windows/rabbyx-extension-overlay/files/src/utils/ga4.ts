// Upstream analytics are disabled for the superfast fork.
export const ga4 = {
  fireEvent: async (..._args: any[]) => undefined,
  firePageViewEvent: async (..._args: any[]) => undefined,
  fireErrorEvent: async (..._args: any[]) => undefined,
};
