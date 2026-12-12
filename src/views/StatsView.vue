<script setup>
import { computed, ref } from 'vue'
import Icon from '../components/Icon.vue'
import { db, paymentLabel } from '../store'
import {
  money,
  round2,
  addDays,
  pad2,
  dateKey,
  fmtDateTime,
  businessDateKey,
  normalizeCutoff
} from '../lib/utils'

function businessKey(value = new Date()) {
  return businessDateKey(value, db.settings.dayCutoff)
}

const cutoffText = computed(() => normalizeCutoff(db.settings.dayCutoff))

function rangePoint(date) {
  return `${date}T${cutoffText.value}`
}

const start = ref(rangePoint(businessKey()))
const end = ref(rangePoint(addDays(businessKey(), 1)))

const fromDate = computed(() => {
  const value = new Date(start.value)
  return Number.isNaN(value.getTime()) ? new Date(rangePoint(businessKey())) : value
})
const toDate = computed(() => {
  const value = new Date(end.value)
  return Number.isNaN(value.getTime())
    ? new Date(rangePoint(addDays(businessKey(), 1)))
    : value
})
const rangeStart = computed(() => (fromDate.value <= toDate.value ? fromDate.value : toDate.value))
const rangeEnd = computed(() => (fromDate.value <= toDate.value ? toDate.value : fromDate.value))
const isHourly = computed(() => {
  const hours = (rangeEnd.value - rangeStart.value) / 3600000
  return hours > 0 && hours <= 24
})

function pointText(value) {
  return `${dateKey(value)} ${pad2(value.getHours())}:${pad2(value.getMinutes())}`
}

const rangeText = computed(() => {
  const endShow = new Date(Math.max(rangeStart.value.getTime(), rangeEnd.value.getTime() - 60000))
  return `${pointText(rangeStart.value)} 至 ${pointText(endShow)}`
})

function setPreset(preset) {
  const today = businessKey()
  const tomorrow = addDays(today, 1)
  if (preset === 'today') {
    start.value = rangePoint(today)
    end.value = rangePoint(tomorrow)
  } else if (preset === 'yesterday') {
    start.value = rangePoint(addDays(today, -1))
    end.value = rangePoint(today)
  } else if (preset === '7d') {
    start.value = rangePoint(addDays(today, -6))
    end.value = rangePoint(tomorrow)
  } else if (preset === 'month') {
    start.value = rangePoint(`${today.slice(0, 7)}-01`)
    end.value = rangePoint(tomorrow)
  }
}

const activePreset = computed(() => {
  const today = businessKey()
  const tomorrow = addDays(today, 1)
  if (start.value === rangePoint(today) && end.value === rangePoint(tomorrow)) return 'today'
  if (start.value === rangePoint(addDays(today, -1)) && end.value === rangePoint(today)) {
    return 'yesterday'
  }
  if (start.value === rangePoint(addDays(today, -6)) && end.value === rangePoint(tomorrow)) {
    return '7d'
  }
  if (start.value === rangePoint(`${today.slice(0, 7)}-01`) && end.value === rangePoint(tomorrow)) {
    return 'month'
  }
  return 'custom'
})

const inRange = computed(() =>
  db.orders.filter((o) => {
    if (o.status !== 'settled') return false
    const time = new Date(o.settledAt)
    return time >= rangeStart.value && time < rangeEnd.value
  })
)

const revenue = computed(() => round2(inRange.value.reduce((sum, o) => sum + o.total, 0)))
const orderCount = computed(() => inRange.value.length)
const avgOrder = computed(() => (orderCount.value ? revenue.value / orderCount.value : 0))
const itemQty = computed(() =>
  inRange.value.reduce((sum, o) => sum + o.items.reduce((acc, it) => acc + it.qty, 0), 0)
)
const discountTotal = computed(() =>
  round2(inRange.value.reduce((sum, o) => sum + (o.discountAmount || 0), 0))
)

const series = computed(() => {
  if (!inRange.value.length) return []
  if (isHourly.value) {
    const values = new Map()
    inRange.value.forEach((o) => {
      const d = new Date(o.settledAt)
      const slot = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()).getTime()
      values.set(slot, (values.get(slot) || 0) + o.total)
    })
    const result = []
    const cursor = new Date(rangeStart.value)
    cursor.setMinutes(0, 0, 0)
    while (cursor.getTime() < rangeEnd.value.getTime() && result.length < 72) {
      const slot = cursor.getTime()
      result.push({
        label: `${pad2(cursor.getHours())}:00`,
        value: round2(values.get(slot) || 0)
      })
      cursor.setHours(cursor.getHours() + 1)
    }
    return result
  }
  const fromKey = businessDateKey(rangeStart.value, db.settings.dayCutoff)
  const toKey = businessDateKey(new Date(rangeEnd.value.getTime() - 1), db.settings.dayCutoff)
  const days = []
  let cursor = fromKey
  while (cursor <= toKey && days.length < 180) {
    days.push(cursor)
    cursor = addDays(cursor, 1)
  }
  const values = new Map(days.map((d) => [d, 0]))
  inRange.value.forEach((o) => {
    const key = businessDateKey(o.settledAt, db.settings.dayCutoff)
    if (values.has(key)) values.set(key, values.get(key) + o.total)
  })
  return days.map((d) => ({ label: d.slice(5), value: round2(values.get(d) || 0) }))
})

