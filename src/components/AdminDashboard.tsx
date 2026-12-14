import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BarChart3,
  Check,
  Coffee,
  Database,
  Edit3,
  Image as ImageIcon,
  Link2,
  LogOut,
  PackagePlus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildSampleHistoricalOrders,
  STARTER_PRODUCTS,
  STARTER_STAFF,
} from '../data/seedCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  CATEGORIES,
  formatCurrency,
  getLocalDateParts,
  IMAGE_PRESETS,
  normalizeEmailKey,
  Order,
  ORDER_STATUSES,
  OrderStatus,
  Product,
  ProductCategory,
  STAFF_ROLES,
  STAFF_SHIFTS,
  StaffMember,
  StaffRole,
  StaffShift,
  VALIDATION,
} from '../types';
import { ProductImage } from './ProductImage';

interface AdminDashboardProps {
  user: User | null;
  authReady: boolean;
  currentRole: StaffRole | null;
  products: Product[];
  orders: Order[];
  staff: StaffMember[];
  signingIn?: boolean;
  authError?: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onBackToStorefront: () => void;
}

type AdminSection = 'analytics' | 'orders' | 'products' | 'staff';
type ChartRangeMode = 'daily-in-month' | 'monthly-in-year';

const STATUS_TRANSITION: Partial<Record<OrderStatus, { next: OrderStatus; label: string }>> = {
  pending: { next: 'preparing', label: 'Start Preparing' },
  preparing: { next: 'ready', label: 'Mark Ready' },
  ready: { next: 'completed', label: 'Complete' },
};

const ROLE_PERMISSIONS: { role: StaffRole; scope: string; capabilities: string }[] = [
  {
    role: 'Admin',
    scope: 'Full System Control',
    capabilities: 'Sales analytics, order overrides, product CRUD, staff & admin role management',
  },
  {
    role: 'Manager',
    scope: 'Store Operations',
    capabilities: 'Sales analytics, order queue, product CRUD, barista & cashier roster management',
  },
  {
    role: 'Barista',
    scope: 'Espresso & Bar Queue',
    capabilities: 'View incoming orders, advance preparation status (Pending → Preparing → Ready)',
  },
  {
    role: 'Cashier',
    scope: 'Counter & Pickup',
    capabilities: 'View order queue, settle pay-at-counter orders, mark orders completed',
  },
];

