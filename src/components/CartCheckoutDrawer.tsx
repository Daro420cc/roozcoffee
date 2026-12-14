import { FormEvent, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CheckCircle2, CreditCard, Minus, Plus, Smartphone, Store, Trash2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  CartItem,
  formatCurrency,
  generateOrderNumber,
  getLocalDateParts,
  Order,
  OrderType,
  PaymentMethod,
  VALIDATION,
} from '../types';

interface CartCheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: CartItem[];
  onUpdateQty: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onClearCart: () => void;
  user: User | null;
  signingIn?: boolean;
  authError?: string | null;
  onSignIn: () => Promise<void>;
  onOrderComplete: (order: Order) => void;
  onViewMyOrders: () => void;
}

const TAX_RATE = 0.085;
const TIP_OPTIONS = [0, 0.1, 0.15, 0.2] as const;

export function CartCheckoutDrawer({
  open,
  onClose,
  cart,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  user,
  signingIn = false,
  authError = null,
  onSignIn,
  onOrderComplete,
  onViewMyOrders,
}: CartCheckoutDrawerProps) {
  const [orderType, setOrderType] = useState<OrderType>('Pickup');
  const [customerName, setCustomerName] = useState('');
  const [tableOrPickupNote, setTableOrPickupNote] = useState('');
  const [tipRate, setTipRate] = useState<number>(0.15);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Card');

  // Simulated card fields
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('08/29');
  const [cardCvc, setCardCvc] = useState('424');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  if (!open) return null;

  const subtotalCents = cart.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0);
  const taxCents = Math.round(subtotalCents * TAX_RATE);
  const tipCents = Math.round(subtotalCents * tipRate);
  const totalCents = subtotalCents + taxCents + tipCents;

  const resolvedCustomerName =
    customerName.trim() || user?.displayName?.split(' ')[0] || 'Guest';

  const handleCheckoutSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (cart.length === 0) {
      setFormError('Your order bag is empty.');
      return;
    }

    if (!user) {
      setFormError('Please sign in with Google first to complete your payment and track your order.');
      return;
    }

    if (cart.length > VALIDATION.maxOrderItems) {
      setFormError(`Maximum ${VALIDATION.maxOrderItems} distinct line items per order.`);
      return;
    }

    const digitsOnly = cardNumber.replace(/\D/g, '');
    if (paymentMethod === 'Card') {
      if (digitsOnly.length < 12 || digitsOnly.length > 19) {
        setFormError('Enter a valid card number (12–19 digits).');
        return;
      }
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry.trim())) {
        setFormError('Enter card expiry in MM/YY format.');
        return;
      }
      if (!/^\d{3,4}$/.test(cardCvc.trim())) {
        setFormError('Enter a valid 3 or 4 digit security code.');
        return;
      }
    }

    setSubmitting(true);
    const { day, month } = getLocalDateParts(new Date());
    const orderNumber = generateOrderNumber();
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const safeName = resolvedCustomerName.slice(0, VALIDATION.customerNameMax);
    const safeNote = tableOrPickupNote.trim().slice(0, VALIDATION.tableNoteMax);
    const cardLast4 = paymentMethod === 'Card' ? digitsOnly.slice(-4) : '';
    const paymentStatus = paymentMethod === 'Counter' ? 'pending_counter' : 'paid';

    const orderPayload = {
      orderNumber,
      customerId: user.uid,
      customerName: safeName,
      items: cart.slice(0, VALIDATION.maxOrderItems).map((item) => ({
        productId: item.product.id,
        name: item.product.name.slice(0, VALIDATION.productNameMax),
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        size: item.size,
        milk: item.milk,
        notes: item.notes.slice(0, VALIDATION.itemNotesMax),
      })),
      subtotalCents,
      taxCents,
      tipCents,
      totalCents,
      paymentMethod,
      paymentStatus,
      cardLast4,
      orderType,
      tableOrPickupNote: safeNote || (orderType === 'Pickup' ? 'Front Bar' : 'Table 1'),
      status: 'pending' as const,
      orderDay: day,
      orderMonth: month,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'orders', orderId), orderPayload);
      const localConfirmed: Order = {
        ...orderPayload,
        id: orderId,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          size: item.size,
          milk: item.milk,
          notes: item.notes,
          category: item.product.category,
        })),
        paymentStatus,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setConfirmedOrder(localConfirmed);
      onOrderComplete(localConfirmed);
      onClearCart();
    } catch (error) {
      setFormError('Unable to complete order submission. Please verify your sign-in and try again.');
      handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Order Bag and Payment"
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md bg-[#FAF9F6] h-full flex flex-col border-l border-[#E5E0D8] shadow-2xl">
        {/* Drawer Header */}
        <div className="px-6 py-4 bg-white border-b border-[#E5E0D8] flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#1B1917]">
              {confirmedOrder ? 'Order Confirmed' : 'Your Order & Payment'}
            </h2>
            <p className="text-xs text-[#6B655E]">
              {confirmedOrder
                ? `Receipt ${confirmedOrder.orderNumber}`
                : `${cart.reduce((n, i) => n + i.quantity, 0)} items in bag`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmedOrder(null);
              onClose();
            }}
            aria-label="Close drawer"
            className="p-2 text-[#6B655E] hover:text-[#1B1917] rounded-lg hover:bg-[#FAF9F6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {confirmedOrder ? (
            <div className="bg-white border border-[#E5E0D8] rounded-xl p-6 space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#16A34A] shrink-0 mt-0.5" />
                <div>
                  <p className="font-mono text-xs font-medium text-[#6B655E]">
                    {confirmedOrder.orderNumber}
                  </p>
                  <h3 className="text-lg font-semibold text-[#1B1917]">
                    Thank you, {confirmedOrder.customerName}
                  </h3>
                  <p className="mt-1 text-sm text-[#6B655E]">
                    {confirmedOrder.paymentStatus === 'paid'
                      ? `Payment of ${formatCurrency(confirmedOrder.totalCents)} completed via ${confirmedOrder.paymentMethod}${confirmedOrder.cardLast4 ? ` (•••• ${confirmedOrder.cardLast4})` : ''}.`
                      : `Order sent to bar. Pay ${formatCurrency(confirmedOrder.totalCents)} at the counter.`}
                  </p>
                </div>
              </div>

              <div className="border-t border-[#EFECE6] pt-4 space-y-2">
                {confirmedOrder.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between text-sm">
                    <span className="text-[#1B1917]">
                      {item.quantity}× {item.name} ({item.size})
                    </span>
                    <span className="font-mono tabular-nums text-[#6B655E]">
                      {formatCurrency(item.unitPriceCents * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-[#EFECE6] pt-4 space-y-1.5 text-sm">
                <div className="flex justify-between text-[#6B655E]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(confirmedOrder.subtotalCents)}
                  </span>
                </div>
                <div className="flex justify-between text-[#6B655E]">
                  <span>Tax (8.5%)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(confirmedOrder.taxCents)}
                  </span>
                </div>
                <div className="flex justify-between text-[#6B655E]">
                  <span>Tip</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(confirmedOrder.tipCents)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-[#1B1917] pt-2 border-t border-[#EFECE6]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(confirmedOrder.totalCents)}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmedOrder(null);
                    onClose();
                    onViewMyOrders();
                  }}
                  className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors cursor-pointer"
                >
                  Track Order Status
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmedOrder(null);
                    onClose();
                  }}
                  className="w-full py-2.5 px-4 text-sm font-medium text-[#1B1917] bg-[#EFECE6] hover:bg-[#E5E0D8] rounded-lg transition-colors cursor-pointer"
                >
                  Back to Menu
                </button>
              </div>
            </div>
          ) : cart.length === 0 ? (
            <div className="py-16 text-center bg-white border border-[#E5E0D8] rounded-xl p-8">
              <p className="text-base font-semibold text-[#1B1917]">Your order bag is empty</p>
              <p className="mt-2 text-sm text-[#6B655E]">
                Add espresso, pour-over coffee, or pastries from the menu to start your order.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 px-5 py-2.5 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors cursor-pointer"
              >
                Browse Menu
              </button>
            </div>
          ) : (
            <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-6">
              {/* Bag Items */}
              <div className="bg-white border border-[#E5E0D8] rounded-xl divide-y divide-[#EFECE6]">
                {cart.map((item) => (
                  <div key={item.cartKey} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1B1917] truncate">
                        {item.product.name}
                      </p>
                      <p className="text-xs text-[#6B655E] mt-0.5">
                        {item.size}
                        {item.milk !== 'None' ? ` · ${item.milk} milk` : ''}
                      </p>
                      {item.notes && (
                        <p className="text-xs text-[#8C857D] mt-0.5 truncate">"{item.notes}"</p>
                      )}
                      <div className="mt-2.5 flex items-center gap-2">
                        <div className="inline-flex items-center border border-[#E5E0D8] rounded-md">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.cartKey, -1)}
                            aria-label="Decrease item quantity"
                            className="p-1.5 text-[#1B1917] hover:bg-[#FAF9F6] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-mono tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.cartKey, 1)}
                            aria-label="Increase item quantity"
                            className="p-1.5 text-[#1B1917] hover:bg-[#FAF9F6] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.cartKey)}
                          aria-label="Remove item"
                          className="p-1.5 text-[#8C857D] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <span className="font-mono text-sm font-semibold text-[#1B1917] tabular-nums shrink-0">
                      {formatCurrency(item.unitPriceCents * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Fulfillment Details */}
              <div className="bg-white border border-[#E5E0D8] rounded-xl p-4 space-y-4">
                <div>
                  <p className="text-xs font-medium text-[#1B1917] mb-2">Order Type</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Pickup', 'Dine-In'] as OrderType[]).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setOrderType(type)}
                        className={`py-2 px-3 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          orderType === type
                            ? 'bg-[#1B1917] text-white border-[#1B1917]'
                            : 'bg-white text-[#1B1917] border-[#E5E0D8] hover:border-[#1B1917]'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="pickup-name"
                      className="block text-xs font-medium text-[#1B1917] mb-1"
                    >
                      Name on Cup
                    </label>
                    <input
                      id="pickup-name"
                      type="text"
                      maxLength={VALIDATION.customerNameMax}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder={user?.displayName?.split(' ')[0] || 'Your name'}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="table-note"
                      className="block text-xs font-medium text-[#1B1917] mb-1"
                    >
                      {orderType === 'Dine-In' ? 'Table Number' : 'Pickup Note'}
                    </label>
                    <input
                      id="table-note"
                      type="text"
                      maxLength={VALIDATION.tableNoteMax}
                      value={tableOrPickupNote}
                      onChange={(e) => setTableOrPickupNote(e.target.value)}
                      placeholder={orderType === 'Dine-In' ? 'e.g. Table 4' : 'Front bar'}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                    />
                  </div>
                </div>
              </div>

              {/* Barista Tip */}
              <div className="bg-white border border-[#E5E0D8] rounded-xl p-4">
                <p className="text-xs font-medium text-[#1B1917] mb-2">Barista Tip</p>
                <div className="grid grid-cols-4 gap-2">
                  {TIP_OPTIONS.map((rate) => {
                    const active = tipRate === rate;
                    return (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setTipRate(rate)}
                        className={`py-2 text-xs font-medium rounded-lg border transition-colors tabular-nums cursor-pointer ${
                          active
                            ? 'bg-[#1B1917] text-white border-[#1B1917]'
                            : 'bg-white text-[#1B1917] border-[#E5E0D8] hover:border-[#1B1917]'
                        }`}
                      >
                        {rate === 0 ? 'None' : `${Math.round(rate * 100)}%`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* In-App Payment Method */}
              <div className="bg-white border border-[#E5E0D8] rounded-xl p-4 space-y-4">
                <p className="text-xs font-medium text-[#1B1917]">In-App Payment</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'Card', label: 'Card', icon: CreditCard },
                      { id: 'Digital Wallet', label: 'Wallet', icon: Smartphone },
                      { id: 'Counter', label: 'Counter', icon: Store },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => {
                    const active = paymentMethod === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPaymentMethod(id)}
                        className={`py-2.5 px-2 text-xs font-medium rounded-lg border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1B1917] text-white border-[#1B1917]'
                            : 'bg-white text-[#1B1917] border-[#E5E0D8] hover:border-[#1B1917]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                {paymentMethod === 'Card' && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <label
                        htmlFor="card-number"
                        className="block text-xs text-[#6B655E] mb-1"
                      >
                        Card Number (Demo Checkout)
                      </label>
                      <input
                        id="card-number"
                        type="text"
                        inputMode="numeric"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="card-expiry"
                          className="block text-xs text-[#6B655E] mb-1"
                        >
                          Expiry
                        </label>
                        <input
                          id="card-expiry"
                          type="text"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="MM/YY"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                        />
                      </div>
                      <div>
                        <label htmlFor="card-cvc" className="block text-xs text-[#6B655E] mb-1">
                          CVC
                        </label>
                        <input
                          id="card-cvc"
                          type="text"
                          inputMode="numeric"
                          value={cardCvc}
                          onChange={(e) => setCardCvc(e.target.value)}
                          placeholder="424"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#E5E0D8] rounded-lg focus:outline-none focus:border-[#9A4D2A]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {paymentMethod === 'Digital Wallet' && (
                  <p className="text-xs text-[#6B655E]">
                    Instant express wallet settlement authorized upon order placement.
                  </p>
                )}

                {paymentMethod === 'Counter' && (
                  <p className="text-xs text-[#6B655E]">
                    Your drinks enter the barista queue now; settle payment at pickup.
                  </p>
                )}
              </div>

              {/* Totals Breakdown */}
              <div className="bg-white border border-[#E5E0D8] rounded-xl p-4 space-y-2 text-sm">
                <div className="flex justify-between text-[#6B655E]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatCurrency(subtotalCents)}</span>
                </div>
                <div className="flex justify-between text-[#6B655E]">
                  <span>Tax (8.5%)</span>
                  <span className="font-mono tabular-nums">{formatCurrency(taxCents)}</span>
                </div>
                <div className="flex justify-between text-[#6B655E]">
                  <span>Tip</span>
                  <span className="font-mono tabular-nums">{formatCurrency(tipCents)}</span>
                </div>
                <div className="flex justify-between text-base font-semibold text-[#1B1917] pt-2 border-t border-[#EFECE6]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{formatCurrency(totalCents)}</span>
                </div>
              </div>

              {formError && (
                <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5">
                  {formError}
                </p>
              )}
            </form>
          )}
        </div>

        {/* Drawer Footer Action */}
        {!confirmedOrder && cart.length > 0 && (
          <div className="p-5 bg-white border-t border-[#E5E0D8] space-y-2.5">
            {!user && authError && (
              <p className="text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {authError}
              </p>
            )}
            {!user ? (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void onSignIn()}
                className="w-full py-3 px-5 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {signingIn
                  ? 'Opening Google Sign-In...'
                  : `Sign in with Google to Pay · ${formatCurrency(totalCents)}`}
              </button>
            ) : (
              <button
                type="submit"
                form="checkout-form"
                disabled={submitting}
                className="w-full py-3 px-5 text-sm font-medium text-white bg-[#9A4D2A] hover:bg-[#7D3C1E] disabled:opacity-60 rounded-lg transition-colors tabular-nums cursor-pointer"
              >
                {submitting
                  ? 'Processing Order...'
                  : paymentMethod === 'Counter'
                    ? `Place Order · ${formatCurrency(totalCents)}`
                    : `Pay Now · ${formatCurrency(totalCents)}`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
