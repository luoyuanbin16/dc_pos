import { money, fmtDateTime, formatRate } from './utils'

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch])
}

function sheetWidth(settings) {
  return String(settings.receiptWidth) === '58' ? 58 : 80
}

function wrapHtml({ settings, title, body }) {
  const width = sheetWidth(settings)
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
  @page { size: ${width}mm auto; margin: 0; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 4mm;
    width: ${width}mm;
    font-family: "Microsoft YaHei", "PingFang SC", "Courier New", monospace;
    font-size: 12px;
    line-height: 1.6;
    color: #111;
  }
  .center { text-align: center; }
  .store { font-size: 16px; font-weight: 700; letter-spacing: 1px; }
  .sub { font-size: 10px; color: #555; margin-top: 2px; }
  .title { text-align: center; font-size: 13px; font-weight: 700; letter-spacing: 2px; margin-top: 6px; }
  .sep { border-top: 1px dashed #999; margin: 8px 0; }
  .meta { display: flex; justify-content: space-between; font-size: 11px; gap: 8px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { font-size: 11.5px; padding: 2px 0; text-align: left; vertical-align: top; }
  th { color: #666; font-weight: 400; border-bottom: 1px dashed #ccc; }
  .qty { width: 34px; text-align: right; }
  .amt { width: 58px; text-align: right; }
  .line { display: flex; justify-content: space-between; font-size: 11.5px; }
  .total { display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; }
  .foot { text-align: center; font-size: 10px; color: #555; margin-top: 6px; }
</style>
</head>
<body>
  <div class="center store">${esc(settings.storeName || '门店')}</div>
  <div class="center sub">${esc(settings.address || '')}${settings.phone ? ` · ${esc(settings.phone)}` : ''}</div>
  ${body}
</body>
</html>`
}

function metaRow(left, right) {
  return `<div class="meta"><span>${esc(left)}</span><span>${esc(right)}</span></div>`
}

function itemTable(items) {
  const rows = items
    .map(
      (it) => `<tr>
        <td class="name">${esc(it.name)}${it.note ? `（${esc(it.note)}）` : ''}</td>
        <td class="qty">×${Number(it.qty) || 0}</td>
        <td class="amt">${money((Number(it.price) || 0) * (Number(it.qty) || 0))}</td>
      </tr>`
    )
    .join('')
  return `<table>
    <thead><tr><th>菜品</th><th class="qty">数量</th><th class="amt">金额</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`
}

function itemCount(items) {
  return items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0)
}

function printedAtLine() {
  return `<div class="foot">打印时间 ${fmtDateTime(new Date())}</div>`
}

// 点菜单 / 加菜单
export function buildTicketHtml({ settings = {}, order = {}, items = [], kind = 'order' }) {
  const title = kind === 'add' ? '加菜单' : '点菜单'
  const total = items.reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.qty) || 0), 0)
  const body = `
  <div class="title">${title}</div>
  <div class="sep"></div>
  ${metaRow(`单号 ${order.no || '-'}`, `桌台 ${order.tableName || '-'}`)}
  ${metaRow(`开台 ${fmtDateTime(order.createdAt)}`, `共 ${itemCount(items)} 份`)}
  <div class="sep"></div>
  ${itemTable(items)}
  <div class="sep"></div>
  <div class="total"><span>本单合计</span><span>¥${money(total)}</span></div>
  <div class="sep"></div>
  <div class="foot">${esc(settings.receiptFooter || '点菜单不作为结账凭证，结账请至收银台')}</div>
  ${printedAtLine()}`
  return wrapHtml({ settings, title, body })
}

// 结账小票
export function buildReceiptHtml({ settings = {}, order = {}, paymentText = '' }) {
  const items = order.items || []
  const body = `
  <div class="title">结账小票</div>
  <div class="sep"></div>
  ${metaRow(`单号 ${order.no || '-'}`, `桌台 ${order.tableName || '-'}`)}
  ${metaRow(fmtDateTime(order.settledAt || order.createdAt), paymentText || '')}
  <div class="sep"></div>
  ${itemTable(items)}
  <div class="sep"></div>
  <div class="line"><span>小计</span><span>¥${money(order.subtotal)}</span></div>
  ${
    Number(order.compAmount) > 0
      ? `<div class="line"><span>免单</span><span>-¥${money(order.compAmount)}</span></div>`
      : ''
  }
  ${
    Number(order.discountAmount) > 0
      ? `<div class="line"><span>优惠（${formatRate(order.discountRate)}）</span><span>-¥${money(order.discountAmount)}</span></div>`
      : ''
  }
  <div class="line total"><span>应收</span><span>¥${money(order.total)}</span></div>
  <div class="line"><span>实收</span><span>¥${money(order.received)}</span></div>
  ${
    Number(order.change) > 0
      ? `<div class="line"><span>找零</span><span>¥${money(order.change)}</span></div>`
      : ''
  }
  <div class="sep"></div>
  <div class="foot">${esc(settings.receiptFooter || '谢谢惠顾，欢迎再次光临')}</div>
  ${printedAtLine()}`
  return wrapHtml({ settings, title: '结账小票', body })
}

export function receiptPrintOptions(settings = {}) {
  return {
    printerName: String(settings.printerName || ''),
    silent: String(settings.silentPrint) === '1'
  }
}

// Electron 走主进程打印；浏览器调试时新开窗口调用系统打印
export async function printTicketHtml(html, options = {}) {
  if (window.posApi?.printHtml) {
    return window.posApi.printHtml(html, options)
  }
  const win = window.open('', '_blank', 'width=420,height=640')
  if (!win) return { ok: false, message: '浏览器拦截了打印窗口，请允许弹出窗口' }
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.focus()
  setTimeout(() => win.print(), 300)
  return { ok: true }
}
