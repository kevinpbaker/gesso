import { STILL_EPOCH } from '../../still';

import { integerBetween, pick, pickWeighted, seeded, type Random } from './seeded';

/**
 * Juniper Ceramics: the one invented company every live example takes
 * its data from (`docs/docs-standard.md`, "The sample world").
 *
 * One world rather than one per example, so a customer on the orders
 * page is the same customer in the support inbox, and a reader who has
 * seen one example already knows the data in the next.
 *
 * Everything that varies comes from one seeded generator, drawn in a
 * fixed order, so the world is identical on every load and a spec can
 * name what an example shows. The clock is `STILL_EPOCH`: orders and
 * messages lead up to it, and the class week contains it. Names and
 * texts are written by hand and belong to no real person or company.
 */

/** What the shop sells. */
export type ProductCategory = 'Mugs' | 'Bowls' | 'Plates' | 'Planters' | 'Glazes';

/** One thing on the shelf. */
export interface Product {
  readonly id: string;
  readonly name: string;
  readonly category: ProductCategory;
  /** The glaze it is finished in. A glaze sold by the bottle names itself. */
  readonly glaze: string;
  /** In whole cents, so totals add up exactly. Show it with `formatMoney`. */
  readonly priceCents: number;
  /** Units on the shelf now. */
  readonly stock: number;
}

/** Someone who has bought from the shop. Invented, like every name here. */
export interface Customer {
  readonly id: string;
  readonly name: string;
  /** On `example.com`, which is reserved and reaches nobody. */
  readonly email: string;
  readonly city: string;
  readonly country: string;
}

/** Where an order is on its way to the customer. */
export type OrderStatus = 'Paid' | 'Packed' | 'Shipped' | 'Delivered' | 'Refunded';

/** One product on an order, at the price it sold for. */
export interface OrderLine {
  readonly productId: string;
  readonly quantity: number;
  readonly unitPriceCents: number;
}

/** One order, as the shop's admin lists it. */
export interface Order {
  /** As a customer quotes it: "#4821". */
  readonly id: string;
  /** The number in the id, for sorting. */
  readonly number: number;
  readonly customerId: string;
  readonly lines: readonly OrderLine[];
  /** The sum of the lines, in cents. No shipping or tax, so the sum is the whole story. */
  readonly totalCents: number;
  readonly status: OrderStatus;
  /** Epoch milliseconds, in the 60 days up to `STILL_EPOCH`. */
  readonly placedAt: number;
}

/** Where a support conversation stands. */
export type ConversationStatus = 'Open' | 'Waiting' | 'Resolved';

/** What a support conversation is about. */
export type ConversationTag = 'Orders' | 'Classes' | 'Wholesale';

/** One message in a support thread. */
export interface Message {
  /** The conversation's customer, or a team member. */
  readonly authorId: string;
  readonly body: string;
  readonly at: number;
}

/** One thread in the support inbox. */
export interface Conversation {
  readonly id: string;
  readonly subject: string;
  readonly customerId: string;
  /** The team member who owns the reply. */
  readonly assigneeId: string;
  readonly status: ConversationStatus;
  readonly tags: readonly ConversationTag[];
  /** The order it is about, when it is about one. That order belongs to `customerId`. */
  readonly orderId?: string;
  /** Oldest first. */
  readonly messages: readonly Message[];
  /** When the last message arrived, which is what an inbox sorts by. */
  readonly updatedAt: number;
}

/** The two kinds of class the studio teaches. */
export type ClassKind = 'Wheel throwing' | 'Glazing';

/** One class on the weekly timetable. */
export interface StudioClass {
  readonly id: string;
  readonly title: string;
  readonly kind: ClassKind;
  /** Epoch milliseconds. Show the day with `formatWeekday` and the hour with `formatTime`. */
  readonly startsAt: number;
  readonly durationMinutes: number;
  readonly teacherId: string;
  readonly seats: number;
  /** Never more than `seats`. */
  readonly booked: number;
  /** People waiting for a seat. Only a full class has any. */
  readonly waitlist: number;
}

/** What a team member does. */
export type TeamRole = 'Owner' | 'Studio lead' | 'Support' | 'Shipping';

