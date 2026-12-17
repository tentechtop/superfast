/// <reference types="react" />
import { DrawerProps } from 'antd';
import { UIContactBookItem } from 'background/service/contactBook';
import './style.less';
interface EditModalProps {
    address: string;
    visible: boolean;
    onOk(data: UIContactBookItem): void;
    onCancel(): void;
    isEdit: boolean;
    getContainer?: DrawerProps['getContainer'];
}
declare const EditModal: ({ address, visible, onOk, onCancel, getContainer, }: EditModalProps) => JSX.Element;
export default EditModal;
