/// <reference types="react" />
import { BasicDappInfo } from '@rabby-wallet/rabby-api/dist/types';
export declare const DappCard: ({ data, isFavorite, onFavoriteChange, className, size, }: {
    data: BasicDappInfo;
    isFavorite?: boolean | undefined;
    onFavoriteChange?: ((v: boolean, info: BasicDappInfo) => void) | undefined;
    className?: string | undefined;
    size?: "small" | "normal" | undefined;
}) => JSX.Element;
