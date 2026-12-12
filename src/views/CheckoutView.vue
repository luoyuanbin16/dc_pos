<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Icon from '../components/Icon.vue'
import ReceiptModal from '../components/ReceiptModal.vue'
import ReduceModal from '../components/ReduceModal.vue'
import {
  db,
  PAYMENT_METHODS,
  paymentLabel,
  settleOrder,
  cancelOrder,
  refundOrder,
  setOrderDiscount,
  compOrderItem,
  reduceOrderItem
} from '../store'
import {
  money,
  fmtDateTime,
  fmtTime,
  formatRate,
  addDays,
  businessDateKey,
  normalizeCutoff
} from '../lib/utils'

const route = useRoute()

const tab = ref('open')
const selectedId = ref('')
const payMethod = ref('cash')
const received = ref('')
const settleError = ref('')
const showReceipt = ref(false)
const reduceTarget = ref(null)
const receiptOrder = ref(null)

const openOrders = computed(() =>
  db.orders
    .filter((o) => o.status === 'open')
    .slice()
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
)

const cutoffText = computed(() => normalizeCutoff(db.settings.dayCutoff))

const todayStats = computed(() => {
  const key = businessDateKey(new Date(), db.settings.dayCutoff)
  const list = db.orders.filter(
    (o) => o.status === 'settled' && businessDateKey(o.settledAt, db.settings.dayCutoff) === key
  )
  return { count: list.length, amount: list.reduce((sum, o) => sum + o.total, 0) }
})

const hStart = ref(
  `${addDays(businessDateKey(new Date(), db.settings.dayCutoff), -6)}T${cutoffText.value}`
)
const hEnd = ref(
  `${addDays(businessDateKey(new Date(), db.settings.dayCutoff), 1)}T${cutoffText.value}`
)
const hKeyword = ref('')

function rangePoint(date) {
  return `${date}T${cutoffText.value}`
}

function setPreset(preset) {
  const today = businessDateKey(new Date(), db.settings.dayCutoff)
  if (preset === 'today') {
    hStart.value = rangePoint(today)
    hEnd.value = rangePoint(addDays(today, 1))
  } else if (preset === '7d') {
    hStart.value = rangePoint(addDays(today, -6))
    hEnd.value = rangePoint(addDays(today, 1))
  } else if (preset === 'month') {
    hStart.value = rangePoint(`${today.slice(0, 7)}-01`)
    hEnd.value = rangePoint(addDays(today, 1))
  } else {
    hStart.value = ''
    hEnd.value = ''
  }
}

function isPreset(preset) {
  const today = businessDateKey(new Date(), db.settings.dayCutoff)
  const tomorrow = rangePoint(addDays(today, 1))
  if (preset === 'today') return hStart.value === rangePoint(today) && hEnd.value === tomorrow
  if (preset === '7d') {
    return hStart.value === rangePoint(addDays(today, -6)) && hEnd.value === tomorrow
  }
  if (preset === 'month') {
    return hStart.value === rangePoint(`${today.slice(0, 7)}-01`) && hEnd.value === tomorrow
  }
  return !hStart.value && !hEnd.value
}

const historyOrders = computed(() => {
  const kw = hKeyword.value.trim()
  return db.orders
    .filter((o) => o.status === 'settled' || o.status === 'refunded')
    .filter((o) => !hStart.value || new Date(o.settledAt) >= new Date(hStart.value))
    .filter((o) => !hEnd.value || new Date(o.settledAt) < new Date(hEnd.value))
    .filter((o) => !kw || String(o.no).includes(kw) || String(o.tableName).includes(kw))
    .slice()
    .sort((a, b) => String(b.settledAt).localeCompare(String(a.settledAt)))
})

const list = computed(() => (tab.value === 'open' ? openOrders.value : historyOrders.value))
const selected = computed(() => db.orders.find((o) => o.id === selectedId.value) || null)

watch(
  list,
  (items) => {
    if (!items.some((o) => o.id === selectedId.value)) {
      selectedId.value = items[0]?.id || ''
    }
  },
  { immediate: true }
)

watch(tab, () => {
  selectedId.value = list.value[0]?.id || ''
})

