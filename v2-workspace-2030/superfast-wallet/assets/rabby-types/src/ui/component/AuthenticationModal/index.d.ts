import { DrawerProps } from 'antd';
import { WrappedComponentProps } from '../Modal/WrapPromise';
interface AuthenticationModalProps extends WrappedComponentProps {
    validationHandler?(password: string): Promise<void>;
    confirmText?: string;
    cancelText?: string;
    title?: string;
    description?: string;
    checklist?: string[];
    placeholder?: string;
    getContainer?: DrawerProps['getContainer'];
}
declare const AuthenticationModalPromise: (props: Partial<AuthenticationModalProps>) => Promise<void>;
export default AuthenticationModalPromise;
