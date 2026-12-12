<script setup>
import { computed, reactive, ref } from 'vue'
import Icon from '../components/Icon.vue'
import AppModal from '../components/AppModal.vue'
import {
  db,
  EXPENSE_CATEGORIES,
  addExpense,
  updateExpense,
  removeExpense
} from '../store'
import { money, round2, addDays, dateKey } from '../lib/utils'

const today = () => dateKey(new Date())

const start = ref(`${today().slice(0, 7)}-01`)
const end = ref(today())

const from = computed(() => {
  const a = start.value || today()
  const b = end.value || today()
  return a <= b ? a : b
})
const to = computed(() => {
  const a = start.value || today()
  const b = end.value || today()
  return a <= b ? b : a
})

function setPreset(preset) {
  const current = today()
  if (preset === 'month') {
    start.value = `${current.slice(0, 7)}-01`
    end.value = current
  } else if (preset === 'lastMonth') {
    const first = new Date(`${current.slice(0, 7)}-01T00:00:00`)
    first.setMonth(first.getMonth() - 1)
    const firstKey = dateKey(first)
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0)
    start.value = firstKey
    end.value = dateKey(last)
  } else if (preset === '30d') {
    start.value = addDays(current, -29)
    end.value = current
  }
}

const activePreset = computed(() => {
  const current = today()
  if (from.value === `${current.slice(0, 7)}-01` && to.value === current) return 'month'
  if (from.value === addDays(current, -29) && to.value === current) return '30d'
  return 'custom'
})

const inRange = computed(() =>
  db.expenses
    .filter((e) => e.date >= from.value && e.date <= to.value)
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)))
)

const total = computed(() => round2(inRange.value.reduce((sum, e) => sum + e.amount, 0)))
const count = computed(() => inRange.value.length)
const dayCount = computed(() => {
  const a = new Date(`${from.value}T00:00:00`)
  const b = new Date(`${to.value}T00:00:00`)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 1
  return Math.max(1, Math.round((b - a) / 86400000) + 1)
})
const avgPerDay = computed(() => round2(total.value / dayCount.value))

const categoryStats = computed(() => {
  const map = new Map()
  inRange.value.forEach((e) => {
    map.set(e.category, (map.get(e.category) || 0) + e.amount)
  })
  return [...map.entries()]
    .map(([name, amount]) => ({
      name,
      amount: round2(amount),
      percent: total.value > 0 ? (amount / total.value) * 100 : 0
    }))
    .sort((a, b) => b.amount - a.amount)
})
const topCategory = computed(() => categoryStats.value[0] || null)

const modalOpen = ref(false)
const editingId = ref('')
const form = reactive({ date: today(), category: EXPENSE_CATEGORIES[0], amount: '', note: '' })
const formError = ref('')

function openCreate() {
  editingId.value = ''
  Object.assign(form, {
    date: today(),
    category: EXPENSE_CATEGORIES[0],
    amount: '',
    note: ''
  })
  formError.value = ''
  modalOpen.value = true
}

function openEdit(expense) {
  editingId.value = expense.id
  Object.assign(form, {
    date: expense.date,
    category: expense.category,
    amount: expense.amount,
    note: expense.note
  })
  formError.value = ''
  modalOpen.value = true
}

function saveExpense() {
  const amount = Number(form.amount)
  if (!form.date) {
    formError.value = '请选择日期'
    return
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    formError.value = '请输入大于 0 的金额'
    return
  }
  const payload = { date: form.date, category: form.category, amount, note: form.note }
  if (editingId.value) updateExpense(editingId.value, payload)
  else addExpense(payload)
  modalOpen.value = false
}

