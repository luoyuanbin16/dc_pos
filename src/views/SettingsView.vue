<script setup>
import { computed, onMounted, ref } from 'vue'
import Icon from '../components/Icon.vue'
import { db } from '../store'
import { businessDateKey } from '../lib/utils'
import { orderedNavItems } from '../lib/nav'
import { buildTicketHtml, printTicketHtml, receiptPrintOptions } from '../lib/receipt'
import {
  checkUpdate,
  downloadUpdate,
  installUpdate,
  openReleasePage,
  update,
  updateStatusText
} from '../lib/updater'

const printers = ref([])
const printerMessage = ref('')
const testMessage = ref('')
const printing = ref(false)

const currentBusinessDate = computed(() =>
  businessDateKey(new Date(), db.settings.dayCutoff)
)

const navItems = computed(() => orderedNavItems(db.settings.navOrder))

const updateBusy = computed(
  () => update.status === 'checking' || update.status === 'downloading'
)
const updateTitle = computed(() =>
  update.version ? `${updateStatusText[update.status] || update.status} v${update.version}` : updateStatusText[update.status] || update.status
)

function moveNav(index, delta) {
  const list = navItems.value.slice()
  const target = index + delta
  if (target < 0 || target >= list.length) return
  ;[list[index], list[target]] = [list[target], list[index]]
  db.settings.navOrder = list.map((item) => item.key)
}

onMounted(async () => {
  if (!window.posApi?.listPrinters) {
    printerMessage.value = '浏览器调试模式无法读取打印机列表，桌面应用中可选择打印机。'
    return
  }
  try {
    const result = await window.posApi.listPrinters()
    if (result?.ok) {
      printers.value = result.printers || []
      if (!printers.value.length) {
        printerMessage.value = '未检测到打印机，请先在系统中安装并连接打印机。'
      }
    } else {
      printerMessage.value = result?.message || '读取打印机列表失败'
    }
  } catch (err) {
    printerMessage.value = err.message || '读取打印机列表失败'
  }
})

function toggle(key) {
  db.settings[key] = db.settings[key] === '1' ? '0' : '1'
}

