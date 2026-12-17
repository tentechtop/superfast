import React from 'react';
import { DisplayChainWithWhiteLogo } from '@/ui/hooks/useCurrentBalance';
import { Chain } from '@debank/common';
export declare const ChainList: React.FC<{
    isGnosis: boolean;
    gnosisNetworks: Chain[];
    matteredChainBalances: DisplayChainWithWhiteLogo[];
}>;
