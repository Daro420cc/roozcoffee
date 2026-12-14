export const CATEGORIES = [
  'Espresso',
  'Pour Over',
  'Cold Brew',
  'Matcha & Tea',
  'Pastries',
] as const;

export type ProductCategory = (typeof CATEGORIES)[number];

export const STAFF_ROLES = ['Admin', 'Manager', 'Barista', 'Cashier'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_SHIFTS = ['Morning', 'Afternoon', 'Evening', 'Full Day'] as const;
export type StaffShift = (typeof STAFF_SHIFTS)[number];

export const ORDER_STATUSES = ['pending', 'preparing', 'ready', 'completed', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const DRINK_SIZES = ['Small', 'Regular', 'Large', 'Standard'] as const;
export type DrinkSize = (typeof DRINK_SIZES)[number];

export const MILK_OPTIONS = ['Whole', 'Oat', 'Almond', 'None'] as const;
export type MilkOption = (typeof MILK_OPTIONS)[number];

export type PaymentMethod = 'Card' | 'Digital Wallet' | 'Counter';
export type PaymentStatus = 'paid' | 'pending_counter';
export type OrderType = 'Pickup' | 'Dine-In';

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  priceCents: number;
  description: string;
  tastingNotes: string;
  imageKey: string;
  available: boolean;
  featured: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderItem {
  productId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  size: DrinkSize;
  milk: MilkOption;
  notes: string;
  category?: ProductCategory;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  items: OrderItem[];
  subtotalCents: number;
  taxCents: number;
  tipCents: number;
  totalCents: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  cardLast4: string;
  orderType: OrderType;
  tableOrPickupNote: string;
  status: OrderStatus;
  orderDay: string;
  orderMonth: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  shift: StaffShift;
  hourlyRateCents: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  cartKey: string;
  product: Product;
  size: DrinkSize;
  milk: MilkOption;
  quantity: number;
  unitPriceCents: number;
  notes: string;
}

export type AppView = 'storefront' | 'orders' | 'admin';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'ndaro0761@gmail.com';

export const VALIDATION = {
  productNameMin: 2,
  productNameMax: 80,
  productDescMin: 4,
  productDescMax: 320,
  tastingNotesMax: 100,
  imageKeyMax: 120000,
  customerNameMax: 80,
  tableNoteMax: 80,
  itemNotesMax: 120,
  staffNameMin: 2,
  staffNameMax: 80,
  staffEmailMin: 5,
  staffEmailMax: 120,
  maxOrderItems: 20,
} as const;

export const IMAGE_PRESETS: Record<string, { label: string; src: string }> = {
  espresso: {
    label: 'Espresso & Latte Art',
    src: '/src/assets/images/drink_espresso_latte_1797254085246.jpg',
  },
  pourover: {
    label: 'Single-Origin Pour Over',
    src: '/src/assets/images/drink_pour_over_1797254084037.jpg',
  },
  matcha: {
    label: 'Iced Ceremonial Matcha',
    src: '/src/assets/images/drink_iced_matcha_1797254085685.jpg',
  },
  coldbrew: {
    label: 'Cold Brew Tonic',
    src: '/src/assets/images/drink_cold_brew_1797254084109.jpg',
  },
  pastry: {
    label: 'Artisanal Morning Pastries',
    src: '/src/assets/images/pastry_croissant_1797254088345.jpg',
  },
  roastery: {
    label: 'Roastery Espresso Bar',
    src: '/src/assets/images/hero_coffee_bar_1797254084121.jpg',
  },
};

export function resolveProductImageSrc(imageKey: string): string | null {
  if (IMAGE_PRESETS[imageKey]) {
    return IMAGE_PRESETS[imageKey].src;
  }
  if (
    imageKey.startsWith('/src/assets/') ||
    imageKey.startsWith('https://') ||
    imageKey.startsWith('data:image/')
  ) {
    return imageKey;
  }
  return null;
}

export function normalizeEmailKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

export function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(cents / 100);
}

export function getLocalDateParts(date: Date = new Date()): { day: string; month: string } {
  const year = date.getFullYear();
  const monthNum = String(date.getMonth() + 1).padStart(2, '0');
  const dayNum = String(date.getDate()).padStart(2, '0');
  return {
    day: `${year}-${monthNum}-${dayNum}`,
    month: `${year}-${monthNum}`,
  };
}

export function generateOrderNumber(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `ORD-${suffix}`;
}
