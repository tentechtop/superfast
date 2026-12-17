import SimpleWalletHome from './SimpleWalletHome';
import CWalletHome from './CWalletHome';
import './c-wallet.css';

export default function DesignPreview() {
  const parameters = new URLSearchParams(window.location.search);
  const selected = parameters.get('style');
  const variant = selected === 'b' || selected === 'c' ? selected : 'a';
  const isStartup = parameters.get('screen') === 'startup';
  return <div className={`design-theme design-theme--${variant}`}>
    {isStartup ? <main className="startup-preview" aria-label="启动页设计预览">
      <div className="startup-brand"><img src="/design-preview/superfast-logo.png" alt="superfast" /><h1>superfast</h1><p>WALLET</p><span className="startup-accent" aria-hidden="true" /></div>
      <p className="startup-footer">安全掌握每一笔资产</p>
    </main> : variant === 'c' ? <CWalletHome initialPage={parameters.get('screen') === 'profile' ? 'profile' : 'home'} /> : <SimpleWalletHome />}
  </div>;
}
