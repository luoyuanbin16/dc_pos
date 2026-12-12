import { createRouter, createWebHashHistory } from 'vue-router'
import TablesView from './views/TablesView.vue'
import TableManageView from './views/TableManageView.vue'
import MenuView from './views/MenuView.vue'
import OrderView from './views/OrderView.vue'
import CheckoutView from './views/CheckoutView.vue'
import StatsView from './views/StatsView.vue'
import CostView from './views/CostView.vue'
import SettingsView from './views/SettingsView.vue'
import UsersView from './views/UsersView.vue'
import LoginView from './views/LoginView.vue'
import { auth, whenReady, roleCanAccess, firstAllowedPath } from './store'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/login', component: LoginView, meta: { public: true } },
    { path: '/', redirect: '/tables' },
    { path: '/tables', component: TablesView, meta: { nav: 'tables' } },
    { path: '/tables-manage', component: TableManageView, meta: { nav: 'table-manage' } },
    { path: '/menu', component: MenuView, meta: { nav: 'menu' } },
    { path: '/order/:tableId', component: OrderView, meta: { nav: 'tables' } },
    { path: '/checkout', component: CheckoutView, meta: { nav: 'checkout' } },
    { path: '/stats', component: StatsView, meta: { nav: 'stats' } },
    { path: '/cost', component: CostView, meta: { nav: 'cost' } },
    { path: '/users', component: UsersView, meta: { nav: 'users' } },
    { path: '/settings', component: SettingsView, meta: { nav: 'settings' } },
    { path: '/:pathMatch(.*)*', redirect: '/tables' }
  ],
  scrollBehavior: () => ({ top: 0 })
})

router.beforeEach(async (to) => {
  await whenReady()
  if (to.meta.public) {
    return auth.user ? firstAllowedPath(auth.user.role) : true
  }
  if (!auth.user) return '/login'
  const navKey = to.meta.nav
  if (navKey && !roleCanAccess(auth.user.role, navKey)) {
    return firstAllowedPath(auth.user.role)
  }
  return true
})

export default router
