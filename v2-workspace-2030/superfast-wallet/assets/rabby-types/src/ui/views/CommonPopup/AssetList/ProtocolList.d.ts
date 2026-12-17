/// <reference types="react" />
import { DisplayedProject } from 'ui/utils/portfolio/project';
interface Props {
    list: DisplayedProject[] | undefined;
    isSearch?: boolean;
}
declare const ProtocolList: ({ list, isSearch }: Props) => JSX.Element | null;
export default ProtocolList;
