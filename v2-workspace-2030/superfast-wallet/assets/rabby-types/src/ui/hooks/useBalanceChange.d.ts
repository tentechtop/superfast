import { ExplainTxResponse } from '@/background/service/openapi';
export default function useBalanceChange({ balance_change, }: {
    balance_change?: ExplainTxResponse['balance_change'] | null;
}): {
    hasNFTChange: boolean;
    hasTokenChange: boolean;
    noAnyChange: boolean;
    belowBlockIsEmpty: boolean;
    renderBlocks: readonly ["token-bc", "nft-bc"] | readonly ["nft-bc", "token-bc"];
};
