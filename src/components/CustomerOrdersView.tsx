import { User } from 'firebase/auth';
import { CheckCircle2, Clock, Coffee, Receipt } from 'lucide-react';
import { formatCurrency, Order, OrderStatus } from '../types';

interface CustomerOrdersViewProps {
  user: User | null;
  authReady: boolean;
  orders: Order[];
  loading: boolean;
  signingIn?: boolean;
  authError?: string | null;
  onSignIn: () => void;
  onBrowseMenu: () => void;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Order Received',
  preparing: 'Being Prepared',
  ready: 'Ready for Pickup',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const PROGRESS_STEPS: OrderStatus[] = ['pending', 'preparing', 'ready', 'completed'];

export function CustomerOrdersView({
  user,
  authReady,
  orders,
  loading,
  signingIn = false,
  authError = null,
  onSignIn,
  onBrowseMenu,
}: CustomerOrdersViewProps) {
  if (!authReady || loading) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-8 py-12">
        <div className="space-y-4">
          <div className="h-8 w-48 bg-[#EFECE6] rounded animate-pulse" />
          <div className="h-36 w-full bg-white border border-[#E5E0D8] rounded-xl animate-pulse" />
          <div className="h-36 w-full bg-white border border-[#E5E0D8] rounded-xl animate-pulse" />
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-8 py-20 text-center">
        <div className="bg-white border border-[#E5E0D8] rounded-xl p-10">
          <Receipt className="w-9 h-9 text-[#9A4D2A] mx-auto mb-4" strokeWidth={1.5} />
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#1B1917] text-balance">
            Sign in to view your coffee orders
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#6B655E] max-w-md mx-auto leading-relaxed">
            Track preparation status in real time, review itemized digital receipts, and view your
            in-app payment history.
          </p>
          {authError && (
            <p className="mt-4 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5 max-w-md mx-auto">
              {authError}
            </p>
          )}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={signingIn}
              onClick={onSignIn}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {signingIn ? 'Opening Google Sign-In...' : 'Sign In with Google'}
            </button>
            <button
              type="button"
              onClick={onBrowseMenu}
              className="px-5 py-2.5 text-sm font-medium text-[#1B1917] bg-[#EFECE6] hover:bg-[#E5E0D8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Browse Menu
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-8 py-10 sm:py-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E5E0D8]">
        <div>
          <p className="text-xs font-medium text-[#6B655E]">
            Order History · {user.displayName || user.email}
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-[#1B1917]">My Orders</h1>
        </div>
        <button
          type="button"
          onClick={onBrowseMenu}
          className="px-4 py-2 text-sm font-medium text-[#1B1917] bg-white border border-[#E5E0D8] hover:border-[#1B1917] rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          Start New Order
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="mt-8 bg-white border border-[#E5E0D8] rounded-xl p-12 text-center">
          <Coffee className="w-8 h-8 text-[#9A4D2A] mx-auto mb-3" strokeWidth={1.5} />
          <h2 className="text-xl font-semibold text-[#1B1917]">No orders placed yet</h2>
          <p className="mt-2 text-sm text-[#6B655E] max-w-md mx-auto">
            Choose an espresso, pour-over, or pastry from our menu and complete checkout directly in
            the app.
          </p>
          <button
            type="button"
            onClick={onBrowseMenu}
            className="mt-6 px-5 py-2.5 text-sm font-medium text-white bg-[#1B1917] hover:bg-[#9A4D2A] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Explore the Menu
          </button>
        </div>
      ) : (
        <div className="mt-8 space-y-5">
          {orders.map((order) => {
            const currentStepIdx = PROGRESS_STEPS.indexOf(order.status);
            const isCancelled = order.status === 'cancelled';
            return (
              <article
                key={order.id}
                className="bg-white border border-[#E5E0D8] rounded-xl p-6 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B655E]">
                      <span className="font-mono font-medium text-[#1B1917]">
                        {order.orderNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{order.orderDay}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {order.orderType}
                        {order.tableOrPickupNote ? ` (${order.tableOrPickupNote})` : ''}
                      </span>
                    </div>
                    <h2 className="mt-1 text-lg font-semibold text-[#1B1917]">
                      {STATUS_LABELS[order.status]}
                    </h2>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="font-mono text-lg font-semibold text-[#1B1917] tabular-nums">
                      {formatCurrency(order.totalCents)}
                    </p>
                    <p className="text-xs text-[#6B655E]">
                      {order.paymentStatus === 'paid' ? 'Paid' : 'Pay at Counter'} ·{' '}
                      {order.paymentMethod}
                      {order.cardLast4 ? ` •••• ${order.cardLast4}` : ''}
                    </p>
                  </div>
                </div>

                {/* Order progress indicator */}
                {!isCancelled ? (
                  <div className="py-4 grid grid-cols-4 gap-2">
                    {PROGRESS_STEPS.map((step, index) => {
                      const reached = currentStepIdx >= index;
                      return (
                        <div key={step} className="flex flex-col gap-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              reached ? 'bg-[#9A4D2A]' : 'bg-[#EFECE6]'
                            }`}
                          />
                          <span
                            className={`text-xs flex items-center gap-1 ${
                              reached ? 'text-[#1B1917] font-medium' : 'text-[#8C857D]'
                            }`}
                          >
                            {reached ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#9A4D2A] shrink-0" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 text-[#B5AEA6] shrink-0" />
                            )}
                            <span className="truncate">{STATUS_LABELS[step]}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-3 text-xs font-medium text-[#B91C1C]">
                    This order was cancelled.
                  </p>
                )}

                <div className="pt-3 border-t border-[#EFECE6] space-y-2">
                  {order.items.map((item, idx) => (
                    <div
                      key={`${order.id}-${item.productId}-${idx}`}
                      className="flex items-baseline justify-between text-sm gap-4"
                    >
                      <div className="text-[#1B1917]">
                        <span className="font-mono text-xs text-[#6B655E] mr-2 tabular-nums">
                          {item.quantity}×
                        </span>
                        <span className="font-medium">{item.name}</span>
                        <span className="text-xs text-[#6B655E] ml-2">
                          {item.size}
                          {item.milk !== 'None' ? ` · ${item.milk} milk` : ''}
                          {item.notes ? ` · "${item.notes}"` : ''}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-[#6B655E] tabular-nums shrink-0">
                        {formatCurrency(item.unitPriceCents * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
