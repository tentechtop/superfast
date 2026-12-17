import { ReactNode } from 'react';
import './style.less';
interface NavbarProps {
    back?: ReactNode | null;
    onBack?: () => void;
    children?: ReactNode;
    left?: ReactNode;
    right?: ReactNode;
    desc?: ReactNode;
}
declare const Navbar: (props: NavbarProps) => JSX.Element;
export default Navbar;
