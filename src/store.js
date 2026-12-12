import { reactive, watch } from 'vue'
import { uid, round2, dateKey } from './lib/utils'
import { hashPassword, verifyPassword } from './lib/auth'
import { NAV_ITEMS, orderedNavItems } from './lib/nav'

export const PAYMENT_METHODS = [
  { key: 'cash', label: '现金' },
  { key: 'wechat', label: '微信' },
  { key: 'alipay', label: '支付宝' },
  { key: 'card', label: '银行卡' }
]

export function paymentLabel(key) {
  return PAYMENT_METHODS.find((m) => m.key === key)?.label || '其他'
}

export const ACTION_PERMISSIONS = [
  { key: 'checkout', label: '结账收款' },
  { key: 'comp', label: '菜品免单' }
]

export const ROLE_NAV_KEYS = NAV_ITEMS.map((item) => item.key)

export const DEFAULT_ROLES = [
  {
    id: 'admin',
    name: '店长',
    menus: [...ROLE_NAV_KEYS],
    permissions: ['checkout', 'comp'],
    builtin: true
  },
  {
    id: 'cashier',
    name: '收银员',
    menus: ['tables', 'table-manage', 'checkout', 'stats'],
    permissions: ['checkout', 'comp'],
    builtin: false
  },
  {
    id: 'waiter',
    name: '服务员',
    menus: ['tables', 'table-manage'],
    permissions: [],
    builtin: false
  }
]

function sanitizeMenus(list) {
  const valid = new Set(ROLE_NAV_KEYS)
  const result = []
  ;(Array.isArray(list) ? list : []).forEach((key) => {
    if (valid.has(key) && !result.includes(key)) result.push(key)
  })
  return result
}

function sanitizePermissions(list) {
  const valid = new Set(ACTION_PERMISSIONS.map((item) => item.key))
  const result = []
  ;(Array.isArray(list) ? list : []).forEach((key) => {
    if (valid.has(key) && !result.includes(key)) result.push(key)
  })
  return result
}

function defaultRoles(legacyMenus) {
  return DEFAULT_ROLES.map((role) => {
    const legacy = legacyMenus && Array.isArray(legacyMenus[role.id]) ? legacyMenus[role.id] : null
    const menus = role.id === 'admin' ? [...ROLE_NAV_KEYS] : sanitizeMenus(legacy || role.menus)
    return {
      ...role,
      menus,
      permissions: [...role.permissions],
      createdAt: new Date().toISOString()
    }
  })
}

export function roleLabel(key) {
  return db.roles.find((r) => r.id === key)?.name || '未知角色'
}

function makeDb() {
  return {
    version: 1,
    settings: {
      storeName: '云上小馆',
      address: '幸福路 88 号',
      phone: '010-8888 6666',
      dayCutoff: '00:00',
      receiptWidth: '80',
      receiptFooter: '',
      printerName: '',
      autoPrint: '0',
      silentPrint: '0',
      navOrder: []
    },
    users: [],
    roles: [],
    expenses: [],
    categories: [],
    dishes: [],
    areas: [],
    tables: [],
    orders: []
  }
}

export const db = reactive(makeDb())
export const ui = reactive({ ready: false, saving: false, savedAt: null, error: '' })
export const auth = reactive({ user: null })

const SESSION_KEY = 'dc-pos-session'
let resolveReady
export const storeReady = new Promise((resolve) => {
  resolveReady = resolve
})

export function whenReady() {
  return storeReady
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: normalizeRole(user.role)
  }
}

function normalizeRole(role) {
  if (db.roles.some((r) => r.id === role)) return role
  return db.roles[0]?.id || 'admin'
}

export function roleCanAccess(role, navKey) {
  if (role === 'admin') return true
  const item = db.roles.find((r) => r.id === role)
  return !!item && item.menus.includes(navKey)
}

export function visibleNavItems(role) {
  return orderedNavItems(db.settings.navOrder).filter((item) => roleCanAccess(role, item.key))
}

export function firstAllowedPath(role) {
  return visibleNavItems(role)[0]?.to || '/login'
}

export function can(action) {
  const role = auth.user?.role
  if (!role) return false
  if (role === 'admin') return true
  const item = db.roles.find((r) => r.id === role)
  return !!item && item.permissions.includes(action)
}

export async function login(username, password) {
  const name = String(username || '').trim()
  if (!name || !password) throw new Error('请输入账号和密码')
  const user = db.users.find((u) => u.username.toLowerCase() === name.toLowerCase())
  const valid = user ? await verifyPassword(password, user.password) : false
  if (!user || !valid) throw new Error('账号或密码错误')
  if (!user.active) throw new Error('该账号已停用，请联系管理员')
  auth.user = publicUser(user)
  try {
    sessionStorage.setItem(SESSION_KEY, user.id)
  } catch {
    // ignore session storage failure
  }
  return auth.user
}

