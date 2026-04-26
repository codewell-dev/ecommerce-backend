import { BadRequestException, NotFoundException } from '@nestjs/common';
import { OrderStatus, ORDER_TRANSITIONS, PaymentStatus } from '../../../src/common/types';

// ─── State Machine Unit Tests (pure logic, no DB needed) ─────────────────────

describe('Order State Machine', () => {
  describe('ORDER_TRANSITIONS', () => {
    it('should allow PENDING → CONFIRMED', () => {
      expect(ORDER_TRANSITIONS[OrderStatus.PENDING]).toContain(OrderStatus.CONFIRMED);
    });

    it('should allow PENDING → CANCELLED', () => {
      expect(ORDER_TRANSITIONS[OrderStatus.PENDING]).toContain(OrderStatus.CANCELLED);
    });

    it('should NOT allow DELIVERED → PENDING', () => {
      expect(ORDER_TRANSITIONS[OrderStatus.DELIVERED]).not.toContain(OrderStatus.PENDING);
    });

    it('should NOT allow CANCELLED → CONFIRMED', () => {
      expect(ORDER_TRANSITIONS[OrderStatus.CANCELLED]).not.toContain(OrderStatus.CONFIRMED);
      expect(ORDER_TRANSITIONS[OrderStatus.CANCELLED]).toHaveLength(0);
    });

    it('should NOT allow REFUNDED → any status', () => {
      expect(ORDER_TRANSITIONS[OrderStatus.REFUNDED]).toHaveLength(0);
    });

    it('should allow full happy path: PENDING → CONFIRMED → PROCESSING → SHIPPED → DELIVERED', () => {
      const flow = [
        [OrderStatus.PENDING, OrderStatus.CONFIRMED],
        [OrderStatus.CONFIRMED, OrderStatus.PROCESSING],
        [OrderStatus.PROCESSING, OrderStatus.SHIPPED],
        [OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY],
        [OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED],
      ];

      flow.forEach(([from, to]) => {
        expect(ORDER_TRANSITIONS[from]).toContain(to);
      });
    });

    it('should allow refund flow: DELIVERED → REFUND_REQUESTED → REFUNDED', () => {
      expect(ORDER_TRANSITIONS[OrderStatus.DELIVERED]).toContain(OrderStatus.REFUND_REQUESTED);
      expect(ORDER_TRANSITIONS[OrderStatus.REFUND_REQUESTED]).toContain(OrderStatus.REFUNDED);
    });

    it('should allow FAILED → PENDING (retry)', () => {
      expect(ORDER_TRANSITIONS[OrderStatus.FAILED]).toContain(OrderStatus.PENDING);
    });
  });

  describe('Transition Validation Helper', () => {
    function canTransition(from: OrderStatus, to: OrderStatus): boolean {
      return (ORDER_TRANSITIONS[from] ?? []).includes(to);
    }

    it('returns true for valid transition', () => {
      expect(canTransition(OrderStatus.PENDING, OrderStatus.CONFIRMED)).toBe(true);
    });

    it('returns false for invalid transition', () => {
      expect(canTransition(OrderStatus.DELIVERED, OrderStatus.PENDING)).toBe(false);
    });

    it('returns false when transitioning to same status', () => {
      expect(canTransition(OrderStatus.PENDING, OrderStatus.PENDING)).toBe(false);
    });
  });
});

// ─── Order Pricing Calculation Tests ──────────────────────────────────────────

describe('Order Pricing', () => {
  function calculateTotal(
    subtotal: number,
    shipping: number,
    taxRate: number,
    discount: number,
  ): number {
    const tax = Math.round(subtotal * (taxRate / 100));
    return Math.max(0, subtotal + shipping + tax - discount);
  }

  it('should calculate total with tax', () => {
    const total = calculateTotal(10000, 500, 20, 0);
    expect(total).toBe(12500); // 10000 + 500 + 2000 tax
  });

  it('should apply discount correctly', () => {
    const total = calculateTotal(10000, 500, 0, 1000);
    expect(total).toBe(9500);
  });

  it('should not allow negative total (100% discount)', () => {
    const total = calculateTotal(1000, 0, 0, 9999);
    expect(total).toBe(0);
  });

  it('should calculate tax on subtotal only (not on discount)', () => {
    // subtotal: 10000, tax 10% = 1000, discount: 500
    // total = 10000 + 1000 - 500 = 10500
    const total = calculateTotal(10000, 0, 10, 500);
    expect(total).toBe(10500);
  });
});

// ─── Order Number Generation Tests ────────────────────────────────────────────

describe('Order Number Generation', () => {
  function generateOrderNumber(year: number, count: number): string {
    return `ORD-${year}-${String(count + 1).padStart(5, '0')}`;
  }

  it('should generate first order number correctly', () => {
    expect(generateOrderNumber(2024, 0)).toBe('ORD-2024-00001');
  });

  it('should pad order number to 5 digits', () => {
    expect(generateOrderNumber(2024, 9)).toBe('ORD-2024-00010');
    expect(generateOrderNumber(2024, 99)).toBe('ORD-2024-00100');
    expect(generateOrderNumber(2024, 999)).toBe('ORD-2024-01000');
    expect(generateOrderNumber(2024, 9999)).toBe('ORD-2024-10000');
  });

  it('should include the correct year', () => {
    expect(generateOrderNumber(2025, 0)).toBe('ORD-2025-00001');
  });
});
