import { useMemo, useState } from 'react';
import { Minus, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  CATEGORIES,
  CartItem,
  DRINK_SIZES,
  DrinkSize,
  formatCurrency,
  MILK_OPTIONS,
  MilkOption,
  Product,
  ProductCategory,
  VALIDATION,
} from '../types';
import { ProductImage } from './ProductImage';

interface CustomerStorefrontProps {
  products: Product[];
  loading: boolean;
  onAddToCart: (item: CartItem) => void;
  onOpenAdmin: () => void;
}

type CategoryFilter = 'All' | ProductCategory;
type SortOption = 'featured' | 'price-asc' | 'price-desc';

const HERO_IMAGE_PATH = '/src/assets/images/hero_coffee_bar_1797254084121.jpg';

const SIZE_DELTA_CENTS: Record<DrinkSize, number> = {
  Small: -50,
  Regular: 0,
  Large: 75,
  Standard: 0,
};

const MILK_DELTA_CENTS: Record<MilkOption, number> = {
  Whole: 0,
  Oat: 75,
  Almond: 75,
  None: 0,
};

export function CustomerStorefront({
  products,
  loading,
  onAddToCart,
  onOpenAdmin,
}: CustomerStorefrontProps) {
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);

  // Customization modal state
  const [size, setSize] = useState<DrinkSize>('Regular');
  const [milk, setMilk] = useState<MilkOption>('Whole');
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [addedFeedbackId, setAddedFeedbackId] = useState<string | null>(null);

  const visibleProducts = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (!p.available) return false;
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (!queryLower) return true;
      return (
        p.name.toLowerCase().includes(queryLower) ||
        p.category.toLowerCase().includes(queryLower) ||
        p.tastingNotes.toLowerCase().includes(queryLower) ||
        p.description.toLowerCase().includes(queryLower)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return a.priceCents - b.priceCents;
      if (sortBy === 'price-desc') return b.priceCents - a.priceCents;
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [products, selectedCategory, searchQuery, sortBy]);

  const openCustomizeModal = (product: Product) => {
    const isPastry = product.category === 'Pastries';
    const isFilter = product.category === 'Pour Over';
    setActiveProduct(product);
    setSize(isPastry ? 'Standard' : 'Regular');
    setMilk(isPastry || isFilter ? 'None' : 'Whole');
    setQuantity(1);
    setNotes('');
  };

  const handleQuickAdd = (product: Product) => {
    const isPastry = product.category === 'Pastries';
    const isFilter = product.category === 'Pour Over';
    const defaultSize: DrinkSize = isPastry ? 'Standard' : 'Regular';
    const defaultMilk: MilkOption = isPastry || isFilter ? 'None' : 'Whole';

    onAddToCart({
      cartKey: `${product.id}__${defaultSize}__${defaultMilk}__`,
      product,
      size: defaultSize,
      milk: defaultMilk,
      quantity: 1,
      unitPriceCents: product.priceCents,
      notes: '',
    });

    setAddedFeedbackId(product.id);
    window.setTimeout(() => {
      setAddedFeedbackId((prev) => (prev === product.id ? null : prev));
    }, 1000);
  };

  const handleConfirmCustomAdd = () => {
    if (!activeProduct) return;
    const unitPriceCents = Math.max(
      50,
      activeProduct.priceCents + SIZE_DELTA_CENTS[size] + MILK_DELTA_CENTS[milk],
    );
    const trimmedNotes = notes.trim().slice(0, VALIDATION.itemNotesMax);
    onAddToCart({
      cartKey: `${activeProduct.id}__${size}__${milk}__${trimmedNotes}`,
      product: activeProduct,
      size,
      milk,
      quantity,
      unitPriceCents,
      notes: trimmedNotes,
    });
    setActiveProduct(null);
  };

  const modalUnitCents = activeProduct
    ? Math.max(50, activeProduct.priceCents + SIZE_DELTA_CENTS[size] + MILK_DELTA_CENTS[milk])
    : 0;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Section 1: Architectural Split Hero */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-8 pt-8 sm:pt-12 pb-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2 sm:py-4">
            <div>
              <p className="text-xs font-medium tracking-wide text-[#9A4D2A]">
                Small-Batch Specialty Roastery · Order Ahead
              </p>
              <h1 className="mt-4 font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#1B1917] leading-[1.1] text-balance">
                Single-origin coffee, poured and paid in seconds.
              </h1>
              <p className="mt-5 text-base text-[#6B655E] leading-relaxed max-w-xl">
                Browse espresso, hand-poured filter brews, ceremonial matcha, and morning pastries.
                Customize milk and size, pay directly in the app, and pick up at the oak bar.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a
                href="#menu-catalog"
                className="px-6 py-3 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors whitespace-nowrap"
              >
                Explore the Menu
              </a>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="px-5 py-3 text-sm font-medium text-[#1B1917] bg-white border border-[#E5E0D8] hover:border-[#1B1917] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Open Admin Dashboard
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="aspect-video lg:aspect-auto lg:h-full min-h-[260px] max-h-[420px] rounded-xl overflow-hidden bg-[#EFECE6] border border-[#E5E0D8]">
              <img
                src={HERO_IMAGE_PATH}
                alt="Alder Roasters minimalist oak espresso bar and pour-over station"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* 4-Column Shop Highlights Strip */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-6 pt-8 border-t border-[#E5E0D8]">
          <div>
            <p className="text-xs text-[#6B655E]">Roast Profile</p>
            <p className="mt-1 text-sm font-semibold text-[#1B1917]">Light-Medium Single Origin</p>
          </div>
          <div>
            <p className="text-xs text-[#6B655E]">Fulfillment</p>
            <p className="mt-1 text-sm font-semibold text-[#1B1917]">Pickup & Dine-In Service</p>
          </div>
          <div>
            <p className="text-xs text-[#6B655E]">Checkout</p>
            <p className="mt-1 text-sm font-semibold text-[#1B1917]">Card, Digital Wallet & Counter</p>
          </div>
          <div>
            <p className="text-xs text-[#6B655E]">Daily Hours</p>
            <p className="mt-1 text-sm font-semibold text-[#1B1917] tabular-nums">7:00 AM – 6:00 PM</p>
          </div>
        </div>
      </section>

      {/* Section 2: Interactive Menu Catalog (Search + Category Filter + Product Grid) */}
      <section id="menu-catalog" className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-10 flex-1">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E5E0D8]">
          <div>
            <p className="text-xs font-medium text-[#6B655E]">
              Freshly Prepared · {visibleProducts.length} Items Available
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#1B1917]">
              Cafe Menu
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Search Input */}
            <div className="relative min-w-[240px] sm:w-72">
              <Search
                className="w-4 h-4 text-[#6B655E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search espresso, matcha, notes..."
                aria-label="Search menu items"
                className="w-full pl-10 pr-4 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg text-[#1B1917] placeholder:text-[#8C857D] focus:outline-none focus:border-[#9A4D2A]"
              />
            </div>

            {/* Sort Select */}
            <div className="relative flex items-center">
              <SlidersHorizontal
                className="w-4 h-4 text-[#6B655E] absolute left-3 pointer-events-none"
                strokeWidth={1.75}
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort menu items"
                className="pl-9 pr-8 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg text-[#1B1917] focus:outline-none focus:border-[#9A4D2A] cursor-pointer"
              >
                <option value="featured">Featured First</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>
          </div>
        </div>

        {/* Category Segmented Filter Bar */}
        <div
          role="tablist"
          aria-label="Filter menu by category"
          className="mt-6 flex items-center gap-2 overflow-x-auto pb-2"
        >
          {(['All', ...CATEGORIES] as CategoryFilter[]).map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1B1917] text-white'
                    : 'bg-[#EFECE6] text-[#5A534C] hover:text-[#1B1917] hover:bg-[#E5E0D8]'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#EFECE6]" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-24 bg-[#EFECE6] rounded" />
                  <div className="h-5 w-48 bg-[#EFECE6] rounded" />
                  <div className="h-4 w-full bg-[#EFECE6] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : visibleProducts.length === 0 ? (
          <div className="mt-10 bg-white border border-[#E5E0D8] rounded-xl p-12 text-center">
            <h3 className="text-lg font-semibold text-[#1B1917]">No matching items found</h3>
            <p className="mt-2 text-sm text-[#6B655E]">
              Try clearing your search filter or choosing another coffee category.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setSearchQuery('');
              }}
              className="mt-5 px-4 py-2 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {visibleProducts.map((product) => {
              const justAdded = addedFeedbackId === product.id;
              return (
                <article
                  key={product.id}
                  className="group bg-white border border-[#E5E0D8] rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <button
                    type="button"
                    onClick={() => openCustomizeModal(product)}
                    className="aspect-[4/3] w-full overflow-hidden bg-[#EFECE6] text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A4D2A]"
                  >
                    <ProductImage
                      imageKey={product.imageKey}
                      alt={product.name}
                      title={product.name}
                      className="transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-3 text-xs text-[#6B655E]">
                        <span>
                          {product.category}
                          {product.featured ? ' · Signature' : ''}
                        </span>
                        <span className="font-mono text-sm font-semibold text-[#1B1917] tabular-nums">
                          {formatCurrency(product.priceCents)}
                        </span>
                      </div>

                      <h3 className="mt-2 text-base font-semibold text-[#1B1917]">
                        <button
                          type="button"
                          onClick={() => openCustomizeModal(product)}
                          className="text-left hover:text-[#9A4D2A] transition-colors cursor-pointer"
                        >
                          {product.name}
                        </button>
                      </h3>

                      <p className="mt-1.5 text-sm text-[#6B655E] line-clamp-2 leading-relaxed">
                        {product.description}
                      </p>

                      {product.tastingNotes && (
                        <p className="mt-2.5 text-xs text-[#8C857D] truncate">
                          {product.tastingNotes}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#EFECE6] flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openCustomizeModal(product)}
                        className="text-xs font-medium text-[#6B655E] hover:text-[#1B1917] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Customize
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickAdd(product)}
                        className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          justAdded
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-[#1B1917] text-white hover:bg-[#9A4D2A]'
                        }`}
                      >
                        {justAdded ? 'Added to Bag' : '+ Quick Add'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#E5E0D8] bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#6B655E]">
          <div>
            <span className="font-semibold text-[#1B1917]">Alder Roasters</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Specialty Coffee & Bakery</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#menu-catalog" className="hover:text-[#1B1917] transition-colors">
              Full Menu
            </a>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hover:text-[#1B1917] transition-colors cursor-pointer"
            >
              Staff & Admin Console
            </button>
          </div>
        </div>
      </footer>

      {/* Customization Modal */}
      {activeProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customize-modal-title"
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E5E0D8] rounded-xl max-w-lg w-full overflow-hidden shadow-xl">
            <div className="aspect-[16/9] bg-[#EFECE6] relative">
              <ProductImage
                imageKey={activeProduct.imageKey}
                alt={activeProduct.name}
                title={activeProduct.name}
              />
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                aria-label="Close customization dialog"
                className="absolute top-3 right-3 w-9 h-9 rounded-lg bg-white/95 text-[#1B1917] hover:bg-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs text-[#6B655E]">{activeProduct.category}</p>
                  <h3
                    id="customize-modal-title"
                    className="mt-0.5 text-xl font-semibold text-[#1B1917]"
                  >
                    {activeProduct.name}
                  </h3>
                </div>
                <span className="font-mono text-base font-semibold text-[#1B1917] tabular-nums">
                  {formatCurrency(modalUnitCents)}
                </span>
              </div>

              <p className="mt-2 text-sm text-[#6B655E] leading-relaxed">
                {activeProduct.description}
              </p>

              {/* Size Selection */}
              <div className="mt-5">
                <p className="text-xs font-medium text-[#1B1917] mb-2">Size</p>
                <div className="grid grid-cols-3 gap-2">
                  {(activeProduct.category === 'Pastries'
                    ? (['Standard'] as DrinkSize[])
                    : (DRINK_SIZES.filter((s) => s !== 'Standard') as DrinkSize[])
                  ).map((option) => {
                    const selected = size === option;
                    const delta = SIZE_DELTA_CENTS[option];
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setSize(option)}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                          selected
                            ? 'bg-[#1B1917] text-white border-[#1B1917]'
                            : 'bg-white text-[#1B1917] border-[#E5E0D8] hover:border-[#1B1917]'
                        }`}
                      >
                        {option}
                        {delta !== 0
                          ? ` (${delta > 0 ? '+' : ''}${formatCurrency(delta)})`
                          : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Milk Selection (for drinks except pour over / pastries) */}
              {activeProduct.category !== 'Pastries' && (
                <div className="mt-4">
                  <p className="text-xs font-medium text-[#1B1917] mb-2">Milk Option</p>
                  <div className="grid grid-cols-4 gap-2">
                    {MILK_OPTIONS.map((option) => {
                      const selected = milk === option;
                      const delta = MILK_DELTA_CENTS[option];
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setMilk(option)}
                          className={`px-2 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                            selected
                              ? 'bg-[#1B1917] text-white border-[#1B1917]'
                              : 'bg-white text-[#1B1917] border-[#E5E0D8] hover:border-[#1B1917]'
                          }`}
                        >
                          {option}
                          {delta > 0 ? ` +${formatCurrency(delta)}` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Special Notes */}
              <div className="mt-4">
                <label
                  htmlFor="drink-notes"
                  className="block text-xs font-medium text-[#1B1917] mb-1.5"
                >
                  Barista Notes (optional)
                </label>
                <input
                  id="drink-notes"
                  type="text"
                  maxLength={VALIDATION.itemNotesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Extra hot, light ice, warm pastry..."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg text-[#1B1917] focus:outline-none focus:border-[#9A4D2A]"
                />
              </div>

              {/* Quantity & Add CTA */}
              <div className="mt-6 pt-4 border-t border-[#EFECE6] flex items-center justify-between gap-4">
                <div className="flex items-center border border-[#E5E0D8] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="p-2.5 text-[#1B1917] hover:bg-[#FAF9F6] cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-3 text-sm font-mono font-medium tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                    aria-label="Increase quantity"
                    className="p-2.5 text-[#1B1917] hover:bg-[#FAF9F6] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmCustomAdd}
                  className="flex-1 py-2.5 px-5 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors whitespace-nowrap tabular-nums cursor-pointer"
                >
                  Add to Bag · {formatCurrency(modalUnitCents * quantity)}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
