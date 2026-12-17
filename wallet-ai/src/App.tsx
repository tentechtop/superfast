import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './Icon';

const quickActions: { title: string; icon: IconName }[] = [
  { title: 'Alpha', icon: 'alpha' }, { title: '股票', icon: 'stocks' },
  { title: '理财', icon: 'earn' }, { title: '邀请好友', icon: 'invite' },
  { title: '更多', icon: 'more' },
];
const navigation: { title: string; icon: IconName }[] = [
  { title: '首页', icon: 'home' }, { title: '市场', icon: 'market' },
  { title: '交易', icon: 'trade' }, { title: '发现', icon: 'discover' },
  { title: '资产', icon: 'assets' },
];
const tokens = [
  { symbol: 'AKE', name: 'AKEDO', price: '¥0.035164', change: '+8.42%', volume: '24h 成交额 ¥1,286万', category: '热门', chain: 'BSC', badge: '5x', alpha: true, color: 'transparent' },
  { symbol: 'BTC', name: 'Bitcoin', price: '¥682,431.26', change: '+1.28%', volume: '24h 成交额 ¥268亿', category: '热门', chain: '全部', badge: '', alpha: false, color: '#ed9d31' },
  { symbol: 'SOL', name: 'Solana', price: '¥1,058.32', change: '−0.62%', volume: '24h 成交额 ¥31.2亿', category: '热门', chain: 'Solana', badge: '', alpha: false, color: '#6e68c1' },
  { symbol: 'HOOD', name: 'Robinhood', price: '¥1,023.84', change: '+2.16%', volume: '行情展示', category: '股票', chain: 'Robinhood', badge: '', alpha: false, color: '#75ae59' },
];

function IconButton({ label, icon, onClick, className = '' }: { label: string; icon: IconName; onClick: () => void; className?: string }) {
  return <button type="button" className={`icon-button ${className}`} aria-label={label} onClick={onClick}><Icon name={icon} /></button>;
}

function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const items = panelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a,input,[tabindex="0"]');
        if (!items?.length) return;
        const first = items[0]; const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = oldOverflow; document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [onClose]);
  return <div className="sheet-backdrop" onClick={onClose}>
    <div ref={panelRef} className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onClick={(event) => event.stopPropagation()}>
      <div className="sheet-handle" /><header className="sheet-header"><h2>{title}</h2><IconButton label="关闭" icon="close" onClick={onClose} /></header>
      {children}
    </div>
  </div>;
}

