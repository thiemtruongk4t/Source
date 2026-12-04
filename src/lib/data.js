export const TABS = [
  { value: 'dorm', label: 'Kí túc' },
  { value: 'area', label: 'Khu vực' },
  { value: 'class', label: 'Lớp học' },
]

export const TAB_LABEL = { dorm: 'Kí túc', area: 'Khu vực', class: 'Lớp học' }


export const targetName = (row) =>
  row?.classes?.name ?? row?.rooms?.name ?? row?.areas?.name ?? ''

export const statusBadge = {
  pending: { tone: 'warn', label: 'Chờ duyệt' },
  active: { tone: 'ok', label: 'Đã duyệt' },
  rejected: { tone: 'brand', label: 'Từ chối' },
  open: { tone: 'warn', label: 'Đang mở' },
  accepted: { tone: 'ok', label: 'Chấp nhận' },
  approved: { tone: 'ok', label: 'Đã duyệt' },
}

export const roleLabel = (role) =>
  role === 'admin' ? 'Quản lý' : role === 'teacher' ? 'Giáo viên' : 'Học sinh'
