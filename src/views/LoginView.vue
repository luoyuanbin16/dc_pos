<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { auth, db, firstAllowedPath, login } from '../store'
import Icon from '../components/Icon.vue'

const router = useRouter()
const username = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

async function submit() {
  if (loading.value) return
  error.value = ''
  loading.value = true
  try {
    const user = await login(username.value, password.value)
    router.replace(firstAllowedPath(user.role))
  } catch (err) {
    error.value = err.message || '登录失败'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <div class="login-panel">
      <section class="login-intro">
        <div class="login-intro-head">
          <div class="login-logo">{{ db.settings.storeName.slice(0, 1) }}</div>
          <span class="login-chip">离线本地版</span>
        </div>

        <div class="login-intro-main">
          <h2>{{ db.settings.storeName }}</h2>
          <p>点餐、收银、营业统计一站式管理，断网也能稳稳营业。</p>
        </div>

        <ul class="login-features">
          <li>
            <span class="login-tick"><Icon name="check" /></span>
            桌台点餐 · 快速结账 · 小票打印
          </li>
          <li>
            <span class="login-tick"><Icon name="check" /></span>
            断网可用，数据全部保存在本机
          </li>
          <li>
            <span class="login-tick"><Icon name="check" /></span>
            多角色权限，按需分配菜单
          </li>
        </ul>

        <div class="login-intro-foot">数据仅存储在本机，无需联网</div>
      </section>

      <form class="login-card" @submit.prevent="submit">
        <header class="login-head">
          <h1>欢迎回来</h1>
          <p>请使用门店账号登录</p>
        </header>

        <label class="login-field">
          <span>账号</span>
          <div class="login-input">
            <Icon name="users" />
            <input
              v-model="username"
              class="input"
              type="text"
              autocomplete="username"
              placeholder="请输入账号"
            />
          </div>
        </label>

        <label class="login-field">
          <span>密码</span>
          <div class="login-input">
            <Icon name="lock" />
            <input
              v-model="password"
              class="input"
              type="password"
              autocomplete="current-password"
              placeholder="请输入密码"
            />
          </div>
        </label>

        <p v-if="error" class="login-error">
          <Icon name="close" />
          <span>{{ error }}</span>
        </p>

        <button class="btn primary login-submit" type="submit" :disabled="loading">
          <Icon name="login" />
          {{ loading ? '登录中…' : '登录' }}
        </button>

        <p class="login-foot">忘记密码请联系店长重置</p>
      </form>
    </div>
  </div>
</template>
