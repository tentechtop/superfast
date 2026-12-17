import type { CSSProperties, ReactNode } from 'react';

export type IconName = 'menu' | 'support' | 'scan' | 'message' | 'search' | 'chevron' | 'down' | 'copy' | 'alpha' | 'stocks' | 'earn' | 'invite' | 'more' | 'home' | 'market' | 'trade' | 'discover' | 'assets' | 'star' | 'close' | 'check';

export function Icon({ name, size = 24, className = '', style }: { name: IconName; size?: number; className?: string; style?: CSSProperties }) {
  const shapes: Record<IconName, ReactNode> = {
    menu: <path d="M3 5h18M3 12h18M3 19h18" />,
    support: <><path d="M5 12V9a7 7 0 0 1 14 0v3M19 17c0 3-2 4-5 4" /><rect x="3" y="11" width="4" height="8" rx="2" /><rect x="17" y="11" width="4" height="8" rx="2" /><path d="M12 21h2" /></>,
    scan: <><path d="M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5M7 12h10" /></>,
    message: <><path d="M3 3h18v14H9l-6 4V3Z" /><path d="M7 7h10M7 11h10" /></>,
    search: <><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" /></>,
    chevron: <path d="m9 5 7 7-7 7" />,
    down: <path d="m5 9 7 7 7-7" />,
    copy: <><path d="M8 3h12v14" /><rect x="3" y="7" width="13" height="14" rx=".8" /></>,
    alpha: <><rect x="2.5" y="4.5" width="19" height="17" rx="1.3" /><path d="M7 2v5M17 2v5M3 9h18" /><path d="M15.8 12.2v6.6M15.3 13c-4.7-3.1-8.8 1-6.6 4.4 1.6 2.4 5.2 1.5 6.6-.6" stroke="#edbe03" strokeWidth="2.8" /></>,
    stocks: <><rect x="3" y="6" width="6" height="12" rx=".7" /><path d="M6 2v4M6 18v4M16 2v3M13 12V5h6v6" /><circle cx="17" cy="18" r="4.4" stroke="#f0c514" /><path d="m17 15.8 2.2 2.2-2.2 2.2-2.2-2.2Z" fill="#f0c514" stroke="none" /></>,
    earn: <><path d="m10 5-1-3h6l-1 3M10 6c-5 3-6 9-7 15 6 1 12 1 18 0-1-6-2-12-7-15Z" /><path d="m12 10 3 4-3 4-3-4Z" fill="#f2c400" stroke="none" /></>,
    invite: <><ellipse cx="8.5" cy="6.5" rx="4.2" ry="5" /><path d="M1.5 22v-3a7 7 0 0 1 14 0v3" /><path d="M19 8v8M15 12h8" stroke="#efc300" /></>,
    more: <><rect x="2" y="2.5" width="7" height="7" rx=".9" /><rect x="14" y="14" width="7" height="7" rx=".9" /><circle cx="5.5" cy="17.5" r="3.6" /><path d="m17.5 1.8 4.7 4.7-4.7 4.7-4.7-4.7Z" fill="#f1c511" stroke="none" /></>,
    home: <><path d="m2 10 10-8 10 8v11H2V10Z" /><path d="m12 9 4 4-4 4-4-4Z" className="home-diamond" fill="currentColor" stroke="none" /></>,
    market: <><path d="M3 2v19h19M6 15l5-5 4 3 6-7M16 6h5v5" /></>,
    trade: <><path d="M5 3h12l4 4M21 7h-6M21 7V1M19 21H7l-4-4M3 17h6M3 17v6M8 12l4-4 4 4-4 4Z" /></>,
    discover: <><circle cx="12" cy="12" r="10" /><path d="m9 9 7-2-2 8-7 2Z" /></>,
    assets: <><rect x="2" y="3" width="20" height="18" rx="1.8" /><path d="M2 8h20m-8 3 4 4-4 4-4-4Z" /></>,
    star: <path d="m12 1.5 3.2 6.6 7.3 1.1-5.3 5.1 1.3 7.2-6.5-3.4-6.5 3.4 1.3-7.2L1.5 9.2l7.3-1.1Z" fill="currentColor" stroke="none" />,
    close: <path d="m5 5 14 14M19 5 5 19" />,
    check: <path d="m4 12 5 5L20 6" />,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className={`icon ${className}`} style={style} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{shapes[name]}</svg>;
}
