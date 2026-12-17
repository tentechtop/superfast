import React from 'react';
import { AddCustomTokenPopup } from './CustomAssetList/AddCustomTokenPopup';
type Props = {
    onConfirm?: React.ComponentProps<typeof AddCustomTokenPopup>['onConfirm'];
};
export type AddTokenEntryInst = {
    startAddToken: () => void;
};
declare const AddTokenEntry: React.ForwardRefExoticComponent<Props & React.RefAttributes<AddTokenEntryInst>>;
export default AddTokenEntry;
