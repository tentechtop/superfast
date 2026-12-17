import { CHAINS_ENUM } from '@debank/common';
import { GasLevel, Tx } from 'background/service/openapi';
export interface TestnetChainBase {
    id: number;
    name: string;
    nativeTokenSymbol: string;
    rpcUrl: string;
    scanLink?: string;
    superfast?: {
        cosmosChainId: string;
        restUrl: string;
        cometRpcUrl: string;
    };
}
export interface TestnetChain extends TestnetChainBase {
    nativeTokenAddress: string;
    hex: string;
    network: string;
    enum: CHAINS_ENUM;
    serverId: string;
    nativeTokenLogo: string;
    eip: Record<string, any>;
    nativeTokenDecimals: number;
    scanLink: string;
    isTestnet?: boolean;
    logo: string;
    whiteLogo?: string;
    needEstimateGas?: boolean;
    severity: number;
}
export interface RPCItem {
    url: string;
    enable: boolean;
}
export interface CustomTestnetTokenBase {
    id: string;
    chainId: number;
    symbol: string;
    decimals: number;
}
export interface CustomTestnetToken extends CustomTestnetTokenBase {
    amount: number;
    rawAmount: string;
    logo?: string;
}
export type CutsomTestnetServiceStore = {
    customTestnet: Record<string, TestnetChain>;
    customTokenList: CustomTestnetTokenBase[];
};
declare class CustomTestnetService {
    store: CutsomTestnetServiceStore;
    chains: Record<string, ReturnType<typeof createClientByChain>>;
    logos: Record<string, {
        chain_logo_url: string;
        token_logo_url?: string;
    }>;
    init: () => Promise<void>;
    add: (chain: TestnetChainBase) => Promise<TestnetChain | {
        error: {
            key: string;
            message: string;
            status: string;
        };
    } | {
        error: {
            key: string;
            message: string;
            status?: undefined;
        };
    }>;
    update: (chain: TestnetChainBase) => Promise<TestnetChain | {
        error: {
            key: string;
            message: string;
            status: string;
        };
    } | {
        error: {
            key: string;
            message: string;
            status?: undefined;
        };
    }>;
    _update: (chain: TestnetChainBase, isAdd?: boolean) => Promise<TestnetChain | {
        error: {
            key: string;
            message: string;
            status: string;
        };
    } | {
        error: {
            key: string;
            message: string;
            status?: undefined;
        };
    }>;
    remove: (chainId: number) => void;
    getClient: (chainId: number) => {
        account: undefined;
        batch?: {
            multicall?: boolean | {
                batchSize?: number | undefined;
                wait?: number | undefined;
            } | undefined;
        } | undefined;
        cacheTime: number;
        ccipRead?: false | {
            request?: ((parameters: import("viem").CcipRequestParameters) => Promise<`0x${string}`>) | undefined;
        } | undefined;
        chain: {
            blockExplorers?: {
                [key: string]: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
                default: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
            } | undefined;
            contracts?: {
                [x: string]: import("viem").ChainContract | {
                    [sourceId: number]: import("viem").ChainContract | undefined;
                } | undefined;
                ensRegistry?: import("viem").ChainContract | undefined;
                ensUniversalResolver?: import("viem").ChainContract | undefined;
                multicall3?: import("viem").ChainContract | undefined;
            } | undefined;
            id: number;
            name: string;
            nativeCurrency: {
                readonly symbol: string;
                readonly name: string;
                readonly decimals: 18;
            };
            rpcUrls: {
                readonly default: {
                    readonly http: readonly [string];
                };
            };
            sourceId?: number | undefined;
            testnet?: boolean | undefined;
            custom?: Record<string, unknown> | undefined;
            fees?: import("viem").ChainFees<undefined> | undefined;
            formatters?: undefined;
            serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
        };
        key: string;
        name: string;
        pollingInterval: number;
        request: import("viem").EIP1193RequestFn<[{
            Method: "web3_clientVersion";
            Parameters?: undefined;
            ReturnType: string;
        }, {
            Method: "web3_sha3";
            Parameters: [data: `0x${string}`];
            ReturnType: string;
        }, {
            Method: "net_listening";
            Parameters?: undefined;
            ReturnType: boolean;
        }, {
            Method: "net_peerCount";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "net_version";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_blobBaseFee";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_blockNumber";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_call";
            Parameters: [transaction: import("viem").ExactPartial<import("viem").RpcTransactionRequest>] | [transaction: import("viem").ExactPartial<import("viem").RpcTransactionRequest>, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier] | [transaction: import("viem").ExactPartial<import("viem").RpcTransactionRequest>, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier, stateOverrideSet: import("viem").RpcStateOverride];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_chainId";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_coinbase";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_estimateGas";
            Parameters: [transaction: import("viem").RpcTransactionRequest] | [transaction: import("viem").RpcTransactionRequest, block: `0x${string}` | import("viem").BlockTag] | [transaction: import("viem").RpcTransactionRequest, block: `0x${string}` | import("viem").BlockTag, stateOverride: import("viem").RpcStateOverride];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_feeHistory";
            Parameters: [blockCount: `0x${string}`, newestBlock: `0x${string}` | import("viem").BlockTag, rewardPercentiles: number[] | undefined];
            ReturnType: import("viem").RpcFeeHistory;
        }, {
            Method: "eth_gasPrice";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_getBalance";
            Parameters: [address: `0x${string}`, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_getBlockByHash";
            Parameters: [hash: `0x${string}`, includeTransactionObjects: boolean];
            ReturnType: import("viem").RpcBlock | null;
        }, {
            Method: "eth_getBlockByNumber";
            Parameters: [block: `0x${string}` | import("viem").BlockTag, includeTransactionObjects: boolean];
            ReturnType: import("viem").RpcBlock | null;
        }, {
            Method: "eth_getBlockTransactionCountByHash";
            Parameters: [hash: `0x${string}`];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_getBlockTransactionCountByNumber";
            Parameters: [block: `0x${string}` | import("viem").BlockTag];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_getCode";
            Parameters: [address: `0x${string}`, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_getFilterChanges";
            Parameters: [filterId: `0x${string}`];
            ReturnType: `0x${string}`[] | import("viem").RpcLog[];
        }, {
            Method: "eth_getFilterLogs";
            Parameters: [filterId: `0x${string}`];
            ReturnType: import("viem").RpcLog[];
        }, {
            Method: "eth_getLogs";
            Parameters: [{
                address?: `0x${string}` | `0x${string}`[] | undefined;
                topics?: import("viem").LogTopic[] | undefined;
            } & ({
                fromBlock?: `0x${string}` | import("viem").BlockTag | undefined;
                toBlock?: `0x${string}` | import("viem").BlockTag | undefined;
                blockHash?: undefined;
            } | {
                fromBlock?: undefined;
                toBlock?: undefined;
                blockHash?: `0x${string}` | undefined;
            })];
            ReturnType: import("viem").RpcLog[];
        }, {
            Method: "eth_getProof";
            Parameters: [address: `0x${string}`, storageKeys: `0x${string}`[], block: `0x${string}` | import("viem").BlockTag];
            ReturnType: import("viem").RpcProof;
        }, {
            Method: "eth_getStorageAt";
            Parameters: [address: `0x${string}`, index: `0x${string}`, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_getTransactionByBlockHashAndIndex";
            Parameters: [hash: `0x${string}`, index: `0x${string}`];
            ReturnType: import("viem").RpcTransaction | null;
        }, {
            Method: "eth_getTransactionByBlockNumberAndIndex";
            Parameters: [block: `0x${string}` | import("viem").BlockTag, index: `0x${string}`];
            ReturnType: import("viem").RpcTransaction | null;
        }, {
            Method: "eth_getTransactionByHash";
            Parameters: [hash: `0x${string}`];
            ReturnType: import("viem").RpcTransaction | null;
        }, {
            Method: "eth_getTransactionCount";
            Parameters: [address: `0x${string}`, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_getTransactionReceipt";
            Parameters: [hash: `0x${string}`];
            ReturnType: import("viem").RpcTransactionReceipt | null;
        }, {
            Method: "eth_getUncleByBlockHashAndIndex";
            Parameters: [hash: `0x${string}`, index: `0x${string}`];
            ReturnType: import("viem").RpcUncle | null;
        }, {
            Method: "eth_getUncleByBlockNumberAndIndex";
            Parameters: [block: `0x${string}` | import("viem").BlockTag, index: `0x${string}`];
            ReturnType: import("viem").RpcUncle | null;
        }, {
            Method: "eth_getUncleCountByBlockHash";
            Parameters: [hash: `0x${string}`];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_getUncleCountByBlockNumber";
            Parameters: [block: `0x${string}` | import("viem").BlockTag];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_maxPriorityFeePerGas";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_newBlockFilter";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_newFilter";
            Parameters: [filter: {
                fromBlock?: `0x${string}` | import("viem").BlockTag | undefined;
                toBlock?: `0x${string}` | import("viem").BlockTag | undefined;
                address?: `0x${string}` | `0x${string}`[] | undefined;
                topics?: import("viem").LogTopic[] | undefined;
            }];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_newPendingTransactionFilter";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_protocolVersion";
            Parameters?: undefined;
            ReturnType: string;
        }, {
            Method: "eth_sendRawTransaction";
            Parameters: [signedTransaction: `0x${string}`];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_uninstallFilter";
            Parameters: [filterId: `0x${string}`];
            ReturnType: boolean;
        }, {
            Method: "eth_accounts";
            Parameters?: undefined;
            ReturnType: `0x${string}`[];
        }, {
            Method: "eth_chainId";
            Parameters?: undefined;
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_estimateGas";
            Parameters: [transaction: import("viem").RpcTransactionRequest] | [transaction: import("viem").RpcTransactionRequest, block: `0x${string}` | import("viem").BlockTag] | [transaction: import("viem").RpcTransactionRequest, block: `0x${string}` | import("viem").BlockTag, stateOverride: import("viem").RpcStateOverride];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_requestAccounts";
            Parameters?: undefined;
            ReturnType: `0x${string}`[];
        }, {
            Method: "eth_sendTransaction";
            Parameters: [transaction: import("viem").RpcTransactionRequest];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_sendRawTransaction";
            Parameters: [signedTransaction: `0x${string}`];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_sign";
            Parameters: [address: `0x${string}`, data: `0x${string}`];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_signTransaction";
            Parameters: [request: import("viem").RpcTransactionRequest];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_signTypedData_v4";
            Parameters: [address: `0x${string}`, message: string];
            ReturnType: `0x${string}`;
        }, {
            Method: "eth_syncing";
            Parameters?: undefined;
            ReturnType: false | import("viem").NetworkSync;
        }, {
            Method: "personal_sign";
            Parameters: [data: `0x${string}`, address: `0x${string}`];
            ReturnType: `0x${string}`;
        }, {
            Method: "wallet_addEthereumChain";
            Parameters: [chain: import("viem").AddEthereumChainParameter];
            ReturnType: null;
        }, {
            Method: "wallet_getCallsStatus";
            Parameters?: [string] | undefined;
            ReturnType: import("viem").WalletGetCallsStatusReturnType<`0x${string}`, `0x${string}`>;
        }, {
            Method: "wallet_getCapabilities";
            Parameters?: [`0x${string}`] | undefined;
            ReturnType: {
                [x: `0x${string}`]: import("viem").WalletCapabilities;
            };
        }, {
            Method: "wallet_getPermissions";
            Parameters?: undefined;
            ReturnType: import("viem").WalletPermission[];
        }, {
            Method: "wallet_grantPermissions";
            Parameters?: [import("viem").WalletGrantPermissionsParameters] | undefined;
            ReturnType: {
                expiry: number;
                factory?: `0x${string}` | undefined;
                factoryData?: string | undefined;
                grantedPermissions: readonly {
                    data: unknown;
                    policies: readonly {
                        data: unknown;
                        type: string;
                    }[];
                    required?: boolean | undefined;
                    type: string;
                }[];
                permissionsContext: string;
                signerData?: {
                    userOpBuilder?: `0x${string}` | undefined;
                    submitToAddress?: `0x${string}` | undefined;
                } | undefined;
            };
        }, {
            Method: "wallet_requestPermissions";
            Parameters: [permissions: {
                eth_accounts: Record<string, any>;
            }];
            ReturnType: import("viem").WalletPermission[];
        }, {
            Method: "wallet_revokePermissions";
            Parameters: [permissions: {
                eth_accounts: Record<string, any>;
            }];
            ReturnType: null;
        }, {
            Method: "wallet_sendCalls";
            Parameters?: import("viem").WalletSendCallsParameters<import("viem").WalletCapabilities, `0x${string}`, `0x${string}`> | undefined;
            ReturnType: string;
        }, {
            Method: "wallet_showCallsStatus";
            Parameters?: [string] | undefined;
            ReturnType: void;
        }, {
            Method: "wallet_switchEthereumChain";
            Parameters: [chain: {
                chainId: string;
            }];
            ReturnType: null;
        }, {
            Method: "wallet_watchAsset";
            Parameters: import("viem").WatchAssetParams;
            ReturnType: boolean;
        }]>;
        transport: import("viem").TransportConfig<"http", import("viem").EIP1193RequestFn> & {
            fetchOptions?: Omit<RequestInit, "body"> | undefined;
            url?: string | undefined;
        };
        type: string;
        uid: string;
        extend: <const client extends {
            [x: string]: unknown;
            account?: undefined;
            batch?: undefined;
            cacheTime?: undefined;
            ccipRead?: undefined;
            chain?: undefined;
            key?: undefined;
            name?: undefined;
            pollingInterval?: undefined;
            request?: undefined;
            transport?: undefined;
            type?: undefined;
            uid?: undefined;
        } & import("viem").ExactPartial<Pick<import("viem").PublicActions<(options: any) => {
            request: import("viem").EIP1193RequestFn;
            config: import("viem").TransportConfig<"http", import("viem").EIP1193RequestFn>;
            value?: {
                fetchOptions?: Omit<RequestInit, "body"> | undefined;
                url?: string | undefined;
            } | undefined;
        }, {
            blockExplorers?: {
                [key: string]: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
                default: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
            } | undefined;
            contracts?: {
                [x: string]: import("viem").ChainContract | {
                    [sourceId: number]: import("viem").ChainContract | undefined;
                } | undefined;
                ensRegistry?: import("viem").ChainContract | undefined;
                ensUniversalResolver?: import("viem").ChainContract | undefined;
                multicall3?: import("viem").ChainContract | undefined;
            } | undefined;
            id: number;
            name: string;
            nativeCurrency: {
                readonly symbol: string;
                readonly name: string;
                readonly decimals: 18;
            };
            rpcUrls: {
                readonly default: {
                    readonly http: readonly [string];
                };
            };
            sourceId?: number | undefined;
            testnet?: boolean | undefined;
            custom?: Record<string, unknown> | undefined;
            fees?: import("viem").ChainFees<undefined> | undefined;
            formatters?: undefined;
            serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
        }, undefined>, "call" | "createContractEventFilter" | "createEventFilter" | "estimateContractGas" | "estimateGas" | "getBlock" | "getBlockNumber" | "getChainId" | "getContractEvents" | "getEnsText" | "getFilterChanges" | "getGasPrice" | "getLogs" | "getTransaction" | "getTransactionCount" | "getTransactionReceipt" | "prepareTransactionRequest" | "readContract" | "sendRawTransaction" | "simulateContract" | "uninstallFilter" | "watchBlockNumber" | "watchContractEvent"> & Pick<import("viem").WalletActions<{
            blockExplorers?: {
                [key: string]: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
                default: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
            } | undefined;
            contracts?: {
                [x: string]: import("viem").ChainContract | {
                    [sourceId: number]: import("viem").ChainContract | undefined;
                } | undefined;
                ensRegistry?: import("viem").ChainContract | undefined;
                ensUniversalResolver?: import("viem").ChainContract | undefined;
                multicall3?: import("viem").ChainContract | undefined;
            } | undefined;
            id: number;
            name: string;
            nativeCurrency: {
                readonly symbol: string;
                readonly name: string;
                readonly decimals: 18;
            };
            rpcUrls: {
                readonly default: {
                    readonly http: readonly [string];
                };
            };
            sourceId?: number | undefined;
            testnet?: boolean | undefined;
            custom?: Record<string, unknown> | undefined;
            fees?: import("viem").ChainFees<undefined> | undefined;
            formatters?: undefined;
            serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
        }, undefined>, "sendTransaction" | "writeContract">>>(fn: (client: import("viem").Client<(options: any) => {
            request: import("viem").EIP1193RequestFn;
            config: import("viem").TransportConfig<"http", import("viem").EIP1193RequestFn>;
            value?: {
                fetchOptions?: Omit<RequestInit, "body"> | undefined;
                url?: string | undefined;
            } | undefined;
        }, {
            blockExplorers?: {
                [key: string]: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
                default: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
            } | undefined;
            contracts?: {
                [x: string]: import("viem").ChainContract | {
                    [sourceId: number]: import("viem").ChainContract | undefined;
                } | undefined;
                ensRegistry?: import("viem").ChainContract | undefined;
                ensUniversalResolver?: import("viem").ChainContract | undefined;
                multicall3?: import("viem").ChainContract | undefined;
            } | undefined;
            id: number;
            name: string;
            nativeCurrency: {
                readonly symbol: string;
                readonly name: string;
                readonly decimals: 18;
            };
            rpcUrls: {
                readonly default: {
                    readonly http: readonly [string];
                };
            };
            sourceId?: number | undefined;
            testnet?: boolean | undefined;
            custom?: Record<string, unknown> | undefined;
            fees?: import("viem").ChainFees<undefined> | undefined;
            formatters?: undefined;
            serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
        }, undefined, undefined, {
            [x: string]: unknown;
            account?: undefined;
            batch?: undefined;
            cacheTime?: undefined;
            ccipRead?: undefined;
            chain?: undefined;
            key?: undefined;
            name?: undefined;
            pollingInterval?: undefined;
            request?: undefined;
            transport?: undefined;
            type?: undefined;
            uid?: undefined;
        } | undefined>) => client) => import("viem").Client<(options: any) => {
            request: import("viem").EIP1193RequestFn;
            config: import("viem").TransportConfig<"http", import("viem").EIP1193RequestFn>;
            value?: {
                fetchOptions?: Omit<RequestInit, "body"> | undefined;
                url?: string | undefined;
            } | undefined;
        }, {
            blockExplorers?: {
                [key: string]: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
                default: {
                    name: string;
                    url: string;
                    apiUrl?: string | undefined;
                };
            } | undefined;
            contracts?: {
                [x: string]: import("viem").ChainContract | {
                    [sourceId: number]: import("viem").ChainContract | undefined;
                } | undefined;
                ensRegistry?: import("viem").ChainContract | undefined;
                ensUniversalResolver?: import("viem").ChainContract | undefined;
                multicall3?: import("viem").ChainContract | undefined;
            } | undefined;
            id: number;
            name: string;
            nativeCurrency: {
                readonly symbol: string;
                readonly name: string;
                readonly decimals: 18;
            };
            rpcUrls: {
                readonly default: {
                    readonly http: readonly [string];
                };
            };
            sourceId?: number | undefined;
            testnet?: boolean | undefined;
            custom?: Record<string, unknown> | undefined;
            fees?: import("viem").ChainFees<undefined> | undefined;
            formatters?: undefined;
            serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
        }, undefined, undefined, { [K in keyof client]: client[K]; }>;
    };
    getList: () => TestnetChain[];
    getTransactionReceipt: ({ chainId, hash, }: {
        chainId: number;
        hash: string;
    }) => Promise<{
        status: string;
        blobGasPrice?: bigint | undefined;
        blobGasUsed?: bigint | undefined;
        blockHash: `0x${string}`;
        blockNumber: bigint;
        contractAddress: `0x${string}` | null | undefined;
        cumulativeGasUsed: bigint;
        effectiveGasPrice: bigint;
        from: `0x${string}`;
        gasUsed: bigint;
        logs: import("viem").Log<bigint, number, false>[];
        logsBloom: `0x${string}`;
        root?: `0x${string}` | undefined;
        to: `0x${string}` | null;
        transactionHash: `0x${string}`;
        transactionIndex: number;
        type: import("viem").TransactionType;
    }>;
    getTx: ({ hash, chainId }: {
        chainId: number;
        hash: string;
    }) => Promise<{
        hash: `0x${string}`;
        code: number;
        status: number;
        gas_used: number;
        token: import("background/service/openapi").TokenItem;
        blobGasPrice?: bigint | undefined;
        blobGasUsed?: bigint | undefined;
        blockHash: `0x${string}`;
        blockNumber: bigint;
        contractAddress: `0x${string}` | null | undefined;
        cumulativeGasUsed: bigint;
        effectiveGasPrice: bigint;
        from: `0x${string}`;
        gasUsed: bigint;
        logs: import("viem").Log<bigint, number, false>[];
        logsBloom: `0x${string}`;
        root?: `0x${string}` | undefined;
        to: `0x${string}` | null;
        transactionHash: `0x${string}`;
        transactionIndex: number;
        type: import("viem").TransactionType;
    } | {
        hash: string;
        code: number;
        status: number;
        gas_used: number;
        token: import("background/service/openapi").TokenItem;
    }>;
    getTransactionCount: ({ address, blockTag, chainId, }: {
        address: string;
        blockTag: 'latest' | 'earliest' | 'pending' | 'safe' | 'finalized';
        chainId: number;
    }) => Promise<number>;
    estimateGas: ({ address, tx, chainId, }: {
        address: string;
        tx: Tx;
        chainId: number;
    }) => Promise<string>;
    getGasPrice: (chainId: number) => Promise<string>;
    getBlockGasLimit: (chainId: number) => Promise<string>;
    getGasMarket: ({ chainId, custom, }: {
        chainId: number;
        custom?: number | undefined;
    }) => Promise<GasLevel[]>;
    addToken: (params: CustomTestnetTokenBase) => void;
    removeToken: (params: CustomTestnetTokenBase) => void;
    hasToken: (params: Pick<CustomTestnetTokenBase, 'id' | 'chainId'>) => boolean;
    getToken: ({ chainId, address, tokenId, }: {
        chainId: number;
        address: string;
        tokenId?: string | null | undefined;
    }) => Promise<CustomTestnetToken>;
    getBalance: ({ chainId, address, tokenId, }: {
        chainId: number;
        address: string;
        tokenId?: string | null | undefined;
    }) => Promise<bigint>;
    getTokenInfo: ({ chainId, tokenId, }: {
        chainId: number;
        tokenId?: string | null | undefined;
    }) => Promise<CustomTestnetTokenBase>;
    getTokenList: ({ address, chainId, q, isRemote, }: {
        address: string;
        chainId?: number | undefined;
        q?: string | undefined;
        isRemote?: boolean | undefined;
    }) => Promise<CustomTestnetToken[]>;
    getTokenWithBalance: ({ address, chainId, q, isRemote, }: {
        address: string;
        chainId?: number | undefined;
        q?: string | undefined;
        isRemote?: boolean | undefined;
    }) => Promise<CustomTestnetToken[]>;
    syncChainList: () => void;
    fetchLogos: () => Promise<Record<string, {
        chain_logo_url: string;
        token_logo_url?: string | undefined;
    }>>;
    setCustomRPC: ({ chainId, url }: {
        chainId: number;
        url: string;
    }) => void;
    removeCustomRPC: (chainId: number) => void;
}
export declare const customTestnetService: CustomTestnetService;
declare const createClientByChain: (chain: TestnetChainBase) => {
    account: undefined;
    batch?: {
        multicall?: boolean | {
            batchSize?: number | undefined;
            wait?: number | undefined;
        } | undefined;
    } | undefined;
    cacheTime: number;
    ccipRead?: false | {
        request?: ((parameters: import("viem").CcipRequestParameters) => Promise<`0x${string}`>) | undefined;
    } | undefined;
    chain: {
        blockExplorers?: {
            [key: string]: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
            default: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
        } | undefined;
        contracts?: {
            [x: string]: import("viem").ChainContract | {
                [sourceId: number]: import("viem").ChainContract | undefined;
            } | undefined;
            ensRegistry?: import("viem").ChainContract | undefined;
            ensUniversalResolver?: import("viem").ChainContract | undefined;
            multicall3?: import("viem").ChainContract | undefined;
        } | undefined;
        id: number;
        name: string;
        nativeCurrency: {
            readonly symbol: string;
            readonly name: string;
            readonly decimals: 18;
        };
        rpcUrls: {
            readonly default: {
                readonly http: readonly [string];
            };
        };
        sourceId?: number | undefined;
        testnet?: boolean | undefined;
        custom?: Record<string, unknown> | undefined;
        fees?: import("viem").ChainFees<undefined> | undefined;
        formatters?: undefined;
        serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
    };
    key: string;
    name: string;
    pollingInterval: number;
    request: import("viem").EIP1193RequestFn<[{
        Method: "web3_clientVersion";
        Parameters?: undefined;
        ReturnType: string;
    }, {
        Method: "web3_sha3";
        Parameters: [data: `0x${string}`];
        ReturnType: string;
    }, {
        Method: "net_listening";
        Parameters?: undefined;
        ReturnType: boolean;
    }, {
        Method: "net_peerCount";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "net_version";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_blobBaseFee";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_blockNumber";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_call";
        Parameters: [transaction: import("viem").ExactPartial<import("viem").RpcTransactionRequest>] | [transaction: import("viem").ExactPartial<import("viem").RpcTransactionRequest>, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier] | [transaction: import("viem").ExactPartial<import("viem").RpcTransactionRequest>, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier, stateOverrideSet: import("viem").RpcStateOverride];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_chainId";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_coinbase";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_estimateGas";
        Parameters: [transaction: import("viem").RpcTransactionRequest] | [transaction: import("viem").RpcTransactionRequest, block: `0x${string}` | import("viem").BlockTag] | [transaction: import("viem").RpcTransactionRequest, block: `0x${string}` | import("viem").BlockTag, stateOverride: import("viem").RpcStateOverride];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_feeHistory";
        Parameters: [blockCount: `0x${string}`, newestBlock: `0x${string}` | import("viem").BlockTag, rewardPercentiles: number[] | undefined];
        ReturnType: import("viem").RpcFeeHistory;
    }, {
        Method: "eth_gasPrice";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_getBalance";
        Parameters: [address: `0x${string}`, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_getBlockByHash";
        Parameters: [hash: `0x${string}`, includeTransactionObjects: boolean];
        ReturnType: import("viem").RpcBlock | null;
    }, {
        Method: "eth_getBlockByNumber";
        Parameters: [block: `0x${string}` | import("viem").BlockTag, includeTransactionObjects: boolean];
        ReturnType: import("viem").RpcBlock | null;
    }, {
        Method: "eth_getBlockTransactionCountByHash";
        Parameters: [hash: `0x${string}`];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_getBlockTransactionCountByNumber";
        Parameters: [block: `0x${string}` | import("viem").BlockTag];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_getCode";
        Parameters: [address: `0x${string}`, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_getFilterChanges";
        Parameters: [filterId: `0x${string}`];
        ReturnType: `0x${string}`[] | import("viem").RpcLog[];
    }, {
        Method: "eth_getFilterLogs";
        Parameters: [filterId: `0x${string}`];
        ReturnType: import("viem").RpcLog[];
    }, {
        Method: "eth_getLogs";
        Parameters: [{
            address?: `0x${string}` | `0x${string}`[] | undefined;
            topics?: import("viem").LogTopic[] | undefined;
        } & ({
            fromBlock?: `0x${string}` | import("viem").BlockTag | undefined;
            toBlock?: `0x${string}` | import("viem").BlockTag | undefined;
            blockHash?: undefined;
        } | {
            fromBlock?: undefined;
            toBlock?: undefined;
            blockHash?: `0x${string}` | undefined;
        })];
        ReturnType: import("viem").RpcLog[];
    }, {
        Method: "eth_getProof";
        Parameters: [address: `0x${string}`, storageKeys: `0x${string}`[], block: `0x${string}` | import("viem").BlockTag];
        ReturnType: import("viem").RpcProof;
    }, {
        Method: "eth_getStorageAt";
        Parameters: [address: `0x${string}`, index: `0x${string}`, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_getTransactionByBlockHashAndIndex";
        Parameters: [hash: `0x${string}`, index: `0x${string}`];
        ReturnType: import("viem").RpcTransaction | null;
    }, {
        Method: "eth_getTransactionByBlockNumberAndIndex";
        Parameters: [block: `0x${string}` | import("viem").BlockTag, index: `0x${string}`];
        ReturnType: import("viem").RpcTransaction | null;
    }, {
        Method: "eth_getTransactionByHash";
        Parameters: [hash: `0x${string}`];
        ReturnType: import("viem").RpcTransaction | null;
    }, {
        Method: "eth_getTransactionCount";
        Parameters: [address: `0x${string}`, block: `0x${string}` | import("viem").BlockTag | import("viem").RpcBlockIdentifier];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_getTransactionReceipt";
        Parameters: [hash: `0x${string}`];
        ReturnType: import("viem").RpcTransactionReceipt | null;
    }, {
        Method: "eth_getUncleByBlockHashAndIndex";
        Parameters: [hash: `0x${string}`, index: `0x${string}`];
        ReturnType: import("viem").RpcUncle | null;
    }, {
        Method: "eth_getUncleByBlockNumberAndIndex";
        Parameters: [block: `0x${string}` | import("viem").BlockTag, index: `0x${string}`];
        ReturnType: import("viem").RpcUncle | null;
    }, {
        Method: "eth_getUncleCountByBlockHash";
        Parameters: [hash: `0x${string}`];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_getUncleCountByBlockNumber";
        Parameters: [block: `0x${string}` | import("viem").BlockTag];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_maxPriorityFeePerGas";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_newBlockFilter";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_newFilter";
        Parameters: [filter: {
            fromBlock?: `0x${string}` | import("viem").BlockTag | undefined;
            toBlock?: `0x${string}` | import("viem").BlockTag | undefined;
            address?: `0x${string}` | `0x${string}`[] | undefined;
            topics?: import("viem").LogTopic[] | undefined;
        }];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_newPendingTransactionFilter";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_protocolVersion";
        Parameters?: undefined;
        ReturnType: string;
    }, {
        Method: "eth_sendRawTransaction";
        Parameters: [signedTransaction: `0x${string}`];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_uninstallFilter";
        Parameters: [filterId: `0x${string}`];
        ReturnType: boolean;
    }, {
        Method: "eth_accounts";
        Parameters?: undefined;
        ReturnType: `0x${string}`[];
    }, {
        Method: "eth_chainId";
        Parameters?: undefined;
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_estimateGas";
        Parameters: [transaction: import("viem").RpcTransactionRequest] | [transaction: import("viem").RpcTransactionRequest, block: `0x${string}` | import("viem").BlockTag] | [transaction: import("viem").RpcTransactionRequest, block: `0x${string}` | import("viem").BlockTag, stateOverride: import("viem").RpcStateOverride];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_requestAccounts";
        Parameters?: undefined;
        ReturnType: `0x${string}`[];
    }, {
        Method: "eth_sendTransaction";
        Parameters: [transaction: import("viem").RpcTransactionRequest];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_sendRawTransaction";
        Parameters: [signedTransaction: `0x${string}`];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_sign";
        Parameters: [address: `0x${string}`, data: `0x${string}`];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_signTransaction";
        Parameters: [request: import("viem").RpcTransactionRequest];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_signTypedData_v4";
        Parameters: [address: `0x${string}`, message: string];
        ReturnType: `0x${string}`;
    }, {
        Method: "eth_syncing";
        Parameters?: undefined;
        ReturnType: false | import("viem").NetworkSync;
    }, {
        Method: "personal_sign";
        Parameters: [data: `0x${string}`, address: `0x${string}`];
        ReturnType: `0x${string}`;
    }, {
        Method: "wallet_addEthereumChain";
        Parameters: [chain: import("viem").AddEthereumChainParameter];
        ReturnType: null;
    }, {
        Method: "wallet_getCallsStatus";
        Parameters?: [string] | undefined;
        ReturnType: import("viem").WalletGetCallsStatusReturnType<`0x${string}`, `0x${string}`>;
    }, {
        Method: "wallet_getCapabilities";
        Parameters?: [`0x${string}`] | undefined;
        ReturnType: {
            [x: `0x${string}`]: import("viem").WalletCapabilities;
        };
    }, {
        Method: "wallet_getPermissions";
        Parameters?: undefined;
        ReturnType: import("viem").WalletPermission[];
    }, {
        Method: "wallet_grantPermissions";
        Parameters?: [import("viem").WalletGrantPermissionsParameters] | undefined;
        ReturnType: {
            expiry: number;
            factory?: `0x${string}` | undefined;
            factoryData?: string | undefined;
            grantedPermissions: readonly {
                data: unknown;
                policies: readonly {
                    data: unknown;
                    type: string;
                }[];
                required?: boolean | undefined;
                type: string;
            }[];
            permissionsContext: string;
            signerData?: {
                userOpBuilder?: `0x${string}` | undefined;
                submitToAddress?: `0x${string}` | undefined;
            } | undefined;
        };
    }, {
        Method: "wallet_requestPermissions";
        Parameters: [permissions: {
            eth_accounts: Record<string, any>;
        }];
        ReturnType: import("viem").WalletPermission[];
    }, {
        Method: "wallet_revokePermissions";
        Parameters: [permissions: {
            eth_accounts: Record<string, any>;
        }];
        ReturnType: null;
    }, {
        Method: "wallet_sendCalls";
        Parameters?: import("viem").WalletSendCallsParameters<import("viem").WalletCapabilities, `0x${string}`, `0x${string}`> | undefined;
        ReturnType: string;
    }, {
        Method: "wallet_showCallsStatus";
        Parameters?: [string] | undefined;
        ReturnType: void;
    }, {
        Method: "wallet_switchEthereumChain";
        Parameters: [chain: {
            chainId: string;
        }];
        ReturnType: null;
    }, {
        Method: "wallet_watchAsset";
        Parameters: import("viem").WatchAssetParams;
        ReturnType: boolean;
    }]>;
    transport: import("viem").TransportConfig<"http", import("viem").EIP1193RequestFn> & {
        fetchOptions?: Omit<RequestInit, "body"> | undefined;
        url?: string | undefined;
    };
    type: string;
    uid: string;
    extend: <const client extends {
        [x: string]: unknown;
        account?: undefined;
        batch?: undefined;
        cacheTime?: undefined;
        ccipRead?: undefined;
        chain?: undefined;
        key?: undefined;
        name?: undefined;
        pollingInterval?: undefined;
        request?: undefined;
        transport?: undefined;
        type?: undefined;
        uid?: undefined;
    } & import("viem").ExactPartial<Pick<import("viem").PublicActions<(options: any) => {
        request: import("viem").EIP1193RequestFn;
        config: import("viem").TransportConfig<"http", import("viem").EIP1193RequestFn>;
        value?: {
            fetchOptions?: Omit<RequestInit, "body"> | undefined;
            url?: string | undefined;
        } | undefined;
    }, {
        blockExplorers?: {
            [key: string]: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
            default: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
        } | undefined;
        contracts?: {
            [x: string]: import("viem").ChainContract | {
                [sourceId: number]: import("viem").ChainContract | undefined;
            } | undefined;
            ensRegistry?: import("viem").ChainContract | undefined;
            ensUniversalResolver?: import("viem").ChainContract | undefined;
            multicall3?: import("viem").ChainContract | undefined;
        } | undefined;
        id: number;
        name: string;
        nativeCurrency: {
            readonly symbol: string;
            readonly name: string;
            readonly decimals: 18;
        };
        rpcUrls: {
            readonly default: {
                readonly http: readonly [string];
            };
        };
        sourceId?: number | undefined;
        testnet?: boolean | undefined;
        custom?: Record<string, unknown> | undefined;
        fees?: import("viem").ChainFees<undefined> | undefined;
        formatters?: undefined;
        serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
    }, undefined>, "call" | "createContractEventFilter" | "createEventFilter" | "estimateContractGas" | "estimateGas" | "getBlock" | "getBlockNumber" | "getChainId" | "getContractEvents" | "getEnsText" | "getFilterChanges" | "getGasPrice" | "getLogs" | "getTransaction" | "getTransactionCount" | "getTransactionReceipt" | "prepareTransactionRequest" | "readContract" | "sendRawTransaction" | "simulateContract" | "uninstallFilter" | "watchBlockNumber" | "watchContractEvent"> & Pick<import("viem").WalletActions<{
        blockExplorers?: {
            [key: string]: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
            default: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
        } | undefined;
        contracts?: {
            [x: string]: import("viem").ChainContract | {
                [sourceId: number]: import("viem").ChainContract | undefined;
            } | undefined;
            ensRegistry?: import("viem").ChainContract | undefined;
            ensUniversalResolver?: import("viem").ChainContract | undefined;
            multicall3?: import("viem").ChainContract | undefined;
        } | undefined;
        id: number;
        name: string;
        nativeCurrency: {
            readonly symbol: string;
            readonly name: string;
            readonly decimals: 18;
        };
        rpcUrls: {
            readonly default: {
                readonly http: readonly [string];
            };
        };
        sourceId?: number | undefined;
        testnet?: boolean | undefined;
        custom?: Record<string, unknown> | undefined;
        fees?: import("viem").ChainFees<undefined> | undefined;
        formatters?: undefined;
        serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
    }, undefined>, "sendTransaction" | "writeContract">>>(fn: (client: import("viem").Client<(options: any) => {
        request: import("viem").EIP1193RequestFn;
        config: import("viem").TransportConfig<"http", import("viem").EIP1193RequestFn>;
        value?: {
            fetchOptions?: Omit<RequestInit, "body"> | undefined;
            url?: string | undefined;
        } | undefined;
    }, {
        blockExplorers?: {
            [key: string]: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
            default: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
        } | undefined;
        contracts?: {
            [x: string]: import("viem").ChainContract | {
                [sourceId: number]: import("viem").ChainContract | undefined;
            } | undefined;
            ensRegistry?: import("viem").ChainContract | undefined;
            ensUniversalResolver?: import("viem").ChainContract | undefined;
            multicall3?: import("viem").ChainContract | undefined;
        } | undefined;
        id: number;
        name: string;
        nativeCurrency: {
            readonly symbol: string;
            readonly name: string;
            readonly decimals: 18;
        };
        rpcUrls: {
            readonly default: {
                readonly http: readonly [string];
            };
        };
        sourceId?: number | undefined;
        testnet?: boolean | undefined;
        custom?: Record<string, unknown> | undefined;
        fees?: import("viem").ChainFees<undefined> | undefined;
        formatters?: undefined;
        serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
    }, undefined, undefined, {
        [x: string]: unknown;
        account?: undefined;
        batch?: undefined;
        cacheTime?: undefined;
        ccipRead?: undefined;
        chain?: undefined;
        key?: undefined;
        name?: undefined;
        pollingInterval?: undefined;
        request?: undefined;
        transport?: undefined;
        type?: undefined;
        uid?: undefined;
    } | undefined>) => client) => import("viem").Client<(options: any) => {
        request: import("viem").EIP1193RequestFn;
        config: import("viem").TransportConfig<"http", import("viem").EIP1193RequestFn>;
        value?: {
            fetchOptions?: Omit<RequestInit, "body"> | undefined;
            url?: string | undefined;
        } | undefined;
    }, {
        blockExplorers?: {
            [key: string]: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
            default: {
                name: string;
                url: string;
                apiUrl?: string | undefined;
            };
        } | undefined;
        contracts?: {
            [x: string]: import("viem").ChainContract | {
                [sourceId: number]: import("viem").ChainContract | undefined;
            } | undefined;
            ensRegistry?: import("viem").ChainContract | undefined;
            ensUniversalResolver?: import("viem").ChainContract | undefined;
            multicall3?: import("viem").ChainContract | undefined;
        } | undefined;
        id: number;
        name: string;
        nativeCurrency: {
            readonly symbol: string;
            readonly name: string;
            readonly decimals: 18;
        };
        rpcUrls: {
            readonly default: {
                readonly http: readonly [string];
            };
        };
        sourceId?: number | undefined;
        testnet?: boolean | undefined;
        custom?: Record<string, unknown> | undefined;
        fees?: import("viem").ChainFees<undefined> | undefined;
        formatters?: undefined;
        serializers?: import("viem").ChainSerializers<undefined, import("viem").TransactionSerializable> | undefined;
    }, undefined, undefined, { [K in keyof client]: client[K]; }>;
};
export declare const createTestnetChain: (chain: TestnetChainBase) => TestnetChain;
export {};
