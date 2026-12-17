import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Icon } from './Icon';
import {
  createWalletAccount,
  formatAmount,
  loadWalletStore,
  makeTransactionId,
  saveWalletStore,
  shortAddress,
  type Network,
  type WalletAccount,
  type WalletAction,
  type WalletStore,
  type WalletTransaction,
} from './wallet-model';

export type { WalletAction } from './wallet-model';

type WalletIconName = 'receive' | 'send' | 'stake' | 'rewards' | 'record' | 'user' | 'eye';

const ACTIONS: Record<WalletAction, { title: string; description: string }> = {
  wallet: { title: '钱包管理', description: '创建或导入钱包，并在本机切换当前账户。' },
  network: { title: '网络管理', description: '选择网络或添加自定义网络，连接前请核对 Chain ID 和 RPC。' },
  scan: { title: '扫一扫', description: '粘贴收款地址后，可以直接发起转账。' },
  receive: { title: '收款', description: '复制当前钱包地址，分享给付款方。' },
  send: { title: '转账', description: '填写收款地址与金额，在发送前核对网络和收款地址。' },
  stake: { title: '质押', description: '选择验证者并委托 SFAST，质押会从可用余额中扣除。' },
  rewards: { title: '领取收益', description: '委托奖励与验证者佣金会分别计入可领取收益。' },
  asset: { title: 'SFAST 资产', description: '查看当前网络的余额、质押和交易记录。' },
  records: { title: '交易记录', description: '查看收款、转账、质押、解绑和领取收益记录。' },
  settings: { title: '我的', description: '管理钱包、网络、安全和本地演示设置。' },
  validators: { title: '验证者', description: '查看验证者状态和委托入口。' },
  delegations: { title: '委托管理', description: '查看当前钱包的质押委托。' },
  unbonding: { title: '解绑进度', description: '查看正在解绑的资产和完成时间。' },
  security: { title: '安全中心', description: '设置本地演示锁定和清除本机钱包数据。' },
  messages: { title: '消息', description: '查看钱包通知。' },
};

function WalletIcon({ name }: { name: WalletIconName }) {
  const paths: Record<WalletIconName, ReactNode> = {
    send: <><path d="M6 18 18 6M7 6h11v11" /></>,
    receive: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M4 17v3h16v-3" /></>,
    stake: <><path d="M12 2.5 20 6v5.5c0 5-3.6 8.5-8 10-4.4-1.5-8-5-8-10V6l8-3.5Z" /><path d="m9 12 2.2 2.2L15.8 9.5" /></>,
    rewards: <><rect x="4.5" y="10" width="15" height="10.5" rx="1.5" /><path d="M3.5 7.5h17V10h-17zM12 7.5v13M12 7.5C9 7.5 7.2 6.6 7.2 5.2c0-1 .8-1.7 1.7-1.7 1.7 0 2.7 1.8 3.1 4ZM12 7.5c3 0 4.8-.9 4.8-2.3 0-1-.8-1.7-1.7-1.7-1.7 0-2.7 1.8-3.1 4Z" /></>,
    record: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>,
    user: <><circle cx="12" cy="7.5" r="4" /><path d="M4.5 21v-1a7.5 7.5 0 0 1 15 0v1" /></>,
    eye: <><path d="M2 12s3.6-6.5 10-6.5 10 6.5 10 6.5-3.6 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  };
  return <svg className="simple-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function Field({ label, value, onChange, placeholder, type = 'text', required = false, inputMode }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
  inputMode?: 'decimal' | 'text';
}) {
  return <label className="wallet-field"><span>{label}</span><input value={value} type={type} inputMode={inputMode} required={required} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></label>;
}

function PrimaryButton({ children, type = 'button', onClick, disabled = false, tone = 'dark' }: { children: ReactNode; type?: 'button' | 'submit'; onClick?: () => void; disabled?: boolean; tone?: 'dark' | 'accent' | 'danger' }) {
  return <button type={type} className={`sheet-action sheet-action-${tone}`} onClick={onClick} disabled={disabled}>{children}</button>;
}

