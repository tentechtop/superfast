import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { PreviewSheet } from './SimpleWalletHome';
import type { WalletAction } from './SimpleWalletHome';

type HomeIconName = 'receive' | 'send' | 'stake' | 'rewards' | 'network' | 'validator' | 'delegate' | 'clock' | 'record' | 'wallet' | 'security' | 'asset' | 'eye' | 'home' | 'user' | 'settings';

function HomeIcon({ name }: { name: HomeIconName }) {
  const shapes: Record<HomeIconName, ReactNode> = {
    receive: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M4 17v3h16v-3" /></>,
    send: <><path d="M5 19 19 5M8 5h11v11" /></>,
    stake: <><path d="M12 2.5 20 6v5.5c0 5-3.6 8.5-8 10-4.4-1.5-8-5-8-10V6l8-3.5Z" /><path d="m9 12 2.2 2.2L15.8 9.5" /></>,
    rewards: <><rect x="4.5" y="10" width="15" height="10.5" rx="1.5" /><path d="M3.5 7.5h17V10h-17zM12 7.5v13M12 7.5C9 7.5 7.2 6.6 7.2 5.2c0-1 .8-1.7 1.7-1.7 1.7 0 2.7 1.8 3.1 4ZM12 7.5c3 0 4.8-.9 4.8-2.3 0-1-.8-1.7-1.7-1.7-1.7 0-2.7 1.8-3.1 4Z" /></>,
    network: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c-3.5 3.5-3.5 14.5 0 18M12 3c3.5 3.5 3.5 14.5 0 18" /></>,
    validator: <><path d="m12 2 3 2.3 3.8-.2.9 3.7 2.5 2.9-2.1 3.2.2 3.8-3.7.9-2.8 2.5-3.2-2.1-3.8.2-.9-3.7-2.5-2.8 2.1-3.2-.2-3.8 3.7-.9Z" /><path d="m9 12 2.1 2.1 4.3-4.3" /></>,
    delegate: <><circle cx="8" cy="7" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M2.5 20v-1a5.5 5.5 0 0 1 11 0v1ZM14 15.5a4.3 4.3 0 0 1 7.5 3V20H16" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 6.5V12l3.5 2" /></>,
    record: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2.5" /><path d="M3 9h18M15 13h6v4h-6a2 2 0 0 1 0-4ZM6 5V3.5h12" /></>,
    security: <><path d="M12 2.5 20 6v5.5c0 5-3.6 8.5-8 10-4.4-1.5-8-5-8-10V6l8-3.5Z" /><rect x="9" y="10" width="6" height="5.5" rx="1" /><path d="M10.5 10V8.7a1.5 1.5 0 0 1 3 0V10" /></>,
    asset: <><path d="M4 7h16v13H4zM6 4h12M8 11h8M8 15h5" /></>,
    eye: <><path d="M2 12s3.6-6.5 10-6.5 10 6.5 10 6.5-3.6 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
    home: <><path d="m3 10 9-7 9 7v10H3V10Z" /><path d="M9 20v-6h6v6" /></>,
    user: <><circle cx="12" cy="7.5" r="4" /><path d="M4.5 21v-1a7.5 7.5 0 0 1 15 0v1" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 13.2v-2.4l1.4-1.1-1.3-2.2-1.8.4-1.8-1-0.4-1.8h-2.6l-.8 1.6-2 .4-1.5-1-1.8 1.8 1 1.5-.4 2-1.6.8v2.6l1.8.4 1 1.8-.4 1.8 2.2 1.3 1.1-1.4h2.4l1.1 1.4 2.2-1.3-.4-1.8 1-1.8 1.8-.4v-2.6Z" /></>,
  };
  return <svg className="c-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>;
}

