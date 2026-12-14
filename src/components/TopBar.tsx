import { ShoppingBag } from 'lucide-react';
import { AppView } from '../types';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  bagCount: number;
  onOpenBag: () => void;
}

export function TopBar({ activeView, onNavigate, bagCount, onOpenBag }: TopBarProps) {
  const navItems: { id: AppView; label: string }[] = [
    { id: 'storefront', label: 'Menu' },
    { id: 'orders', label: 'My Orders' },
    { id: 'admin', label: 'Admin Console' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#FAF9F6]/95 backdrop-blur-sm border-b border-[#E5E0D8]">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('storefront')}
          className="font-display text-xl font-semibold tracking-tight text-[#1B1917] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#9A4D2A]"
        >
          Alder Roasters
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Primary" className="flex items-center gap-5 sm:gap-7">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#9A4D2A] ${
                  isActive
                    ? 'text-[#1B1917] border-[#9A4D2A]'
                    : 'text-[#6B655E] border-transparent hover:text-[#1B1917] hover:border-[#D5CFC6]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onOpenBag}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A4D2A]"
          >
            <ShoppingBag className="w-4 h-4" strokeWidth={1.75} />
            <span className="tabular-nums">Bag ({bagCount})</span>
          </button>
        </div>
      </div>
    </header>
  );
}
