<script setup>
import { computed, ref } from 'vue'
import AppModal from './AppModal.vue'
import { money } from '../lib/utils'

const props = defineProps({
  item: { type: Object, required: true }
})

const emit = defineEmits(['close', 'confirm'])

const max = computed(() => Math.max(1, Number(props.item.submittedQty) || 1))
const qty = ref(1)

function setQty(value) {
  qty.value = Math.min(max.value, Math.max(1, Math.floor(Number(value) || 1)))
}

function confirm() {
  emit('confirm', qty.value)
}
</script>

<template>
  <AppModal title="退菜减量" width="420px" @close="emit('close')">
    <div class="reduce-box">
      <div class="reduce-dish">
        <span class="reduce-name">{{ item.name }}</span>
        <span class="muted">
          已下单 {{ item.submittedQty }} 份 · ¥{{ money(item.price) }}/份
        </span>
      </div>
      <div class="reduce-control">
        <button class="step-btn" type="button" :disabled="qty <= 1" @click="setQty(qty - 1)">
          −
        </button>
        <input
          v-model.number="qty"
          class="input reduce-input"
          type="number"
          min="1"
          :max="max"
          @change="setQty(qty)"
        />
        <button class="step-btn" type="button" :disabled="qty >= max" @click="setQty(qty + 1)">
          +
        </button>
        <button class="chip" type="button" @click="setQty(max)">全部</button>
      </div>
      <p class="muted">
        本次减少 {{ qty }} 份，减少金额 ¥{{ money(item.price * qty) }}，将写入点菜记录。
      </p>
    </div>
    <template #footer>
      <button class="btn" type="button" @click="emit('close')">取消</button>
      <button class="btn primary" type="button" @click="confirm">确认减量</button>
    </template>
  </AppModal>
</template>
