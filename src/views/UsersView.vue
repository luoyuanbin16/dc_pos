<script setup>
import { reactive, ref } from 'vue'
import {
  auth,
  db,
  ACTION_PERMISSIONS,
  roleLabel,
  createUser,
  updateUser,
  deleteUser,
  createRole,
  updateRole,
  deleteRole
} from '../store'
import { NAV_ITEMS } from '../lib/nav'
import { fmtDateTime } from '../lib/utils'
import Icon from '../components/Icon.vue'
import AppModal from '../components/AppModal.vue'

const modalOpen = ref(false)
const editingId = ref('')
const form = reactive({ username: '', name: '', role: '', password: '', active: true })
const formError = ref('')
const saving = ref(false)

const roleModalOpen = ref(false)
const roleEditingId = ref('')
const roleForm = reactive({ name: '', menus: [], permissions: [] })
const roleError = ref('')
const roleSaving = ref(false)

function defaultRoleId() {
  return db.roles.find((r) => r.id !== 'admin')?.id || db.roles[0]?.id || ''
}

function openCreate() {
  editingId.value = ''
  Object.assign(form, {
    username: '',
    name: '',
    role: defaultRoleId(),
    password: '',
    active: true
  })
  formError.value = ''
  modalOpen.value = true
}

function openEdit(user) {
  editingId.value = user.id
  Object.assign(form, {
    username: user.username,
    name: user.name,
    role: user.role,
    password: '',
    active: user.active
  })
  formError.value = ''
  modalOpen.value = true
}

async function saveUser() {
  if (saving.value) return
  formError.value = ''
  saving.value = true
  try {
    if (editingId.value) {
      const payload = {
        username: form.username,
        name: form.name,
        role: form.role,
        active: form.active
      }
      if (form.password) payload.password = form.password
      await updateUser(editingId.value, payload)
    } else {
      await createUser(form)
    }
    modalOpen.value = false
  } catch (err) {
    formError.value = err.message || '保存失败'
  } finally {
    saving.value = false
  }
}

async function toggleActive(user) {
  if (user.id === auth.user?.id) return
  try {
    await updateUser(user.id, { active: !user.active })
  } catch (err) {
    alert(err.message || '操作失败')
  }
}

async function resetPassword(user) {
  const password = prompt(`为「${user.name}」设置新密码（至少 4 位）`)
  if (!password) return
  try {
    await updateUser(user.id, { password })
    alert('密码已更新')
  } catch (err) {
    alert(err.message || '操作失败')
  }
}

function removeUser(user) {
  if (user.id === auth.user?.id) return
  if (!confirm(`确定删除用户「${user.name}」吗？`)) return
  try {
    deleteUser(user.id)
  } catch (err) {
    alert(err.message || '删除失败')
  }
}

function createdAt(user) {
  if (!user.createdAt) return '—'
  const date = new Date(user.createdAt)
  return Number.isNaN(date.getTime()) ? '—' : fmtDateTime(date)
}

function userCount(roleId) {
  return db.users.filter((u) => u.role === roleId).length
}

function menuLabels(role) {
  return NAV_ITEMS.filter((item) => role.id === 'admin' || role.menus.includes(item.key))
    .map((item) => item.label)
    .join('、')
}

function permLabels(role) {
  if (role.id === 'admin') return ACTION_PERMISSIONS.map((p) => p.label).join('、')
  const labels = ACTION_PERMISSIONS.filter((p) => role.permissions.includes(p.key)).map((p) => p.label)
  return labels.length ? labels.join('、') : '无'
}

function openCreateRole() {
  roleEditingId.value = ''
  Object.assign(roleForm, {
    name: '',
    menus: ['tables', 'table-manage'],
    permissions: []
  })
  roleError.value = ''
  roleModalOpen.value = true
}

function openEditRole(role) {
  roleEditingId.value = role.id
  Object.assign(roleForm, {
    name: role.name,
    menus: role.id === 'admin' ? NAV_ITEMS.map((item) => item.key) : [...role.menus],
    permissions: role.id === 'admin' ? ACTION_PERMISSIONS.map((p) => p.key) : [...role.permissions]
  })
  roleError.value = ''
  roleModalOpen.value = true
}