/** One of the six people who run the studio. */
export interface TeamMember {
  readonly id: string;
  readonly name: string;
  readonly role: TeamRole;
  readonly email: string;
}

/** One month of the shop's year, for charts. */
export interface MonthlySales {
  /** The first instant of the month, UTC. Label it with `formatMonth`. */
  readonly month: number;
  readonly salesCents: number;
  readonly orders: number;
}

/** One day's order count, counted from `orders`, so a chart of it agrees with the order list. */
export interface DailyOrders {
  /** The first instant of the day, UTC. */
  readonly day: number;
  readonly orders: number;
}

/** How a product's stock compares with the point where the studio throws more. */
export type StockState = 'In stock' | 'Low' | 'Out of stock';

/** A product's stock, as an inventory view shows it. */
export interface StockLevel {
  readonly productId: string;
  readonly name: string;
  readonly category: ProductCategory;
  readonly onHand: number;
  /** At or below this, the studio makes more. */
  readonly reorderAt: number;
  readonly state: StockState;
}

/** The whole sample world. */
export interface Juniper {
  readonly products: readonly Product[];
  readonly customers: readonly Customer[];
  /** Oldest first, numbered from `#4800`. */
  readonly orders: readonly Order[];
  /** Most recently updated first, as an inbox opens. */
  readonly conversations: readonly Conversation[];
  /** The week of `STILL_EPOCH`, Monday to Sunday, in start order. */
  readonly classes: readonly StudioClass[];
  readonly team: readonly TeamMember[];
  /** The twelve complete months before `STILL_EPOCH`, oldest first. */
  readonly monthlySales: readonly MonthlySales[];
  /** The 30 whole days before the day of `STILL_EPOCH`, oldest first. */
  readonly ordersPerDay: readonly DailyOrders[];
  readonly stockLevels: readonly StockLevel[];
}

/** The seed the world is drawn from. Changing it changes every example and spec that names a value. */
export const JUNIPER_SEED = 0x4a554e;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How far back the order history reaches. */
const ORDER_SPAN_DAYS = 60;
const ORDER_COUNT = 200;
const FIRST_ORDER = 4800;

const PRODUCTS: readonly Omit<Product, 'id' | 'stock'>[] = [
  { name: 'Speckled mug', category: 'Mugs', glaze: 'Speckled oat', priceCents: 3200 },
  { name: 'Fog mug', category: 'Mugs', glaze: 'Fog', priceCents: 3000 },
  { name: 'Moss mug', category: 'Mugs', glaze: 'Moss', priceCents: 3200 },
  { name: 'Tall latte mug', category: 'Mugs', glaze: 'Ash white', priceCents: 3600 },
  { name: 'Espresso cup', category: 'Mugs', glaze: 'Tenmoku', priceCents: 2200 },
  { name: 'Juniper mug', category: 'Mugs', glaze: 'Juniper', priceCents: 3400 },
  { name: 'Fog bowl', category: 'Bowls', glaze: 'Fog', priceCents: 4200 },
  { name: 'Noodle bowl', category: 'Bowls', glaze: 'Tenmoku', priceCents: 3800 },
  { name: 'Cereal bowl', category: 'Bowls', glaze: 'Speckled oat', priceCents: 2800 },
  { name: 'Serving bowl', category: 'Bowls', glaze: 'Celadon', priceCents: 6400 },
  { name: 'Speckled bowl', category: 'Bowls', glaze: 'Speckled oat', priceCents: 3000 },
  { name: 'Dinner plate', category: 'Plates', glaze: 'Ash white', priceCents: 3800 },
  { name: 'Side plate', category: 'Plates', glaze: 'Celadon', priceCents: 2600 },
  { name: 'Speckled plate', category: 'Plates', glaze: 'Speckled oat', priceCents: 3400 },
  { name: 'Tenmoku platter', category: 'Plates', glaze: 'Tenmoku', priceCents: 5800 },
  { name: 'Moss planter', category: 'Planters', glaze: 'Moss', priceCents: 4800 },
  { name: 'Hanging planter', category: 'Planters', glaze: 'Fog', priceCents: 5200 },
  { name: 'Small planter', category: 'Planters', glaze: 'Shino', priceCents: 2400 },
  { name: 'Tall planter', category: 'Planters', glaze: 'Juniper', priceCents: 8800 },
  { name: 'Planter with saucer', category: 'Planters', glaze: 'Ash white', priceCents: 3600 },
  { name: 'Celadon glaze', category: 'Glazes', glaze: 'Celadon', priceCents: 1800 },
  { name: 'Tenmoku glaze', category: 'Glazes', glaze: 'Tenmoku', priceCents: 1800 },
  { name: 'Shino glaze', category: 'Glazes', glaze: 'Shino', priceCents: 2000 },
  { name: 'Ash white glaze', category: 'Glazes', glaze: 'Ash white', priceCents: 1600 }
];