function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' | 'success' }) {
  return <p className={`sheet-notice sheet-notice-${tone}`} role={tone === 'error' ? 'alert' : undefined}>{children}</p>;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function transactionLabel(transaction: WalletTransaction): string {
  return ({ receive: '收款', send: '转账', stake: '质押', unstake: '解除质押', claim: '领取收益' })[transaction.type];
}

function activeAccount(store: WalletStore): WalletAccount | null {
  return store.wallets.find((wallet) => wallet.id === store.activeWalletId) ?? null;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('button, input')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab') return;
      const items = ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,[tabindex="0"]');
      if (!items?.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [onClose]);
  return <div className="simple-sheet-backdrop" onClick={onClose}>
    <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className="simple-sheet wallet-feature-sheet" onClick={(event) => event.stopPropagation()}>
      <div className="simple-sheet-handle" />
      <header><h2>{title}</h2><button type="button" className="simple-icon-button" aria-label="关闭" onClick={onClose}><Icon name="close" /></button></header>
      {children}
    </div>
  </div>;
}

function QRPreview({ value }: { value: string }) {
  const cells = Array.from({ length: 225 }, (_, index) => {
    const x = index % 15;
    const y = Math.floor(index / 15);
    const finder = (originX: number, originY: number) => x >= originX && x < originX + 5 && y >= originY && y < originY + 5
      ? (x === originX || x === originX + 4 || y === originY || y === originY + 4 || (x === originX + 2 && y === originY + 2))
      : false;
    if (finder(0, 0) || finder(10, 0) || finder(0, 10)) return true;
    return ((value.charCodeAt(index % value.length) + index * 17) % 7) < 3;
  });
  return <div className="qr-preview" aria-label="收款二维码预览">{cells.map((filled, index) => <i key={index} className={filled ? 'filled' : undefined} />)}</div>;
}

