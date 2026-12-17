import { useAccountFetchStage } from '@/renderer/hooks/rabbyx/useAccount';
import { Button, message } from 'antd';
import React from 'react';
import styles from './GettingStarted.module.less';

export default function GettingStarted() {

  const { isFinishedFetchAccounts } = useAccountFetchStage();

  const onClickButton = React.useCallback(() => {
    window.rabbyDesktop.ipcRenderer.invoke('superfast:open-account-flow', 'create')
      .catch(() => message.error('Unable to open wallet setup. Unlock an existing wallet first.'));
  }, []);

  return (
    <div className={styles['page-welcome']}>
      <div className={styles.container}>
        <img
          src="superfast-internal://assets/icons/welcome/logo.svg"
          alt=""
          className={styles.logo}
        />
        <h1 className={styles.slogan}>superfast Wallet</h1>
        <Button
          type="primary"
          className={styles['btn-start']}
          onClick={onClickButton}
          disabled={!isFinishedFetchAccounts}
        >
          Create wallet
        </Button>
        <Button onClick={() => { window.rabbyDesktop.ipcRenderer.invoke('superfast:open-account-flow', 'import').catch(() => message.error('Unlock your wallet before adding an account')); }}>Import wallet</Button>
      </div>
    </div>
  );
}
