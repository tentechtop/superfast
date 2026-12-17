/// <reference types="react" />
import { TransferingNFTItem } from 'background/service/openapi';
import { ModalProps } from 'antd';
export default function ModalPreviewNFTItem({ nft, ...props }: {
    nft: TransferingNFTItem;
} & ModalProps): JSX.Element;