export default function App() {
  const [platform, setPlatform] = useState('钱包');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('热门');
  const [chain, setChain] = useState('全部');
  const [period, setPeriod] = useState('1小时');
  const [showPeriods, setShowPeriods] = useState(false);
  const [performancePeriod, setPerformancePeriod] = useState('1D');
  const [nav, setNav] = useState('首页');
  const [slide, setSlide] = useState(6);
  const [sheet, setSheet] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const marketRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!toast) return; const id = window.setTimeout(() => setToast(''), 2600); return () => window.clearTimeout(id); }, [toast]);

  const showFeature = (name: string) => setSheet(name);
  const filtered = tokens.filter((token) => {
    const matchesCategory = category === '热门' || category === token.category || category === '自选';
    return matchesCategory && (chain === '全部' || token.chain === chain) && `${token.symbol} ${token.name}`.toLowerCase().includes(query.toLowerCase());
  });
  function selectNav(title: string) {
    setNav(title);
    if (title === '首页') window.scrollTo({ top: 0, behavior: 'smooth' });
    else if (title === '市场') marketRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else showFeature(title);
  }

  return <div className="mobile-app">
    <header className="toolbar" data-region="toolbar">
      <IconButton label="菜单" icon="menu" onClick={() => showFeature('菜单')} />
      <IconButton label="客服" icon="support" onClick={() => showFeature('帮助与客服')} />
      <div className="platform-toggle" aria-label="交易平台与钱包切换">
        {['交易平台', '钱包'].map((item) => <button type="button" key={item} aria-pressed={platform === item} className={platform === item ? 'selected' : ''} onClick={() => { setPlatform(item); if (item === '交易平台') setToast('交易平台视图预览'); }}>{item}</button>)}
      </div>
      <IconButton label="扫码" icon="scan" onClick={() => showFeature('扫一扫')} />
      <IconButton label="消息" icon="message" onClick={() => showFeature('消息中心')} />
    </header>

    <main className="page-content">
      <form className="search-bar" role="search" data-region="search" onSubmit={(event) => { event.preventDefault(); marketRef.current?.scrollIntoView({ behavior: 'smooth' }); searchRef.current?.blur(); }}>
        <input ref={searchRef} aria-label="搜索币种" placeholder="热门合约 · BTCUSDT" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" />
        {query ? <IconButton label="清除搜索" icon="close" onClick={() => setQuery('')} /> : <button type="submit" className="icon-button" aria-label="搜索"><Icon name="search" /></button>}
      </form>

      <section className="wallet-overview" aria-label="钱包概览" data-region="wallet">
        <div className="wallet-identity">
          <button type="button" className="wallet-switch" onClick={() => showFeature('我的钱包')}>
            <img className="wallet-brand" src="/assets/superfast.svg" alt="superfast" /><span>My Wallet</span><Icon name="chevron" size={17} />
          </button>
          <IconButton label="复制钱包地址" icon="copy" onClick={() => setToast('尚未连接钱包，暂无可复制的收款地址')} />
        </div>
        <div className="balance-row"><div className="balance" aria-label="余额 零元">¥0</div><button type="button" className="receive-button" onClick={() => showFeature('接收资产')}>接收</button></div>
        <button type="button" className="performance" aria-label="切换收益统计周期" onClick={() => setPerformancePeriod((value) => value === '1D' ? '1W' : value === '1W' ? '1M' : '1D')}><span className="period-label">{performancePeriod}</span><span>¥0 (0%)</span><Icon name="down" size={13} /></button>
      </section>

      <nav className="quick-actions" aria-label="快捷入口" data-region="shortcuts">
        {quickActions.map(({ title, icon }) => <button type="button" className="quick-action" key={title} onClick={() => { if (title === '股票') { setCategory('股票'); marketRef.current?.scrollIntoView({ behavior: 'smooth' }); } else showFeature(title); }}><span className="quick-icon"><Icon name={icon} size={31} /></span><span>{title}</span></button>)}
      </nav>

      <section className="campaign" aria-label="活动轮播" data-region="campaign">
        <div className="campaign-copy"><h1>交易足球预测，即有机会瓜分<br /><span>100,000 USDT 奖池</span></h1><button type="button" className="campaign-link" onClick={() => showFeature('活动详情')}>立即预测<Icon name="chevron" size={15} /></button></div>
        <img className="campaign-art" src="/assets/campaign-coin.png" alt="黄色足球主题金币插画" />
        <div className="carousel-dots" aria-label="选择活动"><span className="sr-only">当前第 {slide + 1} 张</span>{Array.from({ length: 8 }, (_, index) => <button type="button" key={index} aria-label={`活动 ${index + 1}`} aria-pressed={slide === index} className={slide === index ? 'active' : ''} onClick={() => { setSlide(index); if (index !== 6) setToast('此处保留轮播交互，当前仅提供参考图活动素材'); }} />)}</div>
      </section>

      <section className="info-cards" aria-label="追踪与赛事" data-region="cards">
        <button type="button" className="tracking-card info-card" onClick={() => showFeature('追踪动态')}>
          <span className="info-card-title">追踪<Icon name="chevron" size={17} /></span>
          <span className="tracked-token"><span className="tracked-avatar">C</span><strong>CORLA</strong></span>
          <span className="tracking-description"><span>6位交易者发布…</span><img src="/assets/trader-avatars.png" alt="三位交易者头像" /></span>
        </button>
        <div className="sports-card info-card">
          <button type="button" className="info-card-title" onClick={() => showFeature('NBA 赛事')}>NBA<Icon name="chevron" size={17} /></button>
          <button type="button" className="match" onClick={() => showFeature('IND · DEN')}>
            <span className="team"><img src="/assets/team-ind.png" alt="印第安纳步行者队" /><span>IND</span></span>
            <span className="match-time"><span>11-8</span><strong>06:00</strong></span>
            <span className="team"><img src="/assets/team-den.png" alt="丹佛掘金队" /><span>DEN</span></span>
          </button>
          <div className="match-dots" aria-label="赛事 1 / 3"><i className="active" /><i /><i /></div>
        </div>
        <button type="button" className="floating-assistant" aria-label="打开小助手" onClick={() => showFeature('小助手')}><img src="/assets/assistant.png" alt="" /></button>
      </section>

      <section className="market-panel" aria-label="行情" data-region="market" ref={marketRef}>
        <div className="market-tabs" role="tablist" aria-label="行情分类">
          <button type="button" className={`favorite-tab ${category === '自选' ? 'active' : ''}`} role="tab" aria-selected={category === '自选'} aria-label="自选" onClick={() => setCategory('自选')}><Icon name="star" size={24} /></button>
          {['持仓', '热门', '股票', '合约', '预测市场'].map((item) => <button type="button" key={item} role="tab" aria-selected={category === item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}
        </div>
        <div className="market-filters">
          <div className="chain-filters" aria-label="网络筛选">{['全部', 'BSC', 'Robinhood', 'Solana'].map((item) => <button type="button" key={item} aria-pressed={chain === item} className={chain === item ? 'active' : ''} onClick={() => setChain(item)}>{item}</button>)}</div>
          <div className="time-selector"><button type="button" aria-expanded={showPeriods} aria-haspopup="menu" onClick={() => setShowPeriods(!showPeriods)}>{period}<span className="triangle" /></button>{showPeriods && <div className="time-menu" role="menu">{['1小时', '4小时', '24小时', '7天'].map((item) => <button type="button" role="menuitemradio" aria-checked={period === item} key={item} onClick={() => { setPeriod(item); setShowPeriods(false); }}>{item}{period === item && <Icon name="check" size={14} />}</button>)}</div>}</div>
        </div>
        <div className="token-list" role="tabpanel" aria-label={`${category}币种列表`}>
          {filtered.map((token) => <button type="button" className="token-row" key={token.symbol} onClick={() => showFeature(`${token.symbol} 行情详情`)}>
            <span className="token-avatar" style={{ backgroundColor: token.color }}>{token.symbol === 'AKE' ? <span className="ake-mark">a</span> : token.symbol.slice(0, 1)}</span>
            <span className="token-detail"><span className="token-title"><strong>{token.symbol}</strong>{token.badge && <span className="token-badge">{token.badge}</span>}{token.alpha && <span className="alpha-badge">a</span>}</span><span className="token-volume">{token.volume}</span></span>
            <span className="token-value"><strong>{token.price}</strong><span className={token.change.startsWith('−') ? 'negative' : 'positive'}>{token.change}</span></span>
          </button>)}
          {filtered.length === 0 && <div className="empty-state">{category === '持仓' ? '暂无持仓' : '暂无匹配内容'}<span>{category === '持仓' ? '连接钱包后查看你的资产' : '试试其他分类或搜索条件'}</span></div>}
        </div>
        <p className="market-footnote">页面展示数据，不构成实时行情</p>
      </section>
    </main>

    <nav className="bottom-nav" aria-label="底部导航" data-region="bottom-nav">{navigation.map(({ title, icon }) => <button type="button" key={title} aria-current={nav === title ? 'page' : undefined} className={nav === title ? 'active' : ''} onClick={() => selectNav(title)}><Icon name={icon} size={23} /><span>{title}</span></button>)}</nav>

    {toast && <div className="toast" role="status">{toast}</div>}
    {sheet && <Sheet title={sheet} onClose={() => setSheet(null)}>
      {sheet === '菜单' ? <div className="menu-items"><div className="sheet-brand"><img src="/assets/superfast.svg" alt="" /><strong>superfast</strong></div>{['我的钱包', '网络管理', '外观设置', '帮助与客服'].map((item) => <button type="button" key={item} onClick={() => setSheet(item)}>{item}<Icon name="chevron" size={18} /></button>)}</div>
        : sheet === '我的钱包' ? <div className="wallet-sheet"><div className="sheet-wallet"><img src="/assets/superfast.svg" alt="superfast" /><div><strong>My Wallet</strong><p>尚未连接钱包</p></div></div><p>这是首页视觉预览，不会读取或创建钱包密钥。</p><button type="button" className="sheet-primary" onClick={() => setSheet(null)}>返回首页</button></div>
        : sheet === '扫一扫' ? <div className="scanner-sheet"><Icon name="scan" size={92} /><p>扫描收款地址二维码</p><span>此预览尚未接入相机与钱包</span></div>
        : sheet === '消息中心' ? <div className="sheet-empty"><Icon name="message" size={42} /><p>暂无消息</p></div>
        : sheet === '接收资产' ? <div className="wallet-sheet"><p>连接钱包后，在这里查看收款地址与二维码。</p><p className="secondary">当前为页面预览，没有可用的链上收款地址。</p><button type="button" className="sheet-primary" onClick={() => setSheet('我的钱包')}>查看钱包</button></div>
        : <div className="wallet-sheet"><p>{sheet === '活动详情' ? '交易足球预测，即有机会瓜分 100,000 USDT 奖池' : sheet}</p><p className="secondary">此入口用于展示页面交互。参考图中的活动、行情与赛事为示例内容，尚未接入交易或外部服务。</p><button type="button" className="sheet-primary" onClick={() => setSheet(null)}>我知道了</button></div>}
    </Sheet>}
  </div>;
}