export function AdminDashboard({
  user,
  authReady,
  currentRole,
  products,
  orders,
  staff,
  signingIn = false,
  authError = null,
  onSignIn,
  onSignOut,
  onBackToStorefront,
}: AdminDashboardProps) {
  const { day: todayStr, month: thisMonthStr } = getLocalDateParts(new Date());

  const [section, setSection] = useState<AdminSection>('analytics');
  const [selectedDay, setSelectedDay] = useState(todayStr);
  const [selectedMonth, setSelectedMonth] = useState(thisMonthStr);
  const [chartMode, setChartMode] = useState<ChartRangeMode>('daily-in-month');
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);

  // Order queue filters
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [orderSearch, setOrderSearch] = useState('');

  // Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState<ProductCategory>('Espresso');
  const [prodPriceDollars, setProdPriceDollars] = useState('5.50');
  const [prodDescription, setProdDescription] = useState('');
  const [prodTastingNotes, setProdTastingNotes] = useState('');
  const [prodImageKey, setProdImageKey] = useState('espresso');
  const [prodAvailable, setProdAvailable] = useState(true);
  const [prodFeatured, setProdFeatured] = useState(false);
  const [prodError, setProdError] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productSearch, setProductSearch] = useState('');

  // Staff modal state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('Barista');
  const [staffShift, setStaffShift] = useState<StaffShift>('Morning');
  const [staffHourlyDollars, setStaffHourlyDollars] = useState('22.00');
  const [staffActive, setStaffActive] = useState(true);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [savingStaff, setSavingStaff] = useState(false);

  const canManageCatalogAndStaff = currentRole === 'Admin' || currentRole === 'Manager';
  const canViewFullAnalytics = currentRole === 'Admin' || currentRole === 'Manager';

  // Keep selectedMonth synchronized if user picks a day in a different month
  const handleDayChange = (newDay: string) => {
    setSelectedDay(newDay);
    if (/^\d{4}-\d{2}-\d{2}$/.test(newDay)) {
      setSelectedMonth(newDay.slice(0, 7));
    }
  };

  // --- Sales Analytics Calculations ---
  const analytics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const dayOrders = validOrders.filter((o) => o.orderDay === selectedDay);
    const monthOrders = validOrders.filter((o) => o.orderMonth === selectedMonth);

    const dayRevenueCents = dayOrders.reduce((sum, o) => sum + o.totalCents, 0);
    const monthRevenueCents = monthOrders.reduce((sum, o) => sum + o.totalCents, 0);
    const avgOrderCents =
      monthOrders.length > 0 ? Math.round(monthRevenueCents / monthOrders.length) : 0;

    const activeQueueCount = orders.filter(
      (o) => o.status === 'pending' || o.status === 'preparing' || o.status === 'ready',
    ).length;

    // Daily chart data for selectedMonth (days 01..daysInMonth)
    const [yearStr, monthNumStr] = selectedMonth.split('-');
    const yearNum = Number(yearStr) || new Date().getFullYear();
    const monthNum = Number(monthNumStr) || new Date().getMonth() + 1;
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

    const dailyMap = new Map<string, { revenueCents: number; count: number }>();
    for (const o of monthOrders) {
      const prev = dailyMap.get(o.orderDay) || { revenueCents: 0, count: 0 };
      dailyMap.set(o.orderDay, {
        revenueCents: prev.revenueCents + o.totalCents,
        count: prev.count + 1,
      });
    }

    const dailySeries = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = String(i + 1).padStart(2, '0');
      const fullDay = `${selectedMonth}-${dayNum}`;
      const bucket = dailyMap.get(fullDay) || { revenueCents: 0, count: 0 };
      return {
        label: dayNum,
        fullDate: fullDay,
        revenue: Number((bucket.revenueCents / 100).toFixed(2)),
        orders: bucket.count,
      };
    });

    // Monthly chart data for selectedYear
    const monthNames = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    const monthlyMap = new Map<string, { revenueCents: number; count: number }>();
    for (const o of validOrders) {
      if (o.orderMonth.startsWith(`${yearStr}-`)) {
        const prev = monthlyMap.get(o.orderMonth) || { revenueCents: 0, count: 0 };
        monthlyMap.set(o.orderMonth, {
          revenueCents: prev.revenueCents + o.totalCents,
          count: prev.count + 1,
        });
      }
    }

    const monthlySeries = monthNames.map((name, idx) => {
      const mKey = `${yearStr}-${String(idx + 1).padStart(2, '0')}`;
      const bucket = monthlyMap.get(mKey) || { revenueCents: 0, count: 0 };
      return {
        label: name,
        fullDate: mKey,
        revenue: Number((bucket.revenueCents / 100).toFixed(2)),
        orders: bucket.count,
      };
    });

    // Top products in selectedMonth
    const productTotals = new Map<string, { name: string; qty: number; revenueCents: number }>();
    for (const o of monthOrders) {
      for (const item of o.items) {
        const prev = productTotals.get(item.name) || {
          name: item.name,
          qty: 0,
          revenueCents: 0,
        };
        productTotals.set(item.name, {
          name: item.name,
          qty: prev.qty + item.quantity,
          revenueCents: prev.revenueCents + item.unitPriceCents * item.quantity,
        });
      }
    }
    const topProducts = Array.from(productTotals.values())
      .sort((a, b) => b.revenueCents - a.revenueCents)
      .slice(0, 5);

    // Payment methods in selectedMonth
    const paymentMix = monthOrders.reduce(
      (acc, o) => {
        acc[o.paymentMethod] = (acc[o.paymentMethod] || 0) + o.totalCents;
        return acc;
      },
      { Card: 0, 'Digital Wallet': 0, Counter: 0 } as Record<string, number>,
    );

    return {
      dayOrderCount: dayOrders.length,
      dayRevenueCents,
      monthOrderCount: monthOrders.length,
      monthRevenueCents,
      avgOrderCents,
      activeQueueCount,
      dailySeries,
      monthlySeries,
      topProducts,
      paymentMix,
    };
  }, [orders, selectedDay, selectedMonth]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.orderDay.includes(q)
      );
    });
  }, [orders, orderStatusFilter, orderSearch]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.tastingNotes.toLowerCase().includes(q),
    );
  }, [products, productSearch]);

  // --- Handlers ---
  const handleSeedDemoData = async () => {
    if (!user || !canManageCatalogAndStaff) return;
    setSeeding(true);
    setSeedMessage(null);
    try {
      const existingProductIds = new Set(products.map((p) => p.id));
      const existingOrderIds = new Set(orders.map((o) => o.id));
      const existingStaffIds = new Set(staff.map((s) => s.id));

      const batch = writeBatch(db);
      let writeCount = 0;

      for (const item of STARTER_PRODUCTS) {
        if (existingProductIds.has(item.id)) continue;
        const { id, ...rest } = item;
        batch.set(doc(db, 'products', id), {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        writeCount += 1;
      }

      const sampleOrders = buildSampleHistoricalOrders(user.uid);
      for (const ord of sampleOrders) {
        if (existingOrderIds.has(ord.id)) continue;
        const { id, ...rest } = ord;
        batch.set(doc(db, 'orders', id), {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        writeCount += 1;
      }

      for (const member of STARTER_STAFF) {
        const staffId = normalizeEmailKey(member.email);
        if (existingStaffIds.has(staffId)) continue;
        batch.set(doc(db, 'staff', staffId), {
          ...member,
          email: member.email.toLowerCase(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        writeCount += 1;
      }

      if (writeCount === 0) {
        setSeedMessage('Starter menu, sample sales, and team roster are already populated.');
      } else {
        await batch.commit();
        setSeedMessage('Starter menu, sample daily/monthly sales, and team roster published.');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'batch_seed');
    } finally {
      setSeeding(false);
    }
  };

  const handleUpdateOrderStatus = async (order: Order, nextStatus: OrderStatus) => {
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: nextStatus,
        paymentStatus:
          nextStatus === 'completed' && order.paymentMethod === 'Counter'
            ? 'paid'
            : order.paymentStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleMarkOrderPaid = async (order: Order) => {
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        paymentStatus: 'paid',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const CATEGORY_DEFAULT_IMAGE: Record<ProductCategory, string> = {
    Espresso: 'espresso',
    'Pour Over': 'pourover',
    'Cold Brew': 'coldbrew',
    'Matcha & Tea': 'matcha',
    Pastries: 'pastry',
  };

  const [customImageUrl, setCustomImageUrl] = useState('');
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  const openAddProductModal = () => {
    setEditingProduct(null);
    setProdName('');
    setProdCategory('Espresso');
    setProdPriceDollars('5.50');
    setProdDescription('');
    setProdTastingNotes('');
    setProdImageKey('espresso');
    setCustomImageUrl('');
    setImageUploadError(null);
    setProdAvailable(true);
    setProdFeatured(false);
    setProdError(null);
    setProductModalOpen(true);
  };

  const openEditProductModal = (product: Product) => {
    setEditingProduct(product);
    setProdName(product.name);
    setProdCategory(product.category);
    setProdPriceDollars((product.priceCents / 100).toFixed(2));
    setProdDescription(product.description);
    setProdTastingNotes(product.tastingNotes);
    setProdImageKey(product.imageKey);
    setCustomImageUrl(product.imageKey.startsWith('https://') ? product.imageKey : '');
    setImageUploadError(null);
    setProdAvailable(product.available);
    setProdFeatured(product.featured);
    setProdError(null);
    setProductModalOpen(true);
  };

  const handleProductCategoryChange = (nextCategory: ProductCategory) => {
    setProdCategory(nextCategory);
    if (!editingProduct && IMAGE_PRESETS[prodImageKey]) {
      setProdImageKey(CATEGORY_DEFAULT_IMAGE[nextCategory]);
    }
  };

  const handleProductImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    setImageUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setImageUploadError('Please choose a valid image file (PNG, JPG, or WebP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setImageUploadError('Unable to read the selected image.');
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxWidth = 480;
        const maxHeight = 360;
        const scale = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setImageUploadError('Image processing is unavailable in this browser.');
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let compressed = canvas.toDataURL('image/jpeg', 0.78);
        if (compressed.length > VALIDATION.imageKeyMax) {
          compressed = canvas.toDataURL('image/jpeg', 0.55);
        }
        if (compressed.length > VALIDATION.imageKeyMax) {
          setImageUploadError('Image is too detailed after compression. Please pick a smaller image.');
          return;
        }

        setCustomImageUrl('');
        setProdImageKey(compressed);
      };
      img.onerror = () => {
        setImageUploadError('Could not decode the selected image.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setProdError(null);

    const name = prodName.trim();
    const description = prodDescription.trim();
    const tastingNotes = prodTastingNotes.trim().slice(0, VALIDATION.tastingNotesMax);
    const priceCents = Math.round(Number(prodPriceDollars) * 100);

    if (name.length < VALIDATION.productNameMin || name.length > VALIDATION.productNameMax) {
      setProdError(
        `Product name must be between ${VALIDATION.productNameMin} and ${VALIDATION.productNameMax} characters.`,
      );
      return;
    }
    if (
      description.length < VALIDATION.productDescMin ||
      description.length > VALIDATION.productDescMax
    ) {
      setProdError(
        `Description must be between ${VALIDATION.productDescMin} and ${VALIDATION.productDescMax} characters.`,
      );
      return;
    }
    if (!Number.isInteger(priceCents) || priceCents < 50 || priceCents > 50000) {
      setProdError('Enter a valid price between $0.50 and $500.00.');
      return;
    }

    setSavingProduct(true);
    try {
      if (editingProduct) {
        await updateDoc(doc(db, 'products', editingProduct.id), {
          name,
          category: prodCategory,
          priceCents,
          description,
          tastingNotes,
          imageKey: prodImageKey.trim().slice(0, VALIDATION.imageKeyMax) || 'espresso',
          available: prodAvailable,
          featured: prodFeatured,
          updatedAt: serverTimestamp(),
        });
      } else {
        const slug = name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 40);
        const newId = `prod_${slug || 'item'}_${Date.now().toString(36)}`;
        await setDoc(doc(db, 'products', newId), {
          name,
          category: prodCategory,
          priceCents,
          description,
          tastingNotes,
          imageKey: prodImageKey.trim().slice(0, VALIDATION.imageKeyMax) || 'espresso',
          available: prodAvailable,
          featured: prodFeatured,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setProductModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        editingProduct ? OperationType.UPDATE : OperationType.CREATE,
        editingProduct ? `products/${editingProduct.id}` : 'products',
      );
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleProductField = async (
    product: Product,
    field: 'available' | 'featured',
  ) => {
    try {
      await updateDoc(doc(db, 'products', product.id), {
        [field]: !product[field],
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    try {
      await deleteDoc(doc(db, 'products', product.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `products/${product.id}`);
    }
  };

  const openAddStaffModal = () => {
    setEditingStaff(null);
    setStaffName('');
    setStaffEmail('');
    setStaffRole('Barista');
    setStaffShift('Morning');
    setStaffHourlyDollars('22.00');
    setStaffActive(true);
    setStaffError(null);
    setStaffModalOpen(true);
  };

  const openEditStaffModal = (member: StaffMember) => {
    setEditingStaff(member);
    setStaffName(member.name);
    setStaffEmail(member.email);
    setStaffRole(member.role);
    setStaffShift(member.shift);
    setStaffHourlyDollars((member.hourlyRateCents / 100).toFixed(2));
    setStaffActive(member.active);
    setStaffError(null);
    setStaffModalOpen(true);
  };

  const handleSaveStaff = async (e: FormEvent) => {
    e.preventDefault();
    setStaffError(null);

    const name = staffName.trim();
    const email = staffEmail.trim().toLowerCase();
    const hourlyRateCents = Math.round(Number(staffHourlyDollars) * 100);

    if (name.length < VALIDATION.staffNameMin || name.length > VALIDATION.staffNameMax) {
      setStaffError(
        `Staff name must be between ${VALIDATION.staffNameMin} and ${VALIDATION.staffNameMax} characters.`,
      );
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > VALIDATION.staffEmailMax) {
      setStaffError('Enter a valid email address.');
      return;
    }
    if (currentRole !== 'Admin' && staffRole === 'Admin') {
      setStaffError('Only the Owner/Admin can assign the Admin role.');
      return;
    }
    if (!Number.isInteger(hourlyRateCents) || hourlyRateCents < 0 || hourlyRateCents > 100000) {
      setStaffError('Enter a valid hourly rate.');
      return;
    }

    setSavingStaff(true);
    const staffId = editingStaff ? editingStaff.id : normalizeEmailKey(email);
    let opType = editingStaff ? OperationType.UPDATE : OperationType.CREATE;
    try {
      let existingRecord = editingStaff;
      if (!existingRecord) {
        const snap = await getDoc(doc(db, 'staff', staffId));
        if (snap.exists()) {
          existingRecord = { id: snap.id, ...(snap.data() as Omit<StaffMember, 'id'>) };
        }
      }

      if (existingRecord) {
        if (currentRole !== 'Admin' && existingRecord.role === 'Admin') {
          setStaffError('Only the Owner/Admin can modify an Admin account.');
          return;
        }
        opType = OperationType.UPDATE;
        await updateDoc(doc(db, 'staff', staffId), {
          name,
          role: staffRole,
          shift: staffShift,
          hourlyRateCents,
          active: staffActive,
          updatedAt: serverTimestamp(),
        });
      } else {
        opType = OperationType.CREATE;
        await setDoc(doc(db, 'staff', staffId), {
          name,
          email,
          role: staffRole,
          shift: staffShift,
          hourlyRateCents,
          active: staffActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setStaffModalOpen(false);
    } catch (error) {
      handleFirestoreError(error, opType, `staff/${staffId}`);
    } finally {
      setSavingStaff(false);
    }
  };

  const handleToggleStaffActive = async (member: StaffMember) => {
    try {
      await updateDoc(doc(db, 'staff', member.id), {
        active: !member.active,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `staff/${member.id}`);
    }
  };

  const handleDeleteStaff = async (member: StaffMember) => {
    try {
      await deleteDoc(doc(db, 'staff', member.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `staff/${member.id}`);
    }
  };

  // --- Auth & Access Gates ---
  if (!authReady) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12">
        <div className="h-10 w-64 bg-[#EFECE6] rounded animate-pulse" />
      </div>
    );
  }

  if (!user || !currentRole) {
    return (
      <section className="max-w-2xl mx-auto px-4 sm:px-8 py-16">
        <div className="bg-white border border-[#E5E0D8] rounded-xl p-8 sm:p-10">
          <div className="flex items-center gap-3 text-[#9A4D2A]">
            <ShieldCheck className="w-6 h-6" strokeWidth={1.75} />
            <span className="text-xs font-medium tracking-wide">Integrated Operations Console</span>
          </div>
          <h1 className="mt-3 font-display text-3xl font-semibold text-[#1B1917] text-balance">
            Admin & Staff Authentication
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#6B655E] leading-relaxed">
            Sign in with your authorized Google account to access daily and monthly sales
            analytics, manage the cafe menu, fulfill incoming orders, and assign staff roles.
          </p>

          {user && !currentRole && (
            <div className="mt-5 p-4 bg-[#FAF9F6] border border-[#E5E0D8] rounded-lg text-sm text-[#1B1917]">
              <p className="font-medium">Signed in as {user.email}</p>
              <p className="mt-1 text-xs text-[#6B655E]">
                This account does not currently hold an active Staff or Admin role. Ask the store
                owner to add your email in Staff & Roles, or switch to the owner account.
              </p>
            </div>
          )}

          {authError && (
            <p className="mt-5 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5">
              {authError}
            </p>
          )}

          <div className="mt-7 flex flex-wrap items-center gap-3">
            {!user ? (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void onSignIn()}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {signingIn ? 'Opening Google Sign-In...' : 'Sign In with Google'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Switch Account
              </button>
            )}
            <button
              type="button"
              onClick={onBackToStorefront}
              className="px-5 py-2.5 text-sm font-medium text-[#1B1917] bg-[#EFECE6] hover:bg-[#E5E0D8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Return to Storefront
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 flex flex-col lg:flex-row gap-8">
      {/* Admin Workspace Sidebar */}
      <aside className="lg:w-64 shrink-0">
        <div className="bg-white border border-[#E5E0D8] rounded-xl p-5 space-y-6">
          <div className="pb-4 border-b border-[#EFECE6]">
            <p className="text-xs text-[#6B655E]">Signed in · {currentRole}</p>
            <p className="mt-1 text-sm font-semibold text-[#1B1917] truncate">
              {user.displayName || user.email}
            </p>
            <p className="text-xs text-[#8C857D] truncate">{user.email}</p>
          </div>

          <nav aria-label="Admin sections" className="space-y-1">
            {(
              [
                { id: 'analytics', label: 'Sales & Analytics', icon: BarChart3 },
                { id: 'orders', label: `Order Queue (${analytics.activeQueueCount})`, icon: Coffee },
                { id: 'products', label: `Menu Products (${products.length})`, icon: PackagePlus },
                { id: 'staff', label: `Staff & Roles (${staff.length})`, icon: Users },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#1B1917] text-white'
                      : 'text-[#5A534C] hover:bg-[#FAF9F6] hover:text-[#1B1917]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          {canManageCatalogAndStaff && (
            <div className="pt-4 border-t border-[#EFECE6] space-y-2.5">
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeedDemoData()}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1B1917] bg-[#EFECE6] hover:bg-[#E5E0D8] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                <span>{seeding ? 'Populating...' : 'Populate Sample Data'}</span>
              </button>
              {seedMessage && (
                <p className="text-xs text-[#16A34A] leading-snug">{seedMessage}</p>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-[#EFECE6] flex flex-col gap-2">
            <button
              type="button"
              onClick={onBackToStorefront}
              className="w-full py-2 px-3 text-xs font-medium text-[#1B1917] border border-[#E5E0D8] hover:border-[#1B1917] rounded-lg transition-colors cursor-pointer"
            >
              Customer Storefront
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#6B655E] hover:text-[#B91C1C] rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Admin Content Viewport */}
      <main className="flex-1 min-w-0 space-y-6">
        {/* SECTION 1: SALES & ANALYTICS */}
        {section === 'analytics' && (
          <div className="space-y-6">
            {/* Header & Date Controls */}
            <div className="bg-white border border-[#E5E0D8] rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#6B655E]">Operations / Revenue Intelligence</p>
                <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#1B1917]">
                  Daily & Monthly Sales
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label htmlFor="admin-day-picker" className="block text-[11px] text-[#6B655E] mb-1">
                    Inspect Day
                  </label>
                  <input
                    id="admin-day-picker"
                    type="date"
                    value={selectedDay}
                    onChange={(e) => handleDayChange(e.target.value)}
                    className="px-3 py-1.5 text-sm font-mono bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-month-picker"
                    className="block text-[11px] text-[#6B655E] mb-1"
                  >
                    Inspect Month
                  </label>
                  <input
                    id="admin-month-picker"
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="px-3 py-1.5 text-sm font-mono bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                  />
                </div>
              </div>
            </div>

            {/* 4-Column Tabular KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="bg-white border border-[#E5E0D8] rounded-xl p-5">
                <p className="text-xs text-[#6B655E]">Sales on {selectedDay}</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-[#1B1917] tabular-nums">
                  {formatCurrency(analytics.dayRevenueCents)}
                </p>
                <p className="mt-1 text-xs text-[#6B655E] tabular-nums">
                  {analytics.dayOrderCount} completed or active orders
                </p>
              </div>

              <div className="bg-white border border-[#E5E0D8] rounded-xl p-5">
                <p className="text-xs text-[#6B655E]">Sales in {selectedMonth}</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-[#1B1917] tabular-nums">
                  {formatCurrency(analytics.monthRevenueCents)}
                </p>
                <p className="mt-1 text-xs text-[#6B655E] tabular-nums">
                  {analytics.monthOrderCount} total monthly orders
                </p>
              </div>

              <div className="bg-white border border-[#E5E0D8] rounded-xl p-5">
                <p className="text-xs text-[#6B655E]">Average Order Value</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-[#1B1917] tabular-nums">
                  {formatCurrency(analytics.avgOrderCents)}
                </p>
                <p className="mt-1 text-xs text-[#6B655E]">Includes tax & barista tip</p>
              </div>

              <div className="bg-white border border-[#E5E0D8] rounded-xl p-5">
                <p className="text-xs text-[#6B655E]">Active Bar Queue</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-[#9A4D2A] tabular-nums">
                  {analytics.activeQueueCount}
                </p>
                <p className="mt-1 text-xs text-[#6B655E]">Pending, preparing, or ready</p>
              </div>
            </div>

            {/* Interactive Revenue & Volume Chart */}
            <div className="bg-white border border-[#E5E0D8] rounded-xl p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                  <h2 className="text-lg font-semibold text-[#1B1917]">
                    {chartMode === 'daily-in-month'
                      ? `Daily Sales Trend (${selectedMonth})`
                      : `Monthly Sales Overview (${selectedMonth.slice(0, 4)})`}
                  </h2>
                  <p className="text-xs text-[#6B655E]">
                    Revenue in USD and order volume across the selected period
                  </p>
                </div>

                <div className="inline-flex p-1 bg-[#EFECE6] rounded-lg self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setChartMode('daily-in-month')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      chartMode === 'daily-in-month'
                        ? 'bg-white text-[#1B1917] shadow-sm'
                        : 'text-[#6B655E] hover:text-[#1B1917]'
                    }`}
                  >
                    Daily View
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('monthly-in-year')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      chartMode === 'monthly-in-year'
                        ? 'bg-white text-[#1B1917] shadow-sm'
                        : 'text-[#6B655E] hover:text-[#1B1917]'
                    }`}
                  >
                    Monthly View
                  </button>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {chartMode === 'daily-in-month' ? (
                    <AreaChart
                      data={analytics.dailySeries}
                      margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#9A4D2A" stopOpacity={0.22} />
                          <stop offset="95%" stopColor="#9A4D2A" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#6B655E' }}
                        axisLine={{ stroke: '#E5E0D8' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#6B655E' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(val: number) => `$${val}`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          border: '1px solid #E5E0D8',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                        formatter={(value: unknown, name: unknown) => [
                          name === 'revenue' ? `$${Number(value).toFixed(2)}` : String(value),
                          name === 'revenue' ? 'Revenue' : 'Orders',
                        ]}
                        labelFormatter={(label) => `Day ${label} (${selectedMonth})`}
                      />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        stroke="#9A4D2A"
                        strokeWidth={2}
                        fill="url(#salesFill)"
                      />
                    </AreaChart>
                  ) : (
                    <BarChart
                      data={analytics.monthlySeries}
                      margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#6B655E' }}
                        axisLine={{ stroke: '#E5E0D8' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#6B655E' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(val: number) => `$${val}`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          border: '1px solid #E5E0D8',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                        formatter={(value: unknown, name: unknown) => [
                          name === 'revenue' ? `$${Number(value).toFixed(2)}` : String(value),
                          name === 'revenue' ? 'Revenue' : 'Orders',
                        ]}
                      />
                      <Bar dataKey="revenue" fill="#1B1917" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            {/* Secondary Analytical Breakdown: Top Products & Payment Methods */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E5E0D8] rounded-xl p-6">
                <h2 className="text-base font-semibold text-[#1B1917]">
                  Top Selling Items ({selectedMonth})
                </h2>
                {analytics.topProducts.length === 0 ? (
                  <p className="mt-4 text-sm text-[#6B655E]">
                    No orders recorded for {selectedMonth} yet.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[#EFECE6]">
                    {analytics.topProducts.map((item) => (
                      <div
                        key={item.name}
                        className="py-3 flex items-center justify-between gap-4 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#1B1917] truncate">{item.name}</p>
                          <p className="text-xs text-[#6B655E] tabular-nums">
                            {item.qty} units sold
                          </p>
                        </div>
                        <span className="font-mono font-semibold text-[#1B1917] tabular-nums">
                          {formatCurrency(item.revenueCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-[#E5E0D8] rounded-xl p-6">
                <h2 className="text-base font-semibold text-[#1B1917]">
                  Payment Channel Mix ({selectedMonth})
                </h2>
                <div className="mt-4 space-y-4">
                  {(['Card', 'Digital Wallet', 'Counter'] as const).map((method) => {
                    const cents = analytics.paymentMix[method] || 0;
                    const pct =
                      analytics.monthRevenueCents > 0
                        ? Math.round((cents / analytics.monthRevenueCents) * 100)
                        : 0;
                    return (
                      <div key={method}>
                        <div className="flex justify-between text-sm mb-1.5">
                          <span className="font-medium text-[#1B1917]">{method}</span>
                          <span className="font-mono text-[#6B655E] tabular-nums">
                            {formatCurrency(cents)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 bg-[#EFECE6] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#9A4D2A] rounded-full transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {!canViewFullAnalytics && (
                  <p className="mt-4 text-xs text-[#6B655E]">
                    Viewing live shift metrics as {currentRole}.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SECTION 2: ORDER QUEUE */}
        {section === 'orders' && (
          <div className="bg-white border border-[#E5E0D8] rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#1B1917]">
                  Live Order Queue
                </h1>
                <p className="text-xs text-[#6B655E]">
                  Advance preparation states and settle counter payments
                </p>
              </div>

              <div className="relative sm:w-64">
                <Search className="w-4 h-4 text-[#6B655E] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order # or customer..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {(['all', ...ORDER_STATUSES] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setOrderStatusFilter(status)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                    orderStatusFilter === status
                      ? 'bg-[#1B1917] text-white'
                      : 'bg-[#EFECE6] text-[#5A534C] hover:text-[#1B1917]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            {filteredOrders.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#6B655E]">
                No orders match the current filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E0D8] text-xs font-medium text-[#6B655E]">
                      <th className="py-3 pr-4">Order</th>
                      <th className="py-3 pr-4">Customer & Type</th>
                      <th className="py-3 pr-4">Items</th>
                      <th className="py-3 pr-4">Payment</th>
                      <th className="py-3 pr-4 text-right">Total</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6] text-sm">
                    {filteredOrders.map((order) => {
                      const nextTransition = STATUS_TRANSITION[order.status];
                      const isTerminal =
                        order.status === 'completed' || order.status === 'cancelled';
                      return (
                        <tr key={order.id} className="hover:bg-[#FAF9F6]/70">
                          <td className="py-3.5 pr-4 align-top">
                            <p className="font-mono text-xs font-semibold text-[#1B1917]">
                              {order.orderNumber}
                            </p>
                            <p className="font-mono text-xs text-[#8C857D]">{order.orderDay}</p>
                          </td>
                          <td className="py-3.5 pr-4 align-top">
                            <p className="font-medium text-[#1B1917]">{order.customerName}</p>
                            <p className="text-xs text-[#6B655E]">
                              {order.orderType} · {order.tableOrPickupNote}
                            </p>
                          </td>
                          <td className="py-3.5 pr-4 align-top max-w-xs">
                            <p className="text-xs text-[#1B1917] leading-relaxed">
                              {order.items
                                .map((i) => `${i.quantity}× ${i.name} (${i.size})`)
                                .join(', ')}
                            </p>
                          </td>
                          <td className="py-3.5 pr-4 align-top">
                            <p className="text-xs font-medium text-[#1B1917]">
                              {order.paymentMethod}
                            </p>
                            <p
                              className={`text-xs ${
                                order.paymentStatus === 'paid'
                                  ? 'text-[#16A34A]'
                                  : 'text-[#D97706]'
                              }`}
                            >
                              {order.paymentStatus === 'paid' ? 'Paid' : 'Pending Counter'}
                            </p>
                          </td>
                          <td className="py-3.5 pr-4 align-top text-right font-mono font-semibold text-[#1B1917] tabular-nums">
                            {formatCurrency(order.totalCents)}
                          </td>
                          <td className="py-3.5 pr-4 align-top">
                            <span
                              className={`text-xs font-medium capitalize ${
                                order.status === 'completed'
                                  ? 'text-[#16A34A]'
                                  : order.status === 'cancelled'
                                    ? 'text-[#DC2626]'
                                    : 'text-[#9A4D2A]'
                              }`}
                            >
                              {order.status}
                            </span>
                          </td>
                          <td className="py-3.5 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {order.paymentStatus === 'pending_counter' && !isTerminal && (
                                <button
                                  type="button"
                                  onClick={() => void handleMarkOrderPaid(order)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-[#16A34A] border border-[#16A34A]/30 hover:bg-[#16A34A]/10 rounded-md cursor-pointer"
                                >
                                  Mark Paid
                                </button>
                              )}
                              {nextTransition && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdateOrderStatus(order, nextTransition.next)
                                  }
                                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-md transition-colors cursor-pointer"
                                >
                                  {nextTransition.label}
                                </button>
                              )}
                              {!isTerminal && (
                                <button
                                  type="button"
                                  onClick={() => void handleUpdateOrderStatus(order, 'cancelled')}
                                  className="px-2.5 py-1.5 text-xs font-medium text-[#6B655E] hover:text-[#DC2626] rounded-md cursor-pointer"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SECTION 3: PRODUCT CATALOG MANAGEMENT */}
        {section === 'products' && (
          <div className="bg-white border border-[#E5E0D8] rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#1B1917]">
                  Menu Products
                </h1>
                <p className="text-xs text-[#6B655E]">
                  Products added or edited here sync immediately with the customer menu
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#6B655E] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Filter products..."
                    className="pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                  />
                </div>
                {canManageCatalogAndStaff && (
                  <button
                    type="button"
                    onClick={openAddProductModal}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <PackagePlus className="w-4 h-4" />
                    <span>Add Product</span>
                  </button>
                )}
              </div>
            </div>

            {!canManageCatalogAndStaff && (
              <p className="text-xs text-[#6B655E] bg-[#FAF9F6] border border-[#E5E0D8] rounded-lg px-4 py-2.5">
                Read-only menu view for {currentRole}. Admins and Managers can add or edit products.
              </p>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E0D8] text-xs font-medium text-[#6B655E]">
                    <th className="py-3 pr-4">Item</th>
                    <th className="py-3 pr-4">Category</th>
                    <th className="py-3 pr-4 text-right">Price</th>
                    <th className="py-3 pr-4">Availability</th>
                    <th className="py-3 pr-4">Featured</th>
                    {canManageCatalogAndStaff && <th className="py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] text-sm">
                  {filteredProducts.map((product) => (
                    <tr key={product.id} className="hover:bg-[#FAF9F6]/70">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-9 rounded-md overflow-hidden bg-[#EFECE6] shrink-0">
                            <ProductImage
                              imageKey={product.imageKey}
                              alt={product.name}
                              title={product.name}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-[#1B1917] truncate">{product.name}</p>
                            <p className="text-xs text-[#8C857D] truncate max-w-xs">
                              {product.tastingNotes}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#6B655E] whitespace-nowrap">
                        {product.category}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-semibold text-[#1B1917] tabular-nums">
                        {formatCurrency(product.priceCents)}
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          disabled={!canManageCatalogAndStaff}
                          onClick={() => void handleToggleProductField(product, 'available')}
                          className={`text-xs font-medium cursor-pointer disabled:cursor-default ${
                            product.available ? 'text-[#16A34A]' : 'text-[#8C857D]'
                          }`}
                        >
                          {product.available ? 'In Stock' : 'Hidden'}
                        </button>
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          disabled={!canManageCatalogAndStaff}
                          onClick={() => void handleToggleProductField(product, 'featured')}
                          className={`text-xs font-medium cursor-pointer disabled:cursor-default ${
                            product.featured ? 'text-[#9A4D2A]' : 'text-[#8C857D]'
                          }`}
                        >
                          {product.featured ? 'Signature' : 'Standard'}
                        </button>
                      </td>
                      {canManageCatalogAndStaff && (
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditProductModal(product)}
                              aria-label={`Edit ${product.name}`}
                              className="p-1.5 text-[#6B655E] hover:text-[#1B1917] cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProduct(product)}
                              aria-label={`Delete ${product.name}`}
                              className="p-1.5 text-[#6B655E] hover:text-[#DC2626] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SECTION 4: STAFF & ROLE MANAGEMENT */}
        {section === 'staff' && (
          <div className="space-y-6">
            <div className="bg-white border border-[#E5E0D8] rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-semibold text-[#1B1917]">
                    Staff & Role Management
                  </h1>
                  <p className="text-xs text-[#6B655E]">
                    Assign operational roles, shifts, and Google sign-in access for team members
                  </p>
                </div>

                {canManageCatalogAndStaff && (
                  <button
                    type="button"
                    onClick={openAddStaffModal}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Add Staff Member</span>
                  </button>
                )}
              </div>

              {!canManageCatalogAndStaff ? (
                <p className="text-sm text-[#6B655E] py-4">
                  Staff roster management is restricted to Admin and Manager accounts.
                </p>
              ) : staff.length === 0 ? (
                <div className="py-10 text-center border border-dashed border-[#E5E0D8] rounded-lg">
                  <p className="text-sm font-medium text-[#1B1917]">No staff members added yet</p>
                  <p className="mt-1 text-xs text-[#6B655E]">
                    Add a Manager, Barista, or Cashier by Google email to grant team permissions.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5E0D8] text-xs font-medium text-[#6B655E]">
                        <th className="py-3 pr-4">Team Member</th>
                        <th className="py-3 pr-4">Role</th>
                        <th className="py-3 pr-4">Shift</th>
                        <th className="py-3 pr-4 text-right">Hourly Rate</th>
                        <th className="py-3 pr-4">Access</th>
                        <th className="py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE6] text-sm">
                      {staff.map((member) => {
                        const lockedByRole =
                          currentRole !== 'Admin' && member.role === 'Admin';
                        return (
                          <tr key={member.id} className="hover:bg-[#FAF9F6]/70">
                            <td className="py-3.5 pr-4">
                              <p className="font-medium text-[#1B1917]">{member.name}</p>
                              <p className="text-xs text-[#6B655E]">{member.email}</p>
                            </td>
                            <td className="py-3.5 pr-4 text-xs font-medium text-[#1B1917]">
                              {member.role}
                            </td>
                            <td className="py-3.5 pr-4 text-xs text-[#6B655E]">{member.shift}</td>
                            <td className="py-3.5 pr-4 text-right font-mono text-xs text-[#1B1917] tabular-nums">
                              {formatCurrency(member.hourlyRateCents)}/hr
                            </td>
                            <td className="py-3.5 pr-4">
                              <button
                                type="button"
                                disabled={lockedByRole}
                                onClick={() => void handleToggleStaffActive(member)}
                                className={`text-xs font-medium cursor-pointer disabled:opacity-50 ${
                                  member.active ? 'text-[#16A34A]' : 'text-[#DC2626]'
                                }`}
                              >
                                {member.active ? 'Active' : 'Suspended'}
                              </button>
                            </td>
                            <td className="py-3.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={lockedByRole}
                                  onClick={() => openEditStaffModal(member)}
                                  aria-label={`Edit ${member.name}`}
                                  className="p-1.5 text-[#6B655E] hover:text-[#1B1917] disabled:opacity-40 cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={lockedByRole}
                                  onClick={() => void handleDeleteStaff(member)}
                                  aria-label={`Remove ${member.name}`}
                                  className="p-1.5 text-[#6B655E] hover:text-[#DC2626] disabled:opacity-40 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Role Permissions Reference */}
            <div className="bg-white border border-[#E5E0D8] rounded-xl p-6">
              <h2 className="text-base font-semibold text-[#1B1917]">Role Permissions Matrix</h2>
              <div className="mt-4 divide-y divide-[#EFECE6]">
                {ROLE_PERMISSIONS.map((item) => (
                  <div
                    key={item.role}
                    className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 text-sm"
                  >
                    <div className="sm:w-48 shrink-0">
                      <span className="font-semibold text-[#1B1917]">{item.role}</span>
                      <span className="text-xs text-[#6B655E] ml-2">· {item.scope}</span>
                    </div>
                    <p className="text-xs text-[#6B655E] flex-1">{item.capabilities}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ADD / EDIT PRODUCT MODAL */}
      {productModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingProduct ? 'Edit Product' : 'Add Product'}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E5E0D8] rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EFECE6]">
              <h2 className="text-lg font-semibold text-[#1B1917]">
                {editingProduct ? 'Edit Menu Product' : 'Add New Menu Product'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                aria-label="Close product modal"
                className="p-1.5 text-[#6B655E] hover:text-[#1B1917] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="mt-5 space-y-4">
              <div>
                <label htmlFor="prod-name" className="block text-xs font-medium text-[#1B1917] mb-1">
                  Product Name
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  minLength={VALIDATION.productNameMin}
                  maxLength={VALIDATION.productNameMax}
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="e.g. Maple Oat Cortado"
                  className="w-full px-3.5 py-2 text-sm border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="prod-category"
                    className="block text-xs font-medium text-[#1B1917] mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="prod-category"
                    value={prodCategory}
                    onChange={(e) =>
                      handleProductCategoryChange(e.target.value as ProductCategory)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="prod-price"
                    className="block text-xs font-medium text-[#1B1917] mb-1"
                  >
                    Price (USD)
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    step="0.05"
                    min="0.50"
                    max="500"
                    required
                    value={prodPriceDollars}
                    onChange={(e) => setProdPriceDollars(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prod-desc" className="block text-xs font-medium text-[#1B1917] mb-1">
                  Description
                </label>
                <textarea
                  id="prod-desc"
                  rows={3}
                  required
                  minLength={VALIDATION.productDescMin}
                  maxLength={VALIDATION.productDescMax}
                  value={prodDescription}
                  onChange={(e) => setProdDescription(e.target.value)}
                  placeholder="Describe preparation method, roast origin, and milk pairing..."
                  className="w-full px-3.5 py-2 text-sm border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-notes"
                  className="block text-xs font-medium text-[#1B1917] mb-1"
                >
                  Tasting Notes (optional)
                </label>
                <input
                  id="prod-notes"
                  type="text"
                  maxLength={VALIDATION.tastingNotesMax}
                  value={prodTastingNotes}
                  onChange={(e) => setProdTastingNotes(e.target.value)}
                  placeholder="Caramel · Blood orange · Cacao nib"
                  className="w-full px-3.5 py-2 text-sm border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                />
              </div>

              {/* Visual Product Image Picker */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B1917]">
                    <ImageIcon className="w-3.5 h-3.5 text-[#9A4D2A]" />
                    <span>Product Image</span>
                  </span>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B1917] bg-[#EFECE6] hover:bg-[#E5E0D8] rounded-lg transition-colors cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Photo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleProductImageUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                {/* Live 4:3 Preview */}
                <div className="flex items-center gap-4 p-3 bg-[#FAF9F6] border border-[#E5E0D8] rounded-xl">
                  <div className="w-28 aspect-[4/3] rounded-lg overflow-hidden bg-[#EFECE6] shrink-0 border border-[#E5E0D8]">
                    <ProductImage
                      imageKey={prodImageKey}
                      alt={prodName || 'Product preview'}
                      title={prodName || 'Product Preview'}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[#1B1917] truncate">
                      {IMAGE_PRESETS[prodImageKey]?.label ||
                        (prodImageKey.startsWith('data:image/')
                          ? 'Uploaded custom photo'
                          : 'Custom image URL')}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6B655E] leading-snug">
                      Choose a studio photo below, upload from your device, or link an HTTPS image.
                    </p>
                  </div>
                </div>

                {/* Clickable Studio Gallery Grid */}
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries(IMAGE_PRESETS).map(([key, info]) => {
                    const selected = prodImageKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setProdImageKey(key);
                          setCustomImageUrl('');
                          setImageUploadError(null);
                        }}
                        className={`group rounded-lg overflow-hidden border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-[#9A4D2A] ring-2 ring-[#9A4D2A]/25'
                            : 'border-[#E5E0D8] hover:border-[#1B1917]'
                        }`}
                      >
                        <div className="aspect-[4/3] bg-[#EFECE6] overflow-hidden">
                          <img
                            src={info.src}
                            alt={info.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <p
                          className={`px-2 py-1.5 text-[11px] font-medium truncate ${
                            selected ? 'bg-[#9A4D2A] text-white' : 'bg-white text-[#1B1917]'
                          }`}
                        >
                          {info.label}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Custom HTTPS URL Input */}
                <div className="relative">
                  <Link2 className="w-3.5 h-3.5 text-[#6B655E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="url"
                    value={customImageUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomImageUrl(val);
                      setImageUploadError(null);
                      if (val.trim().startsWith('https://')) {
                        setProdImageKey(val.trim());
                      }
                    }}
                    placeholder="Or paste an https:// image URL..."
                    aria-label="Custom product image URL"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                  />
                </div>

                {imageUploadError && (
                  <p className="text-xs font-medium text-[#B91C1C]">{imageUploadError}</p>
                )}
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-[#1B1917] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodAvailable}
                    onChange={(e) => setProdAvailable(e.target.checked)}
                    className="accent-[#9A4D2A]"
                  />
                  <span>Available for order</span>
                </label>

                <label className="inline-flex items-center gap-2 text-sm text-[#1B1917] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodFeatured}
                    onChange={(e) => setProdFeatured(e.target.checked)}
                    className="accent-[#9A4D2A]"
                  />
                  <span>Signature item</span>
                </label>
              </div>

              {prodError && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                  {prodError}
                </p>
              )}

              <div className="pt-4 border-t border-[#EFECE6] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#1B1917] bg-[#EFECE6] hover:bg-[#E5E0D8] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingProduct ? 'Saving...' : 'Save Product'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT STAFF MODAL */}
      {staffModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingStaff ? 'Edit Staff Member' : 'Add Staff Member'}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#E5E0D8] rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#EFECE6]">
              <h2 className="text-lg font-semibold text-[#1B1917]">
                {editingStaff ? 'Edit Staff Member' : 'Add Staff Member'}
              </h2>
              <button
                type="button"
                onClick={() => setStaffModalOpen(false)}
                aria-label="Close staff modal"
                className="p-1.5 text-[#6B655E] hover:text-[#1B1917] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStaff} className="mt-5 space-y-4">
              <div>
                <label htmlFor="staff-name" className="block text-xs font-medium text-[#1B1917] mb-1">
                  Full Name
                </label>
                <input
                  id="staff-name"
                  type="text"
                  required
                  minLength={VALIDATION.staffNameMin}
                  maxLength={VALIDATION.staffNameMax}
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="e.g. Jordan Lee"
                  className="w-full px-3.5 py-2 text-sm border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                />
              </div>

              <div>
                <label
                  htmlFor="staff-email"
                  className="block text-xs font-medium text-[#1B1917] mb-1"
                >
                  Google Account Email
                </label>
                <input
                  id="staff-email"
                  type="email"
                  required
                  disabled={Boolean(editingStaff)}
                  maxLength={VALIDATION.staffEmailMax}
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="team.member@gmail.com"
                  className="w-full px-3.5 py-2 text-sm border border-[#E5E0D8] rounded-lg disabled:bg-[#FAF9F6] disabled:text-[#6B655E] focus:outline-none focus:border-[#9A4D2A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="staff-role"
                    className="block text-xs font-medium text-[#1B1917] mb-1"
                  >
                    Role
                  </label>
                  <select
                    id="staff-role"
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                  >
                    {STAFF_ROLES.filter(
                      (roleOption) => currentRole === 'Admin' || roleOption !== 'Admin',
                    ).map((roleOption) => (
                      <option key={roleOption} value={roleOption}>
                        {roleOption}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="staff-shift"
                    className="block text-xs font-medium text-[#1B1917] mb-1"
                  >
                    Shift
                  </label>
                  <select
                    id="staff-shift"
                    value={staffShift}
                    onChange={(e) => setStaffShift(e.target.value as StaffShift)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                  >
                    {STAFF_SHIFTS.map((shiftOption) => (
                      <option key={shiftOption} value={shiftOption}>
                        {shiftOption}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="staff-rate" className="block text-xs font-medium text-[#1B1917] mb-1">
                  Hourly Rate (USD)
                </label>
                <input
                  id="staff-rate"
                  type="number"
                  step="0.25"
                  min="0"
                  max="1000"
                  required
                  value={staffHourlyDollars}
                  onChange={(e) => setStaffHourlyDollars(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-[#1B1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={staffActive}
                  onChange={(e) => setStaffActive(e.target.checked)}
                  className="accent-[#9A4D2A]"
                />
                <span>Active team access enabled</span>
              </label>

              {staffError && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                  {staffError}
                </p>
              )}

              <div className="pt-4 border-t border-[#EFECE6] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setStaffModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#1B1917] bg-[#EFECE6] hover:bg-[#E5E0D8] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingStaff}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingStaff ? 'Saving...' : 'Save Staff Member'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