watch(
  selectedId,
  (id) => {
    const order = db.orders.find((o) => o.id === id)
    settleError.value = ''
    if (order && order.status === 'open') {
      payMethod.value = 'cash'
      received.value = order.total.toFixed(2)
    }
  },
  { immediate: true }
)

watch(payMethod, (method) => {
  if (method === 'cash' && selected.value && selected.value.status === 'open') {
    received.value = selected.value.total.toFixed(2)
  }
})

onMounted(() => {
  const id = route.query.order
  if (typeof id === 'string' && db.orders.some((o) => o.id === id && o.status === 'open')) {
    tab.value = 'open'
    selectedId.value = id
  }
})

function itemQty(order) {
  return order.items.reduce((sum, item) => sum + item.qty, 0)
}

function statusText(order) {
  if (order.status === 'open') return '待结账'
  if (order.status === 'refunded') return '已退单'
  return '已结账'
}

const cashChange = computed(() => {
  if (!selected.value) return 0
  return Number(received.value || 0) - selected.value.total
})

function applyRate(rate) {
  const order = selected.value
  if (!order || order.status !== 'open') return
  setOrderDiscount(order.id, rate)
  if (payMethod.value === 'cash') received.value = order.total.toFixed(2)
  settleError.value = ''
}

function compDish(item) {
  const order = selected.value
  if (!order) return
  compOrderItem(order.id, item.dishId)
  if (payMethod.value === 'cash' && selected.value) received.value = selected.value.total.toFixed(2)
}

function openReduce(item) {
  reduceTarget.value = item
}

function confirmReduce(qty) {
  const order = selected.value
  if (order && reduceTarget.value) {
    reduceOrderItem(order.id, reduceTarget.value.dishId, qty)
    if (payMethod.value === 'cash' && selected.value) {
      received.value = selected.value.total.toFixed(2)
    }
  }
  reduceTarget.value = null
}

function onRateInput(event) {
  const raw = event.target.value
  const value = raw === '' ? 100 : Number(raw)
  applyRate(Number.isFinite(value) ? value : 100)
  event.target.value = selected.value ? selected.value.discountRate : 100
}

function confirmSettle() {
  const order = selected.value
  if (!order || order.status !== 'open') return
  let actual = order.total
  if (payMethod.value === 'cash') {
    const value = Number(received.value)
    if (!Number.isFinite(value) || value + 0.001 < order.total) {
      settleError.value = '实收金额不能少于应收金额'
      return
    }
    actual = value
  }
  const done = settleOrder(order.id, payMethod.value, actual)
  if (!done) return
  settleError.value = ''
  openReceipt(done)
}

function openReceipt(order) {
  receiptOrder.value = JSON.parse(JSON.stringify(order))
  showReceipt.value = true
}

function cancelSelected() {
  const order = selected.value
  if (!order || order.status !== 'open') return
  if (confirm(`确定取消 ${order.tableName} 的订单 ${order.no} 吗？取消后桌台恢复空闲。`)) {
    cancelOrder(order.id)
    settleError.value = ''
  }
}

