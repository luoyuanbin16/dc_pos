<script setup>
import { computed, reactive, ref } from 'vue'
import Icon from '../components/Icon.vue'
import AppModal from '../components/AppModal.vue'
import {
  db,
  addCategory,
  renameCategory,
  removeCategory,
  moveCategory,
  swapDishOrder,
  createDish,
  updateDish,
  removeDish,
  toggleDishAvailability
} from '../store'
import { money, avatarColor, dishImageSrc } from '../lib/utils'

const keyword = ref('')
const activeCategory = ref('all')
const newCategory = ref('')
const renamingId = ref('')
const renameText = ref('')
const sorting = ref(false)
const dishSorting = ref(false)
const dishModal = ref(false)
const formError = ref('')

const form = reactive({
  id: '',
  categoryId: '',
  name: '',
  price: '',
  unit: '份',
  desc: '',
  available: true,
  image: ''
})

const fileInput = ref(null)

async function pickImage() {
  formError.value = ''
  if (window.posApi?.pickImage) {
    const result = await window.posApi.pickImage()
    if (result?.canceled) return
    if (!result?.ok) {
      formError.value = result?.message || '选择图片失败'
      return
    }
    form.image = result.fileName
    return
  }
  fileInput.value?.click()
}

function onFileChange(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (file.size > 8 * 1024 * 1024) {
    formError.value = '图片大小不能超过 8MB'
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    form.image = String(reader.result || '')
    formError.value = ''
  }
  reader.readAsDataURL(file)
}

const categoriesWithCount = computed(() =>
  db.categories.map((c) => ({
    ...c,
    count: db.dishes.filter((d) => d.categoryId === c.id).length
  }))
)

const totalDishes = computed(() => db.dishes.length)

const filteredDishes = computed(() => {
  const kw = keyword.value.trim()
  return db.dishes.filter((d) => {
    if (activeCategory.value !== 'all' && d.categoryId !== activeCategory.value) return false
    if (!kw) return true
    return d.name.includes(kw) || (d.desc || '').includes(kw)
  })
})

function categoryName(id) {
  return db.categories.find((c) => c.id === id)?.name || '未分类'
}

function addCat() {
  if (!addCategory(newCategory.value)) {
    alert('请输入分类名称')
    return
  }
  newCategory.value = ''
}

function startRename(category) {
  renamingId.value = category.id
  renameText.value = category.name
}

function confirmRename() {
  if (!renamingId.value) return
  renameCategory(renamingId.value, renameText.value)
  renamingId.value = ''
}

function deleteCategory(category) {
  if (category.count > 0) {
    alert('该分类下还有菜品，请先移动或删除菜品')
    return
  }
  if (confirm(`确定删除分类「${category.name}」吗？`)) {
    removeCategory(category.id)
    if (activeCategory.value === category.id) activeCategory.value = 'all'
  }
}

function moveCat(category, delta) {
  moveCategory(category.id, delta)
}

function moveDishRow(dish, delta) {
  const list = filteredDishes.value
  const index = list.findIndex((d) => d.id === dish.id)
  const target = index + delta
  if (index === -1 || target < 0 || target >= list.length) return
  swapDishOrder(dish.id, list[target].id)
}

function openCreate() {
  Object.assign(form, {
    id: '',
    categoryId: db.categories[0]?.id || '',
    name: '',
    price: '',
    unit: '份',
    desc: '',
    available: true,
    image: ''
  })
  formError.value = ''
  dishModal.value = true
}

function openEdit(dish) {
  Object.assign(form, {
    id: dish.id,
    categoryId: dish.categoryId,
    name: dish.name,
    price: dish.price,
    unit: dish.unit,
    desc: dish.desc,
    available: dish.available,
    image: dish.image || ''
  })
  formError.value = ''
  dishModal.value = true
}

function saveDish() {
  const name = form.name.trim()
  const price = Number(form.price)
  if (!name) {
    formError.value = '请输入菜品名称'
    return
  }
  if (!form.categoryId) {
    formError.value = '请选择菜品分类'
    return
  }
  if (!Number.isFinite(price) || price <= 0) {
    formError.value = '请输入大于 0 的售价'
    return
  }
  const payload = {
    categoryId: form.categoryId,
    name,
    price,
    unit: form.unit.trim() || '份',
    desc: form.desc.trim(),
    available: form.available,
    image: form.image
  }
  if (form.id) updateDish(form.id, payload)
  else createDish(payload)
  dishModal.value = false
}