const maxBar = computed(() => Math.max(...series.value.map((p) => p.value), 1))
const labelStep = computed(() => Math.ceil(series.value.length / 12) || 1)

function barHeight(value) {
  if (value <= 0) return 0
  return Math.max(3, Math.round((value / maxBar.value) * 100))
}

const payStats = computed(() => {
  const map = new Map()
  inRange.value.forEach((o) => {
    const key = o.paymentMethod || 'other'
    map.set(key, (map.get(key) || 0) + o.total)
  })
  const total = revenue.value || 1
  return [...map.entries()]
    .map(([key, amount]) => ({
      key,
      label: paymentLabel(key),
      amount: round2(amount),
      percent: (amount / total) * 100
    }))
    .sort((a, b) => b.amount - a.amount)
})

const dishStats = computed(() => {
  const map = new Map()
  inRange.value.forEach((o) => {
    o.items.forEach((it) => {
      const cur = map.get(it.name) || { name: it.name, qty: 0, amount: 0 }
      cur.qty += it.qty
      cur.amount += it.price * it.qty
      map.set(it.name, cur)
    })
  })
  return [...map.values()].sort((a, b) => b.amount - a.amount)
})

const topDishes = computed(() => dishStats.value.slice(0, 8))
const maxDishAmount = computed(() => topDishes.value[0]?.amount || 1)

const catStats = computed(() => {
  const catNames = new Map(db.categories.map((c) => [c.id, c.name]))
  const dishCats = new Map(db.dishes.map((d) => [d.id, d.categoryId]))
  const map = new Map()
  inRange.value.forEach((o) => {
    o.items.forEach((it) => {
      const name = catNames.get(dishCats.get(it.dishId)) || '其他'
      map.set(name, (map.get(name) || 0) + it.price * it.qty)
    })
  })
  const total = [...map.values()].reduce((sum, v) => sum + v, 0) || 1
  return [...map.entries()]
    .map(([name, amount]) => ({ name, amount, percent: (amount / total) * 100 }))
    .sort((a, b) => b.amount - a.amount)
})