async function testPrint() {
  printing.value = true
  testMessage.value = ''
  try {
    const html = buildTicketHtml({
      settings: db.settings,
      order: { no: 'TEST-001', tableName: '测试桌台', createdAt: new Date().toISOString() },
      items: [
        { dishId: 'test-1', name: '测试菜品', price: 28, unit: '份', qty: 2, note: '少辣' },
        { dishId: 'test-2', name: '米饭', price: 3, unit: '碗', qty: 1, note: '' }
      ],
      kind: 'order'
    })
    const result = await printTicketHtml(html, receiptPrintOptions(db.settings))
    testMessage.value = result?.ok === false ? result.message || '打印失败' : '已发送到打印机'
  } catch (err) {
    testMessage.value = err.message || '打印失败'
  } finally {
    printing.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>系统设置</h1>
        <p class="sub">营业日结算、小票抬头与打印方式，修改后自动保存</p>
      </div>
      <div class="head-actions">
        <button class="btn primary" type="button" :disabled="printing" @click="testPrint">
          <Icon name="print" />
          {{ printing ? '打印中…' : '打印测试小票' }}
        </button>
      </div>
    </div>

    <div class="settings-grid">
      <section class="panel settings-panel span-2">
        <div class="panel-title">营业设置</div>
        <div class="form-grid">
          <label class="field">
            <span>营业日结算时间</span>
            <input v-model="db.settings.dayCutoff" class="input" type="time" step="60" />
          </label>
          <div class="field">
            <span>当前营业日</span>
            <div class="settings-value">{{ currentBusinessDate }}</div>
          </div>
          <p class="settings-tip span-2">
            例如设置为 12:00，则当天 12:00 之前的订单计入前一天；收银「今日已结」与营业统计均按该时间点划分营业日。
          </p>
        </div>
      </section>
      <section class="panel settings-panel">
        <div class="panel-title">小票抬头</div>
        <div class="form-grid">
          <label class="field span-2">
            <span>店铺名称</span>
            <input v-model="db.settings.storeName" class="input" placeholder="云上小馆" />
          </label>
          <label class="field">
            <span>店铺地址</span>
            <input v-model="db.settings.address" class="input" placeholder="幸福路 88 号" />
          </label>
          <label class="field">
            <span>联系电话</span>
            <input v-model="db.settings.phone" class="input" placeholder="010-8888 6666" />
          </label>
          <label class="field span-2">
            <span>小票底部文案</span>
            <input
              v-model="db.settings.receiptFooter"
              class="input"
              placeholder="留空使用默认文案"
            />
          </label>
        </div>
      </section>

      <section class="panel settings-panel">
        <div class="panel-title">打印选项</div>
        <div class="form-grid">
          <label class="field">
            <span>纸张宽度</span>
            <select v-model="db.settings.receiptWidth" class="input">
              <option value="80">80mm（常用热敏纸）</option>
              <option value="58">58mm（小票纸）</option>
            </select>
          </label>
          <label class="field">
            <span>打印机</span>
            <select v-model="db.settings.printerName" class="input">
              <option value="">系统默认打印机</option>
              <option v-for="p in printers" :key="p.name" :value="p.name">
                {{ p.displayName }}{{ p.isDefault ? '（默认）' : '' }}
              </option>
            </select>
          </label>
          <div class="field span-2">
            <span>自动打印</span>
            <div class="switch-line">
              <button
                class="switch"
                type="button"
                :class="{ on: db.settings.autoPrint === '1' }"
                @click="toggle('autoPrint')"
              >
                <i></i>
              </button>
              <span class="muted">下单后自动打印点菜单 / 加菜单</span>
            </div>
          </div>
          <div class="field span-2">
            <span>静默打印</span>
            <div class="switch-line">
              <button
                class="switch"
                type="button"
                :class="{ on: db.settings.silentPrint === '1' }"
                @click="toggle('silentPrint')"
              >
                <i></i>
              </button>
              <span class="muted">不弹出打印窗口，直接发送到已选择的打印机（需先选择打印机）</span>
            </div>
          </div>
        </div>
        <p v-if="printerMessage" class="muted settings-tip">{{ printerMessage }}</p>
        <p v-if="testMessage" class="settings-tip">{{ testMessage }}</p>
      </section>

      <section v-if="update.available" class="panel settings-panel span-2">
        <div class="panel-title">软件更新</div>
        <div class="form-grid">
          <div class="field">
            <span>当前版本</span>
            <div class="settings-value">v{{ update.currentVersion || '未知' }}</div>
          </div>
          <div class="field">
            <span>更新状态</span>
            <div class="settings-value">{{ updateTitle }}</div>
          </div>
          <div v-if="update.message" class="field span-2">
            <span>说明</span>
            <div class="settings-value">{{ update.message }}</div>
          </div>
          <div v-if="update.status === 'downloading'" class="field span-2">
            <span>下载进度</span>
            <div class="update-progress">
              <div class="update-progress-bar" :style="{ width: `${update.percent}%` }"></div>
              <span class="update-progress-text">{{ update.percent }}%</span>
            </div>
          </div>
        </div>
        <div class="update-actions">
          <button class="btn" type="button" :disabled="updateBusy" @click="checkUpdate">
            {{ update.status === 'checking' ? '检查中…' : '检查更新' }}
          </button>
          <button
            v-if="update.status === 'available'"
            class="btn primary"
            type="button"
            @click="downloadUpdate"
          >
            下载更新
          </button>
          <button
            v-if="update.status === 'downloaded'"
            class="btn primary"
            type="button"
            @click="installUpdate"
          >
            {{ update.mode === 'portable' ? '立即重启并更新' : '立即重启安装' }}
          </button>
          <button
            v-if="update.status === 'available' || update.status === 'error'"
            class="btn"
            type="button"
            @click="openReleasePage"
          >
            打开发布页
          </button>
        </div>
        <p class="settings-tip">
          安装版由安装程序静默升级，升级与卸载都只清理程序文件，安装目录里的 pos-data.sqlite 会被保留；免安装
          zip 版会校验下载包大小与哈希，再由更新助手在主程序退出后替换程序文件，失败自动回退到旧版本，同目录的
          pos-data.sqlite 不在替换范围内。
        </p>
      </section>

      <section class="panel settings-panel span-2">
        <div class="panel-title">导航菜单顺序</div>
        <p class="settings-tip">调整左侧菜单的显示顺序，修改后自动保存。</p>
        <div class="nav-order-list">
          <div v-for="(item, index) in navItems" :key="item.key" class="nav-order-item">
            <span class="nav-order-name">
              <Icon :name="item.icon" />
              {{ item.label }}
            </span>
            <span class="nav-order-actions">
              <button
                class="mini-btn"
                type="button"
                :disabled="index === 0"
                @click="moveNav(index, -1)"
              >
                上移
              </button>
              <button
                class="mini-btn"
                type="button"
                :disabled="index === navItems.length - 1"
                @click="moveNav(index, 1)"
              >
                下移
              </button>
            </span>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