export function logout() {
  auth.user = null
  try {
    sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // ignore session storage failure
  }
}

function restoreSession() {
  try {
    const id = sessionStorage.getItem(SESSION_KEY)
    if (!id) return
    const user = db.users.find((u) => u.id === id && u.active)
    if (user) auth.user = publicUser(user)
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // ignore session storage failure
  }
}

function validUsername(username, exceptId = '') {
  const name = String(username || '').trim()
  if (!/^[a-zA-Z0-9_.-]{2,20}$/.test(name)) {
    throw new Error('账号需为 2-20 位字母、数字或 _ . -')
  }
  if (db.users.some((u) => u.id !== exceptId && u.username.toLowerCase() === name.toLowerCase())) {
    throw new Error('该账号已存在')
  }
  return name
}

function assertPassword(password) {
  if (!password || String(password).length < 4) throw new Error('密码至少 4 位')
  return String(password)
}

export async function createUser({ username, name, role, password }) {
  const account = validUsername(username)
  const roleKey = normalizeRole(role)
  db.users.push({
    id: uid('user'),
    username: account,
    name: String(name || account).trim(),
    role: roleKey,
    password: await hashPassword(assertPassword(password)),
    active: true,
    createdAt: new Date().toISOString()
  })
}

export async function updateUser(id, payload = {}) {
  const user = db.users.find((u) => u.id === id)
  if (!user) throw new Error('用户不存在')
  const nextRole = payload.role === undefined ? user.role : normalizeRole(payload.role)
  const nextActive = payload.active === undefined ? user.active : !!payload.active
  const otherAdmins = db.users.filter(
    (u) => u.id !== id && u.role === 'admin' && u.active
  ).length
  if (otherAdmins === 0 && (nextRole !== 'admin' || !nextActive)) {
    throw new Error('至少保留一个启用状态的店长账号')
  }
  if (payload.username !== undefined) user.username = validUsername(payload.username, id)
  if (payload.name !== undefined) user.name = String(payload.name || '').trim() || user.username
  user.role = nextRole
  user.active = nextActive
  if (payload.password) user.password = await hashPassword(assertPassword(payload.password))
  if (auth.user?.id === id) {
    if (!user.active) {
      logout()
    } else {
      auth.user = publicUser(user)
    }
  }
}

export function deleteUser(id) {
  const user = db.users.find((u) => u.id === id)
  if (!user) return
  if (auth.user?.id === id) throw new Error('不能删除当前登录账号')
  const otherAdmins = db.users.filter(
    (u) => u.id !== id && u.role === 'admin' && u.active
  ).length
  if (user.role === 'admin' && user.active && otherAdmins === 0) {
    throw new Error('至少保留一个启用状态的店长账号')
  }
  db.users = db.users.filter((u) => u.id !== id)
}

async function makeAdminUser() {
  return {
    id: uid('user'),
    username: 'admin',
    name: '店长',
    role: 'admin',
    password: await hashPassword('admin'),
    active: true,
    createdAt: new Date().toISOString()
  }
}

async function ensureUsers() {
  if (!db.users.length) db.users.push(await makeAdminUser())
  if (!db.users.some((u) => u.role === 'admin' && u.active)) {
    const admin = db.users.find((u) => u.role === 'admin')
    if (admin) admin.active = true
    else db.users.push(await makeAdminUser())
  }
}

function ensureRoles() {
  if (!db.roles.length) db.roles = defaultRoles()
  let admin = db.roles.find((r) => r.id === 'admin')
  if (!admin) {
    admin = {
      ...DEFAULT_ROLES[0],
      menus: [...ROLE_NAV_KEYS],
      permissions: ['checkout', 'comp'],
      createdAt: new Date().toISOString()
    }
    db.roles.unshift(admin)
  }
  admin.builtin = true
  admin.menus = [...ROLE_NAV_KEYS]
  admin.permissions = ['checkout', 'comp']
  db.users.forEach((user) => {
    if (!db.roles.some((r) => r.id === user.role)) user.role = db.roles[0].id
  })
}

function validRoleName(name, exceptId = '') {
  const value = String(name || '').trim()
  if (!value) throw new Error('请输入角色名称')
  if (db.roles.some((r) => r.id !== exceptId && r.name === value)) {
    throw new Error('角色名称已存在')
  }
  return value
}

export function createRole({ name, menus, permissions }) {
  const roleName = validRoleName(name)
  const roleMenus = sanitizeMenus(menus)
  if (!roleMenus.length) throw new Error('请至少为角色选择一个可访问菜单')
  db.roles.push({
    id: uid('role'),
    name: roleName,
    menus: roleMenus,
    permissions: sanitizePermissions(permissions),
    builtin: false,
    createdAt: new Date().toISOString()
  })
}

