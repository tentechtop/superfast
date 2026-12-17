import type StatsReport from '@debank/festats';
/** Preserve upstream call signatures without constructing its reporting SDK. */
export const stats = {
  report: (..._args: Parameters<StatsReport['report']>) => undefined,
};
