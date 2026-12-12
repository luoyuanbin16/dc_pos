<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '../components/Icon.vue'
import AppModal from '../components/AppModal.vue'
import {
  db,
  tableOpenOrder,
  tableStatus,
  addTable,
  updateTable,
  removeTable,
  reserveTable,
  cancelReservation,
  addArea,
  renameArea,
  removeArea
} from '../store'
import { money, fmtTime } from '../lib/utils'

const router = useRouter()
const modal = ref(false)
const error = ref('')

const form = reactive({ id: '', name: '', area: '大厅', seats: 4 })

const areaModal = ref(false)
const newAreaName = ref('')
const editingAreaId = ref('')
const editingAreaName = ref('')
const areaError = ref('')

const reserveModal = ref(false)
const reserveTarget = ref(null)
const reserveError = ref('')
const reserveForm = reactive({ guest: '', phone: '', note: '' })

function reservationText(table) {
  if (!table.reservation) return ''
  return [table.reservation.guest, table.reservation.phone, table.reservation.note]
    .filter(Boolean)
    .join(' · ')
}

function onReserveAction(table) {
  if (table.reserved) {
    if (!confirm(`确定取消 ${table.name} 的预订吗？`)) return
    cancelReservation(table.id)
    return
  }
  reserveTarget.value = table
  reserveForm.guest = ''
  reserveForm.phone = ''
  reserveForm.note = ''
  reserveError.value = ''
  reserveModal.value = true
}

function saveReservation() {
  if (!reserveTarget.value) return
  if (!reserveForm.guest.trim()) {
    reserveError.value = '请输入预订人'
    return
  }
  reserveTable(reserveTarget.value.id, reserveForm)
  reserveModal.value = false
  reserveTarget.value = null
}

function areaTableCount(name) {
  return db.tables.filter((t) => t.area === name).length
}

function openAreaManager() {
  areaModal.value = true
  newAreaName.value = ''
  editingAreaId.value = ''
  areaError.value = ''
}

function closeAreaManager() {
  areaModal.value = false
  editingAreaId.value = ''
  areaError.value = ''
}

function createArea() {
  const name = newAreaName.value.trim()
  if (!name) {
    areaError.value = '请输入区域名称'
    return
  }
  if (!addArea(name)) {
    areaError.value = '该区域已存在'
    return
  }
  newAreaName.value = ''
  areaError.value = ''
}

function startRenameArea(area) {
  editingAreaId.value = area.id
  editingAreaName.value = area.name
  areaError.value = ''
}

function confirmRenameArea() {
  const name = editingAreaName.value.trim()
  if (!name) {
    areaError.value = '区域名称不能为空'
    return
  }
  if (!renameArea(editingAreaId.value, name)) {
    areaError.value = '区域名称已存在'
    return
  }
  editingAreaId.value = ''
  areaError.value = ''
}

function deleteArea(area) {
  if (db.areas.length <= 1) {
    areaError.value = '至少保留一个区域'
    return
  }
  if (areaTableCount(area.name) > 0) {
    areaError.value = '该区域下还有桌台，请先调整桌台所属区域'
    return
  }
  if (confirm(`确定删除区域「${area.name}」吗？`)) {
    removeArea(area.id)
    areaError.value = ''
    if (editingAreaId.value === area.id) editingAreaId.value = ''
  }
}

function statusText(table) {
  const status = tableStatus(table)
  if (status === 'occupied') return '就餐中'
  if (status === 'reserved') return '已预订'
  return '空闲'
}

function openInfo(table) {
  const order = tableOpenOrder(table.id)
  if (!order) return null
  return {
    count: order.items.reduce((sum, item) => sum + item.qty, 0),
    total: order.total,
    time: fmtTime(order.createdAt)
  }
}

function openCreate() {
  Object.assign(form, { id: '', name: '', area: db.areas[0]?.name || '默认区域', seats: 4 })
  error.value = ''
  modal.value = true
}

function openEdit(table) {
  Object.assign(form, {
    id: table.id,
    name: table.name,
    area: table.area,
    seats: table.seats
  })
  error.value = ''
  modal.value = true
}

function save() {
  const name = form.name.trim()
  const seats = Number(form.seats)
  if (!name) {
    error.value = '请输入桌号名称'
    return
  }
  if (!Number.isFinite(seats) || seats < 1) {
    error.value = '请输入正确的座位数'
    return
  }
  if (db.tables.some((t) => t.name === name && t.id !== form.id)) {
    error.value = '桌号名称已存在'
    return
  }
  if (!db.areas.some((a) => a.name === form.area)) {
    error.value = '请选择所属区域'
    return
  }
  const payload = {
    name,
    area: form.area,
    seats: Math.round(seats)
  }
  if (form.id) updateTable(form.id, payload)
  else addTable(payload)
  modal.value = false
}

