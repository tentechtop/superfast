/// <reference types="react" />
import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { AbstractPortfolioToken } from '@/ui/utils/portfolio/types';
interface Props {
    visible?: boolean;
    onClose?(): void;
    onConfirm?: (addedInfo: {
        token: TokenItem;
        portofolioToken?: AbstractPortfolioToken | null;
    } | null) => void;
}
/**
 * @description now this popup only server mainnet chains' token list
 */
export declare const AddCustomTokenPopup: ({ visible, onClose, onConfirm }: Props) => JSX.Element;
export {};
