<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Icon from '../components/Icon.vue'
import AppModal from '../components/AppModal.vue'
import TicketModal from '../components/TicketModal.vue'
import ReduceModal from '../components/ReduceModal.vue'
import {
  db,
  can,
  tableOpenOrder,
  tableStatus,
  ensureOrder,
  addItemToOrder,
  changeItemQty,
  setItemNote,
  cancelOrder,
  pendingQty,
  submitOrder,
  moveTable,
  mergeTableOrder,
  compOrderItem,
  reduceOrderItem
} from '../store'
import { money, fmtTime, fmtDateTime, avatarColor, dishImageSrc } from '../lib/utils'
import { buildTicketHtml, printTicketHtml, receiptPrintOptions } from '../lib/receipt'

const route = useRoute()
const router = useRouter()

const category = ref('all')
const keyword = ref('')
const noteItem = ref(null)
const noteText = ref('')
const ticket = ref(null)
const historyOpen = ref(false)
const actionMode = ref('')
const actionTargetId = ref('')
const actionMessage = ref('')
const reduceTarget = ref(null)

const table = computed(() => db.tables.find((t) => t.id === route.params.tableId))
const order = computed(() => (table.value ? tableOpenOrder(table.value.id) : null))
const itemCount = computed(() =>
  order.value ? order.value.items.reduce((sum, item) => sum + item.qty, 0) : 0
)
const pendingCount = computed(() => pendingQty(order.value))
const submittedCount = computed(() => itemCount.value - pendingCount.value)
const pendingList = computed(() =>
  (order.value?.items || [])
    .filter((it) => it.qty > (Number(it.submittedQty) || 0))
    .map((it) => ({
      ...it,
      pendingQty: it.qty - (Number(it.submittedQty) || 0)
    }))
)
const pendingTotal = computed(() =>
  pendingList.value.reduce((sum, it) => sum + (Number(it.price) || 0) * it.pendingQty, 0)
)
const billItems = computed(() =>
  (order.value?.items || [])
    .filter((it) => (Number(it.submittedQty) || 0) > 0)
    .map((it) => ({ ...it, qty: Number(it.submittedQty) }))
)
const billQty = computed(() => billItems.value.reduce((sum, it) => sum + it.qty, 0))
const billTotal = computed(() =>
  billItems.value.reduce(
    (sum, it) => sum + (Number(it.price) || 0) * (it.qty - (Number(it.compQty) || 0)),
    0
  )
)
const submitLabel = computed(() => {
  const base = order.value && order.value.submittedAt ? '加菜下单' : '下单'
  return pendingCount.value ? `${base}（${pendingCount.value} 份）` : base
})

const history = computed(() => {
  let round = 0
  const list = (order.value?.submissions || []).map((s) => {
    const kind = s.kind || 'order'
    if (kind === 'comp') return { ...s, title: '免单' }
    if (kind === 'reduce') return { ...s, title: '退菜减量' }
    round += 1
    return { ...s, title: round === 1 ? '首次下单' : `加菜（第 ${round - 1} 次）` }
  })
  return list.reverse()
})

function compDish(item) {
  if (order.value) compOrderItem(order.value.id, item.dishId)
}

function openReduce(item) {
  reduceTarget.value = item
}

function confirmReduce(qty) {
  if (order.value && reduceTarget.value) {
    reduceOrderItem(order.value.id, reduceTarget.value.dishId, qty)
  }
  reduceTarget.value = null
}

const actionTargets = computed(() => {
  if (!actionMode.value || !table.value) return []
  return db.tables
    .filter((t) => t.id !== table.value.id)
    .map((t) => ({ ...t, occupied: Boolean(tableOpenOrder(t.id)) }))
    .filter((t) => (actionMode.value === 'move' ? !t.occupied : t.occupied))
})

function openAction(mode) {
  actionMode.value = mode
  actionTargetId.value = ''
  actionMessage.value = ''
}

function applyTableAction() {
  if (!order.value || !actionTargetId.value) return
  const result =
    actionMode.value === 'move'
      ? moveTable(order.value.id, actionTargetId.value)
      : mergeTableOrder(order.value.id, actionTargetId.value)
  if (!result?.ok) {
    actionMessage.value = result?.message || '操作失败'
    return
  }
  const targetId = actionTargetId.value
  actionMode.value = ''
  router.replace(`/order/${targetId}`)
}

function roundQty(submission) {
  return (submission.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0)
}

function roundTotal(submission) {
  return (submission.items || []).reduce(
    (sum, it) => sum + (Number(it.price) || 0) * (Number(it.qty) || 0),
    0
  )
}

const status = computed(() => {
  if (order.value) return 'occupied'
  return table.value ? tableStatus(table.value) : 'idle'
})