export function updateRole(id, payload = {}) {
  const role = db.roles.find((r) => r.id === id)
  if (!role) throw new Error('角色不存在')
  if (payload.name !== undefined) role.name = validRoleName(payload.name, id)
  if (role.builtin) {
    role.menus = [...ROLE_NAV_KEYS]
    role.permissions = ['checkout', 'comp']
    return
  }
  if (payload.menus !== undefined) {
    const menus = sanitizeMenus(payload.menus)
    if (!menus.length) throw new Error('请至少为角色选择一个可访问菜单')
    role.menus = menus
  }
  if (payload.permissions !== undefined) {
    role.permissions = sanitizePermissions(payload.permissions)
  }
}

export function deleteRole(id) {
  const role = db.roles.find((r) => r.id === id)
  if (!role) return
  if (role.builtin || role.id === 'admin') throw new Error('内置店长角色不能删除')
  if (db.users.some((u) => u.role === id)) throw new Error('该角色下还有用户，请先调整用户角色')
  if (db.roles.length <= 1) throw new Error('至少保留一个角色')
  db.roles = db.roles.filter((r) => r.id !== id)
}

// Electron 下通过 preload 落盘；浏览器直接打开时退化为 localStorage，便于调试
const storage = window.posApi || {
  load: async () => {
    try {
      return JSON.parse(localStorage.getItem('pos-data') || 'null')
    } catch {
      return null
    }
  },
  save: async (data) => {
    localStorage.setItem('pos-data', JSON.stringify(data))
    return { ok: true }
  }
}

const SEED_CATEGORIES = [
  { id: 'cat_hot', name: '招牌热菜' },
  { id: 'cat_cold', name: '精品凉菜' },
  { id: 'cat_staple', name: '主食面点' },
  { id: 'cat_soup', name: '汤羹' },
  { id: 'cat_drink', name: '酒水饮品' }
]

const SEED_DISHES = [
  ['cat_hot', '招牌红烧肉', 48, '份', '慢火两小时，肥而不腻'],
  ['cat_hot', '剁椒鱼头', 68, '份', '湘味剁椒，鲜辣开胃'],
  ['cat_hot', '小炒黄牛肉', 58, '份', '精选黄牛里脊，猛火爆炒'],
  ['cat_hot', '农家小炒肉', 42, '份', '本地土猪，青椒同炒'],
  ['cat_hot', '干锅有机花菜', 36, '份', '腊肉同炒，锅气十足'],
  ['cat_cold', '口水鸡', 28, '份', '红油秘制，麻辣鲜香'],
  ['cat_cold', '凉拌青瓜', 16, '份', '现拍现拌，清脆爽口'],
  ['cat_cold', '皮蛋豆腐', 18, '份', '嫩豆腐配溏心皮蛋'],
  ['cat_staple', '扬州蛋炒饭', 18, '份', '粒粒分明，配料丰富'],
  ['cat_staple', '葱油拌面', 14, '份', '现熬葱油，香气扑鼻'],
  ['cat_staple', '手工水饺', 22, '份', '猪肉白菜，现包现煮'],
  ['cat_staple', '米饭', 3, '碗', '东北五常大米'],
  ['cat_soup', '番茄蛋花汤', 18, '例', '家常番茄，蛋花绵密'],
  ['cat_soup', '菌菇老鸡汤', 32, '例', '文火慢炖三小时'],
  ['cat_soup', '酸辣汤', 20, '例', '酸辣醒胃，料足味浓'],
  ['cat_drink', '鲜榨橙汁', 18, '杯', '当日鲜橙现榨'],
  ['cat_drink', '自制酸梅汤', 12, '杯', '乌梅山楂，冰镇畅饮'],
  ['cat_drink', '柠檬蜂蜜水', 10, '杯', '鲜柠檬片，清甜解腻'],
  ['cat_drink', '精酿啤酒', 16, '瓶', '麦香浓郁，冰镇供应']
]

const SEED_TABLES = [
  ['A01', '大厅', 4],
  ['A02', '大厅', 4],
  ['A03', '大厅', 4],
  ['A04', '大厅', 6],
  ['A05', '大厅', 6],
  ['B01', '包间', 8],
  ['B02', '包间', 10],
  ['B03', '包间', 12],
  ['B04', '包间', 6],
  ['C01', '露台', 4],
  ['C02', '露台', 4]
]

function seed() {
  db.categories = SEED_CATEGORIES.map((c) => ({ ...c }))
  db.dishes = SEED_DISHES.map(([categoryId, name, price, unit, desc]) => ({
    id: uid('dish'),
    categoryId,
    name,
    price,
    unit,
    desc,
    available: true,
    image: ''
  }))
  db.areas = ['大厅', '包间', '露台'].map((name) => ({ id: uid('area'), name }))
  db.tables = SEED_TABLES.map(([name, area, seats]) => ({
    id: uid('tbl'),
    name,
    area,
    seats,
    reserved: false,
    reservation: null
  }))
  db.orders = []
  db.roles = defaultRoles()
}

