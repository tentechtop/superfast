/// <reference types="react" />
import { DrawerProps } from 'antd';
import { UIContactBookItem } from 'background/service/contactBook';
import './style.less';
interface ListModalProps {
    address?: string;
    visible: boolean;
    onOk(account: UIContactBookItem): void;
    onCancel(): void;
    getContainer?: DrawerProps['getContainer'];
}
declare const _default: import("react-redux").ConnectedComponent<({ visible, onOk, onCancel, getContainer, }: ListModalProps) => JSX.Element, Omit<ListModalProps, never> & import("react-redux").ConnectProps>;
export default _default;