/** At or below this many, the studio makes more. Glazes sell fast and keep, so the studio holds more. */
const REORDER_AT: Readonly<Record<ProductCategory, number>> = {
  Mugs: 8,
  Bowls: 6,
  Plates: 6,
  Planters: 4,
  Glazes: 10
};

const CUSTOMERS: readonly Omit<Customer, 'id' | 'email'>[] = [
  { name: 'Amara Okonkwo', city: 'Lagos', country: 'Nigeria' },
  { name: 'Mei Lin Chen', city: 'Taipei', country: 'Taiwan' },
  { name: 'Sofía Restrepo', city: 'Medellín', country: 'Colombia' },
  { name: 'Tomasz Wójcik', city: 'Kraków', country: 'Poland' },
  { name: 'Priya Raman', city: 'Chennai', country: 'India' },
  { name: 'Kwame Asante', city: 'Accra', country: 'Ghana' },
  { name: 'Ingrid Solberg', city: 'Bergen', country: 'Norway' },
  { name: 'Yusuf Demir', city: 'Izmir', country: 'Türkiye' },
  { name: 'Aiko Hayashi', city: 'Kyoto', country: 'Japan' },
  { name: 'Mateus Carvalho', city: 'Porto', country: 'Portugal' },
  { name: 'Leila Haddad', city: 'Beirut', country: 'Lebanon' },
  { name: 'Owen Pritchard', city: 'Cardiff', country: 'United Kingdom' },
  { name: 'Nguyen Thi Lan', city: 'Da Nang', country: 'Vietnam' },
  { name: 'Rafael Ortega', city: 'Seville', country: 'Spain' },
  { name: 'Zainab Hussain', city: 'Manchester', country: 'United Kingdom' },
  { name: 'Seo-yeon Park', city: 'Busan', country: 'South Korea' },
  { name: 'Marta Nováková', city: 'Brno', country: 'Czechia' },
  { name: 'Tane Wiremu', city: 'Rotorua', country: 'New Zealand' },
  { name: 'Fatima Benali', city: 'Marrakesh', country: 'Morocco' },
  { name: 'Lucas Martin', city: 'Lyon', country: 'France' },
  { name: 'Anahí Quispe', city: 'Cusco', country: 'Peru' },
  { name: 'Dmitri Volkov', city: 'Tallinn', country: 'Estonia' },
  { name: 'Chloé Tremblay', city: 'Montréal', country: 'Canada' },
  { name: 'Ayesha Siddiqui', city: 'Lahore', country: 'Pakistan' },
  { name: 'Naledi Dlamini', city: 'Durban', country: 'South Africa' },
  { name: 'Jonas Becker', city: 'Leipzig', country: 'Germany' },
  { name: 'Isabella Rossi', city: 'Bologna', country: 'Italy' },
  { name: 'Arjun Pillai', city: 'Bengaluru', country: 'India' },
  { name: 'Siobhan Kelly', city: 'Galway', country: 'Ireland' },
  { name: 'Mohammed Al-Farsi', city: 'Muscat', country: 'Oman' },
  { name: 'Hana Suzuki', city: 'Sapporo', country: 'Japan' },
  { name: 'Camila Duarte', city: 'Curitiba', country: 'Brazil' },
  { name: 'Erik Lindqvist', city: 'Uppsala', country: 'Sweden' },
  { name: 'Thandiwe Moyo', city: 'Bulawayo', country: 'Zimbabwe' },
  { name: 'Noa Levi', city: 'Haifa', country: 'Israel' },
  { name: 'Diego Fernández', city: 'Mendoza', country: 'Argentina' },
  { name: 'Malia Fonoti', city: 'Apia', country: 'Samoa' },
  { name: 'Wen Jie Huang', city: 'Chengdu', country: 'China' },
  { name: 'Ana Kovačević', city: 'Zagreb', country: 'Croatia' },
  { name: 'Joseph Begay', city: 'Flagstaff', country: 'United States' }
];

