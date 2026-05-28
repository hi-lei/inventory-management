import { ref } from 'vue'

// Submitted restocking orders, newest first — singleton module-level state
// shared between Restocking.vue (writes) and Orders.vue (reads).
const submittedOrders = ref([])

// Per-category supplier lead time in days. Used to compute an ETA on submit;
// orders spanning multiple categories take the longest member's lead time.
const LEAD_TIME_DAYS = {
  Electronics: 7,
  Sensors: 10,
  Components: 14,
  'Raw Materials': 21
}
const DEFAULT_LEAD_TIME = 14

export function useRestocking() {
  const submitOrder = (items, totalValue) => {
    if (!items || items.length === 0) return null

    const year = new Date().getFullYear()
    const seq = String(submittedOrders.value.length + 1).padStart(4, '0')
    const orderNumber = `RST-${year}-${seq}`

    const orderDate = new Date()
    const maxLeadDays = Math.max(
      ...items.map(i => LEAD_TIME_DAYS[i.category] ?? DEFAULT_LEAD_TIME)
    )
    const expectedDelivery = new Date(orderDate.getTime() + maxLeadDays * 86400000)

    const order = {
      id: `rst-${Date.now()}`,
      order_number: orderNumber,
      customer: 'Internal Restocking',
      items: items.map(i => ({
        sku: i.item_sku,
        name: i.item_name,
        quantity: i.quantity,
        unit_price: i.unit_cost,
        category: i.category,
        lead_time_days: LEAD_TIME_DAYS[i.category] ?? DEFAULT_LEAD_TIME
      })),
      status: 'Submitted',
      order_date: orderDate.toISOString(),
      expected_delivery: expectedDelivery.toISOString(),
      total_value: totalValue,
      lead_time_days: maxLeadDays,
      warehouse: 'All',
      category: 'Mixed'
    }

    submittedOrders.value.unshift(order)
    return order
  }

  return {
    submittedOrders,
    submitOrder,
    LEAD_TIME_DAYS,
    DEFAULT_LEAD_TIME
  }
}
