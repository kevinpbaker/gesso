import { describe, expect, it } from 'vitest';

import { STILL_EPOCH } from '../../still';
import { createJuniper, findCustomer, findProduct, findTeamMember, juniper, type OrderStatus } from './juniper';

const DAY = 24 * 60 * 60 * 1000;

function unique(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length;
}

/**
 * The sample world every example reads. These are the promises an
 * example relies on when it shows the data without checking it: the
 * same world every time, and every reference pointing at something real.
 */
describe('the Juniper Ceramics sample world', () => {
  it('is the same world on every build', () => {
    expect(createJuniper()).toEqual(createJuniper());
    expect(createJuniper()).toEqual(juniper);
  });

  it('has the size the docs standard describes', () => {
    expect(juniper.products).toHaveLength(24);
    expect(juniper.customers).toHaveLength(40);
    expect(juniper.orders).toHaveLength(200);
    expect(juniper.conversations).toHaveLength(12);
    expect(juniper.classes).toHaveLength(9);
    expect(juniper.team).toHaveLength(6);
    expect(juniper.monthlySales).toHaveLength(12);
    expect(juniper.ordersPerDay).toHaveLength(30);
    expect(juniper.stockLevels).toHaveLength(juniper.products.length);
  });

  it('gives every record a unique id', () => {
    for (const records of [
      juniper.products,
      juniper.customers,
      juniper.orders,
      juniper.conversations,
      juniper.classes,
      juniper.team
    ]) {
      expect(unique(records.map(record => record.id))).toBe(true);
    }
    expect(unique(juniper.customers.map(customer => customer.email))).toBe(true);
    expect(unique(juniper.products.map(product => product.name))).toBe(true);
  });

  it('numbers orders from #4800, oldest first, in the 60 days up to the epoch', () => {
    juniper.orders.forEach((order, index) => {
      expect(order.number).toBe(4800 + index);
      expect(order.id).toBe(`#${order.number}`);
      expect(order.placedAt).toBeLessThanOrEqual(STILL_EPOCH);
      expect(order.placedAt).toBeGreaterThanOrEqual(STILL_EPOCH - 60 * DAY);
      if (index > 0) {
        expect(order.placedAt).toBeGreaterThanOrEqual(juniper.orders[index - 1].placedAt);
      }
    });
    const statuses = new Set(juniper.orders.map(order => order.status));
    expect([...statuses].sort()).toEqual(
      (['Delivered', 'Packed', 'Paid', 'Refunded', 'Shipped'] satisfies OrderStatus[]).sort()
    );
  });

  it('points every order at a real customer and real products, and totals its lines', () => {
    for (const order of juniper.orders) {
      expect(findCustomer(order.customerId)).toBeDefined();
      expect(order.lines.length).toBeGreaterThan(0);
      expect(unique(order.lines.map(line => line.productId))).toBe(true);
      for (const line of order.lines) {
        const product = findProduct(line.productId);
        expect(product).toBeDefined();
        expect(line.unitPriceCents).toBe(product?.priceCents);
        expect(line.quantity).toBeGreaterThan(0);
      }
      const sum = order.lines.reduce((total, line) => total + line.quantity * line.unitPriceCents, 0);
      expect(order.totalCents).toBe(sum);
    }
  });

  it('ties every conversation to its customer, its order and the team', () => {
    juniper.conversations.forEach((conversation, index) => {
      expect(findCustomer(conversation.customerId)).toBeDefined();
      expect(findTeamMember(conversation.assigneeId)).toBeDefined();
      if (conversation.orderId !== undefined) {
        const order = juniper.orders.find(candidate => candidate.id === conversation.orderId);
        expect(order?.customerId).toBe(conversation.customerId);
        expect(order?.placedAt).toBeLessThan(conversation.messages[0].at);
      }
      expect(conversation.messages.length).toBeGreaterThan(0);
      conversation.messages.forEach((message, at) => {
        expect(message.authorId === conversation.customerId || findTeamMember(message.authorId) !== undefined).toBe(
          true
        );
        expect(message.body).not.toMatch(/[{}]/);
        expect(message.at).toBeLessThanOrEqual(STILL_EPOCH);
        if (at > 0) {
          expect(message.at).toBeGreaterThan(conversation.messages[at - 1].at);
        }
      });
      expect(conversation.subject).not.toMatch(/[{}]/);
      expect(conversation.updatedAt).toBe(conversation.messages[conversation.messages.length - 1].at);
      if (index > 0) {
        expect(conversation.updatedAt).toBeLessThanOrEqual(juniper.conversations[index - 1].updatedAt);
      }
    });
    expect(unique(juniper.conversations.map(conversation => conversation.customerId))).toBe(true);
  });

  it('runs a week of classes around the epoch, taught by the studio, never overbooked', () => {
    const first = juniper.classes[0].startsAt;
    expect(new Date(first).getUTCDay()).toBe(1);
    expect(first).toBeLessThan(STILL_EPOCH);
    for (const session of juniper.classes) {
      expect(session.startsAt - first).toBeLessThan(7 * DAY);
      expect(['Owner', 'Studio lead']).toContain(findTeamMember(session.teacherId)?.role);
      expect(session.booked).toBeLessThanOrEqual(session.seats);
      expect(session.waitlist === 0 || session.booked === session.seats).toBe(true);
    }
    expect(juniper.classes.map(session => session.kind)).toEqual(expect.arrayContaining(['Wheel throwing', 'Glazing']));
  });

  it('staffs every role', () => {
    expect(new Set(juniper.team.map(member => member.role))).toEqual(
      new Set(['Owner', 'Studio lead', 'Support', 'Shipping'])
    );
  });

  it('counts orders per day from the orders themselves', () => {
    for (const { day, orders } of juniper.ordersPerDay) {
      expect(orders).toBe(juniper.orders.filter(order => order.placedAt >= day && order.placedAt < day + DAY).length);
    }
    expect(juniper.ordersPerDay.at(-1)?.day).toBe(Math.floor(STILL_EPOCH / DAY) * DAY - DAY);
  });

  it('charts twelve whole months before the epoch', () => {
    juniper.monthlySales.forEach((month, index) => {
      expect(new Date(month.month).getUTCDate()).toBe(1);
      expect(month.month).toBeLessThan(STILL_EPOCH);
      expect(month.orders).toBeGreaterThan(0);
      expect(month.salesCents).toBeGreaterThan(0);
      if (index > 0) {
        expect(month.month).toBeGreaterThan(juniper.monthlySales[index - 1].month);
      }
    });
  });

  it('reads stock levels from the products', () => {
    for (const level of juniper.stockLevels) {
      const product = findProduct(level.productId);
      expect(level.onHand).toBe(product?.stock);
      const state = level.onHand === 0 ? 'Out of stock' : level.onHand <= level.reorderAt ? 'Low' : 'In stock';
      expect(level.state).toBe(state);
    }
  });
});