const TEAM: readonly TeamMember[] = [
  { id: 'tm-01', name: 'Marisol Vega', role: 'Owner', email: 'marisol@juniper.example.com' },
  { id: 'tm-02', name: 'Kenji Arai', role: 'Studio lead', email: 'kenji@juniper.example.com' },
  { id: 'tm-03', name: 'Ruth Abebe', role: 'Studio lead', email: 'ruth@juniper.example.com' },
  { id: 'tm-04', name: 'Sam Whitaker', role: 'Support', email: 'sam@juniper.example.com' },
  { id: 'tm-05', name: 'Anika Sharma', role: 'Support', email: 'anika@juniper.example.com' },
  { id: 'tm-06', name: 'Luca Bianchi', role: 'Shipping', email: 'luca@juniper.example.com' }
];

const LINE_COUNTS = [
  { count: 1, weight: 55 },
  { count: 2, weight: 30 },
  { count: 3, weight: 15 }
];

const QUANTITIES = [
  { quantity: 1, weight: 70 },
  { quantity: 2, weight: 22 },
  { quantity: 3, weight: 6 },
  { quantity: 4, weight: 2 }
];

/** `Tomasz Wójcik` as `tomasz.wojcik@example.com`: first and last word, accents dropped. */
function emailOf(name: string): string {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .split(' ');
  return `${words[0]}.${words[words.length - 1]}@example.com`;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

function makeProducts(random: Random): Product[] {
  return PRODUCTS.map((product, index) => {
    const roll = random();
    // Most of the shelf is stocked, a few lines run low, and the odd one has sold out.
    const stock =
      roll < 0.08
        ? 0
        : roll < 0.28
          ? integerBetween(random, 1, REORDER_AT[product.category])
          : integerBetween(random, 12, 48);
    return { id: `prd-${twoDigits(index + 1)}`, ...product, stock };
  });
}

function makeCustomers(): Customer[] {
  return CUSTOMERS.map((customer, index) => ({
    id: `cus-${twoDigits(index + 1)}`,
    name: customer.name,
    email: emailOf(customer.name),
    city: customer.city,
    country: customer.country
  }));
}

/**
 * An order's status follows its age, as a real shop's does: the newest
 * are paid and waiting, then packed, shipped and delivered. Only an
 * order old enough to have arrived is ever refunded.
 *
 * Every order draws two numbers whatever its age, so a change to one
 * rule here does not shift every order after it.
 */
function statusFor(random: Random, ageMs: number): OrderStatus {
  const refund = random() < 0.04;
  const roll = random();
  if (ageMs < 12 * HOUR) {
    return 'Paid';
  }
  if (ageMs < DAY) {
    return roll < 0.3 ? 'Paid' : 'Packed';
  }
  if (ageMs < 3 * DAY) {
    return roll < 0.35 ? 'Packed' : 'Shipped';
  }
  if (refund) {
    return 'Refunded';
  }
  return ageMs < 8 * DAY && roll < 0.55 ? 'Shipped' : 'Delivered';
}

function makeLines(random: Random, products: readonly Product[]): OrderLine[] {
  const count = pickWeighted(random, LINE_COUNTS).count;
  const chosen: Product[] = [];
  while (chosen.length < count) {
    const product = pick(random, products);
    if (!chosen.includes(product)) {
      chosen.push(product);
    }
  }
  return chosen.map(product => ({
    productId: product.id,
    quantity: pickWeighted(random, QUANTITIES).quantity,
    unitPriceCents: product.priceCents
  }));
}

/** How busy the shop is by day of the week, Sunday first: weekends are when people browse. */
const WEEKDAY_TRAFFIC = [1.4, 0.8, 0.85, 0.9, 1, 1.1, 1.5];

/** How busy the shop is by hour, UTC: quiet overnight, a lunch bump, the evening peak. */
function hourTraffic(hour: number): number {
  return hour < 6 ? 0.15 : hour < 11 ? 0.6 : hour < 14 ? 1 : hour < 18 ? 0.75 : hour < 23 ? 1.3 : 0.4;
}

/**
 * When each order was placed, oldest first.
 *
 * Drawn against the shop's weekly rhythm rather than spaced evenly, so
 * a chart of orders per day has real weekends and quiet days in it.
 */
function orderTimes(random: Random): number[] {
  const span = ORDER_SPAN_DAYS * DAY;
  const peak = Math.max(...WEEKDAY_TRAFFIC) * hourTraffic(20);
  const times: number[] = [];
  while (times.length < ORDER_COUNT) {
    const at = Math.round(STILL_EPOCH - span + random() * span);
    const when = new Date(at);
    if (random() * peak < WEEKDAY_TRAFFIC[when.getUTCDay()] * hourTraffic(when.getUTCHours())) {
      times.push(at);
    }
  }
  return times.sort((a, b) => a - b);
}

function makeOrders(random: Random, products: readonly Product[], customers: readonly Customer[]): Order[] {
  return orderTimes(random).map((placedAt, index) => {
    const customer = pick(random, customers);
    const lines = makeLines(random, products);
    const number = FIRST_ORDER + index;
    return {
      id: `#${number}`,
      number,
      customerId: customer.id,
      lines,
      totalCents: lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0),
      status: statusFor(random, STILL_EPOCH - placedAt),
      placedAt
    };
  });
}