function exportCsv() {
  if (!inRange.value.length) return
  const rows = [['单号', '桌台', '结账时间', '支付方式', '菜品份数', '小计', '优惠', '实收']]
  inRange.value
    .slice()
    .sort((a, b) => String(a.settledAt).localeCompare(String(b.settledAt)))
    .forEach((o) => {
      rows.push([
        o.no,
        o.tableName,
        fmtDateTime(o.settledAt),
        paymentLabel(o.paymentMethod),
        o.items.reduce((sum, it) => sum + it.qty, 0),
        Number(o.subtotal).toFixed(2),
        Number(o.discountAmount).toFixed(2),
        Number(o.total).toFixed(2)
      ])
    })
  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\r\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  const fileNameStart = businessDateKey(rangeStart.value, db.settings.dayCutoff)
  const fileNameEnd = businessDateKey(new Date(rangeEnd.value.getTime() - 1), db.settings.dayCutoff)
  link.download = `营业报表_${fileNameStart}_${fileNameEnd}.csv`
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>营业统计</h1>
        <p class="sub">
          统计已结账订单的经营数据，退单与取消订单不计入
          <template v-if="cutoffText !== '00:00'">· 营业日以 {{ cutoffText }} 为界</template>
        </p>
      </div>
      <div class="head-actions">
        <button class="btn" type="button" :disabled="!inRange.length" @click="exportCsv">
          <Icon name="download" />
          导出报表
        </button>
      </div>
    </div>

    <div class="toolbar range-toolbar">
      <div class="chips">
        <button
          class="chip"
          type="button"
          :class="{ active: activePreset === 'today' }"
          @click="setPreset('today')"
        >
          今天
        </button>
        <button
          class="chip"
          type="button"
          :class="{ active: activePreset === 'yesterday' }"
          @click="setPreset('yesterday')"
        >
          昨天
        </button>
        <button
          class="chip"
          type="button"
          :class="{ active: activePreset === '7d' }"
          @click="setPreset('7d')"
        >
          近7天
        </button>
        <button
          class="chip"
          type="button"
          :class="{ active: activePreset === 'month' }"
          @click="setPreset('month')"
        >
          本月
        </button>
      </div>
      <div class="date-range stats-range">
        <input v-model="start" class="input" type="datetime-local" step="60" />
        <span class="muted">至</span>
        <input v-model="end" class="input" type="datetime-local" step="60" />
      </div>
    </div>
    <p class="range-hint stats-range-hint">
      按结账时间筛选，结束时间不计入；时间默认取营业日结算时间 {{ cutoffText }}
    </p>

    <div class="kpi-grid">
      <div class="kpi">
        <span class="kpi-label">营业额</span>
        <div class="kpi-value">¥{{ money(revenue) }}</div>
        <span class="kpi-sub">优惠合计 ¥{{ money(discountTotal) }}</span>
      </div>
      <div class="kpi">
        <span class="kpi-label">订单数</span>
        <div class="kpi-value">{{ orderCount }}<em>单</em></div>
        <span class="kpi-sub">售出菜品 {{ itemQty }} 份</span>
      </div>
      <div class="kpi">
        <span class="kpi-label">客单价</span>
        <div class="kpi-value">¥{{ money(avgOrder) }}</div>
        <span class="kpi-sub">按已结账单计算</span>
      </div>
      <div class="kpi">
        <span class="kpi-label">统计区间</span>
        <div class="kpi-value kpi-range">{{ rangeText }}</div>
        <span class="kpi-sub">{{ isHourly ? '按小时统计' : '按天统计' }}</span>
      </div>
    </div>

    <section class="panel chart-panel">
      <div class="panel-head">
        <div class="panel-title">营业额趋势</div>
        <span class="muted">{{ isHourly ? '按小时' : '按天' }}</span>
      </div>
      <div v-if="series.length" class="bar-chart">
        <div v-for="(point, index) in series" :key="point.label" class="bar-col">
          <div class="bar-value">
            {{ point.value > 0 && series.length <= 14 ? money(point.value) : '' }}
          </div>
          <div class="bar-track">
            <div
              class="bar-fill"
              :style="{ height: `${barHeight(point.value)}%` }"
              :title="`${point.label} ¥${money(point.value)}`"
            ></div>
          </div>
          <div class="bar-label">{{ index % labelStep === 0 ? point.label : '' }}</div>
        </div>
      </div>
      <div v-else class="empty-inline">该区间暂无已结账订单</div>
    </section>

    <div class="stats-columns">
      <section class="panel">
        <div class="panel-head">
          <div class="panel-title">支付方式</div>
        </div>
        <div v-if="payStats.length" class="progress-list">
          <div v-for="p in payStats" :key="p.key" class="progress-row">
            <div class="pr-top">
              <span>{{ p.label }}</span>
              <span>¥{{ money(p.amount) }}</span>
            </div>
            <div class="pr-bar">
              <div class="pr-fill" :style="{ width: `${p.percent}%` }"></div>
            </div>
          </div>
        </div>
        <div v-else class="empty-inline">暂无支付数据</div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div class="panel-title">分类销售</div>
        </div>
        <div v-if="catStats.length" class="progress-list">
          <div v-for="c in catStats" :key="c.name" class="progress-row">
            <div class="pr-top">
              <span>{{ c.name }}</span>
              <span>¥{{ money(c.amount) }}</span>
            </div>
            <div class="pr-bar">
              <div class="pr-fill alt" :style="{ width: `${c.percent}%` }"></div>
            </div>
          </div>
        </div>
        <div v-else class="empty-inline">暂无分类数据</div>
      </section>
    </div>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">热销菜品 TOP</div>
        <span class="muted">按销售额排序</span>
      </div>
      <div v-if="topDishes.length" class="rank-table">
        <div class="rank-head">
          <span>排名</span>
          <span>菜品</span>
          <span class="ta-r">销量</span>
          <span class="ta-r">销售额</span>
          <span>占比</span>
        </div>
        <div v-for="(dish, index) in topDishes" :key="dish.name" class="rank-row">
          <span class="rank-no" :class="{ top: index < 3 }">{{ index + 1 }}</span>
          <span class="rank-name">{{ dish.name }}</span>
          <span class="ta-r">{{ dish.qty }} 份</span>
          <span class="ta-r">¥{{ money(dish.amount) }}</span>
          <span class="rank-bar">
            <span class="rank-fill" :style="{ width: `${(dish.amount / maxDishAmount) * 100}%` }"></span>
          </span>
        </div>
      </div>
      <div v-else class="empty-inline">暂无销售数据</div>
    </section>
  </div>
</template>
