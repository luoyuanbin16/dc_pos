export const NAV_ITEMS = [
  { key: 'tables', to: '/tables', label: '餐桌点餐', icon: 'grid' },
  { key: 'menu', to: '/menu', label: '菜单管理', icon: 'book' },
  { key: 'table-manage', to: '/tables-manage', label: '餐桌管理', icon: 'table' },
  { key: 'checkout', to: '/checkout', label: '收银结账', icon: 'cash' },
  { key: 'stats', to: '/stats', label: '营业统计', icon: 'chart' },
  { key: 'cost', to: '/cost', label: '成本统计', icon: 'cost' },
  { key: 'users', to: '/users', label: '用户与权限', icon: 'users' },
  { key: 'settings', to: '/settings', label: '系统设置', icon: 'settings' }
]

export function orderedNavItems(order) {
  const byKey = new Map(NAV_ITEMS.map((item) => [item.key, item]))
  const list = []
  ;(Array.isArray(order) ? order : []).forEach((key) => {
    const item = byKey.get(key)
    if (item && !list.includes(item)) list.push(item)
  })
  NAV_ITEMS.forEach((item) => {
    if (!list.includes(item)) list.push(item)
  })
  return list
}
