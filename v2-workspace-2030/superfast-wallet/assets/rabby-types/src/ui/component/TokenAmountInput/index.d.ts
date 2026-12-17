/// <reference types="react" />
import { DrawerProps } from 'antd';
import { TokenItem } from 'background/service/openapi';
import { TokenSelectorProps } from '../TokenSelector';
import './style.less';
interface TokenAmountInputProps {
    token: TokenItem;
    value?: string;
    onChange?(amount: string): void;
    onTokenChange(token: TokenItem): void;
    chainId: string;
    amountFocus?: boolean;
    inlinePrize?: boolean;
    excludeTokens?: TokenItem['id'][];
    className?: string;
    type?: TokenSelectorProps['type'];
    placeholder?: string;
    getContainer?: DrawerProps['getContainer'];
}
declare const TokenAmountInput: ({ token, value, onChange, onTokenChange, chainId, amountFocus, inlinePrize, excludeTokens, className, type, placeholder, getContainer, }: TokenAmountInputProps) => JSX.Element;
export default TokenAmountInput;