const statusText = computed(() => {
  if (order.value) return order.value.submittedAt ? '已下单' : '点餐中'
  if (status.value === 'reserved') return '已预订'
  return '空闲'
})

const dishes = computed(() => {
  const kw = keyword.value.trim()
  return db.dishes.filter((d) => {
    if (category.value !== 'all' && d.categoryId !== category.value) return false
    if (!kw) return true
    return d.name.includes(kw) || (d.desc || '').includes(kw)
  })
})

function add(dish) {
  if (!dish.available || !table.value) return
  const current = ensureOrder(table.value)
  addItemToOrder(current.id, dish)
}

function increase(item) {
  if (order.value) changeItemQty(order.value.id, item.dishId, 1)
}

function decrease(item) {
  if (order.value) changeItemQty(order.value.id, item.dishId, -1)
}

function openNote(item) {
  noteItem.value = item
  noteText.value = item.note || ''
}

function saveNote() {
  if (order.value && noteItem.value) {
    setItemNote(order.value.id, noteItem.value.dishId, noteText.value)
  }
  noteItem.value = null
}

function clearOrder() {
  if (!order.value) return
  if (confirm(`确定清空 ${table.value.name} 的当前订单吗？清空后桌台将恢复空闲。`)) {
    cancelOrder(order.value.id)
  }
}

function doSubmit() {
  if (!order.value || !pendingCount.value) return
  const result = submitOrder(order.value.id)
  if (!result) return
  ticket.value = {
    order: JSON.parse(JSON.stringify(result.order)),
    items: JSON.parse(JSON.stringify(result.items)),
    kind: result.first ? 'order' : 'add'
  }
  if (db.settings.autoPrint === '1') {
    const snapshot = ticket.value
    const html = buildTicketHtml({
      settings: db.settings,
      order: snapshot.order,
      items: snapshot.items,
      kind: snapshot.kind
    })
    printTicketHtml(html, receiptPrintOptions(db.settings)).catch(() => {})
  }
}

function printSubmitted() {
  if (!order.value) return
  const items = order.value.items
    .filter((it) => (Number(it.submittedQty) || 0) > 0)
    .map((it) => ({ ...it, qty: Number(it.submittedQty) }))
  if (!items.length) return
  ticket.value = {
    order: JSON.parse(JSON.stringify(order.value)),
    items,
    kind: 'order'
  }
}

function goCheckout() {
  if (!order.value || !order.value.items.length) return
  router.push({ path: '/checkout', query: { order: order.value.id } })
}
</script>