function toggleRoleMenu(key) {
  if (roleEditingId.value === 'admin') return
  const index = roleForm.menus.indexOf(key)
  if (index === -1) roleForm.menus.push(key)
  else roleForm.menus.splice(index, 1)
}

function toggleRolePermission(key) {
  if (roleEditingId.value === 'admin') return
  const index = roleForm.permissions.indexOf(key)
  if (index === -1) roleForm.permissions.push(key)
  else roleForm.permissions.splice(index, 1)
}

function saveRole() {
  if (roleSaving.value) return
  roleError.value = ''
  roleSaving.value = true
  try {
    if (roleEditingId.value) updateRole(roleEditingId.value, roleForm)
    else createRole(roleForm)
    roleModalOpen.value = false
  } catch (err) {
    roleError.value = err.message || '保存失败'
  } finally {
    roleSaving.value = false
  }
}

function removeRole(role) {
  if (role.id === 'admin' || role.builtin) return
  if (!confirm(`确定删除角色「${role.name}」吗？`)) return
  try {
    deleteRole(role.id)
  } catch (err) {
    alert(err.message || '删除失败')
  }
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>用户与权限</h1>
        <p class="sub">管理登录账号、角色，以及每个角色可访问的菜单和操作权限</p>
      </div>
      <div class="head-actions">
        <button class="btn primary" type="button" @click="openCreate">
          <Icon name="plus" />
          新增用户
        </button>
      </div>
    </div>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">用户列表</div>
        <span class="muted">{{ db.users.length }} 个账号</span>
      </div>
      <div class="data-table">
        <div class="dt-head user-cols">
          <span>姓名</span>
          <span>账号</span>
          <span>角色</span>
          <span>状态</span>
          <span>创建时间</span>
          <span class="ta-r">操作</span>
        </div>
        <div v-for="user in db.users" :key="user.id" class="dt-row user-cols">
          <div class="user-cell">
            <span class="user-avatar">{{ user.name.slice(0, 1) }}</span>
            <strong>{{ user.name }}</strong>
            <em v-if="user.id === auth.user?.id" class="muted">当前</em>
          </div>
          <span>{{ user.username }}</span>
          <span>{{ roleLabel(user.role) }}</span>
          <span>
            <span class="badge" :class="user.active ? 'is-idle' : 'is-refunded'">
              {{ user.active ? '启用' : '停用' }}
            </span>
          </span>
          <span class="muted">{{ createdAt(user) }}</span>
          <span class="dt-actions">
            <button class="btn sm" type="button" @click="openEdit(user)">编辑</button>
            <button class="btn sm" type="button" @click="resetPassword(user)">重置密码</button>
            <button
              class="btn sm"
              type="button"
              :disabled="user.id === auth.user?.id"
              @click="toggleActive(user)"
            >
              {{ user.active ? '停用' : '启用' }}
            </button>
            <button
              class="icon-btn danger"
              type="button"
              title="删除"
              :disabled="user.id === auth.user?.id"
              @click="removeUser(user)"
            >
              <Icon name="trash" />
            </button>
          </span>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div class="panel-title">角色管理</div>
        <button class="btn sm" type="button" @click="openCreateRole">
          <Icon name="plus" />
          新增角色
        </button>
      </div>
      <div class="data-table">
        <div class="dt-head role-cols">
          <span>角色名称</span>
          <span>可访问菜单</span>
          <span>操作权限</span>
          <span class="ta-r">用户数</span>
          <span class="ta-r">操作</span>
        </div>
        <div v-for="role in db.roles" :key="role.id" class="dt-row role-cols">
          <span class="role-name-cell">
            <strong>{{ role.name }}</strong>
            <em v-if="role.id === 'admin' || role.builtin" class="badge is-idle">内置</em>
          </span>
          <span class="role-menus-text" :title="menuLabels(role)">{{ menuLabels(role) }}</span>
          <span class="role-menus-text">{{ permLabels(role) }}</span>
          <span class="ta-r">{{ userCount(role.id) }}</span>
          <span class="dt-actions">
            <button class="btn sm" type="button" @click="openEditRole(role)">编辑</button>
            <button
              class="icon-btn danger"
              type="button"
              title="删除"
              :disabled="role.id === 'admin' || role.builtin"
              @click="removeRole(role)"
            >
              <Icon name="trash" />
            </button>
          </span>
        </div>
      </div>
      <p class="settings-tip">角色修改后立即生效；删除角色前需先调整该角色下的用户。</p>
    </section>

    <AppModal v-if="modalOpen" :title="editingId ? '编辑用户' : '新增用户'" @close="modalOpen = false">
      <div class="form-grid">
        <label class="field">
          <span>姓名</span>
          <input v-model="form.name" class="input" type="text" placeholder="例如：张收银" />
        </label>
        <label class="field">
          <span>登录账号</span>
          <input
            v-model="form.username"
            class="input"
            type="text"
            placeholder="2-20 位字母、数字或 _ . -"
          />
        </label>
        <label class="field">
          <span>角色</span>
          <select v-model="form.role" class="input">
            <option v-for="role in db.roles" :key="role.id" :value="role.id">
              {{ role.name }}
            </option>
          </select>
        </label>
        <label class="field">
          <span>{{ editingId ? '新密码（留空不修改）' : '密码' }}</span>
          <input
            v-model="form.password"
            class="input"
            type="password"
            :placeholder="editingId ? '不修改请留空' : '至少 4 位'"
          />
        </label>
        <label v-if="editingId" class="field switch-field">
          <span>启用账号</span>
          <button
            class="switch"
            type="button"
            :class="{ on: form.active }"
            :disabled="editingId === auth.user?.id"
            @click="form.active = !form.active"
          >
            <i></i>
          </button>
        </label>
      </div>
      <p v-if="formError" class="form-error">{{ formError }}</p>
      <template #footer>
        <button class="btn" type="button" @click="modalOpen = false">取消</button>
        <button class="btn primary" type="button" :disabled="saving" @click="saveUser">
          {{ saving ? '保存中…' : '保存' }}
        </button>
      </template>
    </AppModal>

    <AppModal
      v-if="roleModalOpen"
      :title="roleEditingId ? '编辑角色' : '新增角色'"
      width="620px"
      @close="roleModalOpen = false"
    >
      <div class="form-grid">
        <label class="field span-2">
          <span>角色名称</span>
          <input v-model="roleForm.name" class="input" type="text" placeholder="例如：值班经理" />
        </label>
        <div class="field span-2">
          <span>可访问菜单</span>
          <div class="perm-grid">
            <button
              v-for="item in NAV_ITEMS"
              :key="item.key"
              class="perm-option"
              :class="{ on: roleForm.menus.includes(item.key) }"
              type="button"
              :disabled="roleEditingId === 'admin'"
              @click="toggleRoleMenu(item.key)"
            >
              <span class="perm-box">
                <Icon v-if="roleForm.menus.includes(item.key)" name="check" />
              </span>
              <Icon :name="item.icon" />
              {{ item.label }}
            </button>
          </div>
        </div>
        <div class="field span-2">
          <span>操作权限</span>
          <div class="perm-grid">
            <button
              v-for="perm in ACTION_PERMISSIONS"
              :key="perm.key"
              class="perm-option"
              :class="{ on: roleForm.permissions.includes(perm.key) }"
              type="button"
              :disabled="roleEditingId === 'admin'"
              @click="toggleRolePermission(perm.key)"
            >
              <span class="perm-box">
                <Icon v-if="roleForm.permissions.includes(perm.key)" name="check" />
              </span>
              {{ perm.label }}
            </button>
          </div>
        </div>
      </div>
      <p v-if="roleEditingId === 'admin'" class="settings-tip">
        店长为内置角色，固定拥有全部菜单与操作权限，仅可修改名称。
      </p>
      <p v-if="roleError" class="form-error">{{ roleError }}</p>
      <template #footer>
        <button class="btn" type="button" @click="roleModalOpen = false">取消</button>
        <button class="btn primary" type="button" :disabled="roleSaving" @click="saveRole">
          {{ roleSaving ? '保存中…' : '保存' }}
        </button>
      </template>
    </AppModal>
  </div>
</template>
