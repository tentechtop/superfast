/// <reference types="react" />
import { TestnetChain } from '@/background/service/customTestnet';
export declare const AddFromChainList: ({ visible, onClose, className, onSelect, }: {
    visible?: boolean | undefined;
    className?: string | undefined;
    onClose?: (() => void) | undefined;
    onSelect?: ((chain: TestnetChain) => void) | undefined;
}) => JSX.Element;
