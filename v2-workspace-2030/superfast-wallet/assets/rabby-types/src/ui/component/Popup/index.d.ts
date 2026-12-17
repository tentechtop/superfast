import { DrawerProps } from 'antd';
import { ReactNode } from 'react';
import './index.less';
export interface PopupProps extends DrawerProps {
    onCancel?(): void;
    children?: ReactNode;
    isSupportDarkMode?: boolean;
    isNew?: boolean;
}
declare const Popup: {
    ({ children, closable, placement, className, onClose, onCancel, isSupportDarkMode, isNew, ...rest }: PopupProps): JSX.Element;
    open: (config: PopupProps & {
        content?: ReactNode;
    }) => {
        destroy: () => void;
    };
    info: (config: PopupProps & {
        content?: ReactNode;
    }) => {
        destroy: () => void;
    };
};
export default Popup;
