import React from 'react';
import { SpenderPopupProps } from './ViewMorePopup/SpenderPopup';
import { ContractPopupProps } from './ViewMorePopup/ContractPopup';
import { ReceiverPopupProps } from './ViewMorePopup/ReceiverPopup';
import { NFTPopupProps } from './ViewMorePopup/NFTPopup';
import { CollectionPopupProps } from './ViewMorePopup/CollectionPopup';
import { NFTSpenderPopupProps } from './ViewMorePopup/NFTSpenderPopup';
type Props = SpenderPopupProps | NFTSpenderPopupProps | ContractPopupProps | ReceiverPopupProps | NFTPopupProps | CollectionPopupProps;
declare const ViewMore: (props: Props & {
    children?: React.ReactNode;
}) => JSX.Element;
export default ViewMore;