function parseNavOrder(value) {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value !== 'string' || !value.trim()) return []
  const text = value.trim()
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text)
      return Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
      return []
    }
  }
  return text.split(',').map((key) => key.trim()).filter(Boolean)
}

function parseRoleMenus(value) {
  let parsed = value
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed)
    } catch {
      parsed = null
    }
  }
  return parsed && typeof parsed === 'object' ? parsed : null
}

function hydrate(data) {
  const base = makeDb()
  const legacyMenus = parseRoleMenus(data.settings?.roleMenus)
  db.settings = { ...base.settings, ...(data.settings || {}) }
  delete db.settings.roleMenus
  db.settings.navOrder = parseNavOrder(db.settings.navOrder)
  db.roles =
    Array.isArray(data.roles) && data.roles.length
      ? data.roles.map((r) => ({
          id: r.id || uid('role'),
          name: String(r.name || '未命名角色'),
          menus: sanitizeMenus(r.menus),
          permissions: sanitizePermissions(r.permissions),
          builtin: !!r.builtin,
          createdAt: r.createdAt || ''
        }))
      : defaultRoles(legacyMenus)
  db.users = Array.isArray(data.users)
    ? data.users.map((u) => ({
        id: u.id || uid('user'),
        username: String(u.username || ''),
        name: String(u.name || u.username || ''),
        role: normalizeRole(u.role),
        password: String(u.password || ''),
        active: u.active !== false,
        createdAt: u.createdAt || ''
      }))
    : []
  db.expenses = Array.isArray(data.expenses)
    ? data.expenses.map((e) => ({
        id: e.id || uid('exp'),
        date: String(e.date || ''),
        category: String(e.category || '其他'),
        amount: round2(e.amount),
        note: String(e.note || ''),
        createdAt: e.createdAt || ''
      }))
    : []
  db.categories = Array.isArray(data.categories)
    ? data.categories.map((c) => ({ id: c.id || uid('cat'), name: c.name || '未命名分类' }))
    : []
  db.dishes = Array.isArray(data.dishes)
    ? data.dishes.map((d) => ({
        id: d.id || uid('dish'),
        categoryId: d.categoryId || db.categories[0]?.id || '',
        name: d.name || '未命名菜品',
        price: Number(d.price) || 0,
        unit: d.unit || '份',
        desc: d.desc || '',
        available: d.available !== false,
        image: d.image || ''
      }))
    : []
  db.tables = Array.isArray(data.tables)
    ? data.tables.map((t) => ({
        id: t.id || uid('tbl'),
        name: t.name || '桌台',
        area: t.area || '默认区域',
        seats: Number(t.seats) || 4,
        reserved: !!t.reserved,
        reservation:
          t.reserved && t.reservation
            ? {
                guest: String(t.reservation.guest || ''),
                phone: String(t.reservation.phone || ''),
                note: String(t.reservation.note || ''),
                createdAt: String(t.reservation.createdAt || '')
              }
            : null
      }))
    : []
  db.areas = Array.isArray(data.areas)
    ? data.areas.map((a) => ({ id: a.id || uid('area'), name: a.name || '未命名区域' }))
    : []
  db.orders = Array.isArray(data.orders) ? data.orders : []
}

// 兼容旧数据：确保每个桌台所属区域都存在于区域列表中
function ensureAreas() {
  db.tables.forEach((t) => {
    const name = String(t.area || '').trim()
    if (name && !db.areas.some((a) => a.name === name)) {
      db.areas.push({ id: uid('area'), name })
    }
  })
  if (!db.areas.length) {
    db.areas.push({ id: uid('area'), name: '默认区域' })
  }
  db.tables.forEach((t) => {
    if (!String(t.area || '').trim()) t.area = db.areas[0].name
  })
}

function normalize() {
  ensureAreas()
  db.orders.forEach((o) => {
    o.items = Array.isArray(o.items) ? o.items : []
    o.submittedAt = typeof o.submittedAt === 'string' ? o.submittedAt : ''
    const rate = Number(o.discountRate)
    o.discountRate = Number.isFinite(rate) ? Math.min(100, Math.max(0, rate)) : 100
    o.items.forEach((it) => {
      const submitted = Math.max(0, Number(it.submittedQty) || 0)
      it.submittedQty = Math.min(submitted, Math.max(0, Number(it.qty) || 0))
      const comp = Math.max(0, Number(it.compQty) || 0)
      it.compQty = Math.min(comp, it.submittedQty)
    })
    o.submissions = Array.isArray(o.submissions)
      ? o.submissions.map((s, index) => ({
          id: s.id || uid('sub'),
          seq: Number(s.seq) || index + 1,
          kind: s.kind || 'order',
          at: s.at || '',
          items: (Array.isArray(s.items) ? s.items : []).map((it) => ({
            dishId: it.dishId || '',
            name: it.name || '',
            price: Number(it.price) || 0,
            unit: it.unit || '份',
            qty: Number(it.qty) || 0,
            note: it.note || ''
          }))
        }))
      : []
    recalcOrder(o)
  })
}

