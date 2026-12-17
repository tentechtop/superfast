import { Session } from 'background/service/session';
import { CHAINS_ENUM, INTERNAL_REQUEST_SESSION } from 'consts';
import BaseController from '../base';
import { ApprovalRes } from '@/utils/transaction';
import { AddEthereumChainParams } from '@/ui/views/Approval/components/AddChain/type';
import { CustomTestnetTokenBase } from '@/background/service/customTestnet';
interface Web3WalletPermission {
    parentCapability: string;
    date?: number;
}
declare class ProviderController extends BaseController {
    ethRpc: (req: any, forceChainServerId?: string) => any;
    ethRequestAccounts: ({ session: { origin } }: {
        session: {
            origin: any;
        };
    }) => Promise<string[]>;
    ethAccounts: ({ session: { origin } }: {
        session: {
            origin: any;
        };
    }) => Promise<string[]>;
    ethCoinbase: ({ session: { origin } }: {
        session: {
            origin: any;
        };
    }) => Promise<string | null>;
    ethChainId: ({ session }: {
        session: Session;
    }) => string;
    ethSendTransaction: (options: {
        data: {
            $ctx?: any;
            params: any;
        };
        session: typeof INTERNAL_REQUEST_SESSION;
        approvalRes: ApprovalRes;
        pushed: boolean;
        result: any;
    }) => Promise<any>;
    netVersion: (req: any) => any;
    web3ClientVersion: () => string;
    ethSign: () => never;
    personalSign: ({ data, approvalRes, session }: {
        data: any;
        approvalRes: any;
        session: any;
    }) => Promise<any>;
    private _signTypedData;
    ethSignTypedData: ({ data: { params: [data, from], }, session, approvalRes, }: {
        data: {
            params: [any, any];
        };
        session: any;
        approvalRes: any;
    }) => Promise<any>;
    ethSignTypedDataV1: ({ data: { params: [data, from], }, session, approvalRes, }: {
        data: {
            params: [any, any];
        };
        session: any;
        approvalRes: any;
    }) => Promise<any>;
    ethSignTypedDataV3: ({ data: { params: [from, data], }, session, approvalRes, }: {
        data: {
            params: [any, any];
        };
        session: any;
        approvalRes: any;
    }) => Promise<any>;
    ethSignTypedDataV4: ({ data: { params: [from, data], }, session, approvalRes, }: {
        data: {
            params: [any, any];
        };
        session: any;
        approvalRes: any;
    }) => Promise<any>;
    walletAddEthereumChain: ({ data: { params: [chainParams], }, session: { origin }, approvalRes, }: {
        data: {
            params: AddEthereumChainParams[];
        };
        session: {
            origin: string;
        };
        approvalRes?: {
            chain: CHAINS_ENUM;
            rpcUrl: string;
        } | undefined;
    }) => null;
    walletSwitchEthereumChain: ({ data: { params: [chainParams], }, session: { origin }, }: {
        data: {
            params: [any];
        };
        session: {
            origin: any;
        };
    }) => null;
    walletWatchAsset: ({ approvalRes, }: {
        approvalRes: {
            id: string;
            chain: string;
        } & CustomTestnetTokenBase;
    }) => void;
    walletRequestPermissions: ({ data: { params: permissions } }: {
        data: {
            params: any;
        };
    }) => Web3WalletPermission[];
    walletGetPermissions: ({ session: { origin } }: {
        session: {
            origin: any;
        };
    }) => Web3WalletPermission[];
    /**
     * https://github.com/MetaMask/metamask-improvement-proposals/blob/main/MIPs/mip-2.md
     */
    walletRevokePermissions: ({ session: { origin }, data: { params } }: {
        session: {
            origin: any;
        };
        data: {
            params: any;
        };
    }) => null;
    personalEcRecover: ({ data: { params: [data, sig, extra], }, }: {
        data: {
            params: [any, any, ({} | undefined)?];
        };
    }) => string;
    netListening: () => boolean;
    private _checkAddress;
    ethGetEncryptionPublicKey: ({ data: { params: [address], }, session: { origin }, approvalRes, }: {
        data: {
            params: [any];
        };
        session: {
            origin: any;
        };
        approvalRes: any;
    }) => Promise<any>;
    ethDecrypt: ({ data: { params: [message, address], }, session: { origin }, approvalRes, }: {
        data: {
            params: [any, any];
        };
        session: {
            origin: any;
        };
        approvalRes: any;
    }) => Promise<any>;
    ethGetTransactionByHash: (req: any) => Promise<any>;
    walletImportAddress: () => Promise<null>;
}
declare const _default: ProviderController;
export default _default;
