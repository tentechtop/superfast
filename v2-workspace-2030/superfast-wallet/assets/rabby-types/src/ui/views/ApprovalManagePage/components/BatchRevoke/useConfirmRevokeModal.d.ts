import './style.less';
export declare const useConfirmRevokeModal: (props: {
    revokeListCount: number;
    onBatchRevoke: () => void;
    onRevokeOneByOne: () => void;
    accountType?: string;
}) => {
    show: () => void;
};
