/// <reference types="react" />
import './style.less';
interface RecentConnectionsProps {
    visible?: boolean;
    onClose?(): void;
}
declare const RecentConnections: ({ visible, onClose, }: RecentConnectionsProps) => JSX.Element;
export default RecentConnections;