function deleteDish(dish) {
  const inOpenOrder = db.orders.some(
    (o) => o.status === 'open' && o.items.some((it) => it.dishId === dish.id)
  )
  const tip = inOpenOrder ? '\n该菜品存在未结账订单，删除后订单仍保留菜品名称与价格。' : ''
  if (confirm(`确定删除菜品「${dish.name}」吗？${tip}`)) removeDish(dish.id)
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1>菜单管理</h1>
        <p class="sub">维护菜品分类、价格与售卖状态，修改后点餐页面即时生效</p>
      </div>
      <div class="head-actions">
        <button class="btn primary" type="button" @click="openCreate">
          <Icon name="plus" />
          新增菜品
        </button>
      </div>
    </div>

    <div class="menu-layout">
      <aside class="panel cat-panel">
        <div class="panel-head">
          <div class="panel-title">菜品分类</div>
          <div class="cat-head-actions">
            <span class="muted">{{ db.categories.length }} 个</span>
            <button class="mini-btn" type="button" @click="sorting = !sorting">
              {{ sorting ? '完成' : '排序' }}
            </button>
          </div>
        </div>

        <div class="cat-list">
          <div
            class="cat-item"
            :class="{ active: activeCategory === 'all' }"
            @click="activeCategory = 'all'"
          >
            <span class="cat-name">全部菜品</span>
            <span class="cat-count">{{ totalDishes }}</span>
          </div>

          <div v-for="(c, index) in categoriesWithCount" :key="c.id">
            <div v-if="renamingId === c.id" class="cat-rename">
              <input
                v-model="renameText"
                class="input sm"
                @keyup.enter="confirmRename"
                @keyup.esc="renamingId = ''"
              />
              <button class="icon-btn" type="button" @click="confirmRename">
                <Icon name="check" />
              </button>
              <button class="icon-btn" type="button" @click="renamingId = ''">
                <Icon name="close" />
              </button>
            </div>
            <div
              v-else
              class="cat-item"
              :class="{ active: activeCategory === c.id }"
              @click="activeCategory = c.id"
            >
              <span class="cat-name">{{ c.name }}</span>
              <span v-if="!sorting" class="cat-count">{{ c.count }}</span>
              <span v-if="sorting" class="cat-move">
                <button
                  class="icon-btn"
                  type="button"
                  title="上移"
                  :disabled="index === 0"
                  @click.stop="moveCat(c, -1)"
                >
                  <Icon name="arrow-up" />
                </button>
                <button
                  class="icon-btn"
                  type="button"
                  title="下移"
                  :disabled="index === categoriesWithCount.length - 1"
                  @click.stop="moveCat(c, 1)"
                >
                  <Icon name="arrow-down" />
                </button>
              </span>
              <span v-else class="cat-actions">
                <button class="icon-btn" type="button" title="重命名" @click.stop="startRename(c)">
                  <Icon name="edit" />
                </button>
                <button class="icon-btn danger" type="button" title="删除" @click.stop="deleteCategory(c)">
                  <Icon name="trash" />
                </button>
              </span>
            </div>
          </div>
        </div>

        <div class="cat-add">
          <input
            v-model="newCategory"
            class="input"
            placeholder="新分类名称"
            @keyup.enter="addCat"
          />
          <button class="btn sm" type="button" @click="addCat">
            <Icon name="plus" />
          </button>
        </div>
      </aside>

      <section class="panel dishes-panel">
        <div class="toolbar">
          <div class="search-box">
            <Icon name="search" />
            <input v-model="keyword" placeholder="搜索菜品名称或描述" />
          </div>
          <div class="toolbar-right">
            <span class="muted">共 {{ filteredDishes.length }} 道菜</span>
            <button class="mini-btn" type="button" @click="dishSorting = !dishSorting">
              {{ dishSorting ? '完成' : '排序' }}
            </button>
          </div>
        </div>

        <div v-if="filteredDishes.length" class="dish-table">
          <div class="dt-head">
            <span>菜品</span>
            <span>分类</span>
            <span class="ta-r">售价</span>
            <span class="ta-c">状态</span>
            <span class="ta-r">操作</span>
          </div>
          <div
            v-for="(d, index) in filteredDishes"
            :key="d.id"
            class="dt-row"
            :class="{ off: !d.available }"
          >
            <div class="dt-dish">
              <div class="dish-avatar" :style="{ background: avatarColor(d.name) }">
                <span class="avatar-fallback">{{ d.name.slice(0, 1) }}</span>
                <img
                  v-if="d.image"
                  :src="dishImageSrc(d.image)"
                  alt=""
                  @error="$event.target.remove()"
                />
              </div>
              <div class="dt-text">
                <div class="dt-name">{{ d.name }}</div>
                <div class="dt-desc">{{ d.desc || '暂无描述' }}</div>
              </div>
            </div>
            <span class="dt-cat">{{ categoryName(d.categoryId) }}</span>
            <span class="dt-price ta-r">
              ¥{{ money(d.price) }}<em>/{{ d.unit }}</em>
            </span>
            <span class="ta-c">
              <button
                class="switch"
                type="button"
                :class="{ on: d.available }"
                :disabled="dishSorting"
                :title="d.available ? '点击停售' : '点击上架'"
                @click="toggleDishAvailability(d.id)"
              >
                <i></i>
              </button>
            </span>
            <span class="dt-actions">
              <template v-if="dishSorting">
                <button
                  class="icon-btn"
                  type="button"
                  title="上移"
                  :disabled="index === 0"
                  @click="moveDishRow(d, -1)"
                >
                  <Icon name="arrow-up" />
                </button>
                <button
                  class="icon-btn"
                  type="button"
                  title="下移"
                  :disabled="index === filteredDishes.length - 1"
                  @click="moveDishRow(d, 1)"
                >
                  <Icon name="arrow-down" />
                </button>
              </template>
              <template v-else>
                <button class="icon-btn" type="button" title="编辑" @click="openEdit(d)">
                  <Icon name="edit" />
                </button>
                <button class="icon-btn danger" type="button" title="删除" @click="deleteDish(d)">
                  <Icon name="trash" />
                </button>
              </template>
            </span>
          </div>
        </div>
        <div v-else class="empty-block">暂无菜品，点击右上角「新增菜品」创建</div>
      </section>
    </div>

    <AppModal
      v-if="dishModal"
      :title="form.id ? '编辑菜品' : '新增菜品'"
      @close="dishModal = false"
    >
      <div class="form-grid">
        <label class="field span-2">
          <span>菜品名称</span>
          <input v-model="form.name" class="input" placeholder="如：招牌红烧肉" />
        </label>
        <label class="field">
          <span>所属分类</span>
          <select v-model="form.categoryId" class="input">
            <option v-for="c in db.categories" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </label>
        <label class="field">
          <span>售价（元）</span>
          <input v-model="form.price" class="input" type="number" min="0" step="0.01" />
        </label>
        <label class="field">
          <span>单位</span>
          <input v-model="form.unit" class="input" placeholder="份 / 碗 / 杯" />
        </label>
        <div class="field">
          <span>是否在售</span>
          <div class="switch-line">
            <button
              class="switch"
              type="button"
              :class="{ on: form.available }"
              @click="form.available = !form.available"
            >
              <i></i>
            </button>
            <span class="muted">{{ form.available ? '在售' : '停售' }}</span>
          </div>
        </div>
        <div class="field span-2">
          <span>菜品图片</span>
          <div class="image-picker">
            <div class="image-preview">
              <img v-if="form.image" :src="dishImageSrc(form.image)" alt="" />
              <span v-else class="muted">暂无图片</span>
            </div>
            <div class="image-actions">
              <button class="btn sm" type="button" @click="pickImage">
                <Icon name="plus" />
                选择图片
              </button>
              <button
                v-if="form.image"
                class="btn sm danger-ghost"
                type="button"
                @click="form.image = ''"
              >
                移除图片
              </button>
              <span class="muted image-tip">支持 JPG / PNG / WEBP，单张不超过 8MB</span>
            </div>
          </div>
          <input
            ref="fileInput"
            class="hidden-file"
            type="file"
            accept="image/*"
            @change="onFileChange"
          />
        </div>
        <label class="field span-2">
          <span>菜品描述</span>
          <textarea
            v-model="form.desc"
            class="input"
            rows="3"
            placeholder="口味、特色等（选填）"
          ></textarea>
        </label>
      </div>
      <p v-if="formError" class="form-error">{{ formError }}</p>
      <template #footer>
        <button class="btn" type="button" @click="dishModal = false">取消</button>
        <button class="btn primary" type="button" @click="saveDish">保存</button>
      </template>
    </AppModal>
  </div>
</template>
