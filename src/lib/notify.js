export const notifyState = () =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission

export async function askNotify() {
  if (typeof Notification === 'undefined') return 'unsupported'
  const permission =
    Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission
  if (permission === 'granted') localStorage.setItem('notify', 'on')
  else localStorage.removeItem('notify')
  return permission
}

// Người dùng phải bật trong Tài khoản; quyền trình duyệt là điều kiện đủ.
export const notifyWanted = () =>
  typeof Notification !== 'undefined' &&
  Notification.permission === 'granted' &&
  localStorage.getItem('notify') === 'on'

export function pushNotice(title, body, tag) {
  if (!notifyWanted()) return
  try {
    new Notification(title, { body, tag })
  } catch {
    // Một số webview (Tauri cũ) chặn Notification: bỏ qua, không làm hỏng app.
  }
}
