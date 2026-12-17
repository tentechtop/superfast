/// <reference types="react" />
import { DrawerProps } from 'antd';
import './style.less';
interface SecurityProps {
    visible?: boolean;
    onClose?: DrawerProps['onClose'];
}
declare const _default: import("react-redux").ConnectedComponent<({ visible, onClose }: SecurityProps) => JSX.Element, Omit<SecurityProps, never> & import("react-redux").ConnectProps>;
export default _default;