function WalletSheet({ store, setStore, action, onClose, notify, openAction }: {
  store: WalletStore;
  setStore: Dispatch<SetStateAction<WalletStore>>;
  action: WalletAction;
  onClose: () => void;
  notify: (message: string) => void;
  openAction?: (action: WalletAction) => void;
}) {
  const account = activeAccount(store);
  const network = store.networks.find((item) => item.id === store.activeNetworkId) ?? null;
  const [name, setName] = useState('');
  const [secret, setSecret] = useState('');
  const [address, setAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [validator, setValidator] = useState('Superfast Foundation');
  const [customNetwork, setCustomNetwork] = useState({ name: '', chainId: '', rpc: '', explorer: '' });
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'list' | 'create' | 'import'>('list');

  const update = (recipe: (current: WalletStore) => WalletStore) => {
    setStore((current) => {
      const next = recipe(current);
      saveWalletStore(next);
      return next;
    });
  };
  const updateAccount = (recipe: (current: WalletAccount) => WalletAccount) => {
    if (!account) return;
    update((current) => ({ ...current, wallets: current.wallets.map((item) => item.id === account.id ? recipe(item) : item) }));
  };
  const addTransaction = (transaction: WalletTransaction) => update((current) => ({ ...current, transactions: [transaction, ...current.transactions] }));
  const parsedAmount = Number(amount);

  function finishCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) { setError('请输入钱包名称'); return; }
    const next = createWalletAccount(name, `${name}:${secret || 'local-demo'}`);
    update((current) => ({ ...current, wallets: [...current.wallets, next], activeWalletId: next.id, locked: false }));
    notify('钱包已创建，当前为本地演示账户');
    onClose();
  }

  function finishImport(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || secret.trim().length < 8) { setError('请输入钱包名称和至少 8 个字符的助记词或私钥'); return; }
    const next = createWalletAccount(name, secret.trim());
    update((current) => ({ ...current, wallets: [...current.wallets, next], activeWalletId: next.id, locked: false }));
    notify('钱包已导入，敏感输入仅用于本次演示');
    onClose();
  }

  function finishSend(event: React.FormEvent) {
    event.preventDefault();
    if (!account) { setError('请先创建或导入钱包'); return; }
    if (!network) { setError('请先选择网络'); return; }
    if (!address.trim() || !address.startsWith('sf1')) { setError('请输入以 sf1 开头的收款地址'); return; }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) { setError('请输入有效的转账金额'); return; }
    if (parsedAmount > account.balance) { setError('可用余额不足'); return; }
    updateAccount((current) => ({ ...current, balance: current.balance - parsedAmount }));
    addTransaction({ id: makeTransactionId(), type: 'send', amount: parsedAmount, asset: 'SFAST', status: 'completed', address: address.trim(), memo: memo.trim(), createdAt: new Date().toISOString(), networkName: network.name });
    notify('转账已写入本地演示记录');
    onClose();
  }

  function finishStake(event: React.FormEvent) {
    event.preventDefault();
    if (!account) { setError('请先创建或导入钱包'); return; }
    if (!network) { setError('请先选择网络'); return; }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > account.balance) { setError('质押金额必须大于 0 且不超过可用余额'); return; }
    updateAccount((current) => ({ ...current, balance: current.balance - parsedAmount, staked: current.staked + parsedAmount }));
    addTransaction({ id: makeTransactionId(), type: 'stake', amount: parsedAmount, asset: 'SFAST', status: 'completed', memo: validator, createdAt: new Date().toISOString(), networkName: network.name });
    notify(`已委托给 ${validator}`);
    onClose();
  }

  function claimRewards() {
    if (!account || account.rewards <= 0) { setError('当前没有可领取收益'); return; }
    const claimed = account.rewards;
    updateAccount((current) => ({ ...current, balance: current.balance + claimed, rewards: 0 }));
    addTransaction({ id: makeTransactionId(), type: 'claim', amount: claimed, asset: 'SFAST', status: 'completed', createdAt: new Date().toISOString(), networkName: network?.name ?? '未配置网络' });
    notify('收益已领取到可用余额');
    onClose();
  }

  function claimFaucet() {
    if (!account) { setError('请先创建或导入钱包'); return; }
    if (!network || !network.id.includes('testnet')) { setError('请先连接 Superfast 测试网'); return; }
    const amount = 100;
    updateAccount((current) => ({ ...current, balance: current.balance + amount }));
    addTransaction({ id: makeTransactionId(), type: 'receive', amount, asset: 'SFAST', status: 'completed', address: account.address, memo: '测试网水龙头', createdAt: new Date().toISOString(), networkName: network.name });
    notify('已领取 100 SFAST 测试资产');
    onClose();
  }

  function addNetwork(event: React.FormEvent) {
    event.preventDefault();
    if (!customNetwork.name.trim() || !customNetwork.chainId.trim() || !customNetwork.rpc.trim()) { setError('网络名称、Chain ID 和 RPC 地址不能为空'); return; }
    const next: Network = { id: `custom-${Date.now()}`, name: customNetwork.name.trim(), symbol: 'SFAST', chainId: customNetwork.chainId.trim(), rpc: customNetwork.rpc.trim(), explorer: customNetwork.explorer.trim(), isCustom: true };
    update((current) => ({ ...current, networks: [...current.networks, next], activeNetworkId: next.id }));
    notify('自定义网络已添加');
    onClose();
  }

  function renderWalletManagement() {
    if (mode === 'create' || mode === 'import') return <form onSubmit={mode === 'create' ? finishCreate : finishImport}>
      <div className="sheet-form-title">{mode === 'create' ? '创建新钱包' : '导入已有钱包'}</div>
      <Field label="钱包名称" value={name} onChange={setName} placeholder="例如：主钱包" required />
      <Field label={mode === 'create' ? '演示口令（可选）' : '助记词或私钥'} value={secret} onChange={setSecret} placeholder={mode === 'create' ? '不保存真实密钥' : '仅用于生成本地演示地址'} type={mode === 'create' ? 'password' : 'text'} required={mode === 'import'} />
      <Notice>这是浏览器本地演示流程。真实钱包必须使用安全密钥库和正式密钥派生实现。</Notice>
      {error && <Notice tone="error">{error}</Notice>}
      <PrimaryButton type="submit" tone="accent">{mode === 'create' ? '创建钱包' : '导入钱包'}</PrimaryButton>
      <button type="button" className="sheet-link" onClick={() => { setMode('list'); setError(''); }}>返回钱包列表</button>
    </form>;
    return <div className="wallet-management">
      <div className="wallet-list">
        {store.wallets.length === 0 && <div className="sheet-empty-state"><strong>还没有钱包</strong><span>创建或导入一个钱包开始使用</span></div>}
        {store.wallets.map((item) => <button type="button" className={`wallet-list-item ${item.id === store.activeWalletId ? 'selected' : ''}`} key={item.id} onClick={() => { update((current) => ({ ...current, activeWalletId: item.id, locked: false })); notify(`已切换到 ${item.name}`); onClose(); }}>
          <span className="wallet-avatar">{item.name.slice(0, 1).toUpperCase()}</span><span><strong>{item.name}</strong><small>{shortAddress(item.address)}</small></span>{item.id === store.activeWalletId && <b>当前</b>}
        </button>)}
      </div>
      <div className="sheet-button-row"><PrimaryButton onClick={() => setMode('create')} tone="accent">创建钱包</PrimaryButton><PrimaryButton onClick={() => setMode('import')}>导入钱包</PrimaryButton></div>
      {account && <button type="button" className="sheet-link" onClick={() => { update((current) => ({ ...current, locked: true })); notify('钱包已锁定'); onClose(); }}>锁定当前钱包</button>}
    </div>;
  }

  function renderNetwork() {
    return <div className="network-management">
      <div className="sheet-subtitle">选择网络</div>
      {store.networks.map((item) => <button type="button" className={`network-list-item ${item.id === store.activeNetworkId ? 'selected' : ''}`} key={item.id} onClick={() => { update((current) => ({ ...current, activeNetworkId: item.id })); notify(`已切换到 ${item.name}`); onClose(); }}><span className="network-dot" /><span><strong>{item.name}</strong><small>{item.chainId}</small></span>{item.id === store.activeNetworkId && <b>已连接</b>}</button>)}
      <form onSubmit={addNetwork} className="network-form"><div className="sheet-subtitle">添加自定义网络</div><Field label="网络名称" value={customNetwork.name} onChange={(value) => setCustomNetwork({ ...customNetwork, name: value })} placeholder="我的测试网" /><Field label="Chain ID" value={customNetwork.chainId} onChange={(value) => setCustomNetwork({ ...customNetwork, chainId: value })} placeholder="superfast-local-1" /><Field label="RPC 地址" value={customNetwork.rpc} onChange={(value) => setCustomNetwork({ ...customNetwork, rpc: value })} placeholder="https://..." /><Field label="浏览器地址（可选）" value={customNetwork.explorer} onChange={(value) => setCustomNetwork({ ...customNetwork, explorer: value })} placeholder="https://..." />{error && <Notice tone="error">{error}</Notice>}<PrimaryButton type="submit" tone="accent">添加并连接</PrimaryButton></form>
    </div>;
  }

  function renderReceive() {
    if (!account) return <><Notice tone="info">请先创建或导入钱包，才能生成收款地址。</Notice><PrimaryButton onClick={onClose}>知道了</PrimaryButton></>;
    const copy = async () => { await navigator.clipboard?.writeText(account.address); notify('钱包地址已复制'); };
    return <div className="receive-view"><QRPreview value={account.address} /><strong>{account.name}</strong><code>{account.address}</code><button type="button" className="copy-address" onClick={copy}>复制收款地址</button><Notice>请确认付款方使用 {network?.name ?? '当前网络'}，跨网络转账可能导致资产丢失。</Notice></div>;
  }

  function renderSend() {
    return <form onSubmit={finishSend}><Field label="收款地址" value={address} onChange={setAddress} placeholder="sf1..." required /><Field label="转账金额（SFAST）" value={amount} onChange={setAmount} placeholder="0.00" inputMode="decimal" required /><Field label="备注（可选）" value={memo} onChange={setMemo} placeholder="给收款方的备注" />{account && <p className="sheet-balance-hint">可用余额：{formatAmount(account.balance)} SFAST</p>}{error && <Notice tone="error">{error}</Notice>}<Notice>提交后会写入本地演示记录，不会广播真实链上交易。</Notice><PrimaryButton type="submit" tone="accent">确认转账</PrimaryButton></form>;
  }

  function renderStake() {
    return <form onSubmit={finishStake}><div className="validator-card"><strong>{validator}</strong><span>委托 APR 8.4% · 正常运行</span><select value={validator} onChange={(event) => setValidator(event.target.value)}><option>Superfast Foundation</option><option>Orbit Nodes</option><option>Blue Horizon</option></select></div><Field label="质押金额（SFAST）" value={amount} onChange={setAmount} placeholder="0.00" inputMode="decimal" required />{account && <p className="sheet-balance-hint">可用余额：{formatAmount(account.balance)} SFAST</p>}{error && <Notice tone="error">{error}</Notice>}<Notice>质押会从可用余额转入已质押余额。当前演示不会连接验证者节点。</Notice><PrimaryButton type="submit" tone="accent">确认质押</PrimaryButton></form>;
  }

  function renderRecords() {
    const rows = store.transactions.slice(0, 20);
    return <div className="records-view">{rows.length === 0 ? <div className="sheet-empty-state"><strong>暂无记录</strong><span>完成收款、转账或质押后会显示在这里</span></div> : rows.map((item) => <div className="record-row" key={item.id}><span className={`record-type record-type-${item.type}`}><WalletIcon name={item.type === 'receive' ? 'receive' : item.type === 'stake' ? 'stake' : item.type === 'claim' ? 'rewards' : item.type === 'send' ? 'send' : 'record'} /></span><span><strong>{transactionLabel(item)}</strong><small>{formatDate(item.createdAt)} · {item.networkName}</small></span><b className={item.type === 'send' || item.type === 'stake' ? 'outflow' : 'inflow'}>{item.type === 'send' || item.type === 'stake' ? '-' : '+'}{formatAmount(item.amount)} SFAST</b></div>)}</div>;
  }

  function renderAsset() {
    return <div className="asset-view"><div className="asset-summary"><span>可用余额</span><strong>{account ? formatAmount(account.balance) : '--'} <small>SFAST</small></strong></div><div className="asset-summary"><span>已质押</span><strong>{account ? formatAmount(account.staked) : '--'} <small>SFAST</small></strong></div><div className="asset-summary"><span>网络</span><strong>{network?.name ?? '未配置'}</strong></div>{network?.id.includes('testnet') && <PrimaryButton onClick={claimFaucet} tone="accent">领取测试网 SFAST</PrimaryButton>}<PrimaryButton onClick={() => { onClose(); notify('资产数据已是最新'); }}>刷新资产</PrimaryButton></div>;
  }

  function renderRewards() {
    const rewards = account?.rewards ?? 0;
    return <div className="reward-view"><div className="reward-amount"><span>可领取委托奖励</span><strong>{formatAmount(rewards)} <small>SFAST</small></strong></div><div className="reward-amount"><span>验证者佣金</span><strong>0 <small>SFAST</small></strong></div>{error && <Notice tone="error">{error}</Notice>}<PrimaryButton onClick={claimRewards} disabled={rewards <= 0} tone="accent">领取全部收益</PrimaryButton></div>;
  }

  function renderSecurity() {
    return <div className="security-view"><div className="security-row"><span><strong>本地锁定</strong><small>锁定后需要重新选择钱包</small></span><b>{store.locked ? '已锁定' : '未锁定'}</b></div><PrimaryButton onClick={() => { update((current) => ({ ...current, locked: true })); notify('钱包已锁定'); onClose(); }}>立即锁定</PrimaryButton><button type="button" className="sheet-danger-link" onClick={() => { if (window.confirm('确定清除本机保存的钱包和演示记录吗？')) { window.localStorage.clear(); window.location.reload(); } }}>清除本机演示数据</button><Notice>真实产品应将私钥放入系统 Keychain / Keystore，并提供助记词备份校验。</Notice></div>;
  }

  function renderSettings() {
    const items: Array<[string, WalletAction, string]> = [
      ['钱包管理', 'wallet', account ? '切换当前钱包' : '创建或导入钱包'],
      ['网络管理', 'network', network?.name ?? '未配置网络'],
      ['资产与水龙头', 'asset', '查看余额和测试网资产'],
      ['安全中心', 'security', store.locked ? '钱包已锁定' : '锁定与数据管理'],
      ['交易记录', 'records', `${store.transactions.length} 条记录`],
    ];
    return <div className="settings-view">{items.map(([label, next, note]) => <button type="button" className="settings-row" key={next} onClick={() => openAction?.(next)}><span><strong>{label}</strong><small>{note}</small></span><Icon name="chevron" /></button>)}<Notice>这是本地演示钱包。真实环境还需要安全硬件存储、助记词备份校验和链上签名。</Notice></div>;
  }

  function renderGeneric() {
    return <><p>{ACTIONS[action].description}</p><Notice>{action === 'scan' ? '请将地址粘贴到转账表单；相机扫码需要接入原生能力。' : '当前操作已在本地演示流程中可用，真实链上调用需要接入节点与签名服务。'}</Notice><PrimaryButton onClick={onClose}>知道了</PrimaryButton></>;
  }

  const content = action === 'wallet' ? renderWalletManagement()
    : action === 'network' ? renderNetwork()
      : action === 'receive' ? renderReceive()
        : action === 'send' ? renderSend()
          : action === 'stake' ? renderStake()
            : action === 'records' ? renderRecords()
              : action === 'asset' ? renderAsset()
                : action === 'rewards' ? renderRewards()
              : action === 'security' ? renderSecurity()
                : action === 'settings' ? renderSettings()
                    : renderGeneric();
  return <Modal title={ACTIONS[action].title} onClose={onClose}>{content}</Modal>;
}

