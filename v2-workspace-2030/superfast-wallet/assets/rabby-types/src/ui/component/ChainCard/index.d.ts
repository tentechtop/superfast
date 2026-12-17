/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import './style.less';
declare const ChainCard: ({ chain, plus, showIcon, saveToPin, removeFromPin, className, onClick, }: {
    plus: boolean;
    showIcon: boolean;
    chain?: Chain | undefined;
    saveToPin?(chain: string): void;
    removeFromPin?(chain: string): void;
    className?: string | undefined;
    onClick?(): void;
}) => JSX.Element;
export default ChainCard;
