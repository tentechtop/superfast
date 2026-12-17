/// <reference types="react" />
import { TokenItem } from 'background/service/openapi';
import './style.less';
declare const TokenWithChain: ({ token, hideConer, width, height, chainSize, noRound, hideChainIcon, isShowChainTooltip, className, chainClassName, }: {
    token: TokenItem;
    width?: string | undefined;
    height?: string | undefined;
    hideConer?: boolean | undefined;
    noRound?: boolean | undefined;
    hideChainIcon?: boolean | undefined;
    isShowChainTooltip?: boolean | undefined;
    className?: string | undefined;
    chainSize?: string | number | undefined;
    chainClassName?: string | undefined;
}) => JSX.Element;
export declare const IconWithChain: ({ chainServerId, iconUrl, hideConer, width, height, noRound, hideChainIcon, isShowChainTooltip, }: {
    iconUrl?: string | undefined;
    chainServerId: string;
    width?: string | undefined;
    height?: string | undefined;
    hideConer?: boolean | undefined;
    noRound?: boolean | undefined;
    hideChainIcon?: boolean | undefined;
    isShowChainTooltip?: boolean | undefined;
}) => JSX.Element;
export default TokenWithChain;