export function recalcOrder(order) {
  if (!order) return
  order.items.forEach((it) => {
    it.qty = Math.max(0, Number(it.qty) || 0)
    it.price = Number(it.price) || 0
    it.submittedQty = Math.min(Math.max(0, Number(it.submittedQty) || 0), it.qty)
    it.compQty = Math.min(Math.max(0, Number(it.compQty) || 0), it.submittedQty)
  })
  order.subtotal = round2(order.items.reduce((sum, it) => sum + it.price * it.qty, 0))
  order.compAmount = round2(order.items.reduce((sum, it) => sum + it.price * it.compQty, 0))
  order.discountRate = Math.min(100, Math.max(0, Number(order.discountRate ?? 100)))
  const payable = round2(order.subtotal - order.compAmount)
  order.discountAmount = round2((payable * (100 - order.discountRate)) / 100)
  order.total = round2(payable - order.discountAmount)
  if (order.received !== undefined && order.received !== null) {
    order.change = round2(Number(order.received) - order.total)
  }
}

function nextOrderNo() {
  const prefix = dateKey().replaceAll('-', '')
  const used = db.orders.filter((o) => typeof o.no === 'string' && o.no.startsWith(prefix)).length
  return `${prefix}-${String(used + 1).padStart(3, '0')}`
}

export function tableOpenOrder(tableId) {
  return db.orders.find((o) => o.status === 'open' && o.tableId === tableId)
}

export function tableStatus(table) {
  if (tableOpenOrder(table.id)) return 'occupied'
  return table.reserved ? 'reserved' : 'idle'
}

export function ensureOrder(table) {
  const existing = tableOpenOrder(table.id)
  if (existing) return existing
  table.reserved = false
  table.reservation = null
  const now = new Date().toISOString()
  db.orders.unshift({
    id: uid('ord'),
    no: nextOrderNo(),
    tableId: table.id,
    tableName: table.name,
    items: [],
    status: 'open',
    discountRate: 100,
    subtotal: 0,
    discountAmount: 0,
    total: 0,
    remark: '',
    submittedAt: '',
    submissions: [],
    createdAt: now,
    updatedAt: now
  })
  return db.orders[0]
}

export function addItemToOrder(orderId, dish) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'open') return
  const item = order.items.find((it) => it.dishId === dish.id)
  if (item) {
    item.qty += 1
  } else {
    order.items.push({
      dishId: dish.id,
      name: dish.name,
      price: Number(dish.price) || 0,
      unit: dish.unit || '份',
      qty: 1,
      submittedQty: 0,
      note: ''
    })
  }
  order.updatedAt = new Date().toISOString()
  recalcOrder(order)
}

export function changeItemQty(orderId, dishId, delta) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'open') return
  const index = order.items.findIndex((it) => it.dishId === dishId)
  if (index === -1) return
  order.items[index].qty += delta
  if (order.items[index].qty <= 0) {
    order.items.splice(index, 1)
  } else if (order.items[index].submittedQty > order.items[index].qty) {
    order.items[index].submittedQty = order.items[index].qty
  }
  order.updatedAt = new Date().toISOString()
  if (order.items.length === 0) {
    const idx = db.orders.findIndex((o) => o.id === orderId)
    if (idx !== -1) db.orders.splice(idx, 1)
    return
  }
  recalcOrder(order)
}

export function pendingItems(order) {
  if (!order) return []
  return order.items.filter((it) => it.qty > (Number(it.submittedQty) || 0))
}

export function pendingQty(order) {
  return pendingItems(order).reduce(
    (sum, it) => sum + (it.qty - (Number(it.submittedQty) || 0)),
    0
  )
}

// 下单：把待下单菜品标记为已下单，返回本次下单的菜品（用于打印点菜单/加菜单）
export function submitOrder(orderId) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'open') return null
  const items = pendingItems(order).map((it) => ({
    ...it,
    qty: it.qty - (Number(it.submittedQty) || 0)
  }))
  if (!items.length) return null
  const first = !order.submittedAt
  const now = new Date().toISOString()
  order.items.forEach((it) => {
    it.submittedQty = it.qty
  })
  if (first) order.submittedAt = now
  if (!Array.isArray(order.submissions)) order.submissions = []
  const submission = {
    id: uid('sub'),
    seq: order.submissions.length + 1,
    kind: 'order',
    at: now,
    items: items.map((it) => ({
      dishId: it.dishId,
      name: it.name,
      price: it.price,
      unit: it.unit,
      qty: it.qty,
      note: it.note
    }))
  }
  order.submissions.push(submission)
  order.updatedAt = now
  return { order, items, first, submittedAt: now, submission }
}

