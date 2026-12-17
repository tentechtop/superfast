/// <reference types="react" />
import { DrawerProps } from 'antd';
import './style.less';
interface SettingsProps {
    visible?: boolean;
    onClose?: DrawerProps['onClose'];
    onOpenBadgeModal: () => void;
}
declare const Settings: (props: SettingsProps) => JSX.Element;
export default Settings;
