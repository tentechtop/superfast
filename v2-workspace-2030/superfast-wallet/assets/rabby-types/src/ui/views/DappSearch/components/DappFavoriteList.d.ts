/// <reference types="react" />
import { BasicDappInfo } from '@rabby-wallet/rabby-api/dist/types';
export declare const DappFavoriteList: ({ data, onFavoriteChange, }: {
    data?: BasicDappInfo[] | undefined;
    onFavoriteChange?: ((v: boolean, info: BasicDappInfo) => void) | undefined;
}) => JSX.Element;