export function setItemNote(orderId, dishId, note) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'open') return
  const item = order.items.find((it) => it.dishId === dishId)
  if (item) {
    item.note = String(note || '').trim()
    order.updatedAt = new Date().toISOString()
  }
}

function addAdjustment(order, kind, item, qty) {
  const now = new Date().toISOString()
  if (!Array.isArray(order.submissions)) order.submissions = []
  order.submissions.push({
    id: uid('adj'),
    seq: order.submissions.length + 1,
    kind,
    at: now,
    items: [
      {
        dishId: item.dishId,
        name: item.name,
        price: Number(item.price) || 0,
        unit: item.unit || '份',
        qty,
        note: ''
      }
    ]
  })
  order.updatedAt = now
}

// 免单：把某道菜已下单的数量全部标记为免单
export function compOrderItem(orderId, dishId) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'open') return { ok: false, message: '订单不可操作' }
  const item = order.items.find((it) => it.dishId === dishId)
  const submitted = Number(item?.submittedQty) || 0
  if (!item || submitted <= 0) return { ok: false, message: '该菜品还未下单，无法免单' }
  const comped = Math.min(Number(item.compQty) || 0, submitted)
  if (comped >= submitted) return { ok: false, message: '该菜品已全部免单' }
  const qty = submitted - comped
  item.compQty = submitted
  addAdjustment(order, 'comp', item, qty)
  recalcOrder(order)
  return { ok: true }
}

// 退菜：减少某道菜已下单的数量，并记录减免
export function reduceOrderItem(orderId, dishId, count = 1) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'open') return { ok: false, message: '订单不可操作' }
  const item = order.items.find((it) => it.dishId === dishId)
  const submitted = Number(item?.submittedQty) || 0
  if (!item || submitted <= 0) return { ok: false, message: '该菜品还未下单，请在当前订单中调整' }
  const qty = Math.min(Math.max(1, Math.floor(Number(count) || 1)), submitted)
  item.qty -= qty
  item.submittedQty -= qty
  item.compQty = Math.min(Number(item.compQty) || 0, item.submittedQty)
  addAdjustment(order, 'reduce', item, qty)
  recalcOrder(order)
  if (item.qty <= 0) {
    const index = order.items.findIndex((it) => it.dishId === dishId)
    if (index !== -1) order.items.splice(index, 1)
    if (!order.items.length) {
      const orderIndex = db.orders.findIndex((o) => o.id === orderId)
      if (orderIndex !== -1) db.orders.splice(orderIndex, 1)
    }
  }
  return { ok: true }
}

export function setOrderDiscount(orderId, rate) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'open') return
  const value = Number(rate)
  order.discountRate = Number.isFinite(value) ? Math.min(100, Math.max(0, round2(value))) : 100
  order.updatedAt = new Date().toISOString()
  recalcOrder(order)
}

export function cancelOrder(orderId) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'open') return
  order.status = 'cancelled'
  order.cancelledAt = new Date().toISOString()
  order.updatedAt = order.cancelledAt
}

// 换桌：把整单转移到空闲桌台
export function moveTable(orderId, targetTableId) {
  const order = db.orders.find((o) => o.id === orderId && o.status === 'open')
  const target = db.tables.find((t) => t.id === targetTableId)
  if (!order) return { ok: false, message: '当前订单不存在或已结账' }
  if (!target) return { ok: false, message: '目标桌台不存在' }
  if (target.id === order.tableId) return { ok: false, message: '目标桌台与当前桌台相同' }
  if (tableOpenOrder(target.id)) return { ok: false, message: '目标桌台正在使用中，请选择空闲桌台' }
  target.reserved = false
  target.reservation = null
  order.tableId = target.id
  order.tableName = target.name
  order.updatedAt = new Date().toISOString()
  return { ok: true, order }
}