function remove(table) {
  if (tableOpenOrder(table.id)) {
    alert('该桌台正在就餐中，无法删除')
    return
  }
  if (confirm(`确定删除餐桌 ${table.name} 吗？`)) removeTable(table.id)
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>餐桌管理</h1>
        <p class="sub">维护桌台编号、区域与座位数，支持标记预订状态</p>
      </div>
      <div class="head-actions">
        <button class="btn" type="button" @click="openAreaManager">
          <Icon name="table" />
          区域管理
        </button>
        <button class="btn primary" type="button" @click="openCreate">
          <Icon name="plus" />
          新增餐桌
        </button>
      </div>
    </div>

    <section class="panel">
      <div v-if="db.tables.length" class="data-table">
        <div class="dt-head manage-cols">
          <span>桌台</span>
          <span>区域</span>
          <span>座位</span>
          <span>状态</span>
          <span>当前消费</span>
          <span class="ta-r">操作</span>
        </div>
        <div v-for="t in db.tables" :key="t.id" class="dt-row manage-cols">
          <div class="dt-dish">
            <span class="table-dot" :class="`is-${tableStatus(t)}`"></span>
            <strong>{{ t.name }}</strong>
          </div>
          <span>{{ t.area }}</span>
          <span>{{ t.seats }} 座</span>
          <span>
            <span class="badge" :class="`is-${tableStatus(t)}`">{{ statusText(t) }}</span>
            <span
              v-if="t.reserved && reservationText(t)"
              class="reserve-line"
              :title="reservationText(t)"
            >
              {{ reservationText(t) }}
            </span>
          </span>
          <span>
            <template v-if="openInfo(t)">
              ¥{{ money(openInfo(t).total) }}
              <em class="muted">· {{ openInfo(t).count }} 份 · {{ openInfo(t).time }}</em>
            </template>
            <span v-else class="muted">—</span>
          </span>
          <span class="dt-actions">
            <button
              v-if="tableStatus(t) !== 'occupied'"
              class="btn sm"
              type="button"
              @click="onReserveAction(t)"
            >
              {{ t.reserved ? '取消预订' : '预订' }}
            </button>
            <button class="btn sm" type="button" @click="router.push(`/order/${t.id}`)">
              点餐
            </button>
            <button class="icon-btn" type="button" title="编辑" @click="openEdit(t)">
              <Icon name="edit" />
            </button>
            <button class="icon-btn danger" type="button" title="删除" @click="remove(t)">
              <Icon name="trash" />
            </button>
          </span>
        </div>
      </div>
      <div v-else class="empty-block">暂无餐桌，点击右上角「新增餐桌」创建</div>
    </section>

    <AppModal
      v-if="modal"
      :title="form.id ? '编辑餐桌' : '新增餐桌'"
      width="460px"
      @close="modal = false"
    >
      <div class="form-grid">
        <label class="field">
          <span>桌号名称</span>
          <input v-model="form.name" class="input" placeholder="如：A01 / 包间1" />
        </label>
        <label class="field">
          <span>座位数</span>
          <input v-model="form.seats" class="input" type="number" min="1" step="1" />
        </label>
        <label class="field span-2">
          <span>所属区域</span>
          <select v-model="form.area" class="input">
            <option v-for="a in db.areas" :key="a.id" :value="a.name">{{ a.name }}</option>
          </select>
        </label>
      </div>
      <p v-if="error" class="form-error">{{ error }}</p>
      <template #footer>
        <button class="btn" type="button" @click="modal = false">取消</button>
        <button class="btn primary" type="button" @click="save">保存</button>
      </template>
    </AppModal>

    <AppModal
      v-if="reserveModal && reserveTarget"
      :title="`预订 ${reserveTarget.name}`"
      width="440px"
      @close="reserveModal = false"
    >
      <div class="form-grid">
        <label class="field span-2">
          <span>预订人</span>
          <input v-model="reserveForm.guest" class="input" placeholder="如：张先生" />
        </label>
        <label class="field span-2">
          <span>联系电话</span>
          <input v-model="reserveForm.phone" class="input" placeholder="选填" />
        </label>
        <label class="field span-2">
          <span>备注</span>
          <textarea
            v-model="reserveForm.note"
            class="input"
            rows="3"
            placeholder="如：6 人聚餐、需要靠窗位置（选填）"
          ></textarea>
        </label>
      </div>
      <p v-if="reserveError" class="form-error">{{ reserveError }}</p>
      <template #footer>
        <button class="btn" type="button" @click="reserveModal = false">取消</button>
        <button class="btn primary" type="button" @click="saveReservation">保存预订</button>
      </template>
    </AppModal>

    <AppModal v-if="areaModal" title="区域管理" width="480px" @close="closeAreaManager">
      <div class="area-manager">
        <div v-for="a in db.areas" :key="a.id" class="area-row">
          <template v-if="editingAreaId === a.id">
            <input
              v-model="editingAreaName"
              class="input sm"
              @keyup.enter="confirmRenameArea"
            />
            <button class="icon-btn" type="button" @click="confirmRenameArea">
              <Icon name="check" />
            </button>
            <button class="icon-btn" type="button" @click="editingAreaId = ''">
              <Icon name="close" />
            </button>
          </template>
          <template v-else>
            <span class="area-name">{{ a.name }}</span>
            <span class="area-count">{{ areaTableCount(a.name) }} 个桌台</span>
            <button class="icon-btn" type="button" title="重命名" @click="startRenameArea(a)">
              <Icon name="edit" />
            </button>
            <button class="icon-btn danger" type="button" title="删除" @click="deleteArea(a)">
              <Icon name="trash" />
            </button>
          </template>
        </div>

        <div class="area-add">
          <input
            v-model="newAreaName"
            class="input"
            placeholder="新区域名称，如：大厅 / 包间"
            @keyup.enter="createArea"
          />
          <button class="btn primary sm" type="button" @click="createArea">
            <Icon name="plus" />
            新增
          </button>
        </div>
        <p v-if="areaError" class="form-error">{{ areaError }}</p>
      </div>
      <template #footer>
        <button class="btn primary" type="button" @click="closeAreaManager">完成</button>
      </template>
    </AppModal>
  </div>
</template>
