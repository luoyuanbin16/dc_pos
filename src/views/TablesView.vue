<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '../components/Icon.vue'
import { db, tableOpenOrder, tableStatus } from '../store'
import { money, fmtTime } from '../lib/utils'

const router = useRouter()
const area = ref('all')

const areas = computed(() => db.areas.map((a) => a.name))

const cards = computed(() =>
  db.tables
    .filter((t) => area.value === 'all' || t.area === area.value)
    .map((table) => {
      const order = tableOpenOrder(table.id)
      return {
        table,
        status: tableStatus(table),
        reservation: table.reservation || null,
        amount: order ? order.total : 0,
        count: order ? order.items.reduce((sum, item) => sum + item.qty, 0) : 0,
        time: order ? order.createdAt : ''
      }
    })
)

const summary = computed(() => {
  const result = { total: db.tables.length, idle: 0, occupied: 0, reserved: 0 }
  db.tables.forEach((t) => {
    const status = tableStatus(t)
    if (status === 'idle') result.idle += 1
    else if (status === 'occupied') result.occupied += 1
    else result.reserved += 1
  })
  return result
})

function statusText(status) {
  if (status === 'occupied') return '就餐中'
  if (status === 'reserved') return '已预订'
  return '空闲'
}

function openTable(table) {
  router.push(`/order/${table.id}`)
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>餐桌点餐</h1>
        <p class="sub">选择桌台开始点单，实时查看桌台状态与消费金额</p>
      </div>
      <div class="head-actions">
        <router-link class="btn" to="/tables-manage">
          <Icon name="table" />
          管理餐桌
        </router-link>
        <button class="btn primary" type="button" @click="router.push('/checkout')">
          <Icon name="cash" />
          收银结账
        </button>
      </div>
    </div>

    <div class="stat-strip">
      <div class="stat-card">
        <span class="stat-label">桌台总数</span>
        <strong>{{ summary.total }}</strong>
      </div>
      <div class="stat-card accent-green">
        <span class="stat-label">空闲</span>
        <strong>{{ summary.idle }}</strong>
      </div>
      <div class="stat-card accent-orange">
        <span class="stat-label">就餐中</span>
        <strong>{{ summary.occupied }}</strong>
      </div>
      <div class="stat-card accent-blue">
        <span class="stat-label">已预订</span>
        <strong>{{ summary.reserved }}</strong>
      </div>
    </div>

    <div class="toolbar">
      <div class="chips">
        <button
          class="chip"
          type="button"
          :class="{ active: area === 'all' }"
          @click="area = 'all'"
        >
          全部区域
        </button>
        <button
          v-for="a in areas"
          :key="a"
          class="chip"
          type="button"
          :class="{ active: area === a }"
          @click="area = a"
        >
          {{ a }}
        </button>
      </div>
      <span class="muted">共 {{ cards.length }} 个桌台</span>
    </div>

    <div v-if="cards.length" class="table-grid">
      <button
        v-for="card in cards"
        :key="card.table.id"
        class="table-card"
        :class="`is-${card.status}`"
        type="button"
        @click="openTable(card.table)"
      >
        <div class="tc-top">
          <span class="tc-name">{{ card.table.name }}</span>
          <span class="badge" :class="`is-${card.status}`">{{ statusText(card.status) }}</span>
        </div>
        <div class="tc-area">{{ card.table.area }} · {{ card.table.seats }} 座</div>

        <div v-if="card.status === 'occupied'" class="tc-body">
          <div class="tc-amount">¥{{ money(card.amount) }}</div>
          <div class="tc-meta">{{ card.count }} 份菜品 · {{ fmtTime(card.time) }} 开台</div>
        </div>
        <div v-else class="tc-body is-empty">
          <template v-if="card.status === 'reserved' && card.reservation && card.reservation.guest">
            <span class="tc-reserve">预订人：{{ card.reservation.guest }}</span>
            <span v-if="card.reservation.note" class="tc-note">{{ card.reservation.note }}</span>
          </template>
          <span v-else class="tc-hint">
            {{ card.status === 'reserved' ? '桌台已预订，可开台点餐' : '点击开始点单' }}
          </span>
        </div>

        <div class="tc-foot">
          <span>{{ card.status === 'occupied' ? '继续点餐' : '开台点餐' }}</span>
          <Icon name="arrow-right" />
        </div>
      </button>
    </div>

    <div v-else class="empty-block">
      当前区域暂无桌台，请先前往
      <router-link class="text-link" to="/tables-manage">餐桌管理</router-link>
      添加
    </div>
  </div>
</template>