const mainActions: { label: string; icon: HomeIconName; action: WalletAction }[] = [
  { label: '收款', icon: 'receive', action: 'receive' },
  { label: '转账', icon: 'send', action: 'send' },
  { label: '质押', icon: 'stake', action: 'stake' },
  { label: '领收益', icon: 'rewards', action: 'rewards' },
];
const serviceActions: { label: string; icon: HomeIconName; action: WalletAction; tone: string }[] = [
  { label: '我的资产', icon: 'asset', action: 'asset', tone: 'blue' },
  { label: '网络管理', icon: 'network', action: 'network', tone: 'indigo' },
  { label: '验证者', icon: 'validator', action: 'validators', tone: 'blue' },
  { label: '委托管理', icon: 'delegate', action: 'delegations', tone: 'purple' },
  { label: '解绑进度', icon: 'clock', action: 'unbonding', tone: 'orange' },
  { label: '交易记录', icon: 'record', action: 'records', tone: 'blue' },
  { label: '钱包管理', icon: 'wallet', action: 'wallet', tone: 'indigo' },
  { label: '安全中心', icon: 'security', action: 'security', tone: 'green' },
];

export default function CWalletHome({ initialPage = 'home' }: { initialPage?: 'home' | 'profile' }) {
  const [action, setAction] = useState<WalletAction | null>(null);
  const [page, setPage] = useState<'home' | 'profile'>(initialPage);
  const [balanceHidden, setBalanceHidden] = useState(false);
  const close = useCallback(() => setAction(null), []);
  const changePage = (next: 'home' | 'profile') => { setPage(next); window.scrollTo({ top: 0 }); };
  const value = balanceHidden ? '••••' : '--';

  return <div className="c-app">
    {page === 'home' ? <>
      <header className="c-header" data-c-region="header">
        <div className="c-brand-title"><img src="/design-preview/superfast-logo.png" alt="superfast" /><h1>钱包</h1></div>
        <div className="c-header-buttons"><button type="button" className="c-round-button" aria-label="消息" onClick={() => setAction('messages')}><Icon name="message" /></button><button type="button" className="c-round-button" aria-label="扫一扫" onClick={() => setAction('scan')}><Icon name="scan" /></button></div>
      </header>
      <main className="c-content">
        <nav className="c-quick-actions" aria-label="钱包操作" data-c-region="quick">
          {mainActions.map(({ label, icon, action: next }) => <button type="button" key={next} onClick={() => setAction(next)}><HomeIcon name={icon} /><span>{label}</span></button>)}
        </nav>
        <section className="c-balance-card" aria-label="可用余额" data-c-region="balance">
          <div className="c-balance-copy"><div className="c-balance-caption">可用余额 <button type="button" aria-label={balanceHidden ? '显示余额' : '隐藏余额'} onClick={() => setBalanceHidden(!balanceHidden)}><HomeIcon name="eye" /></button></div><div className="c-balance-value"><strong>{value}</strong><span>SFAST</span></div></div>
          <button className="c-network" type="button" onClick={() => setAction('network')}>未配置网络<Icon name="chevron" /></button>
        </section>
        <nav className="c-services" aria-label="钱包服务" data-c-region="services">
          {serviceActions.map(({ label, icon, action: next, tone }) => <button type="button" key={next} onClick={() => setAction(next)}><span className={`c-service-icon c-tone-${tone}`}><HomeIcon name={icon} /></span><span>{label}</span></button>)}
        </nav>
        <button type="button" className="c-record-strip" data-c-region="records" onClick={() => setAction('records')}><span className="c-strip-icon"><HomeIcon name="record" /></span><span className="c-strip-copy"><strong>交易记录</strong><small>连接网络后查看</small></span><span className="c-strip-link">查看<Icon name="chevron" /></span></button>
        <section className="c-stake-card" aria-label="质押与收益" data-c-region="stake">
          <div className="c-stake-primary"><h2>质押与收益</h2><span>已质押</span><strong>{value} <small>SFAST</small></strong><button type="button" onClick={() => setAction('stake')}>查看详情<Icon name="chevron" /></button></div>
          <div className="c-stake-secondary"><button type="button" onClick={() => setAction('unbonding')}><span>解绑中</span><strong>{value} <small>SFAST</small></strong><Icon name="chevron" /></button><button type="button" onClick={() => setAction('rewards')}><span>委托奖励</span><strong>{value} <small>SFAST</small></strong><Icon name="chevron" /></button></div>
        </section>
        <section className="c-asset-card" aria-label="我的资产" data-c-region="asset"><div className="c-asset-heading"><h2>我的资产</h2><button type="button" onClick={() => setAction('asset')}>查看全部<Icon name="chevron" /></button></div><button type="button" className="c-asset-item" onClick={() => setAction('asset')}><img src="/design-preview/superfast-logo.png" alt="" /><span><strong>SFAST</strong><small>superfast 原生资产</small></span><span className="c-asset-amount"><strong>{value}</strong><small>SFAST</small></span><Icon name="chevron" /></button></section>
      </main>
    </> : <>
      <header className="c-header c-profile-header"><h1>我的</h1><button type="button" className="c-round-button" aria-label="设置" onClick={() => setAction('settings')}><HomeIcon name="settings" /></button></header>
      <main className="c-profile-content">
        <section className="c-profile-intro"><img src="/design-preview/superfast-logo.png" alt="superfast" /><span><strong>我的钱包</strong><small>创建或恢复钱包后使用</small></span><button type="button" onClick={() => setAction('wallet')}>钱包管理</button></section>
        <section className="c-profile-assets" aria-label="我的资产"><div className="c-profile-heading"><div className="c-profile-title"><h2>我的资产 <small>(SFAST)</small></h2><button type="button" aria-label={balanceHidden ? '显示余额' : '隐藏余额'} onClick={() => setBalanceHidden(!balanceHidden)}><HomeIcon name="eye" /></button></div><button type="button" onClick={() => setAction('network')}>网络管理<Icon name="chevron" /></button></div><div className="c-profile-metrics"><div><span>可用余额</span><strong>{value}</strong></div><div><span>已质押</span><strong>{value}</strong></div></div><button type="button" className="c-profile-state" onClick={() => setAction('network')}><span className="c-status-dot" />未配置网络<Icon name="chevron" /></button></section>
        <div className="c-profile-cards"><button type="button" onClick={() => setAction('unbonding')}><span className="c-profile-card-icon c-tone-orange"><HomeIcon name="clock" /></span><strong>解绑进度</strong><small>查看完成时间</small></button><button type="button" onClick={() => setAction('rewards')}><span className="c-profile-card-icon c-tone-blue"><HomeIcon name="rewards" /></span><strong>委托奖励</strong><small>查看待领取收益</small></button></div>
        <section className="c-profile-services" aria-label="钱包服务"><h2>钱包服务</h2><nav>{serviceActions.filter(({ action: next }) => ['wallet','network','security','records'].includes(next)).map(({ label, icon, action: next, tone }) => <button type="button" key={next} onClick={() => setAction(next)}><span className={`c-service-icon c-tone-${tone}`}><HomeIcon name={icon} /></span><span>{label}</span></button>)}</nav></section>
      </main>
    </>}
    <nav className="c-bottom-nav" aria-label="底部导航" data-c-region="navigation">
      <button type="button" aria-current={page === 'home' ? 'page' : undefined} className={page === 'home' ? 'active' : ''} onClick={() => changePage('home')}><HomeIcon name="home" /><span>首页</span></button>
      <button type="button" onClick={() => setAction('stake')}><HomeIcon name="stake" /><span>质押</span></button>
      <button type="button" onClick={() => setAction('records')}><HomeIcon name="record" /><span>记录</span></button>
      <button type="button" aria-current={page === 'profile' ? 'page' : undefined} className={page === 'profile' ? 'active' : ''} onClick={() => changePage('profile')}><HomeIcon name="user" /><span>我的</span></button>
    </nav>
    {action && <PreviewSheet action={action} onClose={close} />}
  </div>;
}
