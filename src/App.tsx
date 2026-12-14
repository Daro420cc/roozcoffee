import { useCallback, useEffect, useRef, useState } from 'react';
import { FirebaseError } from 'firebase/app';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { CustomerOrdersView } from './components/CustomerOrdersView';
import { CustomerStorefront } from './components/CustomerStorefront';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { AdminDashboard } from './components/AdminDashboard';
import { STARTER_PRODUCTS } from './data/seedCatalog';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import {
  AppView,
  BOOTSTRAPPED_ADMIN_EMAIL,
  CartItem,
  normalizeEmailKey,
  Order,
  Product,
  StaffMember,
  StaffRole,
} from './types';

function CoffeeShopApp() {
  const [activeView, setActiveView] = useState<AppView>('storefront');
  const [bagOpen, setBagOpen] = useState(false);

  // Auth & RBAC state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [currentRole, setCurrentRole] = useState<StaffRole | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const signingInRef = useRef(false);

  // Firestore synchronized collections
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [customerOrdersLoading, setCustomerOrdersLoading] = useState(false);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);

  // Shopping Bag state
  const [cart, setCart] = useState<CartItem[]>([]);

  // Subscribe to Firebase Auth & resolve Role
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);

      if (!nextUser || !nextUser.emailVerified || !nextUser.email) {
        setCurrentRole(null);
        setAuthReady(true);
        return;
      }

      const emailLower = nextUser.email.toLowerCase();
      if (emailLower === BOOTSTRAPPED_ADMIN_EMAIL) {
        setCurrentRole('Admin');
        setAuthReady(true);
        return;
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        if (adminSnap.exists()) {
          setCurrentRole('Admin');
          setAuthReady(true);
          return;
        }
      } catch {
        // Non-admin user reading admins/{uid} if absent returns missing or allowed self-read
      }

      try {
        const staffId = normalizeEmailKey(emailLower);
        const staffSnap = await getDoc(doc(db, 'staff', staffId));
        if (staffSnap.exists()) {
          const data = staffSnap.data() as Omit<StaffMember, 'id'>;
          if (data.active) {
            setCurrentRole(data.role);
            setAuthReady(true);
            return;
          }
        }
      } catch {
        // Regular customer without staff document
      }

      setCurrentRole(null);
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  // Subscribe to Products (Public available products for customers; full catalog for Staff/Admin)
  useEffect(() => {
    if (!authReady) return;
    setProductsLoading(true);
    const isStaff = currentRole !== null;
    const productsRef = collection(db, 'products');
    const q = isStaff
      ? query(productsRef, limit(50))
      : query(productsRef, where('available', '==', true), limit(50));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty && !isStaff) {
          // Graceful curated preview before Admin seeds Firestore
          setProducts(STARTER_PRODUCTS);
        } else if (snapshot.empty && isStaff) {
          setProducts([]);
        } else {
          const loaded: Product[] = snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Product, 'id'>),
          }));
          setProducts(loaded);
        }
        setProductsLoading(false);
      },
      (error) => {
        setProductsLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'products');
      },
    );

    return unsubscribe;
  }, [authReady, currentRole]);

  // Subscribe to Customer Orders when authenticated
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady || !uid) {
      setCustomerOrders([]);
      setCustomerOrdersLoading(false);
      return;
    }

    setCustomerOrdersLoading(true);
    const q = query(
      collection(db, 'orders'),
      where('customerId', '==', uid),
      limit(30),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loaded: Order[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }));
        loaded.sort((a, b) => {
          const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return bSec - aSec;
        });
        setCustomerOrders(loaded);
        setCustomerOrdersLoading(false);
      },
      (error) => {
        setCustomerOrdersLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'orders');
      },
    );

    return unsubscribe;
  }, [authReady, user?.uid]);

  // Subscribe to All Store Orders when signed in as Staff/Admin
  useEffect(() => {
    if (!authReady || !user || !currentRole) {
      setAdminOrders([]);
      return;
    }

    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(150));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loaded: Order[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }));
        setAdminOrders(loaded);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      },
    );

    return unsubscribe;
  }, [authReady, user, currentRole]);

  // Subscribe to Staff Roster when signed in as Admin or Manager
  useEffect(() => {
    if (!authReady || !user || (currentRole !== 'Admin' && currentRole !== 'Manager')) {
      setStaffMembers([]);
      return;
    }

    const q = query(collection(db, 'staff'), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loaded: StaffMember[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StaffMember, 'id'>),
        }));
        setStaffMembers(loaded);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'staff');
      },
    );

    return unsubscribe;
  }, [authReady, user, currentRole]);

  const handleSignIn = useCallback(async () => {
    if (signingInRef.current) return;
    signingInRef.current = true;
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code = error instanceof FirebaseError ? error.code : '';
      if (code === 'auth/cancelled-popup-request' || code === 'auth/popup-closed-by-user') {
        // Benign user cancellation or superseded popup — do not log as an app error
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.',
        );
      } else {
        setAuthError(
          error instanceof Error ? error.message : 'Unable to sign in right now. Please try again.',
        );
      }
    } finally {
      signingInRef.current = false;
      setSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
      setCurrentRole(null);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Unable to sign out right now.');
    }
  }, []);

  const handleAddToCart = useCallback((newItem: CartItem) => {
    setCart((prev) => {
      const existingIndex = prev.findIndex((i) => i.cartKey === newItem.cartKey);
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: Math.min(20, updated[existingIndex].quantity + newItem.quantity),
        };
        return updated;
      }
      return [...prev, newItem];
    });
  }, []);

  const handleUpdateQty = useCallback((cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartKey === cartKey ? { ...item, quantity: item.quantity + delta } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }, []);

  const handleRemoveItem = useCallback((cartKey: string) => {
    setCart((prev) => prev.filter((item) => item.cartKey !== cartKey));
  }, []);

  const bagCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // If Firestore products is empty when Admin is signed in, show starter menu on Customer Storefront until seeded
  const customerVisibleProducts =
    products.length > 0 ? products : STARTER_PRODUCTS;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1B1917] flex flex-col">
      <TopBar
        activeView={activeView}
        onNavigate={setActiveView}
        bagCount={bagCount}
        onOpenBag={() => setBagOpen(true)}
      />

      {activeView === 'storefront' && (
        <CustomerStorefront
          products={customerVisibleProducts}
          loading={productsLoading}
          onAddToCart={handleAddToCart}
          onOpenAdmin={() => setActiveView('admin')}
        />
      )}

      {activeView === 'orders' && (
        <CustomerOrdersView
          user={user}
          authReady={authReady}
          orders={customerOrders}
          loading={customerOrdersLoading}
          signingIn={signingIn}
          authError={authError}
          onSignIn={() => void handleSignIn()}
          onBrowseMenu={() => setActiveView('storefront')}
        />
      )}

      {activeView === 'admin' && (
        <AdminDashboard
          user={user}
          authReady={authReady}
          currentRole={currentRole}
          products={products}
          orders={adminOrders}
          staff={staffMembers}
          signingIn={signingIn}
          authError={authError}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onBackToStorefront={() => setActiveView('storefront')}
        />
      )}

      <CartCheckoutDrawer
        open={bagOpen}
        onClose={() => setBagOpen(false)}
        cart={cart}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onClearCart={() => setCart([])}
        user={user}
        signingIn={signingIn}
        authError={authError}
        onSignIn={handleSignIn}
        onOrderComplete={() => {}}
        onViewMyOrders={() => setActiveView('orders')}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CoffeeShopApp />
    </ErrorBoundary>
  );
}
