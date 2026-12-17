/// <reference types="react" />
import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
export declare const TokenRender: ({ openTokenModal, token, type, }: {
    token?: TokenItem | undefined;
    openTokenModal: () => void;
    type?: "swap" | "bridge" | undefined;
}) => JSX.Element;
