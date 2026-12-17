/// <reference types="react" />
import { IDisplayedAccountWithBalance } from '@/ui/models/accountToDisplay';
export declare const GroupItem: ({ item, active, count, onChange, type, brandName, }: {
    item?: IDisplayedAccountWithBalance | undefined;
    active: boolean;
    count: number;
    type: string;
    brandName?: string | undefined;
    onChange: () => void;
}) => JSX.Element;
