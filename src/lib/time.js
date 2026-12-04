const TZ = 'Asia/Ho_Chi_Minh'

const timeFmt = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour12: false,
  timeZone: TZ,
})

const dayFmt = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: TZ,
})

// "14:05 27/11/2026"
export const fmtTime = (iso) => (iso ? timeFmt.format(new Date(iso)) : '')
export const fmtDay = (iso) => (iso ? dayFmt.format(new Date(iso)) : '')

// "2026-11-27" theo giờ Việt Nam — khớp value của <input type="date">.
const keyFmt = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: TZ,
})
export const dayKey = (iso) => (iso ? keyFmt.format(new Date(iso)) : '')

// Thứ 2 của tuần chứa ngày yyyy-mm-dd, tính thuần lịch (không lệ thuộc timezone máy).
export function weekKeyOf(value) {
  const d = new Date(`${value}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

// Chỉ cho chọn trong tuần hiện tại: thứ 2 → chủ nhật.
export function currentWeekBounds() {
  const min = weekKeyOf(dayKey(new Date().toISOString()))
  const d = new Date(`${min}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 6)
  return { min, max: d.toISOString().slice(0, 10) }
}

// Đầu và cuối tháng hiện tại theo giờ Việt Nam, dạng yyyy-mm-dd.
export function monthBounds() {
  const today = dayKey(new Date().toISOString())
  const min = `${today.slice(0, 7)}-01`
  const d = new Date(`${min}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + 1)
  d.setUTCDate(0)
  return { min, max: d.toISOString().slice(0, 10) }
}

// Bản ghi có cùng tuần (thứ 2 → chủ nhật) với ngày đang lọc hay không.
export const sameWeek = (iso, day) => weekKeyOf(dayKey(iso)) === weekKeyOf(day)

export const todayInput = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Thứ 2 của tuần chứa ngày yyyy-mm-dd (giờ máy).
export function weekStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`)
  const shift = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - shift)
  return d
}

// Trả [fromISO, toISO) cho tuần — to là thứ 2 tuần sau.
export function weekRange(dateStr) {
  const from = weekStart(dateStr)
  const to = new Date(from)
  to.setDate(to.getDate() + 7)
  return { from: from.toISOString(), to: to.toISOString() }
}

export function weekLabel(dateStr) {
  const from = weekStart(dateStr)
  const to = new Date(from)
  to.setDate(to.getDate() + 6)
  return `${fmtDay(from.toISOString())} – ${fmtDay(to.toISOString())}`
}
