/// <reference types="react" />
import './style.less';
interface SettingsProps {
    visible?: boolean;
    onClose?(): void;
}
declare const FeedbackPopup: ({ visible, onClose }: SettingsProps) => JSX.Element;
export default FeedbackPopup;
