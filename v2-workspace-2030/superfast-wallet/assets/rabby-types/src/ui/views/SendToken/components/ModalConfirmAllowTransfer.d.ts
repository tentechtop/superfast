import { DrawerProps } from 'antd';
import { WrappedComponentProps } from '@/ui/component/Modal/WrapPromise';
interface ConfirmAllowTransferModalProps extends WrappedComponentProps {
    toAddr: string;
    showAddToWhitelist?: boolean;
    onFinished: (result: {
        confirmedToAddToWhitelist: boolean;
    }) => void;
    confirmText?: string;
    cancelText?: string;
    title?: string;
    description?: string;
    checklist?: string[];
    getContainer?: DrawerProps['getContainer'];
}
export declare const confirmAllowTransferToPromise: (props: Partial<ConfirmAllowTransferModalProps>) => Promise<void>;
export {};
