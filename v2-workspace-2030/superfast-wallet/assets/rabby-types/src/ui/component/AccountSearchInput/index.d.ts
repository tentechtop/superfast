import React from 'react';
import { TextAreaProps } from 'antd/lib/input/TextArea';
import './index.less';
import type { IDisplayedAccountWithBalance } from '@/ui/models/accountToDisplay';
interface AccountSearchInputProps extends TextAreaProps {
    onSelectedAccount?: (account: IDisplayedAccountWithBalance) => void;
}
declare const AccountSearchInput: React.ForwardRefExoticComponent<AccountSearchInputProps & React.RefAttributes<any>>;
export default AccountSearchInput;
