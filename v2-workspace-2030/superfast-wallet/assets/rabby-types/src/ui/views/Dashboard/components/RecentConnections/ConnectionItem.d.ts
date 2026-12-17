import { ConnectedSite } from '@/background/service/permission';
import React from 'react';
interface ConnectionItemProps {
    className?: string;
    item: ConnectedSite;
    onClick?(): void;
    onRemove?(origin: string): void;
    onPin?(item: ConnectedSite): void;
}
export declare const Item: React.MemoExoticComponent<React.ForwardRefExoticComponent<Pick<ConnectionItemProps & Record<string, any>, string> & React.RefAttributes<any>>>;
export {};
