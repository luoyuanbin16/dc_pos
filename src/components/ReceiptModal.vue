<script setup>
import { ref } from 'vue'
import { db, paymentLabel } from '../store'
import { money, fmtDateTime, formatRate } from '../lib/utils'
import { buildReceiptHtml, printTicketHtml, receiptPrintOptions } from '../lib/receipt'
import Icon from './Icon.vue'

const props = defineProps({
  order: { type: Object, required: true }
})

const emit = defineEmits(['close'])

const printing = ref(false)
const printMessage = ref('')

async function print() {
  printing.value = true
  printMessage.value = ''
  try {
    const html = buildReceiptHtml({
      settings: db.settings,
      order: props.order,
      paymentText: paymentLabel(props.order.paymentMethod)
    })
    const result = await printTicketHtml(html, receiptPrintOptions(db.settings))
    printMessage.value = result?.ok === false ? result.message || '打印失败' : '已发送到打印机'
  } catch (err) {
    printMessage.value = err.message || '打印失败'
  } finally {
    printing.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="modal-mask">
      <div class="modal receipt-modal">
        <div class="modal-head no-print">
          <h3>结账小票</h3>
          <button class="icon-btn" type="button" @click="emit('close')">
            <Icon name="close" />
          </button>
        </div>

        <div class="modal-body receipt-wrap">
          <div id="receipt-print" class="receipt">
            <div class="r-store">{{ db.settings.storeName }}</div>
            <div class="r-sub">{{ db.settings.address }} · {{ db.settings.phone }}</div>
            <div class="r-sep"></div>
            <div class="r-meta">
              <span>单号 {{ order.no }}</span>
              <span>桌台 {{ order.tableName }}</span>
            </div>
            <div class="r-meta">
              <span>{{ fmtDateTime(order.settledAt || order.createdAt) }}</span>
              <span>{{ paymentLabel(order.paymentMethod) }}</span>
            </div>
            <div class="r-sep"></div>
            <div class="r-row r-th">
              <span>菜品</span>
              <span>数量</span>
              <span>金额</span>
            </div>
            <div v-for="item in order.items" :key="item.dishId" class="r-row">
              <span class="r-name">
                {{ item.name }}
                <em v-if="item.note">（{{ item.note }}）</em>
              </span>
              <span>×{{ item.qty }}</span>
              <span>{{ money(item.price * item.qty) }}</span>
            </div>
            <div class="r-sep"></div>
            <div class="r-line">
              <span>小计</span>
              <span>¥{{ money(order.subtotal) }}</span>
            </div>
            <div v-if="order.discountAmount > 0" class="r-line">
              <span>优惠（{{ formatRate(order.discountRate) }}）</span>
              <span>-¥{{ money(order.discountAmount) }}</span>
            </div>
            <div class="r-line r-total">
              <span>应收</span>
              <span>¥{{ money(order.total) }}</span>
            </div>
            <div class="r-line">
              <span>实收</span>
              <span>¥{{ money(order.received) }}</span>
            </div>
            <div v-if="order.change > 0" class="r-line">
              <span>找零</span>
              <span>¥{{ money(order.change) }}</span>
            </div>
            <div class="r-sep"></div>
            <div class="r-foot">{{ db.settings.receiptFooter || '谢谢惠顾，欢迎再次光临' }}</div>
          </div>
        </div>

        <div class="modal-foot no-print">
          <span v-if="printMessage" class="print-message">{{ printMessage }}</span>
          <button class="btn" type="button" @click="emit('close')">关闭</button>
          <button class="btn primary" type="button" :disabled="printing" @click="print">
            <Icon name="print" />
            {{ printing ? '打印中…' : '打印小票' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
