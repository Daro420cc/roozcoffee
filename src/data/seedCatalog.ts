import { getLocalDateParts, Product, StaffRole, StaffShift } from '../types';

export const STARTER_PRODUCTS: Omit<Product, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'prod_velvet_flat_white',
    name: 'Velvet Flat White',
    category: 'Espresso',
    priceCents: 525,
    description:
      'Double ristretto pulled from our seasonal Ethiopian & Brazilian house blend under silky microfoam.',
    tastingNotes: 'Toasted hazelnut · Dark cacao · Brown butter',
    imageKey: 'espresso',
    available: true,
    featured: true,
  },
  {
    id: 'prod_cortado_sienna',
    name: 'Sienna Cortado',
    category: 'Espresso',
    priceCents: 475,
    description:
      'Equal parts bright espresso and warm steamed milk served in a 4.5 oz Gibraltar glass.',
    tastingNotes: 'Caramelized fig · Roasted almond',
    imageKey: 'espresso',
    available: true,
    featured: false,
  },
  {
    id: 'prod_ethiopia_v60',
    name: 'Ethiopia Yirgacheffe V60',
    category: 'Pour Over',
    priceCents: 650,
    description:
      'Hand-poured single-origin filter brew extracted slowly for floral clarity and tea-like body.',
    tastingNotes: 'Bergamot · White peach · Jasmine blossom',
    imageKey: 'pourover',
    available: true,
    featured: true,
  },
  {
    id: 'prod_colombia_kalita',
    name: 'Colombia Huila Kalita',
    category: 'Pour Over',
    priceCents: 625,
    description:
      'Flat-bed wave extraction highlighting honey-processed sweetness and clean stone fruit acidity.',
    tastingNotes: 'Red plum · Panela sugar · Milk chocolate',
    imageKey: 'pourover',
    available: true,
    featured: false,
  },
  {
    id: 'prod_orange_tonic_coldbrew',
    name: 'Valencia Cold Brew Tonic',
    category: 'Cold Brew',
    priceCents: 595,
    description:
      '18-hour cold steep layered over crisp botanical tonic water and finished with expressed orange peel.',
    tastingNotes: 'Candied citrus · Bittersweet cocoa · Crisp finish',
    imageKey: 'coldbrew',
    available: true,
    featured: true,
  },
  {
    id: 'prod_nitro_reserve',
    name: 'Oak Barrel Nitro Cold Brew',
    category: 'Cold Brew',
    priceCents: 575,
    description:
      'Nitrogen-infused cold brew poured on tap with a dense cascading crema and zero added sugar.',
    tastingNotes: 'Velvet stout · Molasses · Dark cherry',
    imageKey: 'coldbrew',
    available: true,
    featured: false,
  },
  {
    id: 'prod_uji_iced_matcha',
    name: 'Uji Ceremonial Matcha Latte',
    category: 'Matcha & Tea',
    priceCents: 625,
    description:
      'First-harvest stone-milled Kyoto matcha hand-whisked to order over chilled oat or whole milk.',
    tastingNotes: 'Sweet umami · Meadow grass · Cream finish',
    imageKey: 'matcha',
    available: true,
    featured: true,
  },
  {
    id: 'prod_cardamom_croissant',
    name: 'Laminated Butter Croissant & Bun',
    category: 'Pastries',
    priceCents: 495,
    description:
      'Slow-fermented French cultured butter pastry baked every morning until deeply amber and crisp.',
    tastingNotes: 'Cultured butter · Freshly cracked cardamom',
    imageKey: 'pastry',
    available: true,
    featured: false,
  },
];

export interface StarterStaffInput {
  name: string;
  email: string;
  role: StaffRole;
  shift: StaffShift;
  hourlyRateCents: number;
  active: boolean;
}

export const STARTER_STAFF: StarterStaffInput[] = [
  {
    name: 'Elena Lindqvist',
    email: 'elena.lindqvist@alderroasters.com',
    role: 'Manager',
    shift: 'Full Day',
    hourlyRateCents: 3200,
    active: true,
  },
  {
    name: 'Kenji Takahashi',
    email: 'kenji.takahashi@alderroasters.com',
    role: 'Barista',
    shift: 'Morning',
    hourlyRateCents: 2450,
    active: true,
  },
  {
    name: 'Maya Patel',
    email: 'maya.patel@alderroasters.com',
    role: 'Cashier',
    shift: 'Afternoon',
    hourlyRateCents: 2100,
    active: true,
  },
];

export function buildSampleHistoricalOrders(adminUid: string) {
  const now = new Date();
  const sampleDaysOffsets = [0, 0, 0, 1, 2, 3, 5, 7, 10, 12];
  const sampleCustomers = [
    'Clara Jensen',
    'Marcus Cole',
    'Sora Watanabe',
    'Liam Brooks',
    'Nadia Khan',
    'Theo Martin',
    'Hannah Cho',
    'Daniel Park',
    'Iris Novak',
    'Owen Bennett',
  ];

  return sampleDaysOffsets.map((offset, idx) => {
    const targetDate = new Date(now);
    targetDate.setDate(now.getDate() - offset);
    if (targetDate.getMonth() !== now.getMonth()) {
      targetDate.setDate(1);
    }
    const { day, month } = getLocalDateParts(targetDate);
    const itemA = STARTER_PRODUCTS[idx % STARTER_PRODUCTS.length];
    const itemB = STARTER_PRODUCTS[(idx + 2) % STARTER_PRODUCTS.length];
    const qtyA = (idx % 2) + 1;
    const subtotalCents = itemA.priceCents * qtyA + itemB.priceCents;
    const taxCents = Math.round(subtotalCents * 0.085);
    const tipCents = idx % 3 === 0 ? 200 : 150;
    const totalCents = subtotalCents + taxCents + tipCents;
    const isToday = offset === 0;

    return {
      id: `ord_seed_${day.replace(/-/g, '')}_${idx + 1}`,
      orderNumber: `ORD-S${String(101 + idx)}`,
      customerId: adminUid,
      customerName: sampleCustomers[idx],
      items: [
        {
          productId: itemA.id,
          name: itemA.name,
          quantity: qtyA,
          unitPriceCents: itemA.priceCents,
          size: itemA.category === 'Pastries' ? ('Standard' as const) : ('Regular' as const),
          milk: itemA.category === 'Pastries' || itemA.category === 'Pour Over' ? ('None' as const) : ('Oat' as const),
          notes: '',
        },
        {
          productId: itemB.id,
          name: itemB.name,
          quantity: 1,
          unitPriceCents: itemB.priceCents,
          size: itemB.category === 'Pastries' ? ('Standard' as const) : ('Large' as const),
          milk: itemB.category === 'Pastries' || itemB.category === 'Pour Over' ? ('None' as const) : ('Whole' as const),
          notes: '',
        },
      ],
      subtotalCents,
      taxCents,
      tipCents,
      totalCents,
      paymentMethod: idx % 2 === 0 ? ('Card' as const) : ('Digital Wallet' as const),
      paymentStatus: 'paid' as const,
      cardLast4: idx % 2 === 0 ? '4242' : '',
      orderType: idx % 2 === 0 ? ('Pickup' as const) : ('Dine-In' as const),
      tableOrPickupNote: idx % 2 === 0 ? 'Front Counter' : `Table ${(idx % 6) + 1}`,
      status: isToday ? (idx === 0 ? ('preparing' as const) : ('ready' as const)) : ('completed' as const),
      orderDay: day,
      orderMonth: month,
    };
  });
}
