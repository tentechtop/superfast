/// <reference path="../../isomorphic/types.d.ts" />

import { app } from 'electron';
import { arraify } from '@/isomorphic/array';
import { canoicalizeDappUrl } from '@/isomorphic/url';
import { checkNeedAlertUpgrade } from '@/isomorphic/app-config';
import {
  IS_RUNTIME_PRODUCTION,
  PERSIS_STORE_PREFIX,
} from '../../isomorphic/constants';
import { safeParse, shortStringify } from '../../isomorphic/json';
import { makeStore } from '../utils/store';
import {
  DEFAULT_BLOCKCHAIN_EXPLORERS,
  fetchDynamicConfig,
} from '../utils/fetch';
import { handleIpcMainInvoke } from '../utils/ipcMainEvents';
import { cLog } from '../utils/log';
import { getOptionProxyForAxios } from './desktopApp';
import { pushEventToMainWindowContents } from '../utils/tabbedBrowserWindow';

const SchemaDomainMetas: import('json-schema-typed').JSONSchema = {
  type: 'object',
  properties: {
    alias: { type: 'string' },
    navColorLight: { type: 'string' },
    navColorColor: { type: 'string' },
    faviconURL: { type: 'string' },
  },
};

export const dynamicConfigStore = makeStore<IAppDynamicConfig>({
  name: `${PERSIS_STORE_PREFIX}dynamicConfig`,

  schema: {
    domain_metas: {
      type: 'object',
      patternProperties: {
        '^.+$': SchemaDomainMetas,
      },
      default: {},
    },
    blockchain_explorers: {
      type: 'array',
      items: { type: 'string' },
      default: [],
    },
    special_main_domains: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      default: {},
    },
    app_update: {
      type: 'object',
      properties: {
        force_update: {
          type: 'array',
          items: { type: 'string' },
        },
        /**
         * @description match with semver rules
         */
        alert_upgrade_to_latest: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      default: {},
    },
  },

  serialize: shortStringify,

  deserialize: (data) => safeParse(data, {}),

  watch: true,

  encryptionKey: 'dynamicConfig',
});

// No automatic upstream configuration fetch or force-update policy.
handleIpcMainInvoke('get-app-dynamic-config', () => {
  return {
    dynamicConfig: {
      domain_metas: dynamicConfigStore.get('domain_metas'),
      special_main_domains: dynamicConfigStore.get('special_main_domains'),
    },
  };
});

handleIpcMainInvoke('check-need-alert-upgrade', async () => ({ needAlertUpgrade: false }));

export function getBlockchainExplorers() {
  const set = new Set(DEFAULT_BLOCKCHAIN_EXPLORERS);

  arraify(dynamicConfigStore.get('blockchain_explorers')).forEach((d) => {
    if (d) set.add(d);
  });

  return set;
}

export function isTargetScanLink(targetURL: string | ICanonalizedUrlInfo) {
  const parsedInfo =
    typeof targetURL === 'string' ? canoicalizeDappUrl(targetURL) : targetURL;
  const recordSet = getBlockchainExplorers();

  return (
    recordSet.has(parsedInfo.hostname) ||
    recordSet.has(parsedInfo.secondaryDomain)
  );
}
