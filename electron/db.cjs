const fs = require('node:fs')
const path = require('node:path')
const initSqlJs = require('sql.js')

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'waiter',
    password TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '其他',
    amount REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS roles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    menus TEXT NOT NULL DEFAULT '[]',
    permissions TEXT NOT NULL DEFAULT '[]',
    builtin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS areas (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS dishes (
    id TEXT PRIMARY KEY,
    category_id TEXT NOT NULL,
    name TEXT NOT NULL,
    price REAL NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT '份',
    description TEXT NOT NULL DEFAULT '',
    available INTEGER NOT NULL DEFAULT 1,
    image TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS tables (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    area TEXT NOT NULL DEFAULT '默认区域',
    seats INTEGER NOT NULL DEFAULT 4,
    reserved INTEGER NOT NULL DEFAULT 0,
    reserved_by TEXT,
    reserved_phone TEXT,
    reserved_note TEXT,
    reserved_at TEXT
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    order_no TEXT,
    table_id TEXT,
    table_name TEXT,
    status TEXT NOT NULL,
    discount_rate REAL NOT NULL DEFAULT 100,
    subtotal REAL NOT NULL DEFAULT 0,
    comp_amount REAL NOT NULL DEFAULT 0,
    discount_amount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    remark TEXT NOT NULL DEFAULT '',
    submitted_at TEXT,
    payment_method TEXT,
    received REAL,
    change_amount REAL,
    created_at TEXT,
    updated_at TEXT,
    settled_at TEXT,
    cancelled_at TEXT,
    refunded_at TEXT
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL,
    dish_id TEXT,
    name TEXT,
    price REAL,
    unit TEXT,
    qty INTEGER NOT NULL DEFAULT 1,
    submitted_qty INTEGER NOT NULL DEFAULT 0,
    comp_qty INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items (order_id);
  CREATE TABLE IF NOT EXISTS order_submissions (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    seq INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL DEFAULT 'order',
    submitted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS order_submission_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id TEXT NOT NULL,
    dish_id TEXT,
    name TEXT,
    price REAL,
    unit TEXT,
    qty INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_order_submissions_order_id ON order_submissions (order_id);
  CREATE INDEX IF NOT EXISTS idx_order_submission_items_submission_id
    ON order_submission_items (submission_id);
`

let SQL = null
let database = null
let dbFilePath = ''

async function openDatabase(filePath) {
  dbFilePath = filePath
  const wasmFile = require.resolve('sql.js/dist/sql-wasm.wasm')
  SQL = await initSqlJs({
    locateFile: (file) => path.join(path.dirname(wasmFile), file)
  })
  const exists = fs.existsSync(filePath)
  database = exists
    ? new SQL.Database(new Uint8Array(fs.readFileSync(filePath)))
    : new SQL.Database()
  database.run(SCHEMA)
  ensureTableColumns()
  ensureDishColumns()
  ensureOrderColumns()
}

// 旧数据库升级：下单标记（订单下单时间 + 菜品已下单数量）
function ensureOrderColumns() {
  const orderColumns = new Set(queryAll('PRAGMA table_info(orders)').map((column) => column.name))
  if (!orderColumns.has('submitted_at')) {
    database.run('ALTER TABLE orders ADD COLUMN submitted_at TEXT')
  }
  const itemColumns = new Set(queryAll('PRAGMA table_info(order_items)').map((column) => column.name))
  if (!itemColumns.has('submitted_qty')) {
    database.run('ALTER TABLE order_items ADD COLUMN submitted_qty INTEGER NOT NULL DEFAULT 0')
  }
  if (!itemColumns.has('comp_qty')) {
    database.run('ALTER TABLE order_items ADD COLUMN comp_qty INTEGER NOT NULL DEFAULT 0')
  }
  if (!orderColumns.has('comp_amount')) {
    database.run('ALTER TABLE orders ADD COLUMN comp_amount REAL NOT NULL DEFAULT 0')
  }
  const submissionColumns = new Set(
    queryAll('PRAGMA table_info(order_submissions)').map((column) => column.name)
  )
  if (!submissionColumns.has('kind')) {
    database.run("ALTER TABLE order_submissions ADD COLUMN kind TEXT NOT NULL DEFAULT 'order'")
  }
}

// 旧数据库升级：菜品图片字段
function ensureDishColumns() {
  const existing = new Set(queryAll('PRAGMA table_info(dishes)').map((column) => column.name))
  if (!existing.has('image')) {
    database.run("ALTER TABLE dishes ADD COLUMN image TEXT NOT NULL DEFAULT ''")
  }
}

// 旧数据库升级：补充预订信息字段
function ensureTableColumns() {
  const existing = new Set(queryAll('PRAGMA table_info(tables)').map((column) => column.name))
  const additions = [
    ['reserved_by', 'TEXT'],
    ['reserved_phone', 'TEXT'],
    ['reserved_note', 'TEXT'],
    ['reserved_at', 'TEXT']
  ]
  for (const [name, type] of additions) {
    if (!existing.has(name)) {
      database.run(`ALTER TABLE tables ADD COLUMN ${name} ${type}`)
    }
  }
}

function assertOpen() {
  if (!database) throw new Error('数据库尚未初始化')
}

function queryAll(sql, params = []) {
  assertOpen()
  const result = database.exec(sql, params)
  if (!result.length) return []
  const { columns, values } = result[0]
  return values.map((row) => Object.fromEntries(row.map((value, index) => [columns[index], value])))
}

function isInitialized() {
  const result = database.exec("SELECT value FROM settings WHERE key = '_initialized'")
  return Boolean(result.length && result[0].values.length && result[0].values[0][0])
}

function loadData() {
  if (!database) return null
  // 尚未写入过数据时返回 null，由前端写入默认数据
  if (!isInitialized()) return null

  const settings = {}
  queryAll('SELECT key, value FROM settings').forEach((row) => {
    if (row.key !== '_initialized') settings[row.key] = row.value
  })

  const categories = queryAll('SELECT id, name FROM categories ORDER BY rowid').map((row) => ({
    id: row.id,
    name: row.name
  }))

  const users = queryAll(
    'SELECT id, username, name, role, password, active, created_at FROM users ORDER BY rowid'
  ).map((row) => ({
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    password: row.password || '',
    active: row.active !== 0,
    createdAt: row.created_at || ''
  }))

  const roles = queryAll(
    'SELECT id, name, menus, permissions, builtin, created_at FROM roles ORDER BY rowid'
  ).map((row) => {
    let menus = []
    let permissions = []
    try {
      menus = JSON.parse(row.menus || '[]')
    } catch {
      menus = []
    }
    try {
      permissions = JSON.parse(row.permissions || '[]')
    } catch {
      permissions = []
    }
    return {
      id: row.id,
      name: row.name,
      menus: Array.isArray(menus) ? menus.map(String) : [],
      permissions: Array.isArray(permissions) ? permissions.map(String) : [],
      builtin: row.builtin !== 0,
      createdAt: row.created_at || ''
    }
  })

  const expenses = queryAll(
    'SELECT id, date, category, amount, note, created_at FROM expenses ORDER BY rowid'
  ).map((row) => ({
    id: row.id,
    date: row.date || '',
    category: row.category || '其他',
    amount: Number(row.amount) || 0,
    note: row.note || '',
    createdAt: row.created_at || ''
  }))

  const dishes = queryAll(
    'SELECT id, category_id, name, price, unit, description, available, image FROM dishes ORDER BY rowid'
  ).map((row) => ({
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    price: Number(row.price) || 0,
    unit: row.unit || '份',
    desc: row.description || '',
    available: row.available !== 0,
    image: row.image || ''
  }))

  const tables = queryAll(
    `SELECT id, name, area, seats, reserved, reserved_by, reserved_phone, reserved_note, reserved_at
     FROM tables ORDER BY rowid`
  ).map((row) => ({
    id: row.id,
    name: row.name,
    area: row.area,
    seats: Number(row.seats) || 4,
    reserved: row.reserved !== 0,
    reservation: row.reserved
      ? {
          guest: row.reserved_by || '',
          phone: row.reserved_phone || '',
          note: row.reserved_note || '',
          createdAt: row.reserved_at || ''
        }
      : null
  }))

  const areas = queryAll('SELECT id, name FROM areas ORDER BY rowid').map((row) => ({
    id: row.id,
    name: row.name
  }))

  const itemsByOrder = new Map()
  queryAll(
    'SELECT order_id, dish_id, name, price, unit, qty, submitted_qty, comp_qty, note FROM order_items ORDER BY id'
  ).forEach((row) => {
    const items = itemsByOrder.get(row.order_id) || []
    items.push({
      dishId: row.dish_id,
      name: row.name,
      price: Number(row.price) || 0,
      unit: row.unit || '份',
      qty: Number(row.qty) || 0,
      submittedQty: Number(row.submitted_qty) || 0,
      compQty: Number(row.comp_qty) || 0,
      note: row.note || ''
    })
    itemsByOrder.set(row.order_id, items)
  })

  const submissionItems = new Map()
  queryAll(
    'SELECT submission_id, dish_id, name, price, unit, qty, note FROM order_submission_items ORDER BY id'
  ).forEach((row) => {
    const list = submissionItems.get(row.submission_id) || []
    list.push({
      dishId: row.dish_id,
      name: row.name,
      price: Number(row.price) || 0,
      unit: row.unit || '份',
      qty: Number(row.qty) || 0,
      note: row.note || ''
    })
    submissionItems.set(row.submission_id, list)
  })

  const submissionsByOrder = new Map()
  queryAll(
    'SELECT id, order_id, seq, kind, submitted_at FROM order_submissions ORDER BY seq, rowid'
  ).forEach((row) => {
    const list = submissionsByOrder.get(row.order_id) || []
    list.push({
      id: row.id,
      seq: Number(row.seq) || list.length + 1,
      kind: row.kind || 'order',
      at: row.submitted_at || '',
      items: submissionItems.get(row.id) || []
    })
    submissionsByOrder.set(row.order_id, list)
  })

  const orders = queryAll(
    `SELECT id, order_no, table_id, table_name, status, discount_rate, subtotal, comp_amount,
            discount_amount, total, remark, submitted_at, payment_method, received, change_amount,
            created_at, updated_at, settled_at, cancelled_at, refunded_at
     FROM orders ORDER BY rowid DESC`
  ).map((row) => {
    const order = {
      id: row.id,
      no: row.order_no || '',
      tableId: row.table_id || '',
      tableName: row.table_name || '',
      items: itemsByOrder.get(row.id) || [],
      status: row.status,
      discountRate: Number(row.discount_rate),
      subtotal: Number(row.subtotal) || 0,
      compAmount: Number(row.comp_amount) || 0,
      discountAmount: Number(row.discount_amount) || 0,
      total: Number(row.total) || 0,
      remark: row.remark || '',
      submittedAt: row.submitted_at || '',
      submissions: submissionsByOrder.get(row.id) || []
    }
    if (row.payment_method) order.paymentMethod = row.payment_method
    if (row.received !== null && row.received !== undefined) order.received = Number(row.received)
    if (row.change_amount !== null && row.change_amount !== undefined) {
      order.change = Number(row.change_amount)
    }
    if (row.created_at) order.createdAt = row.created_at
    if (row.updated_at) order.updatedAt = row.updated_at
    if (row.settled_at) order.settledAt = row.settled_at
    if (row.cancelled_at) order.cancelledAt = row.cancelled_at
    if (row.refunded_at) order.refundedAt = row.refunded_at
    return order
  })

  return { version: 1, settings, users, roles, expenses, categories, dishes, areas, tables, orders }
}

function persist() {
  const bytes = Buffer.from(database.export())
  const tmpFile = `${dbFilePath}.tmp`
  fs.mkdirSync(path.dirname(dbFilePath), { recursive: true })
  fs.writeFileSync(tmpFile, bytes)
  fs.renameSync(tmpFile, dbFilePath)
}

function saveData(payload) {
  assertOpen()
  const data = payload || {}

  database.run('BEGIN')
  try {
    database.run('DELETE FROM order_submission_items')
    database.run('DELETE FROM order_submissions')
    database.run('DELETE FROM order_items')
    database.run('DELETE FROM orders')
    database.run('DELETE FROM dishes')
    database.run('DELETE FROM categories')
    database.run('DELETE FROM areas')
    database.run('DELETE FROM tables')
    database.run('DELETE FROM settings')
    database.run('DELETE FROM users')
    database.run('DELETE FROM roles')
    database.run('DELETE FROM expenses')

    const insertRole = database.prepare(
      'INSERT INTO roles (id, name, menus, permissions, builtin, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    for (const role of data.roles || []) {
      insertRole.run([
        String(role.id),
        String(role.name || ''),
        JSON.stringify(Array.isArray(role.menus) ? role.menus : []),
        JSON.stringify(Array.isArray(role.permissions) ? role.permissions : []),
        role.builtin ? 1 : 0,
        String(role.createdAt || '')
      ])
    }
    insertRole.free()

    const insertExpense = database.prepare(
      'INSERT INTO expenses (id, date, category, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    for (const expense of data.expenses || []) {
      insertExpense.run([
        String(expense.id),
        String(expense.date || ''),
        String(expense.category || '其他'),
        Number(expense.amount) || 0,
        String(expense.note || ''),
        String(expense.createdAt || '')
      ])
    }
    insertExpense.free()

    const insertUser = database.prepare(
      'INSERT INTO users (id, username, name, role, password, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    for (const user of data.users || []) {
      insertUser.run([
        String(user.id),
        String(user.username ?? ''),
        String(user.name ?? ''),
        String(user.role || 'waiter'),
        String(user.password || ''),
        user.active === false ? 0 : 1,
        String(user.createdAt || '')
      ])
    }
    insertUser.free()

    const insertCategory = database.prepare('INSERT INTO categories (id, name) VALUES (?, ?)')
    for (const category of data.categories || []) {
      insertCategory.run([String(category.id), String(category.name ?? '')])
    }
    insertCategory.free()

    const insertDish = database.prepare(
      `INSERT INTO dishes (id, category_id, name, price, unit, description, available, image)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const dish of data.dishes || []) {
      insertDish.run([
        String(dish.id),
        String(dish.categoryId ?? ''),
        String(dish.name ?? ''),
        Number(dish.price) || 0,
        String(dish.unit || '份'),
        String(dish.desc ?? ''),
        dish.available === false ? 0 : 1,
        String(dish.image || '')
      ])
    }
    insertDish.free()

    const insertArea = database.prepare('INSERT INTO areas (id, name) VALUES (?, ?)')
    for (const area of data.areas || []) {
      insertArea.run([String(area.id), String(area.name ?? '')])
    }
    insertArea.free()

    const insertTable = database.prepare(
      `INSERT INTO tables (
         id, name, area, seats, reserved, reserved_by, reserved_phone, reserved_note, reserved_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const table of data.tables || []) {
      const reservation = table.reservation || {}
      insertTable.run([
        String(table.id),
        String(table.name ?? ''),
        String(table.area || '默认区域'),
        Number(table.seats) || 4,
        table.reserved ? 1 : 0,
        String(reservation.guest || ''),
        String(reservation.phone || ''),
        String(reservation.note || ''),
        String(reservation.createdAt || '')
      ])
    }
    insertTable.free()

    const insertOrder = database.prepare(
      `INSERT INTO orders (
         id, order_no, table_id, table_name, status, discount_rate, subtotal, comp_amount, discount_amount,
         total, remark, submitted_at, payment_method, received, change_amount, created_at, updated_at,
         settled_at, cancelled_at, refunded_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertItem = database.prepare(
      `INSERT INTO order_items (order_id, dish_id, name, price, unit, qty, submitted_qty, comp_qty, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertSubmission = database.prepare(
      'INSERT INTO order_submissions (id, order_id, seq, kind, submitted_at) VALUES (?, ?, ?, ?, ?)'
    )
    const insertSubmissionItem = database.prepare(
      `INSERT INTO order_submission_items (submission_id, dish_id, name, price, unit, qty, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    for (const order of data.orders || []) {
      insertOrder.run([
        String(order.id),
        String(order.no ?? ''),
        String(order.tableId ?? ''),
        String(order.tableName ?? ''),
        String(order.status || 'open'),
        Number(order.discountRate ?? 100),
        Number(order.subtotal) || 0,
        Number(order.compAmount) || 0,
        Number(order.discountAmount) || 0,
        Number(order.total) || 0,
        String(order.remark ?? ''),
        order.submittedAt ? String(order.submittedAt) : null,
        order.paymentMethod ? String(order.paymentMethod) : null,
        order.received === undefined || order.received === null ? null : Number(order.received),
        order.change === undefined || order.change === null ? null : Number(order.change),
        order.createdAt ? String(order.createdAt) : null,
        order.updatedAt ? String(order.updatedAt) : null,
        order.settledAt ? String(order.settledAt) : null,
        order.cancelledAt ? String(order.cancelledAt) : null,
        order.refundedAt ? String(order.refundedAt) : null
      ])
      for (const item of order.items || []) {
        insertItem.run([
          String(order.id),
          String(item.dishId ?? ''),
          String(item.name ?? ''),
          Number(item.price) || 0,
          String(item.unit || '份'),
          Number(item.qty) || 0,
          Number(item.submittedQty) || 0,
          Number(item.compQty) || 0,
          String(item.note ?? '')
        ])
      }
      const submissions = Array.isArray(order.submissions) ? order.submissions : []
      submissions.forEach((submission, index) => {
        const submissionId = String(submission.id || `${order.id}_sub_${index + 1}`)
        insertSubmission.run([
          submissionId,
          String(order.id),
          Number(submission.seq) || index + 1,
          String(submission.kind || 'order'),
          submission.at ? String(submission.at) : null
        ])
        for (const item of submission.items || []) {
          insertSubmissionItem.run([
            submissionId,
            String(item.dishId ?? ''),
            String(item.name ?? ''),
            Number(item.price) || 0,
            String(item.unit || '份'),
            Number(item.qty) || 0,
            String(item.note ?? '')
          ])
        }
      })
    }
    insertOrder.free()
    insertItem.free()
    insertSubmission.free()
    insertSubmissionItem.free()

    const insertSetting = database.prepare('INSERT INTO settings (key, value) VALUES (?, ?)')
    insertSetting.run(['_initialized', '1'])
    for (const [key, value] of Object.entries(data.settings || {})) {
      insertSetting.run([String(key), String(value ?? '')])
    }
    insertSetting.free()

    database.run('COMMIT')
  } catch (err) {
    try {
      database.run('ROLLBACK')
    } catch {
      // ignore rollback failure
    }
    throw err
  }

  persist()
}

function closeDatabase() {
  try {
    database?.close()
  } catch {
    // ignore close failure
  }
  database = null
}

module.exports = {
  openDatabase,
  loadData,
  saveData,
  closeDatabase,
  getDatabasePath: () => dbFilePath
}
