<template>
  <div class="restocking">
    <div v-if="toastMessage" class="toast">{{ toastMessage }}</div>

    <div class="page-header">
      <h2>{{ t('restocking.title') }}</h2>
      <p>{{ t('restocking.description') }}</p>
    </div>

    <div v-if="loading" class="loading">{{ t('common.loading') }}</div>
    <div v-else-if="error" class="error">{{ error }}</div>
    <div v-else>
      <!-- Budget control card -->
      <div class="card budget-card">
        <div class="card-header">
          <h3 class="card-title">{{ t('restocking.budgetCard.title') }}</h3>
        </div>
        <div class="budget-display">{{ currencySymbol }}{{ fmt(budget) }}</div>
        <input
          type="range"
          min="0"
          max="500000"
          step="5000"
          v-model.number="budget"
          class="budget-slider"
        />
        <p class="budget-hint">{{ t('restocking.budgetCard.hint') }}</p>
      </div>

      <!-- Summary stats -->
      <div class="stats-grid">
        <div class="stat-card info">
          <div class="stat-label">{{ t('restocking.summary.itemsRecommended') }}</div>
          <div class="stat-value">{{ recommendations.length }}</div>
        </div>
        <div class="stat-card success">
          <div class="stat-label">{{ t('restocking.summary.totalCost') }}</div>
          <div class="stat-value">{{ currencySymbol }}{{ fmt(totalCost) }}</div>
        </div>
        <div class="stat-card warning">
          <div class="stat-label">{{ t('restocking.summary.budgetRemaining') }}</div>
          <div class="stat-value">{{ currencySymbol }}{{ fmt(budgetRemaining) }}</div>
        </div>
      </div>

      <!-- Recommendation table -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">{{ t('restocking.table.title') }}</h3>
        </div>
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>{{ t('restocking.table.sku') }}</th>
                <th>{{ t('restocking.table.itemName') }}</th>
                <th>{{ t('restocking.table.forecastedDemand') }}</th>
                <th>{{ t('restocking.table.unitCost') }}</th>
                <th>{{ t('restocking.table.recommendedQty') }}</th>
                <th>{{ t('restocking.table.lineTotal') }}</th>
                <th>{{ t('restocking.table.leadTime') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="recommendations.length === 0" class="empty-row">
                <td colspan="7">{{ t('restocking.empty') }}</td>
              </tr>
              <tr v-for="item in recommendations" :key="item.item_sku">
                <td><strong>{{ item.item_sku }}</strong></td>
                <td>{{ item.item_name }}</td>
                <td>{{ item.forecasted_demand }}</td>
                <td>{{ currencySymbol }}{{ fmt(item.unit_cost) }}</td>
                <td>{{ item.quantity }}</td>
                <td>{{ currencySymbol }}{{ fmt(item.line_total) }}</td>
                <td>
                  <span class="badge info">
                    {{ getLeadTime(item) }} days
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Place order row -->
        <div class="place-order-row">
          <button
            class="place-order-btn"
            :disabled="recommendations.length === 0"
            @click="placeOrder"
          >
            {{ t('restocking.placeOrder') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, computed, onMounted } from 'vue'
import { api } from '../api'
import { useI18n } from '../composables/useI18n'
import { useRestocking } from '../composables/useRestocking'

export default {
  name: 'Restocking',
  setup() {
    const { t, currentCurrency } = useI18n()
    const { submitOrder, LEAD_TIME_DAYS, DEFAULT_LEAD_TIME } = useRestocking()

    const budget = ref(100000)
    const forecasts = ref([])
    const loading = ref(true)
    const error = ref(null)
    const toastMessage = ref('')

    const currencySymbol = computed(() => currentCurrency.value === 'JPY' ? '¥' : '$')

    const fmt = (n) => Math.round(n).toLocaleString()

    // Greedy budget-packing: forecasts are sorted by forecasted_demand DESC,
    // then each item is filled toward its full forecast quantity, stepping the
    // quantity down until the line fits in the remaining budget. Items that
    // can't fit even one unit are skipped (we don't stop early — a cheap item
    // later in the list might still fit after an expensive one was skipped).
    const recommendations = computed(() => {
      const sorted = [...forecasts.value].sort(
        (a, b) => b.forecasted_demand - a.forecasted_demand
      )
      let remaining = budget.value
      const picked = []
      for (const f of sorted) {
        if (f.unit_cost > remaining) continue
        let qty = f.forecasted_demand
        while (qty > 0 && qty * f.unit_cost > remaining) qty -= 1
        if (qty > 0) {
          picked.push({ ...f, quantity: qty, line_total: +(qty * f.unit_cost).toFixed(2) })
          remaining -= picked[picked.length - 1].line_total
        }
      }
      return picked
    })

    const totalCost = computed(() =>
      recommendations.value.reduce((s, r) => s + r.line_total, 0)
    )

    const budgetRemaining = computed(() => budget.value - totalCost.value)

    const getLeadTime = (item) => {
      return LEAD_TIME_DAYS[item.category] ?? DEFAULT_LEAD_TIME
    }

    const loadForecasts = async () => {
      try {
        loading.value = true
        forecasts.value = await api.getDemandForecasts()
      } catch (err) {
        error.value = 'Failed to load demand forecasts: ' + err.message
      } finally {
        loading.value = false
      }
    }

    const placeOrder = () => {
      if (recommendations.value.length === 0) return
      const order = submitOrder(recommendations.value, totalCost.value)
      if (order) {
        toastMessage.value = t('restocking.orderPlaced', {
          orderNumber: order.order_number,
          days: order.lead_time_days
        })
        setTimeout(() => { toastMessage.value = '' }, 3500)
      }
    }

    onMounted(loadForecasts)

    return {
      t,
      budget,
      loading,
      error,
      toastMessage,
      currencySymbol,
      fmt,
      recommendations,
      totalCost,
      budgetRemaining,
      getLeadTime,
      placeOrder
    }
  }
}
</script>

<style scoped>
.budget-card {
  margin-bottom: 1.5rem;
}

.budget-display {
  font-size: 2.25rem;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 1rem;
  line-height: 1;
}

.budget-slider {
  width: 100%;
  margin-bottom: 0.75rem;
  appearance: none;
  -webkit-appearance: none;
  height: 6px;
  border-radius: 3px;
  background: #e2e8f0;
  outline: none;
  cursor: pointer;
}

.budget-slider::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: 3px;
  background: #e2e8f0;
}

.budget-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #3b82f6;
  cursor: pointer;
  margin-top: -7px;
  box-shadow: 0 1px 4px rgba(59, 130, 246, 0.4);
  transition: background 0.15s;
}

.budget-slider::-webkit-slider-thumb:hover {
  background: #2563eb;
}

.budget-slider::-moz-range-thumb {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #3b82f6;
  cursor: pointer;
  border: none;
  box-shadow: 0 1px 4px rgba(59, 130, 246, 0.4);
  transition: background 0.15s;
}

.budget-slider::-moz-range-thumb:hover {
  background: #2563eb;
}

.budget-hint {
  color: #64748b;
  font-size: 0.875rem;
  margin: 0;
}

.place-order-row {
  display: flex;
  justify-content: flex-end;
  margin-top: 1.25rem;
}

.place-order-btn {
  background: #2563eb;
  color: white;
  border: none;
  padding: 0.75rem 1.75rem;
  border-radius: 8px;
  font-weight: 600;
  font-size: 0.9375rem;
  cursor: pointer;
  transition: background 0.15s;
}

.place-order-btn:hover:not(:disabled) {
  background: #1d4ed8;
}

.place-order-btn:disabled {
  background: #cbd5e1;
  color: #94a3b8;
  cursor: not-allowed;
}

.empty-row td {
  text-align: center;
  font-style: italic;
  color: #64748b;
  padding: 2rem;
}

.toast {
  position: fixed;
  top: 90px;
  right: 2rem;
  z-index: 200;
  background: #d1fae5;
  border: 1px solid #10b981;
  color: #065f46;
  padding: 0.875rem 1.25rem;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  font-weight: 500;
  font-size: 0.9375rem;
  max-width: 400px;
}
</style>
