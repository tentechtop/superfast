/// <reference types="react" />
import { CHAINS, CHAINS_ENUM, Chain } from '@debank/common';
import { DEX_ENUM } from '@rabby-wallet/rabby-swap';
export { default as LANGS } from '../../_raw/locales/index.json';
export { CHAINS, CHAINS_ENUM };
interface PortfolioChain extends Chain {
    isSupportHistory: boolean;
}
export declare const CHAIN_ID_LIST: Map<string, PortfolioChain>;
export declare const syncChainIdList: () => void;
export declare const KEYRING_TYPE: {
    readonly HdKeyring: "HD Key Tree";
    readonly SimpleKeyring: "Simple Key Pair";
    readonly HardwareKeyring: "hardware";
    readonly WatchAddressKeyring: "Watch Address";
    readonly WalletConnectKeyring: "WalletConnect";
    readonly GnosisKeyring: "Gnosis";
    readonly CoboArgusKeyring: "CoboArgus";
    readonly CoinbaseKeyring: "Coinbase";
};
export declare const KEYRING_CLASS: {
    readonly PRIVATE_KEY: "Simple Key Pair";
    readonly MNEMONIC: "HD Key Tree";
    readonly HARDWARE: {
        readonly BITBOX02: "BitBox02 Hardware";
        readonly TREZOR: "Trezor Hardware";
        readonly LEDGER: "Ledger Hardware";
        readonly ONEKEY: "Onekey Hardware";
        readonly GRIDPLUS: "GridPlus Hardware";
        readonly KEYSTONE: "QR Hardware Wallet Device";
        readonly IMKEY: "imKey Hardware";
    };
    readonly WATCH: "Watch Address";
    readonly WALLETCONNECT: "WalletConnect";
    readonly GNOSIS: "Gnosis";
    readonly CoboArgus: "CoboArgus";
    readonly Coinbase: "Coinbase";
};
export declare const CORE_KEYRING_TYPES: ("HD Key Tree" | "Simple Key Pair" | "BitBox02 Hardware" | "Trezor Hardware" | "Ledger Hardware" | "Onekey Hardware" | "GridPlus Hardware" | "QR Hardware Wallet Device" | "imKey Hardware")[];
export declare const KEYRING_WITH_INDEX: ("Ledger Hardware" | "GridPlus Hardware")[];
export declare const SUPPORT_1559_KEYRING_TYPE: ("HD Key Tree" | "Simple Key Pair" | "BitBox02 Hardware" | "Trezor Hardware" | "Ledger Hardware" | "Onekey Hardware" | "GridPlus Hardware" | "QR Hardware Wallet Device")[];
export declare const KEYRING_TYPE_TEXT: {
    "HD Key Tree": string;
    "Simple Key Pair": string;
    "Watch Address": string;
    "BitBox02 Hardware": string;
    "Ledger Hardware": string;
    "Trezor Hardware": string;
    "Onekey Hardware": string;
    "GridPlus Hardware": string;
    Gnosis: string;
    "QR Hardware Wallet Device": string;
    "imKey Hardware": string;
};
export declare const HARDWARE_KEYRING_TYPES: {
    readonly BitBox02: {
        readonly type: "BitBox02 Hardware";
        readonly brandName: "BitBox02";
    };
    readonly Ledger: {
        readonly type: "Ledger Hardware";
        readonly brandName: "Ledger";
    };
    readonly Trezor: {
        readonly type: "Trezor Hardware";
        readonly brandName: "Trezor";
    };
    readonly Onekey: {
        readonly type: "Onekey Hardware";
        readonly brandName: "Onekey";
    };
    readonly GridPlus: {
        readonly type: "GridPlus Hardware";
        readonly brandName: "GridPlus";
    };
    readonly Keystone: {
        readonly type: "QR Hardware Wallet Device";
        readonly brandName: "Keystone";
    };
    readonly ImKey: {
        readonly type: "imKey Hardware";
        readonly brandName: "imKey";
    };
};
export declare enum TX_TYPE_ENUM {
    SEND = 1,
    APPROVE = 2,
    CANCEL_APPROVE = 3,
    CANCEL_TX = 4,
    SIGN_TX = 5
}
export declare const IS_CHROME: boolean;
export declare const IS_FIREFOX: boolean;
export declare let IS_VIVALDI: boolean;
export declare const IS_LINUX: boolean;
export declare const IS_AFTER_CHROME91: boolean | 0 | null;
export declare const GAS_LEVEL_TEXT: {
    readonly $unknown: "Unknown";
    readonly slow: "Standard";
    readonly normal: "Fast";
    readonly fast: "Instant";
    readonly custom: "Custom";
};
export declare const IS_WINDOWS: boolean;
export declare const CHECK_METAMASK_INSTALLED_URL: {
    Chrome: string;
    Firefox: string;
    Brave: string;
    Edge: string;
};
export declare const SAFE_RPC_METHODS: string[];
export declare const MINIMUM_GAS_LIMIT = 21000;
export declare enum WATCH_ADDRESS_CONNECT_TYPE {
    WalletConnect = "WalletConnect"
}
export declare enum BRAND_WALLET_CONNECT_TYPE {
    WalletConnect = "WalletConnect",
    BitBox02Connect = "BitBox02Connect",
    LedgerConnect = "LedgerConnect",
    OneKeyConnect = "OneKeyConnect",
    TrezorConnect = "TrezorConnect",
    GnosisConnect = "GnosisConnect",
    GridPlusConnect = "GridPlusConnect",
    QRCodeBase = "QR Hardware Wallet Device",
    CoboArgusConnect = "CoboArgusConnect",
    CoinbaseConnect = "CoinbaseConnect",
    ImKeyConnect = "ImKeyConnect"
}
export declare const WALLETCONNECT_STATUS_MAP: {
    PENDING: number;
    CONNECTED: number;
    WAITING: number;
    SUBMITTED: number;
    REJECTED: number;
    FAILED: number;
    SUBMITTING: number;
};
export declare const INTERNAL_REQUEST_ORIGIN: string;
export declare const INTERNAL_REQUEST_SESSION: {
    name: string;
    origin: string;
    icon: string;
};
export declare const INITIAL_OPENAPI_URL = "https://api.rabby.io";
export declare const INITIAL_TESTNET_OPENAPI_URL = "https://api.testnet.rabby.io";
export declare const EVENTS: {
    broadcastToUI: string;
    broadcastToBackground: string;
    TX_COMPLETED: string;
    SIGN_FINISHED: string;
    TX_SUBMITTING: string;
    WALLETCONNECT: {
        STATUS_CHANGED: string;
        SESSION_STATUS_CHANGED: string;
        SESSION_ACCOUNT_CHANGED: string;
        SESSION_NETWORK_DELAY: string;
        INIT: string;
        INITED: string;
        TRANSPORT_ERROR: string;
        SCAN_ACCOUNT: string;
    };
    GNOSIS: {
        TX_BUILT: string;
        TX_CONFIRMED: string;
    };
    QRHARDWARE: {
        ACQUIRE_MEMSTORE_SUCCEED: string;
    };
    LEDGER: {
        REJECTED: string;
        REJECT_APPROVAL: string;
    };
    COMMON_HARDWARE: {
        REJECTED: string;
    };
    LOCK_WALLET: string;
    RELOAD_TX: string;
    SIGN_BEGIN: string;
    SIGN_WAITING_AMOUNTED: string;
    GAS_ACCOUNT: {
        LOG_IN: string;
        LOG_OUT: string;
    };
};
export declare const EVENTS_IN_BG: {
    ON_TX_COMPLETED: string;
};
export declare enum WALLET_BRAND_TYPES {
    AMBER = "AMBER",
    BITBOX02 = "BITBOX02",
    COBO = "COBO",
    FIREBLOCKS = "FIREBLOCKS",
    IMTOKEN = "IMTOKEN",
    JADE = "JADE",
    LEDGER = "LEDGER",
    MATHWALLET = "MATHWALLET",
    ONEKEY = "ONEKEY",
    TP = "TP",
    TREZOR = "TREZOR",
    TRUSTWALLET = "TRUSTWALLET",
    GNOSIS = "Gnosis",
    GRIDPLUS = "GRIDPLUS",
    METAMASK = "MetaMask",
    KEYSTONE = "Keystone",
    COOLWALLET = "CoolWallet",
    DEFIANT = "Defiant",
    WALLETCONNECT = "WALLETCONNECT",
    WalletConnect = "WalletConnect",
    AIRGAP = "AirGap",
    IMTOKENOFFLINE = "imTokenOffline",
    Rainbow = "Rainbow",
    Bitkeep = "Bitget",
    Zerion = "Zerion",
    CoboArgus = "CoboArgus",
    MPCVault = "MPCVault",
    Coinbase = "Coinbase",
    IMKEY = "IMKEY",
    NGRAVEZERO = "NGRAVE ZERO",
    Utila = "Utila"
}
export declare enum WALLET_BRAND_CATEGORY {
    MOBILE = "mobile",
    HARDWARE = "hardware",
    INSTITUTIONAL = "institutional"
}
export type ThemeIconType = string | React.FC<React.SVGProps<SVGSVGElement>>;
export type IWalletBrandContent = {
    id: number;
    name: string;
    brand: WALLET_BRAND_TYPES;
    icon: string;
    lightIcon: string;
    leftIcon?: string;
    image: string;
    rcSvg: Exclude<ThemeIconType, string>;
    /**
     * @description some brand's logo has no dark mode svg because it's colorful,
     * for those brand, we use lightIcon as dark mode svg. When maybeSvg provided
     * for those brand, we set maybeSvg as image string and `ThemeIcon` would rendered
     * as <img />.
     */
    maybeSvg?: ThemeIconType;
    connectType: BRAND_WALLET_CONNECT_TYPE;
    category: WALLET_BRAND_CATEGORY;
    hidden?: boolean;
    preventClick?: boolean;
    tipI18nKey?: string;
};
export declare const WALLET_BRAND_CONTENT: {
    [K in string]: IWalletBrandContent;
};
export declare const KEYRING_ICONS: {
    readonly "HD Key Tree": string;
    readonly "Simple Key Pair": string;
    readonly "Watch Address": string;
    readonly "BitBox02 Hardware": string;
    readonly "Ledger Hardware": string;
    readonly "Onekey Hardware": string;
    readonly "Trezor Hardware": string;
    readonly "GridPlus Hardware": string;
    readonly "imKey Hardware": string;
};
type BasicKeyringNames = {
    [P in keyof typeof KEYRING_TYPE]: typeof KEYRING_TYPE[P];
};
export type BasicKeyrings = BasicKeyringNames[keyof BasicKeyringNames];
type HardwareKeyringNames = {
    [P in keyof typeof HARDWARE_KEYRING_TYPES]: typeof HARDWARE_KEYRING_TYPES[P]['type'];
};
export type HardwareKeyrings = HardwareKeyringNames[keyof HardwareKeyringNames];
export type KeyringWithIcon = keyof typeof KEYRING_ICONS;
export declare const KEYRING_ICONS_WHITE: Record<KeyringWithIcon, string>;
export declare const KEYRING_PURPLE_LOGOS: {
    "HD Key Tree": string;
    "Simple Key Pair": string;
    "Watch Address": string;
};
export declare const KEYRINGS_LOGOS: Record<KeyringWithIcon, string>;
type NextKeyringIconType = {
    dataDark: ThemeIconType & string;
    rcDark: Exclude<ThemeIconType, string>;
    dataLight: ThemeIconType & string;
    rcLight: Exclude<ThemeIconType, string>;
};
export declare const NEXT_KEYRING_ICONS: {
    "HD Key Tree": NextKeyringIconType;
    "Simple Key Pair": NextKeyringIconType;
    "Watch Address": NextKeyringIconType;
    "BitBox02 Hardware": NextKeyringIconType;
    "Ledger Hardware": NextKeyringIconType;
    "Onekey Hardware": NextKeyringIconType;
    "Trezor Hardware": NextKeyringIconType;
    "GridPlus Hardware": NextKeyringIconType;
    "imKey Hardware": NextKeyringIconType;
};
export declare const RC_KEYRING_ICONS: {
    "HD Key Tree": {
        rcDark: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
        rcLight: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
    };
    "Simple Key Pair": {
        rcDark: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
        rcLight: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
    };
    "Watch Address": {
        rcDark: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
        rcLight: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
    };
    "BitBox02 Hardware": {
        rcDark: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
        rcLight: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
    };
    "Ledger Hardware": {
        rcDark: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
        rcLight: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
    };
    "Onekey Hardware": {
        rcDark: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
        rcLight: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
    };
    "Trezor Hardware": {
        rcDark: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
        rcLight: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
    };
    "GridPlus Hardware": {
        rcDark: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
        rcLight: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
    };
    "imKey Hardware": {
        rcDark: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
        rcLight: import("react").FC<import("react").SVGProps<SVGSVGElement>>;
    };
};
export declare const NOT_CLOSE_UNFOCUS_LIST: string[];
export declare const SPECIFIC_TEXT_BRAND: {
    JADE: {
        i18nKey: string;
    };
};
export declare const SORT_WEIGHT: {
    "HD Key Tree": number;
    "Simple Key Pair": number;
    hardware: number;
    WalletConnect: number;
    "Watch Address": number;
};
export declare const GASPRICE_RANGE: {
    ETH: number[];
    BOBA: number[];
    OP: number[];
    BASE: number[];
    ZORA: number[];
    ERA: number[];
    KAVA: number[];
    ARBITRUM: number[];
    AURORA: number[];
    BSC: number[];
    AVAX: number[];
    POLYGON: number[];
    FTM: number[];
    GNOSIS: number[];
    OKT: number[];
    HECO: number[];
    CELO: number[];
    MOVR: number[];
    CRO: number[];
    BTT: number[];
    METIS: number[];
};
export declare const HDPaths: {
    "Ledger Hardware": {
        name: string;
        value: string;
    }[];
};
export declare enum KEYRING_CATEGORY {
    Mnemonic = "Mnemonic",
    PrivateKey = "PrivateKey",
    WatchMode = "WatchMode",
    Contract = "Contract",
    Hardware = "Hardware",
    WalletConnect = "WalletConnect"
}
export declare const KEYRING_CATEGORY_MAP: {
    "HD Key Tree": KEYRING_CATEGORY;
    "Simple Key Pair": KEYRING_CATEGORY;
    "Watch Address": KEYRING_CATEGORY;
    "Ledger Hardware": KEYRING_CATEGORY;
    "Onekey Hardware": KEYRING_CATEGORY;
    "Trezor Hardware": KEYRING_CATEGORY;
    "BitBox02 Hardware": KEYRING_CATEGORY;
    "QR Hardware Wallet Device": KEYRING_CATEGORY;
    "GridPlus Hardware": KEYRING_CATEGORY;
    WalletConnect: KEYRING_CATEGORY;
    Coinbase: KEYRING_CATEGORY;
    Gnosis: KEYRING_CATEGORY;
    "imKey Hardware": KEYRING_CATEGORY;
};
export declare const SWAP_FEE_PRECISION = 100000;
export declare const DEFAULT_GAS_LIMIT_RATIO = 1.5;
export declare const SAFE_GAS_LIMIT_RATIO: {
    '1284': number;
    '1285': number;
    '1287': number;
};
export declare const SAFE_GAS_LIMIT_BUFFER: {
    '996': number;
    '49088': number;
    '3068': number;
};
export declare const DEFAULT_GAS_LIMIT_BUFFER = 0.95;
export declare const GAS_TOP_UP_ADDRESS = "0x7559e1bbe06e94aeed8000d5671ed424397d25b5";
export declare const GAS_TOP_UP_PAY_ADDRESS = "0x1f1f2bf8942861e6194fda1c0a9f13921c0cf117";
export declare const FREE_GAS_ADDRESS = "0x76dd65529dc6c073c1e0af2a5ecc78434bdbf7d9";
export declare const GAS_TOP_UP_SUPPORT_TOKENS: Record<string, string[]>;
export declare const EXTERNAL_RESOURCE_DOMAIN_BLACK_LIST: string[];
export declare const ALIAS_ADDRESS: {
    "0x7559e1bbe06e94aeed8000d5671ed424397d25b5": string;
    "0x1f1f2bf8942861e6194fda1c0a9f13921c0cf117": string;
    "0x76dd65529dc6c073c1e0af2a5ecc78434bdbf7d9": string;
};
export declare const L2_ENUMS: string[];
export declare const OP_STACK_ENUMS: string[];
export declare const ARB_LIKE_L2_CHAINS: CHAINS_ENUM[];
export declare const CAN_NOT_SPECIFY_INTRINSIC_GAS_CHAINS: string[];
export declare const CAN_ESTIMATE_L1_FEE_CHAINS: string[];
export declare const SecurityEngineLevelOrder: (string | null)[];
export declare const SecurityEngineLevel: {
    safe: {
        color: string;
        icon: string;
        text: string;
    };
    warning: {
        color: string;
        icon: string;
        text: string;
    };
    danger: {
        color: string;
        icon: string;
        text: string;
    };
    forbidden: {
        color: string;
        icon: string;
        text: string;
    };
    error: {
        color: string;
        icon: string;
        text: string;
    };
    closed: {
        color: string;
        icon: string;
        text: string;
    };
    proceed: {
        color: string;
        icon: string;
        text: string;
    };
};
declare global {
    interface Window {
        __is_rd__?: boolean;
    }
}
export declare const IS_RD: boolean | undefined;
export declare const BRAND_ALIAN_TYPE_TEXT: {
    "HD Key Tree": string;
    "Simple Key Pair": string;
    "Watch Address": string;
    "Ledger Hardware": string;
    "Trezor Hardware": string;
    "Onekey Hardware": string;
    "BitBox02 Hardware": string;
    Gnosis: string;
    "GridPlus Hardware": string;
    "QR Hardware Wallet Device": string;
    TP: string;
    MetaMask: string;
    IMTOKEN: string;
    MATHWALLET: string;
    TRUSTWALLET: string;
    Coinbase: string;
    "imKey Hardware": string;
};
export declare const GNOSIS_SUPPORT_CHAINS: string[];
export declare const COBO_ARGUS_SUPPORT_CHAINS: string[];
export declare const WALLET_SORT_SCORE: {
    [k: string]: number;
};
export declare const SWAP_FEE_ADDRESS = "0x39041F1B366fE33F9A5a79dE5120F2Aee2577ebc";
export declare const ETH_USDT_CONTRACT = "0xdac17f958d2ee523a2206206994597c13d831ec7";
export declare const DEX: {
    "0xAPI": {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    ParaSwap: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    "1inch": {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    OpenOcean: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    Kyberswap: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    ParaSwapV6: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    ODOS: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    "0xAPIV2": {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    Magpie: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
};
export declare const DEX_WITH_WRAP: {
    WrapToken: {
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    "0xAPI": {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    ParaSwap: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    "1inch": {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    OpenOcean: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    Kyberswap: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    ParaSwapV6: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    ODOS: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    "0xAPIV2": {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
    Magpie: {
        id: DEX_ENUM;
        logo: string;
        name: string;
        chains: CHAINS_ENUM[];
    };
};
export declare const CEX: {};
export declare const SWAP_SUPPORT_CHAINS: CHAINS_ENUM[];
export declare enum SIGN_PERMISSION_TYPES {
    MAINNET_AND_TESTNET = "MAINNET_AND_TESTNET",
    TESTNET = "TESTNET"
}
export declare const SIGN_PERMISSION_OPTIONS: {
    label: string;
    value: SIGN_PERMISSION_TYPES;
}[];
export declare enum CANCEL_TX_TYPE {
    QUICK_CANCEL = "QUICK_CANCEL",
    ON_CHAIN_CANCEL = "ON_CHAIN_CANCEL",
    REMOVE_LOCAL_PENDING_TX = "REMOVE_LOCAL_PENDING_TX"
}
export declare const REJECT_SIGN_TEXT_KEYRINGS: "CoboArgus"[];
export declare enum DARK_MODE_TYPE {
    'light' = 0,
    'dark' = 1,
    'system' = 2
}
export declare const ThemeModes: {
    code: DARK_MODE_TYPE;
    name: string;
}[];
export declare const imKeyUSBVendorId = 2414;
export declare const DBK_CHAIN_ID = 20240603;
export declare const DBK_CHAIN_BRIDGE_CONTRACT = "0x28f1b9F457CB51E0af56dff1d11CD6CEdFfD1977";
export declare const DBK_NFT_CONTRACT_ADDRESS = "0x633b7472E1641D59334886a7692107D6332B1ff0";
export declare const SELF_HOST_SAFE_NETWORKS: string[];
export declare const SAFE_API_KEY: string;
