// superfast does not collect wallet analytics or contact the upstream collector.
export const matomoRequestEvent = async (_data: {
  category: string; action: string; label?: string; value?: number; transport?: any;
}) => undefined;