/** The Monday of the week that holds `STILL_EPOCH`, at midnight UTC. */
function weekStart(): number {
  const midnight = Math.floor(STILL_EPOCH / DAY) * DAY;
  const weekday = (new Date(midnight).getUTCDay() + 6) % 7;
  return midnight - weekday * DAY;
}

/** `demand` above 1 fills the class and puts people on the waitlist. */
const TIMETABLE: readonly {
  title: string;
  kind: ClassKind;
  day: number;
  hour: number;
  durationMinutes: number;
  teacherId: string;
  seats: number;
  demand: number;
}[] = [
  {
    title: 'Wheel throwing for beginners',
    kind: 'Wheel throwing',
    day: 0,
    hour: 18,
    durationMinutes: 120,
    teacherId: 'tm-02',
    seats: 8,
    demand: 0.7
  },
  {
    title: 'Glazing basics',
    kind: 'Glazing',
    day: 1,
    hour: 10,
    durationMinutes: 120,
    teacherId: 'tm-03',
    seats: 10,
    demand: 0.5
  },
  {
    title: 'Wheel throwing for beginners',
    kind: 'Wheel throwing',
    day: 1,
    hour: 18,
    durationMinutes: 120,
    teacherId: 'tm-02',
    seats: 8,
    demand: 1.1
  },
  {
    title: 'Wheel throwing: next steps',
    kind: 'Wheel throwing',
    day: 2,
    hour: 18,
    durationMinutes: 150,
    teacherId: 'tm-01',
    seats: 6,
    demand: 0.9
  },
  {
    title: 'Glazing basics',
    kind: 'Glazing',
    day: 3,
    hour: 18,
    durationMinutes: 120,
    teacherId: 'tm-03',
    seats: 10,
    demand: 0.6
  },
  {
    title: 'Wheel throwing for beginners',
    kind: 'Wheel throwing',
    day: 4,
    hour: 18,
    durationMinutes: 120,
    teacherId: 'tm-02',
    seats: 8,
    demand: 1.2
  },
  {
    title: 'Wheel throwing for beginners',
    kind: 'Wheel throwing',
    day: 5,
    hour: 10,
    durationMinutes: 120,
    teacherId: 'tm-01',
    seats: 8,
    demand: 1.4
  },
  {
    title: 'Glazing: layering and dips',
    kind: 'Glazing',
    day: 5,
    hour: 14,
    durationMinutes: 150,
    teacherId: 'tm-03',
    seats: 8,
    demand: 1
  },
  {
    title: 'Wheel throwing: next steps',
    kind: 'Wheel throwing',
    day: 6,
    hour: 11,
    durationMinutes: 150,
    teacherId: 'tm-02',
    seats: 6,
    demand: 0.8
  }
];

