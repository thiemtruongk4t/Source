import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configured = Boolean(url && key)
export const supabase = configured ? createClient(url, key) : null

export const BUCKET = 'evidence'

// Bucket private: chỉ lấy link tạm 1 giờ.
export async function photoUrl(path) {
  if (!path) return null
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600)
  return data?.signedUrl ?? null
}

// crypto.randomUUID chỉ có trên https/localhost; mở bằng http://IP-LAN trên điện thoại thì không có.
function uid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b)
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

export async function uploadPhoto(blob, schoolId) {
  const path = `${schoolId}/${uid()}.jpg`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg' })
  if (error) throw error
  return path
}

export function errorText(error) {
  const msg = error?.message ?? String(error ?? '')
  if (msg.includes('forbidden')) return 'Không có quyền'
  if (msg.includes('duplicate')) return 'Đã tồn tại'
  if (msg.includes('already_resolved')) return 'Đã xử lý rồi'
  if (msg.includes('appeal_exists')) return 'Bạn đã gửi đề nghị xem lại bản này rồi'
  if (msg.includes('bad_criterion')) return 'Tiêu chí không hợp lệ, tải lại trang'
  if (msg.includes('row-level security')) return 'Không có quyền'
  if (msg.includes('Invalid login credentials')) return 'Sai email hoặc mật khẩu'
  return msg || 'Lỗi'
}