<template>
  <div v-if="table" class="page">
    <div class="page-head order-head">
      <div class="oh-title">
        <button class="icon-btn back-btn" type="button" @click="router.push('/tables')">
          <Icon name="back" />
        </button>
        <div>
          <h1>
            {{ table.name }}
            <span class="badge" :class="`is-${status}`">{{ statusText }}</span>
          </h1>
          <p class="sub">
            {{ table.area }} · {{ table.seats }} 座 ·
            {{ order ? `开台时间 ${fmtTime(order.createdAt)}` : '尚未开台，添加菜品自动开台' }}
            <template v-if="order && order.submittedAt">
              · 下单时间 {{ fmtTime(order.submittedAt) }}
            </template>
          </p>
        </div>
      </div>
      <div class="head-actions">
        <button v-if="order" class="btn" type="button" @click="openAction('move')">
          <Icon name="swap" />
          换桌
        </button>
        <button v-if="order" class="btn" type="button" @click="openAction('merge')">
          <Icon name="merge" />
          合并桌
        </button>
        <button v-if="order" class="btn ghost" type="button" @click="clearOrder">
          <Icon name="trash" />
          清空订单
        </button>
        <button v-if="submittedCount" class="btn" type="button" @click="printSubmitted">
          <Icon name="print" />
          打印小票
        </button>
        <button
          class="btn primary"
          type="button"
          :disabled="!order || !pendingCount"
          @click="doSubmit"
        >
          {{ submitLabel }}
        </button>
        <button
          v-if="can('checkout')"
          class="btn"
          type="button"
          :disabled="!order || !order.items.length"
          @click="goCheckout"
        >
          去结账 ¥{{ money(order ? order.total : 0) }}
        </button>
      </div>
    </div>

    <div class="order-layout">
      <section class="panel dish-picker">
        <div class="picker-top">
          <div class="search-box">
            <Icon name="search" />
            <input v-model="keyword" placeholder="搜索菜品" />
          </div>
          <div class="chips">
            <button
              class="chip"
              type="button"
              :class="{ active: category === 'all' }"
              @click="category = 'all'"
            >
              全部
            </button>
            <button
              v-for="c in db.categories"
              :key="c.id"
              class="chip"
              type="button"
              :class="{ active: category === c.id }"
              @click="category = c.id"
            >
              {{ c.name }}
            </button>
          </div>
        </div>

        <div v-if="dishes.length" class="dish-grid">
          <button
            v-for="d in dishes"
            :key="d.id"
            class="dish-card"
            :class="{ disabled: !d.available }"
            type="button"
            :disabled="!d.available"
            @click="add(d)"
          >
            <div class="dish-avatar" :style="{ background: avatarColor(d.name) }">
              <span class="avatar-fallback">{{ d.name.slice(0, 1) }}</span>
              <img
                v-if="d.image"
                :src="dishImageSrc(d.image)"
                alt=""
                @error="$event.target.remove()"
              />
            </div>
            <div class="dish-info">
              <div class="dish-name">{{ d.name }}</div>
              <div class="dish-desc">{{ d.available ? d.desc || d.unit : '已停售' }}</div>
            </div>
            <div class="dish-price">¥{{ money(d.price) }}<span>/{{ d.unit }}</span></div>
            <span class="dish-add"><Icon name="plus" /></span>
          </button>
        </div>
        <div v-else class="empty-block">没有找到符合条件的菜品</div>
      </section>

      <aside class="panel ticket">
        <div class="ticket-head">
          <div>
            <div class="ticket-title">当前订单</div>
            <div class="muted">{{ table.name }} · 待下单 {{ pendingCount }} 份</div>
          </div>
          <span class="badge" :class="order ? 'is-occupied' : 'is-idle'">
            {{ order ? (order.submittedAt ? '已下单' : '点餐中') : '未开台' }}
          </span>
        </div>

        <div v-if="pendingCount" class="ticket-list">
          <div v-for="item in pendingList" :key="item.dishId" class="ticket-item">
            <div class="ti-main">
              <div class="ti-name">{{ item.name }}</div>
              <div class="ti-price">¥{{ money(item.price) }} × {{ item.pendingQty }}</div>
              <button class="ti-note" type="button" @click="openNote(item)">
                <Icon name="note" />
                {{ item.note || '添加备注' }}
              </button>
            </div>
            <div class="ti-side">
              <div class="ti-amount">¥{{ money(item.price * item.pendingQty) }}</div>
              <div class="stepper">
                <button
                  type="button"
                  :disabled="item.qty <= (item.submittedQty || 0)"
                  @click="decrease(item)"
                >
                  −
                </button>
                <span>{{ item.pendingQty }}</span>
                <button type="button" @click="increase(item)">+</button>
              </div>
            </div>
          </div>
        </div>

        <div v-else class="ticket-empty is-compact">
          <p>{{ order ? '当前没有待下单菜品' : '还没有菜品' }}</p>
          <span>
            {{
              order && submittedCount
                ? '已下单菜品见下方结算明细，可继续点菜'
                : '点击左侧菜单开始点单'
            }}
          </span>
        </div>

        <div v-if="order && pendingCount" class="ticket-foot">
          <div class="tf-row">
            <span>待下单合计</span>
            <span>¥{{ money(pendingTotal) }}</span>
          </div>
          <div class="tf-row muted">
            <span>共 {{ itemCount }} 份 · 已下单 {{ submittedCount }} 份</span>
            <span>优惠在结账时设置</span>
          </div>
          <div class="ticket-actions">
            <button class="btn" type="button" :disabled="!submittedCount" @click="printSubmitted">
              打印小票
            </button>
            <button
              class="btn primary"
              type="button"
              :disabled="!order || !pendingCount"
              @click="doSubmit"
            >
              {{ submitLabel }}
            </button>
          </div>
        </div>

        <div v-if="billItems.length" class="bill-section">
          <div class="bill-head">
            <div>
              <div class="ticket-title">结算明细</div>
              <div class="muted">{{ table.name }} · 已下单 {{ billQty }} 份</div>
            </div>
            <button class="history-link" type="button" @click="historyOpen = true">
              <Icon name="note" />
              点菜记录（{{ order.submissions.length }} 次）
            </button>
          </div>
          <div class="bill-list">
            <div v-for="item in billItems" :key="item.dishId" class="bill-item">
              <span class="bi-name">
                <span class="bi-text">
                  {{ item.name }}
                  <em v-if="item.note">（{{ item.note }}）</em>
                </span>
                <em v-if="item.compQty" class="comp-tag">免单</em>
              </span>
              <span class="bi-qty">×{{ item.qty }}</span>
              <span class="bi-amt">
                ¥{{ money(item.price * (item.qty - (item.compQty || 0))) }}
              </span>
              <span class="bi-actions">
                <button
                  v-if="can('comp')"
                  class="mini-btn"
                  type="button"
                  :disabled="(item.compQty || 0) >= item.qty"
                  @click="compDish(item)"
                >
                  免单
                </button>
                <button class="mini-btn" type="button" @click="openReduce(item)">减量</button>
              </span>
            </div>
          </div>
          <div class="bill-foot">
            <span>已下单合计</span>
            <strong>¥{{ money(billTotal) }}</strong>
          </div>
        </div>
      </aside>
    </div>

    <AppModal v-if="noteItem" title="菜品备注" width="420px" @close="noteItem = null">
      <div class="field">
        <span>{{ noteItem.name }}</span>
        <input
          v-model="noteText"
          class="input"
          placeholder="如：微辣 / 不要香菜 / 打包"
          @keyup.enter="saveNote"
        />
      </div>
      <template #footer>
        <button class="btn" type="button" @click="noteItem = null">取消</button>
        <button class="btn primary" type="button" @click="saveNote">保存备注</button>
      </template>
    </AppModal>

    <AppModal v-if="historyOpen" title="点菜记录" width="520px" @close="historyOpen = false">
      <div v-if="history.length" class="history-list">
        <div v-for="s in history" :key="s.id" class="history-round">
          <div class="hr-head">
            <span class="hr-title">{{ s.title }}</span>
            <span class="muted">{{ fmtDateTime(s.at) }} · {{ roundQty(s) }} 份</span>
          </div>
          <div v-for="it in s.items" :key="it.dishId" class="hr-item">
            <span class="hr-name">
              {{ it.name }}
              <em v-if="it.note">（{{ it.note }}）</em>
            </span>
            <span class="hr-qty">×{{ it.qty }}</span>
            <span class="hr-amt" :class="{ 'text-danger': s.kind !== 'order' && s.kind }">
              {{ s.kind && s.kind !== 'order' ? '-' : '' }}¥{{ money(it.price * it.qty) }}
            </span>
          </div>
          <div v-if="!s.kind || s.kind === 'order'" class="hr-total">
            小计 ¥{{ money(roundTotal(s)) }}
          </div>
          <div v-else class="hr-total text-danger">
            {{ s.kind === 'comp' ? '免单' : '退菜' }} -¥{{ money(roundTotal(s)) }}
          </div>
        </div>
      </div>
      <div v-else class="empty-inline">暂无点菜记录</div>
      <template #footer>
        <button class="btn" type="button" @click="historyOpen = false">关闭</button>
      </template>
    </AppModal>

    <AppModal
      v-if="actionMode"
      :title="actionMode === 'move' ? '换桌' : '合并桌'"
      width="520px"
      @close="actionMode = ''"
    >
      <div class="table-action">
        <p class="muted">
          当前桌台：{{ table.name }}
          <template v-if="order">· {{ itemCount }} 份 · ¥{{ money(order.total) }}</template>
        </p>
        <p class="muted">
          {{
            actionMode === 'move'
              ? '选择空闲桌台，将整单转移到该桌台（预订桌台会同时取消预订）。'
              : '选择就餐中的桌台，把本桌订单并入该桌，本桌随后变为空闲。'
          }}
        </p>
        <div v-if="actionTargets.length" class="action-table-list">
          <button
            v-for="t in actionTargets"
            :key="t.id"
            class="action-table"
            :class="{ active: actionTargetId === t.id }"
            type="button"
            @click="actionTargetId = t.id"
          >
            <span class="at-name">{{ t.name }}</span>
            <span class="at-area">{{ t.area }}</span>
            <span class="badge" :class="t.occupied ? 'is-occupied' : t.reserved ? 'is-reserved' : 'is-idle'">
              {{ t.occupied ? '就餐中' : t.reserved ? '已预订' : '空闲' }}
            </span>
          </button>
        </div>
        <div v-else class="empty-inline">
          {{ actionMode === 'move' ? '暂无其他空闲桌台' : '暂无其他就餐中的桌台' }}
        </div>
        <p v-if="actionMessage" class="form-error">{{ actionMessage }}</p>
      </div>
      <template #footer>
        <button class="btn" type="button" @click="actionMode = ''">取消</button>
        <button class="btn primary" type="button" :disabled="!actionTargetId" @click="applyTableAction">
          {{ actionMode === 'move' ? '确认换桌' : '确认合并' }}
        </button>
      </template>
    </AppModal>

    <ReduceModal
      v-if="reduceTarget"
      :item="reduceTarget"
      @close="reduceTarget = null"
      @confirm="confirmReduce"
    />

    <TicketModal
      v-if="ticket"
      :order="ticket.order"
      :items="ticket.items"
      :kind="ticket.kind"
      @close="ticket = null"
    />
  </div>

  <div v-else class="page">
    <div class="empty-block">
      桌台不存在或已被删除。
      <router-link class="text-link" to="/tables">返回餐桌点餐</router-link>
    </div>
  </div>
</template>
