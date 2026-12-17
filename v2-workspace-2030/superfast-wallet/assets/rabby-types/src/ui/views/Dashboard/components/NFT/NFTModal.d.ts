/// <reference types="react" />
import { NFTItem } from '@/background/service/openapi';
interface ContentProps {
    data?: NFTItem;
    collectionName?: string;
    onClose?(): void;
}
declare const NFTModal: ({ onClose, data, collectionName }: ContentProps) => JSX.Element;
export default NFTModal;