// 合并桌：把当前桌的订单并入另一桌的进行中订单
export function mergeTableOrder(orderId, targetTableId) {
  const source = db.orders.find((o) => o.id === orderId && o.status === 'open')
  const target = db.tables.find((t) => t.id === targetTableId)
  if (!source) return { ok: false, message: '当前订单不存在或已结账' }
  if (!target) return { ok: false, message: '目标桌台不存在' }
  if (target.id === source.tableId) return { ok: false, message: '不能合并到当前桌台' }
  if (!source.items.length) return { ok: false, message: '当前桌台还没有菜品，无需合并' }
  const targetOrder = tableOpenOrder(target.id)
  if (!targetOrder) return { ok: false, message: '目标桌台没有进行中的订单' }

  const now = new Date().toISOString()
  source.items.forEach((it) => {
    const exist = targetOrder.items.find((x) => x.dishId === it.dishId)
    if (exist) {
      exist.qty += it.qty
      exist.submittedQty = (Number(exist.submittedQty) || 0) + (Number(it.submittedQty) || 0)
      exist.compQty = (Number(exist.compQty) || 0) + (Number(it.compQty) || 0)
      exist.note = exist.note || it.note || ''
    } else {
      targetOrder.items.push({ ...it })
    }
  })
  if (Array.isArray(source.submissions) && source.submissions.length) {
    targetOrder.submissions = [...(targetOrder.submissions || []), ...source.submissions].sort(
      (a, b) => String(a.at).localeCompare(String(b.at))
    )
    targetOrder.submissions.forEach((s, index) => {
      s.seq = index + 1
    })
    source.submissions = []
  }
  if (!targetOrder.submittedAt && source.submittedAt) targetOrder.submittedAt = source.submittedAt
  targetOrder.remark = [targetOrder.remark, source.remark].filter(Boolean).join('；')
  targetOrder.updatedAt = now
  recalcOrder(targetOrder)

  source.status = 'cancelled'
  source.cancelledAt = now
  source.updatedAt = now
  source.remark = `已并入${target.name}`
  return { ok: true, order: targetOrder }
}

export function settleOrder(orderId, paymentMethod, received) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'open') return null
  recalcOrder(order)
  order.status = 'settled'
  order.settledAt = new Date().toISOString()
  order.paymentMethod = paymentMethod
  order.received = paymentMethod === 'cash' ? round2(Number(received) || 0) : order.total
  order.change = round2(order.received - order.total)
  order.updatedAt = order.settledAt
  return order
}

export function refundOrder(orderId) {
  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'settled') return
  order.status = 'refunded'
  order.refundedAt = new Date().toISOString()
  order.updatedAt = order.refundedAt
}

export function addTable({ name, area, seats }) {
  const areaName = String(area || '').trim() || db.areas[0]?.name || '默认区域'
  if (!db.areas.some((a) => a.name === areaName)) {
    db.areas.push({ id: uid('area'), name: areaName })
  }
  db.tables.push({
    id: uid('tbl'),
    name: String(name).trim(),
    area: areaName,
    seats: Number(seats) || 4,
    reserved: false
  })
}

export function updateTable(id, patch) {
  const table = db.tables.find((t) => t.id === id)
  if (!table) return
  if (patch.name !== undefined) table.name = String(patch.name).trim()
  if (patch.area !== undefined) {
    const areaName = String(patch.area).trim() || db.areas[0]?.name || '默认区域'
    table.area = areaName
    if (!db.areas.some((a) => a.name === areaName)) {
      db.areas.push({ id: uid('area'), name: areaName })
    }
  }
  if (patch.seats !== undefined) table.seats = Number(patch.seats) || 4
  const order = tableOpenOrder(id)
  if (order) order.tableName = table.name
}

export function removeTable(id) {
  const index = db.tables.findIndex((t) => t.id === id)
  if (index !== -1) db.tables.splice(index, 1)
}

export function reserveTable(id, info = {}) {
  const table = db.tables.find((t) => t.id === id)
  if (!table || tableOpenOrder(id)) return false
  table.reserved = true
  table.reservation = {
    guest: String(info.guest || '').trim(),
    phone: String(info.phone || '').trim(),
    note: String(info.note || '').trim(),
    createdAt: new Date().toISOString()
  }
  return true
}

export function cancelReservation(id) {
  const table = db.tables.find((t) => t.id === id)
  if (!table) return false
  table.reserved = false
  table.reservation = null
  return true
}

export function addArea(name) {
  const value = String(name || '').trim()
  if (!value) return null
  if (db.areas.some((a) => a.name === value)) return null
  const area = { id: uid('area'), name: value }
  db.areas.push(area)
  return area
}

export function renameArea(id, name) {
  const value = String(name || '').trim()
  const area = db.areas.find((a) => a.id === id)
  if (!area || !value) return false
  if (db.areas.some((a) => a.name === value && a.id !== id)) return false
  const oldName = area.name
  area.name = value
  db.tables.forEach((t) => {
    if (t.area === oldName) t.area = value
  })
  return true
}

export function removeArea(id) {
  const area = db.areas.find((a) => a.id === id)
  if (!area) return false
  if (db.areas.length <= 1) return false
  if (db.tables.some((t) => t.area === area.name)) return false
  const index = db.areas.findIndex((a) => a.id === id)
  if (index !== -1) db.areas.splice(index, 1)
  return true
}