export function PreviewSheet({ action, onClose }: { action: WalletAction; onClose: () => void }) {
  const [store] = useState<WalletStore>(loadWalletStore);
  return <WalletSheet store={store} setStore={() => undefined} action={action} onClose={onClose} notify={() => undefined} />;
}

export default function SimpleWalletHome() {
  const [action, setAction] = useState<WalletAction | null>(null);
  const [store, setStore] = useState<WalletStore>(() => loadWalletStore());
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [toast, setToast] = useState('');
  const close = useCallback(() => setAction(null), []);
  const account = activeAccount(store);
  const network = store.networks.find((item) => item.id === store.activeNetworkId) ?? null;
  const displayBalance = store.locked ? '••••••' : account ? formatAmount(account.balance) : '--';
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 2600); return () => window.clearTimeout(timer); }, [toast]);

  const notify = useCallback((message: string) => setToast(message), []);
  const open = (next: WalletAction) => setAction(next);
  const onStoreChange: Dispatch<SetStateAction<WalletStore>> = (recipe) => setStore((current) => { const next = typeof recipe === 'function' ? recipe(current) : recipe; saveWalletStore(next); return next; });
  const hasWallet = Boolean(account) && !store.locked;

  return <div className="simple-home">
    <header className="simple-header" data-region="header">
      <button type="button" className="simple-wallet-switch" aria-label="切换钱包" onClick={() => open('wallet')}><img src="/design-preview/superfast-logo.png" alt="" /><span><strong>{store.locked ? '钱包已锁定' : account?.name ?? '我的钱包'}</strong><small>{network?.name ?? '未配置网络'}</small></span><Icon name="down" /></button>
      <div className="simple-header-actions"><button type="button" className="simple-icon-button" aria-label="扫一扫" onClick={() => open('scan')}><Icon name="scan" /></button><button type="button" className="simple-icon-button" aria-label="我的" onClick={() => open('settings')}><Icon name="menu" /></button></div>
    </header>

    <main className="simple-content">
      <section className="simple-balance-card" aria-label="可用余额" data-region="balance">
        <div className="simple-balance-label"><span>可用余额</span><button type="button" aria-label={balanceHidden ? '显示余额' : '隐藏余额'} onClick={() => setBalanceHidden(!balanceHidden)}><WalletIcon name="eye" /></button></div>
        <div className="simple-balance-number"><strong>{balanceHidden ? '••••••' : displayBalance}</strong><span>SFAST</span></div>
        <button type="button" className="simple-network" onClick={() => open('network')}><span className={`simple-network-dot ${network ? 'connected' : ''}`} />{network?.name ?? '未配置网络'}<Icon name="chevron" /></button>
      </section>

      <nav className="simple-shortcuts" aria-label="钱包操作" data-region="shortcuts">
        {[['收款', 'receive', 'receive'], ['转账', 'send', 'send'], ['质押', 'stake', 'stake'], ['领取收益', 'rewards', 'rewards']].map(([label, icon, next]) => <button type="button" key={next} onClick={() => open(next as WalletAction)}><span className="simple-shortcut-icon"><WalletIcon name={icon as WalletIconName} /></span><span>{label}</span></button>)}
      </nav>

      <section className="simple-stake-section" aria-label="质押与收益" data-region="stake">
        <div className="simple-section-heading"><h2>质押与收益</h2><button type="button" onClick={() => open('stake')}>查看<Icon name="chevron" /></button></div>
        <button type="button" className="simple-stake-card" aria-label="查看已质押、解绑中和委托奖励" onClick={() => open('stake')}><span className="simple-stake-item"><span>已质押</span><strong>{hasWallet ? formatAmount(account?.staked ?? 0) : '--'} <small>SFAST</small></strong></span><span className="simple-stake-item"><span>解绑中</span><strong>{hasWallet ? formatAmount(account?.unbonding ?? 0) : '--'} <small>SFAST</small></strong></span><span className="simple-stake-item"><span>委托奖励</span><strong>{hasWallet ? formatAmount(account?.rewards ?? 0) : '--'} <small>SFAST</small></strong></span></button>
      </section>

      <section className="simple-assets-section" aria-label="我的资产" data-region="assets"><div className="simple-section-heading"><h2>我的资产</h2><button type="button" aria-label="查看我的资产" onClick={() => open('asset')}>查看<Icon name="chevron" /></button></div><button type="button" className="simple-asset-card" onClick={() => open('asset')}><img src="/design-preview/superfast-logo.png" alt="" /><span className="simple-asset-name"><strong>SFAST</strong><small>{network?.name ?? '未配置网络'}</small></span><span className="simple-asset-value"><strong>{hasWallet ? formatAmount(account?.balance ?? 0) : '--'}</strong><small>SFAST</small></span><Icon name="chevron" /></button></section>

      <section className="simple-recent-section" aria-label="最近记录" data-region="recent"><div className="simple-section-heading"><h2>最近记录</h2><button type="button" onClick={() => open('records')}>全部<Icon name="chevron" /></button></div><button type="button" className="simple-recent-card" onClick={() => open('records')}><span className="simple-recent-icon"><WalletIcon name="record" /></span><span className="simple-recent-text"><strong>交易记录</strong><small>{store.transactions.length ? `${store.transactions.length} 条本地记录` : '连接网络后查看'}</small></span><Icon name="chevron" /></button></section>
    </main>

    <nav className="simple-bottom-nav" aria-label="底部导航" data-region="navigation"><button type="button" aria-current="page" className="active" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><Icon name="home" /><span>首页</span></button><button type="button" onClick={() => open('stake')}><WalletIcon name="stake" /><span>质押</span></button><button type="button" onClick={() => open('records')}><WalletIcon name="record" /><span>记录</span></button><button type="button" onClick={() => open('settings')}><WalletIcon name="user" /><span>我的</span></button></nav>
    {action && <WalletSheet store={store} setStore={onStoreChange} action={action} onClose={close} notify={notify} openAction={setAction} />}
    {toast && <div className="wallet-toast" role="status">{toast}</div>}
  </div>;
}