function makeClasses(random: Random): StudioClass[] {
  const monday = weekStart();
  return TIMETABLE.map((session, index) => {
    const wanted = Math.round(session.seats * session.demand + (random() - 0.5) * 2);
    const booked = Math.max(1, Math.min(session.seats, wanted));
    // A class wanted by more people than it seats is full with a queue of two or more, which the
    // Saturday waitlist thread ("you are second on the list") relies on.
    const waitlist = session.demand > 1 ? integerBetween(random, 2, 6) : 0;
    return {
      id: `cls-${twoDigits(index + 1)}`,
      title: session.title,
      kind: session.kind,
      startsAt: monday + session.day * DAY + session.hour * HOUR,
      durationMinutes: session.durationMinutes,
      teacherId: session.teacherId,
      seats: session.seats,
      booked: waitlist > 0 ? session.seats : booked,
      waitlist
    };
  });
}

/** How each calendar month sells against an average one: a quiet January, Mother's Day in May, the run-up to December. */
const SEASON = [0.78, 0.74, 0.86, 0.92, 1.08, 0.96, 0.9, 0.94, 1, 1.06, 1.32, 1.58];

function makeMonthlySales(random: Random): MonthlySales[] {
  const epoch = new Date(STILL_EPOCH);
  return Array.from({ length: 12 }, (_, index) => {
    const month = Date.UTC(epoch.getUTCFullYear(), epoch.getUTCMonth() - 12 + index, 1);
    const calendarMonth = new Date(month).getUTCMonth();
    // A small studio growing about 1.5% a month, with a little noise on top.
    const orders = Math.round(92 * SEASON[calendarMonth] * (1 + 0.015 * index) * (0.94 + random() * 0.12));
    const averageCents = 7400 * (0.95 + random() * 0.1);
    return { month, salesCents: Math.round(orders * averageCents), orders };
  });
}

function countOrdersPerDay(orders: readonly Order[]): DailyOrders[] {
  // The day of the epoch is still under way, so the last whole day is the one before it.
  const lastDay = Math.floor(STILL_EPOCH / DAY) * DAY - DAY;
  return Array.from({ length: 30 }, (_, index) => {
    const day = lastDay - (29 - index) * DAY;
    return { day, orders: orders.filter(order => order.placedAt >= day && order.placedAt < day + DAY).length };
  });
}

function makeStockLevels(products: readonly Product[]): StockLevel[] {
  return products.map(product => {
    const reorderAt = REORDER_AT[product.category];
    return {
      productId: product.id,
      name: product.name,
      category: product.category,
      onHand: product.stock,
      reorderAt,
      state: product.stock === 0 ? 'Out of stock' : product.stock <= reorderAt ? 'Low' : 'In stock'
    };
  });
}

/**
 * A support thread, written by hand. `{order}` and `{product}` are
 * filled from a real order of the right status, so a thread about a
 * parcel that has not arrived is about an order that is still Shipped.
 */
interface ThreadScript {
  readonly subject: string;
  readonly status: ConversationStatus;
  readonly tags: readonly ConversationTag[];
  readonly assigneeId: string;
  /** When the first message arrived, in hours before `STILL_EPOCH`. */
  readonly hoursAgo: number;
  /** The order status the thread needs, or a customer by index for a thread about no order. */
  readonly about: OrderStatus | number;
  /** `true` for the customer, otherwise the team member's id; minutes after the first message. */
  readonly messages: readonly { readonly from: true | string; readonly after: number; readonly body: string }[];
}

