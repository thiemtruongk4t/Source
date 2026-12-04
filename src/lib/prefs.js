const KEY = 'auto-score'

export const readAutoScore = () => {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}

export const writeAutoScore = (on) => {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* chế độ riêng tư: chỉ mất sau khi tải lại */
  }
}
