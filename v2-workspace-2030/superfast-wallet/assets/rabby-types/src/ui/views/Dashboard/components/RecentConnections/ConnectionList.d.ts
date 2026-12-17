import { ConnectedSite } from '@/background/service/permission';
import React, { ReactNode } from 'react';
interface ConnectionProps {
    className?: string;
    empty?: ReactNode;
    data?: ConnectedSite[];
    onClick?(item: ConnectedSite): void;
    onRemove?(origin: string): void;
    onPin?(item: ConnectedSite): void;
}
declare const ConnectionList: React.MemoExoticComponent<({ className, data, onClick, onRemove, empty, onPin, }: ConnectionProps) => JSX.Element | null>;
export default ConnectionList;
