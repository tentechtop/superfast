/// <reference types="@/background/desktop-inject/type" />
import { WalletController } from 'background/controller/wallet';
import 'reflect-metadata';
import './desktop-inject/bridge';
declare global {
    interface Window {
        wallet: WalletController;
    }
}