export function addCategory(name) {
  const value = String(name || '').trim()
  if (!value) return null
  const category = { id: uid('cat'), name: value }
  db.categories.push(category)
  return category
}

export function renameCategory(id, name) {
  const value = String(name || '').trim()
  const category = db.categories.find((c) => c.id === id)
  if (!category || !value) return
  category.name = value
}

export function removeCategory(id) {
  if (db.dishes.some((d) => d.categoryId === id)) return false
  const index = db.categories.findIndex((c) => c.id === id)
  if (index !== -1) db.categories.splice(index, 1)
  return true
}

export function moveCategory(id, delta) {
  const index = db.categories.findIndex((c) => c.id === id)
  const target = index + delta
  if (index === -1 || target < 0 || target >= db.categories.length) return
  const [category] = db.categories.splice(index, 1)
  db.categories.splice(target, 0, category)
}

export function swapDishOrder(idA, idB) {
  const from = db.dishes.findIndex((d) => d.id === idA)
  const to = db.dishes.findIndex((d) => d.id === idB)
  if (from === -1 || to === -1 || from === to) return
  const [dish] = db.dishes.splice(from, 1)
  db.dishes.splice(to, 0, dish)
}

export function createDish(payload) {
  db.dishes.push({
    id: uid('dish'),
    categoryId: payload.categoryId,
    name: String(payload.name).trim(),
    price: round2(payload.price),
    unit: String(payload.unit || '份').trim() || '份',
    desc: String(payload.desc || '').trim(),
    available: payload.available !== false,
    image: String(payload.image || '')
  })
}

export function updateDish(id, payload) {
  const dish = db.dishes.find((d) => d.id === id)
  if (!dish) return
  Object.assign(dish, {
    categoryId: payload.categoryId,
    name: String(payload.name).trim(),
    price: round2(payload.price),
    unit: String(payload.unit || '份').trim() || '份',
    desc: String(payload.desc || '').trim(),
    available: payload.available !== false,
    image: String(payload.image || '')
  })
}

export function removeDish(id) {
  const index = db.dishes.findIndex((d) => d.id === id)
  if (index !== -1) db.dishes.splice(index, 1)
}

export function toggleDishAvailability(id) {
  const dish = db.dishes.find((d) => d.id === id)
  if (dish) dish.available = !dish.available
}

export const EXPENSE_CATEGORIES = [
  '房租',
  '水费',
  '电费',
  '食材采购',
  '消耗品',
  '人工',
  '其他'
]

export function addExpense(payload) {
  db.expenses.push({
    id: uid('exp'),
    date: String(payload.date || dateKey()),
    category: EXPENSE_CATEGORIES.includes(payload.category) ? payload.category : '其他',
    amount: round2(payload.amount),
    note: String(payload.note || '').trim(),
    createdAt: new Date().toISOString()
  })
}

export function updateExpense(id, payload) {
  const expense = db.expenses.find((e) => e.id === id)
  if (!expense) return
  expense.date = String(payload.date || expense.date)
  expense.category = EXPENSE_CATEGORIES.includes(payload.category) ? payload.category : '其他'
  expense.amount = round2(payload.amount)
  expense.note = String(payload.note || '').trim()
}

export function removeExpense(id) {
  const index = db.expenses.findIndex((e) => e.id === id)
  if (index !== -1) db.expenses.splice(index, 1)
}

let saveTimer = null

function scheduleSave() {
  if (!ui.ready) return
  clearTimeout(saveTimer)
  ui.saving = true
  saveTimer = setTimeout(async () => {
    try {
      const payload = JSON.parse(
        JSON.stringify({
          version: db.version,
          settings: { ...db.settings },
          users: db.users,
          roles: db.roles,
          expenses: db.expenses,
          categories: db.categories,
          dishes: db.dishes,
          areas: db.areas,
          tables: db.tables,
          orders: db.orders
        })
      )
      const result = await storage.save(payload)
      if (result && result.ok === false) throw new Error(result.message || '写入文件失败')
      ui.savedAt = new Date()
      ui.error = ''
    } catch (err) {
      console.error(err)
      ui.error = err.message || '保存失败'
    } finally {
      ui.saving = false
    }
  }, 250)
}

export async function initStore() {
  let data = null
  try {
    data = await storage.load()
  } catch (err) {
    console.error(err)
  }
  if (data && Array.isArray(data.dishes) && Array.isArray(data.tables)) {
    hydrate(data)
  } else {
    seed()
  }
  ensureRoles()
  await ensureUsers()
  normalize()
  restoreSession()
  ui.ready = true
  resolveReady()
  watch(db, scheduleSave, { deep: true })
  scheduleSave()
}
