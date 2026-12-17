/// <reference types="react" />
import { RevokeTableProps } from './RevokeTable';
export declare const useBatchRevokeModal: ({ revokeList, dataSource, ...props }: Omit<RevokeTableProps, 'onTaskStatus'>) => {
    show: () => void;
    node: JSX.Element;
};