function removeItem(expense) {
  if (!confirm(`确定删除 ${expense.date} 的「${expense.category}」成本记录（¥${money(expense.amount)}）吗？`)) return
  removeExpense(expense.id)
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>成本统计</h1>
        <p class="sub">记录房租、水电、食材采购、消耗品等经营成本，按日期区间汇总</p>
      </div>
      <div class="head-actions">
        <button class="btn primary" type="button" @click="openCreate">
          <Icon name="plus" />
          新增成本
        </button>
      </div>
    </div>

    <div class="toolbar range-toolbar">
      <div class="chips">
        <button
          class="chip"
          type="button"
          :class="{ active: activePreset === 'month' }"
          @click="setPreset('month')"
        >
          本月
        </button>
        <button class="chip" type="button" @click="setPreset('lastMonth')">上月</button>
        <button
          class="chip"
          type="button"
          :class="{ active: activePreset === '30d' }"
          @click="setPreset('30d')"
        >
          近30天
        </button>
      </div>
      <div class="date-range">
        <input v-model="start" class="input" type="date" />
        <span class="muted">至</span>
        <input v-model="end" class="input" type="date" />
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi">
        <span class="kpi-label">成本合计</span>
        <div class="kpi-value">¥{{ money(total) }}</div>
        <span class="kpi-sub">{{ from }} 至 {{ to }}</span>
      </div>
      <div class="kpi">
        <span class="kpi-label">记录数</span>
        <div class="kpi-value">{{ count }}<em>条</em></div>
        <span class="kpi-sub">共 {{ dayCount }} 天</span>
      </div>
      <div class="kpi">
        <span class="kpi-label">日均成本</span>
        <div class="kpi-value">¥{{ money(avgPerDay) }}</div>
        <span class="kpi-sub">按区间自然日计算</span>
      </div>
      <div class="kpi">
        <span class="kpi-label">最大支出类别</span>
        <div class="kpi-value kpi-range">{{ topCategory ? topCategory.name : '—' }}</div>
        <span class="kpi-sub">
          {{ topCategory ? `¥${money(topCategory.amount)} · ${topCategory.percent.toFixed(1)}%` : '暂无记录' }}
        </span>
      </div>
    </div>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">分类汇总</div>
        <span class="muted">按金额排序</span>
      </div>
      <div v-if="categoryStats.length" class="progress-list">
        <div v-for="c in categoryStats" :key="c.name" class="progress-row">
          <div class="pr-top">
            <span>{{ c.name }}</span>
            <span>¥{{ money(c.amount) }} · {{ c.percent.toFixed(1) }}%</span>
          </div>
          <div class="pr-bar">
            <div class="pr-fill" :style="{ width: `${c.percent}%` }"></div>
          </div>
        </div>
      </div>
      <div v-else class="empty-inline">该区间暂无成本记录</div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">成本记录</div>
        <span class="muted">{{ count }} 条</span>
      </div>
      <div v-if="inRange.length" class="data-table">
        <div class="dt-head expense-cols">
          <span>日期</span>
          <span>类别</span>
          <span class="ta-r">金额</span>
          <span>备注</span>
          <span class="ta-r">操作</span>
        </div>
        <div v-for="e in inRange" :key="e.id" class="dt-row expense-cols">
          <span>{{ e.date }}</span>
          <span><span class="badge is-reserved">{{ e.category }}</span></span>
          <span class="ta-r expense-amount">¥{{ money(e.amount) }}</span>
          <span class="expense-note">{{ e.note || '—' }}</span>
          <span class="dt-actions">
            <button class="btn sm" type="button" @click="openEdit(e)">编辑</button>
            <button class="icon-btn danger" type="button" title="删除" @click="removeItem(e)">
              <Icon name="trash" />
            </button>
          </span>
        </div>
      </div>
      <div v-else class="empty-inline">该区间暂无成本记录，点击右上角「新增成本」添加</div>
    </section>

    <AppModal v-if="modalOpen" :title="editingId ? '编辑成本记录' : '新增成本记录'" @close="modalOpen = false">
      <div class="form-grid">
        <label class="field">
          <span>日期</span>
          <input v-model="form.date" class="input" type="date" />
        </label>
        <label class="field">
          <span>类别</span>
          <select v-model="form.category" class="input">
            <option v-for="c in EXPENSE_CATEGORIES" :key="c" :value="c">{{ c }}</option>
          </select>
        </label>
        <label class="field">
          <span>金额（元）</span>
          <input v-model="form.amount" class="input" type="number" min="0" step="0.01" placeholder="0.00" />
        </label>
        <label class="field">
          <span>备注</span>
          <input v-model="form.note" class="input" type="text" placeholder="如：11 月房租、菜市场采购" />
        </label>
      </div>
      <p v-if="formError" class="form-error">{{ formError }}</p>
      <template #footer>
        <button class="btn" type="button" @click="modalOpen = false">取消</button>
        <button class="btn primary" type="button" @click="saveExpense">保存</button>
      </template>
    </AppModal>
  </div>
</template>
