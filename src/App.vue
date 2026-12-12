<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { auth, db, logout, roleCanAccess, roleLabel, ui, updateUser, visibleNavItems } from './store'
import { verifyPassword } from './lib/auth'
import { fmtTime } from './lib/utils'
import { update } from './lib/updater'
import Icon from './components/Icon.vue'
import AppModal from './components/AppModal.vue'

const route = useRoute()
const router = useRouter()
const navs = computed(() => visibleNavItems(auth.user?.role))
const isLogin = computed(() => route.path === '/login')

const passwordOpen = ref(false)
const passwordForm = reactive({ oldPassword: '', password: '', confirm: '' })
const passwordError = ref('')
const passwordSaving = ref(false)

const updateBannerClosed = ref(false)
const updateBannerVisible = computed(
  () =>
    !updateBannerClosed.value &&
    !isLogin.value &&
    (update.status === 'available' || update.status === 'downloaded') &&
    roleCanAccess(auth.user?.role, 'settings')
)

function goSettings() {
  router.push('/settings')
}

function openPassword() {
  Object.assign(passwordForm, { oldPassword: '', password: '', confirm: '' })
  passwordError.value = ''
  passwordOpen.value = true
}

async function savePassword() {
  if (passwordSaving.value) return
  passwordError.value = ''
  const user = db.users.find((u) => u.id === auth.user?.id)
  if (!user) {
    passwordError.value = '账号不存在，请重新登录'
    return
  }
  if (!passwordForm.oldPassword) {
    passwordError.value = '请输入当前密码'
    return
  }
  if (String(passwordForm.password || '').length < 4) {
    passwordError.value = '新密码至少 4 位'
    return
  }
  if (passwordForm.password !== passwordForm.confirm) {
    passwordError.value = '两次输入的新密码不一致'
    return
  }
  passwordSaving.value = true
  try {
    const valid = await verifyPassword(passwordForm.oldPassword, user.password)
    if (!valid) throw new Error('当前密码不正确')
    await updateUser(user.id, { password: passwordForm.password })
    passwordOpen.value = false
    alert('密码已更新，下次登录请使用新密码')
  } catch (err) {
    passwordError.value = err.message || '修改失败'
  } finally {
    passwordSaving.value = false
  }
}

const now = ref(new Date())
let timer = null

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date()
  }, 20000)
})

onBeforeUnmount(() => clearInterval(timer))

const timeText = computed(() => fmtTime(now.value))
const dateText = computed(() => {
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.value.getDay()]
  return `${now.value.getFullYear()}年${now.value.getMonth() + 1}月${now.value.getDate()}日 ${week}`
})
const saveText = computed(() => {
  if (ui.saving) return '正在本地保存…'
  if (ui.error) return '保存失败'
  if (ui.savedAt) return `数据已保存 ${fmtTime(ui.savedAt)}`
  return '本地数据已就绪'
})

function isActive(to) {
  if (route.path === to) return true
  if (to === '/tables' && route.path.startsWith('/order/')) return true
  return false
}

function logoutUser() {
  logout()
  router.replace('/login')
}
</script>

<template>
  <router-view v-if="isLogin" />

  <div v-else-if="ui.ready && auth.user" class="app-shell">
    <div v-if="updateBannerVisible" class="update-banner">
      <span class="update-banner-text">
        {{ update.status === 'downloaded' ? '新版本已下载' : '发现新版本' }}
        <b>v{{ update.version }}</b>
      </span>
      <button class="mini-btn" type="button" @click="goSettings">去更新</button>
      <button class="mini-btn" type="button" @click="updateBannerClosed = true">稍后</button>
    </div>

    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">{{ db.settings.storeName.slice(0, 1) }}</div>
        <div class="brand-text">
          <div class="brand-name">{{ db.settings.storeName }}</div>
          <div class="brand-sub">离线点餐收银系统</div>
        </div>
      </div>

      <nav class="nav">
        <router-link
          v-for="item in navs"
          :key="item.to"
          :to="item.to"
          class="nav-item"
          :class="{ active: isActive(item.to) }"
        >
          <Icon :name="item.icon" />
          <span>{{ item.label }}</span>
        </router-link>
      </nav>

      <div class="sidebar-user">
        <span class="user-avatar">{{ auth.user.name.slice(0, 1) }}</span>
        <div class="sidebar-user-meta">
          <div class="sidebar-user-name">{{ auth.user.name }}</div>
          <div class="sidebar-user-role">{{ roleLabel(auth.user.role) }}</div>
        </div>
        <button class="icon-btn" type="button" title="修改密码" @click="openPassword">
          <Icon name="key" />
        </button>
        <button class="icon-btn" type="button" title="退出登录" @click="logoutUser">
          <Icon name="logout" />
        </button>
      </div>

      <div class="sidebar-foot">
        <div class="clock">{{ timeText }}</div>
        <div class="clock-date">{{ dateText }}</div>
        <div class="save-state" :class="{ saving: ui.saving, failed: !!ui.error }">
          <span class="dot"></span>
          <span>{{ saveText }}</span>
        </div>
      </div>
    </aside>

    <main class="main">
      <router-view />
    </main>
  </div>

  <div v-else class="boot">正在加载本地数据…</div>

  <AppModal v-if="passwordOpen" title="修改密码" @close="passwordOpen = false">
    <div class="form-grid">
      <label class="field span-2">
        <span>当前密码</span>
        <input
          v-model="passwordForm.oldPassword"
          class="input"
          type="password"
          autocomplete="current-password"
          placeholder="请输入当前登录密码"
        />
      </label>
      <label class="field">
        <span>新密码</span>
        <input
          v-model="passwordForm.password"
          class="input"
          type="password"
          autocomplete="new-password"
          placeholder="至少 4 位"
        />
      </label>
      <label class="field">
        <span>确认新密码</span>
        <input
          v-model="passwordForm.confirm"
          class="input"
          type="password"
          autocomplete="new-password"
          placeholder="再次输入新密码"
        />
      </label>
    </div>
    <p v-if="passwordError" class="form-error">{{ passwordError }}</p>
    <template #footer>
      <button class="btn" type="button" @click="passwordOpen = false">取消</button>
      <button class="btn primary" type="button" :disabled="passwordSaving" @click="savePassword">
        {{ passwordSaving ? '保存中…' : '确认修改' }}
      </button>
    </template>
  </AppModal>
</template>
