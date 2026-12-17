import { TestnetChain, TestnetChainBase } from '@/background/service/customTestnet';
import React from 'react';
export declare const EditCustomTestnetModal: ({ data, visible, onCancel, onConfirm, isEdit, zIndex, onChange, height, maskStyle, ctx, }: {
    isEdit?: boolean | undefined;
    data?: TestnetChainBase | null | undefined;
    visible: boolean;
    onCancel(): void;
    onConfirm(values: TestnetChain): void;
    onChange?: ((values: Partial<TestnetChainBase>) => void) | undefined;
    zIndex?: number | undefined;
    height?: number | undefined;
    maskStyle?: React.CSSProperties | undefined;
    ctx?: {
        ga?: {
            source?: string | undefined;
        } | undefined;
    } | undefined;
}) => JSX.Element;
