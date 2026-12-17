import React from 'react';
import { HDPathType } from './HDPathTypeButton';
import { Account } from './AccountList';
export type InitAccounts = {
    [key in HDPathType]: Account[];
};
export declare const GridPlusManager: React.FC;
