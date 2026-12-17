import { DrawerProps } from 'antd';
import { WrappedComponentProps } from '@/ui/component/Modal/WrapPromise';
interface ConfirmAddToContactsModalProps extends WrappedComponentProps {
    onFinished: (result: {
        contactAddrAdded: string;
    }) => void;
    initAddressNote?: string;
    addrToAdd: string;
    confirmText?: string;
    cancelText?: string;
    title?: string;
    description?: string;
    checklist?: string[];
    getContainer?: DrawerProps['getContainer'];
}
export declare const confirmAddToContactsModalPromise: (props: Partial<ConfirmAddToContactsModalProps>) => Promise<void>;
export {};
