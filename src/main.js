import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { initStore } from './store'
import { initUpdater } from './lib/updater'
import './styles.css'

initStore()
initUpdater()

createApp(App).use(router).mount('#app')
