import React from 'react';
import { AddressSortStore } from '@/background/service/preference';
export declare const AddressSortIconMapping: Record<AddressSortStore['sortType'], React.FC<React.SVGProps<SVGSVGElement>>>;
export declare const SortInput: ({ value, onChange, }: {
    value: string;
    onChange: React.ChangeEventHandler<HTMLInputElement>;
}) => JSX.Element;
