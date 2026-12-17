/// <reference types="react" />
import { TooltipProps } from 'antd';
import { CHAINS_ENUM } from '@debank/common';
interface Props {
    chain: CHAINS_ENUM;
    customRPC?: string | undefined;
    size?: 'normal' | 'small';
    showCustomRPCToolTip?: boolean;
    nonce?: number;
    innerClassName?: string;
    tooltipTriggerElement?: 'chain' | 'dot';
    tooltipProps?: Omit<TooltipProps, 'title' | 'overlay'>;
}
declare const ChainIcon: ({ chain, customRPC: _customRPC, size, showCustomRPCToolTip, nonce, innerClassName, tooltipTriggerElement, tooltipProps, }: Props) => JSX.Element;
export default ChainIcon;