const THREADS: readonly ThreadScript[] = [
  {
    subject: 'Chip on the rim of my {product}',
    status: 'Open',
    tags: ['Orders'],
    assigneeId: 'tm-04',
    hoursAgo: 3,
    about: 'Delivered',
    messages: [
      {
        from: true,
        after: 0,
        body: 'My order {order} came today and the {product} has a small chip on the rim. Photo attached.'
      },
      {
        from: 'tm-04',
        after: 25,
        body: 'Sorry about that. We can send a new one this week, or refund that piece. Which do you prefer?'
      },
      { from: true, after: 70, body: 'A new one, please.' }
    ]
  },
  {
    subject: 'Tracking for {order} has not moved',
    status: 'Waiting',
    tags: ['Orders'],
    assigneeId: 'tm-05',
    hoursAgo: 20,
    about: 'Shipped',
    messages: [
      { from: true, after: 0, body: 'The tracking page for {order} has not changed since it shipped.' },
      {
        from: 'tm-05',
        after: 40,
        body: 'I asked the carrier. It is at the regional depot and should move tomorrow. I will check again then.'
      }
    ]
  },
  {
    subject: 'Can I add a saucer to {order}?',
    status: 'Open',
    tags: ['Orders'],
    assigneeId: 'tm-04',
    hoursAgo: 0.5,
    about: 'Paid',
    messages: [{ from: true, after: 0, body: 'I forgot to add a saucer to {order}. Can you add one before it ships?' }]
  },
  {
    subject: 'Refund for {order}',
    status: 'Resolved',
    tags: ['Orders'],
    assigneeId: 'tm-05',
    hoursAgo: 52,
    about: 'Refunded',
    messages: [
      { from: true, after: 0, body: 'Has the refund for {order} gone through? I cannot see it yet.' },
      { from: 'tm-05', after: 30, body: 'Yes, we sent it last Monday. Most banks show it within five working days.' },
      { from: true, after: 1500, body: 'It is there now. Thank you!' }
    ]
  },
  {
    subject: 'New address for {order}',
    status: 'Resolved',
    tags: ['Orders'],
    assigneeId: 'tm-06',
    hoursAgo: 6,
    about: 'Packed',
    messages: [
      { from: true, after: 0, body: 'We moved last week. Can {order} go to our new flat instead?' },
      { from: 'tm-06', after: 15, body: 'Done. The label now shows the new address, and it goes out this afternoon.' }
    ]
  },
  {
    subject: 'Waitlist for the Saturday wheel class',
    status: 'Waiting',
    tags: ['Classes'],
    assigneeId: 'tm-05',
    hoursAgo: 9,
    about: 5,
    messages: [
      { from: true, after: 0, body: 'Is there any movement on the Saturday morning waitlist?' },
      { from: 'tm-05', after: 20, body: 'You are second on the list. We will email you the moment a seat opens.' }
    ]
  },
  {
    subject: 'Thursday glazing class for two',
    status: 'Open',
    tags: ['Classes'],
    assigneeId: 'tm-03',
    hoursAgo: 2,
    about: 11,
    messages: [
      {
        from: true,
        after: 0,
        body: 'Can my partner and I book the Thursday glazing class together? Neither of us has glazed before.'
      }
    ]
  },
  {
    subject: 'Missed my class last week',
    status: 'Resolved',
    tags: ['Classes'],
    assigneeId: 'tm-04',
    hoursAgo: 75,
    about: 20,
    messages: [
      { from: true, after: 0, body: 'I was ill and missed the Tuesday class. Can I move to a later one?' },
      { from: 'tm-04', after: 45, body: 'Of course. I moved you to next Tuesday at the same time.' },
      { from: true, after: 90, body: 'Perfect, thanks.' }
    ]
  },
  {
    subject: 'Wholesale mugs for a café',
    status: 'Open',
    tags: ['Wholesale'],
    assigneeId: 'tm-01',
    hoursAgo: 28,
    about: 29,
    messages: [
      {
        from: true,
        after: 0,
        body: 'We open a café in the spring and want 40 mugs with our stamp on the base. Do you sell wholesale?'
      },
      {
        from: 'tm-01',
        after: 180,
        body: 'We do. Can you tell me the sizes you need and your opening date? I will send prices tomorrow.'
      },
      { from: true, after: 240, body: 'Tall latte mugs and espresso cups, half and half. We open in March.' }
    ]
  },
  {
    subject: 'Restock of Moss planters',
    status: 'Waiting',
    tags: ['Wholesale'],
    assigneeId: 'tm-01',
    hoursAgo: 46,
    about: 33,
    messages: [
      { from: true, after: 0, body: 'Our shop sold out of Moss planters. Can we order 24 more?' },
      {
        from: 'tm-01',
        after: 60,
        body: 'Yes. The next firing is on Thursday, so they can ship the week after. Shall I send an invoice?'
      }
    ]
  },
  {
    subject: 'Invoice with our business name for {order}',
    status: 'Resolved',
    tags: ['Orders', 'Wholesale'],
    assigneeId: 'tm-05',
    hoursAgo: 120,
    about: 'Delivered',
    messages: [
      { from: true, after: 0, body: 'Could you send an invoice for {order} with our shop name on it?' },
      { from: 'tm-05', after: 35, body: 'Attached. Tell me if anything needs to change.' }
    ]
  },
  {
    subject: 'Is the {product} dishwasher safe?',
    status: 'Resolved',
    tags: ['Orders'],
    assigneeId: 'tm-04',
    hoursAgo: 30,
    about: 'Delivered',
    messages: [
      { from: true, after: 0, body: 'I love the {product} from {order}. Can it go in the dishwasher?' },
      {
        from: 'tm-04',
        after: 20,
        body: 'Yes, all our glazes are dishwasher and microwave safe. Washing by hand keeps the shine longer.'
      }
    ]
  }
];

