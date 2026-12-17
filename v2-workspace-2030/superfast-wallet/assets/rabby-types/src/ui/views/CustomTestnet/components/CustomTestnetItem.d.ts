/// <reference types="react" />
import { TestnetChain } from '@/background/service/customTestnet';
export declare const CustomTestnetItem: ({ className, item, onEdit, onRemove, onClick, editable, disabled, }: {
    className?: string | undefined;
    item: TestnetChain;
    onEdit?: ((item: TestnetChain) => void) | undefined;
    onRemove?: ((item: TestnetChain) => void) | undefined;
    onClick?: ((item: TestnetChain) => void) | undefined;
    editable?: boolean | undefined;
    disabled?: boolean | undefined;
}) => JSX.Element;
