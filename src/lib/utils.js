export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

export function money(value) {
  return (Number(value) || 0).toFixed(2)
}

export function pad2(value) {
  return String(value).padStart(2, '0')
}

export function dateKey(value = new Date()) {
  const d = value instanceof Date ? value : new Date(value)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

// 规范化营业日结算时间点（HH:MM），非法值回退为 00:00
export function normalizeCutoff(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim())
  if (!match) return '00:00'
  const hour = Math.min(23, Math.max(0, Number(match[1])))
  const minute = Math.min(59, Math.max(0, Number(match[2])))
  return `${pad2(hour)}:${pad2(minute)}`
}

// 营业日：结算时间点之前的时间归入前一天
export function businessDateKey(value = new Date(), cutoff = '00:00') {
  const d = value instanceof Date ? value : new Date(value)
  const [hour, minute] = normalizeCutoff(cutoff).split(':').map(Number)
  return dateKey(new Date(d.getTime() - (hour * 60 + minute) * 60000))
}

export function fmtTime(value) {
  if (!value) return '--:--'
  const d = new Date(value)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function fmtDateTime(value) {
  if (!value) return '-'
  const d = new Date(value)
  return `${dateKey(d)} ${fmtTime(d)}`
}

export function addDays(key, days) {
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  date.setDate(date.getDate() + days)
  return dateKey(date)
}

export function formatRate(rate) {
  const r = Number(rate)
  if (!Number.isFinite(r) || r >= 100) return '无折扣'
  return `${(r / 10).toFixed(r % 10 === 0 ? 0 : 1)} 折`
}

const AVATAR_COLORS = ['#e2602c', '#3f74e0', '#1a9c6e', '#9a5bd6', '#d19a1e', '#cf4a7c', '#2f9bb3']

export function avatarColor(text) {
  let hash = 0
  for (const char of String(text || '')) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

export function dishImageSrc(image) {
  if (!image) return ''
  if (image.startsWith('data:')) return image
  return `pos-img://image/${encodeURIComponent(image)}`
}