function refundSelected() {
  const order = selected.value
  if (!order || order.status !== 'settled') return
  if (confirm(`确定为订单 ${order.no} 整单退单吗？退单后不计入营业统计。`)) {
    refundOrder(order.id)
  }
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>收银结账</h1>
        <p class="sub">
          今日已结 {{ todayStats.count }} 单 · 营业额 ¥{{ money(todayStats.amount) }}
          <template v-if="cutoffText !== '00:00'">· 营业日以 {{ cutoffText }} 为界</template>
        </p>
      </div>
      <div class="head-actions">
        <span class="badge is-occupied">待结账 {{ openOrders.length }}</span>
      </div>
    </div>

    <div class="checkout-layout">
      <aside class="panel bill-column">
        <div class="tabs">
          <button type="button" :class="{ active: tab === 'open' }" @click="tab = 'open'">
            待结账
            <span class="tab-count">{{ openOrders.length }}</span>
          </button>
          <button type="button" :class="{ active: tab === 'history' }" @click="tab = 'history'">
            历史账单
          </button>
        </div>

        <div v-if="tab === 'history'" class="history-filter">
          <div class="chips">
            <button
              class="chip"
              type="button"
              :class="{ active: isPreset('today') }"
              @click="setPreset('today')"
            >
              今天
            </button>
            <button
              class="chip"
              type="button"
              :class="{ active: isPreset('7d') }"
              @click="setPreset('7d')"
            >
              近7天
            </button>
            <button
              class="chip"
              type="button"
              :class="{ active: isPreset('month') }"
              @click="setPreset('month')"
            >
              本月
            </button>
            <button
              class="chip"
              type="button"
              :class="{ active: isPreset('all') }"
              @click="setPreset('all')"
            >
              全部
            </button>
          </div>
          <div class="date-range">
            <input v-model="hStart" class="input" type="datetime-local" step="60" />
            <span class="muted">至</span>
            <input v-model="hEnd" class="input" type="datetime-local" step="60" />
          </div>
          <p class="range-hint muted">
            按时间区间筛选，时间默认取营业日结算时间 {{ cutoffText }}
          </p>
          <div class="search-box">
            <Icon name="search" />
            <input v-model="hKeyword" placeholder="搜索单号或桌台" />
          </div>
        </div>

        <div class="bill-list">
          <button
            v-for="o in list"
            :key="o.id"
            class="bill-row"
            :class="{ active: selectedId === o.id }"
            type="button"
            @click="selectedId = o.id"
          >
            <div class="br-top">
              <span class="br-table">{{ o.tableName }}</span>
              <span class="br-amount">¥{{ money(o.total) }}</span>
            </div>
            <div class="br-meta">
              <span>{{ o.no }}</span>
              <span>
                {{ o.status === 'open' ? `${fmtTime(o.createdAt)} 开台` : `${fmtTime(o.settledAt)} 结账` }}
              </span>
            </div>
            <div class="br-tags">
              <span class="tag">{{ itemQty(o) }} 份</span>
              <span class="tag">
                {{ o.status === 'open' ? '待结账' : paymentLabel(o.paymentMethod) }}
              </span>
              <span v-if="o.status === 'refunded'" class="tag danger">已退单</span>
            </div>
          </button>
          <div v-if="!list.length" class="empty-inline">
            {{ tab === 'open' ? '暂无待结账订单' : '该条件下没有账单' }}
          </div>
        </div>
      </aside>

      <section v-if="selected" class="panel detail">
        <div class="ticket-head">
          <div>
            <div class="ticket-title">
              {{ selected.tableName }}
              <span class="muted">{{ selected.no }}</span>
            </div>
            <div class="muted">
              {{
                selected.status === 'open'
                  ? `开台 ${fmtTime(selected.createdAt)}`
                  : `${fmtDateTime(selected.settledAt)} 结账`
              }}
            </div>
          </div>
          <span
            class="badge"
            :class="
              selected.status === 'open'
                ? 'is-occupied'
                : selected.status === 'refunded'
                  ? 'is-refunded'
                  : 'is-settled'
            "
          >
            {{ statusText(selected) }}
          </span>
        </div>

        <div class="detail-items">
          <div
            v-for="it in selected.items"
            :key="it.dishId"
            class="d-item"
            :class="{ 'has-actions': selected.status === 'open' }"
          >
            <span class="di-name">
              <span class="di-text">
                {{ it.name }}
                <em v-if="it.note">（{{ it.note }}）</em>
              </span>
              <em v-if="it.compQty" class="comp-tag">免单</em>
            </span>
            <span class="di-qty">×{{ it.qty }}</span>
            <span class="di-price">
              ¥{{ money(it.price * (it.qty - (it.compQty || 0))) }}
            </span>
            <span v-if="selected.status === 'open'" class="di-actions">
              <button
                class="mini-btn"
                type="button"
                :disabled="!it.submittedQty || (it.compQty || 0) >= it.submittedQty"
                @click="compDish(it)"
              >
                免单
              </button>
              <button
                class="mini-btn"
                type="button"
                :disabled="!it.submittedQty"
                @click="openReduce(it)"
              >
                减量
              </button>
            </span>
          </div>
          <div v-if="!selected.items.length" class="empty-inline">订单暂无菜品</div>
        </div>

        <div class="detail-sums">
          <div class="sum-row">
            <span>小计</span>
            <span>¥{{ money(selected.subtotal) }}</span>
          </div>
          <div v-if="selected.compAmount > 0" class="sum-row">
            <span>免单</span>
            <span class="text-danger">-¥{{ money(selected.compAmount) }}</span>
          </div>
          <div v-if="selected.discountAmount > 0" class="sum-row">
            <span>优惠（{{ formatRate(selected.discountRate) }}）</span>
            <span class="text-danger">-¥{{ money(selected.discountAmount) }}</span>
          </div>
          <div class="sum-row total">
            <span>应收</span>
            <strong>¥{{ money(selected.total) }}</strong>
          </div>
        </div>

        <template v-if="selected.status === 'open'">
          <div class="pay-block">
            <div class="block-title">整单折扣</div>
            <div class="chips">
              <button
                v-for="r in [100, 95, 90, 85, 80]"
                :key="r"
                class="chip"
                type="button"
                :class="{ active: selected.discountRate === r }"
                @click="applyRate(r)"
              >
                {{ formatRate(r) }}
              </button>
              <input
                class="input rate-input"
                type="number"
                min="0"
                max="100"
                step="1"
                :value="selected.discountRate"
                @change="onRateInput"
              />
              <span class="muted">%</span>
            </div>
          </div>

          <div class="pay-block">
            <div class="block-title">支付方式</div>
            <div class="pay-methods">
              <button
                v-for="m in PAYMENT_METHODS"
                :key="m.key"
                class="pay-btn"
                type="button"
                :class="{ active: payMethod === m.key }"
                @click="payMethod = m.key"
              >
                {{ m.label }}
              </button>
            </div>
          </div>

          <div v-if="payMethod === 'cash'" class="pay-block">
            <div class="block-title">实收现金</div>
            <div class="cash-row">
              <input v-model="received" class="input" type="number" min="0" step="0.01" />
              <button class="btn sm" type="button" @click="received = selected.total.toFixed(2)">
                等于应收
              </button>
            </div>
            <div class="change-row" :class="{ neg: cashChange < 0 }">
              应找零
              <strong>¥{{ money(Math.max(cashChange, 0)) }}</strong>
            </div>
          </div>

          <p v-if="settleError" class="form-error">{{ settleError }}</p>

          <div class="detail-actions">
            <button class="btn danger-ghost" type="button" @click="cancelSelected">
              取消订单
            </button>
            <button class="btn primary" type="button" @click="confirmSettle">
              确认收款 ¥{{ money(selected.total) }}
            </button>
          </div>
        </template>

        <template v-else>
          <div class="pay-block">
            <div class="sum-row">
              <span>支付方式</span>
              <span>{{ paymentLabel(selected.paymentMethod) }}</span>
            </div>
            <div class="sum-row">
              <span>实收金额</span>
              <span>¥{{ money(selected.received) }}</span>
            </div>
            <div v-if="selected.change > 0" class="sum-row">
              <span>找零</span>
              <span>¥{{ money(selected.change) }}</span>
            </div>
          </div>
          <div class="detail-actions">
            <button class="btn" type="button" @click="openReceipt(selected)">
              <Icon name="print" />
              打印小票
            </button>
            <button
              v-if="selected.status === 'settled'"
              class="btn danger-ghost"
              type="button"
              @click="refundSelected"
            >
              整单退单
            </button>
          </div>
        </template>
      </section>

      <section v-else class="panel detail empty-detail">
        <div class="te-icon"><Icon name="cash" /></div>
        <p>{{ tab === 'open' ? '暂无待结账订单' : '请选择一笔账单查看详情' }}</p>
        <span class="muted">在左侧列表中选择订单</span>
      </section>
    </div>

    <ReduceModal
      v-if="reduceTarget"
      :item="reduceTarget"
      @close="reduceTarget = null"
      @confirm="confirmReduce"
    />

    <ReceiptModal
      v-if="showReceipt && receiptOrder"
      :order="receiptOrder"
      @close="showReceipt = false"
    />
  </div>
</template>