function makeConversations(
  orders: readonly Order[],
  products: readonly Product[],
  customers: readonly Customer[]
): Conversation[] {
  // Customers named by index are taken first, so no thread about an order lands on one of them.
  const used = new Set(
    THREADS.flatMap(script => (typeof script.about === 'number' ? [customers[script.about].id] : []))
  );
  const ware = (order: Order) =>
    order.lines
      .map(line => products.find(product => product.id === line.productId))
      .find(product => product?.category !== 'Glazes');
  const conversations = THREADS.map((script, index) => {
    const startedAt = STILL_EPOCH - script.hoursAgo * HOUR;
    const about = script.about;
    const needsWare = [script.subject, ...script.messages.map(message => message.body)].some(text =>
      text.includes('{product}')
    );
    let order: Order | undefined;
    let customerId: string;
    if (typeof about === 'number') {
      customerId = customers[about].id;
    } else {
      // The newest order of the right status placed before the thread began, from a customer with no other thread.
      order = orders.findLast(
        candidate =>
          candidate.status === about &&
          candidate.placedAt < startedAt - 10 * MINUTE &&
          !used.has(candidate.customerId) &&
          (!needsWare || ware(candidate) !== undefined)
      );
      if (order === undefined) {
        throw new Error(`Juniper has no ${about} order for the thread "${script.subject}".`);
      }
      customerId = order.customerId;
    }
    used.add(customerId);
    const productName = order ? (ware(order)?.name ?? '') : '';
    const fill = (text: string) => text.replaceAll('{order}', order?.id ?? '').replaceAll('{product}', productName);
    const messages = script.messages.map(message => ({
      authorId: message.from === true ? customerId : message.from,
      body: fill(message.body),
      at: startedAt + message.after * MINUTE
    }));
    return {
      id: `cnv-${twoDigits(index + 1)}`,
      subject: fill(script.subject),
      customerId,
      assigneeId: script.assigneeId,
      status: script.status,
      tags: script.tags,
      ...(order ? { orderId: order.id } : {}),
      messages,
      updatedAt: messages[messages.length - 1].at
    };
  });
  return conversations.sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Builds the world from scratch, from a fresh generator.
 *
 * Exported so a spec can prove two builds agree. An example reads the
 * `juniper` constant instead, which is this, built once.
 */
export function createJuniper(): Juniper {
  const random = seeded(JUNIPER_SEED);
  // The draw order is part of the data: reorder these and every value after the change moves.
  const products = makeProducts(random);
  const customers = makeCustomers();
  const orders = makeOrders(random, products, customers);
  const classes = makeClasses(random);
  const monthlySales = makeMonthlySales(random);
  return {
    products,
    customers,
    orders,
    conversations: makeConversations(orders, products, customers),
    classes,
    team: TEAM,
    monthlySales,
    ordersPerDay: countOrdersPerDay(orders),
    stockLevels: makeStockLevels(products)
  };
}

/** The sample world, built once per worker. */
export const juniper: Juniper = createJuniper();

/** A product by id, for an order line or a stock row that holds only the id. */
export function findProduct(id: string): Product | undefined {
  return juniper.products.find(product => product.id === id);
}

/** A customer by id, for an order or a conversation that holds only the id. */
export function findCustomer(id: string): Customer | undefined {
  return juniper.customers.find(customer => customer.id === id);
}

/** A team member by id, for a class's teacher or a conversation's assignee. */
export function findTeamMember(id: string): TeamMember | undefined {
  return juniper.team.find(member => member.id === id);
}
