import { supabase } from './supabase'
import { fmtTime } from './time'
import { targetName } from './data'

const SHEETS = { classes: 'Lop', rooms: 'Phong', areas: 'KhuVuc' }

// xlsx chỉ tải khi dùng, để bundle mobile nhẹ.
export async function downloadTemplate() {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Tên lớp', 'Email GVCN'],
      ['10A1', 'gvcn@truong.edu.vn'],
      ['10A2', ''],
    ]),
    SHEETS.classes,
  )
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Tên phòng', 'Lớp'],
      ['P101', '10A1'],
    ]),
    SHEETS.rooms,
  )
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Tên khu vực', 'Lớp trực nhật'],
      ['Sân trước', '10A1'],
    ]),
    SHEETS.areas,
  )
  XLSX.writeFile(wb, 'mau-danh-sach.xlsx')
}

export async function readWorkbook(file) {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const rows = (name) => {
    const ws = wb.Sheets[name]
    return ws ? XLSX.utils.sheet_to_json(ws, { defval: '' }) : []
  }
  return {
    classes: rows(SHEETS.classes).map((r) => ({
      name: String(r['Tên lớp'] ?? '').trim(),
      teacher: String(r['Email GVCN'] ?? '').trim(),
    })),
    rooms: rows(SHEETS.rooms).map((r) => ({
      name: String(r['Tên phòng'] ?? '').trim(),
      class: String(r['Lớp'] ?? '').trim(),
    })),
    areas: rows(SHEETS.areas).map((r) => ({
      name: String(r['Tên khu vực'] ?? '').trim(),
      class: String(r['Lớp trực nhật'] ?? '').trim(),
    })),
  }
}

export async function importWorkbook(schoolId, parsed) {
  // Email chỉ lấy qua RPC admin; bảng profiles không còn quyền đọc cột email.
  const { data: staff } = await supabase.rpc('teacher_contacts')
  const byEmail = new Map((staff ?? []).map((p) => [String(p.email ?? '').toLowerCase(), p.code]))

  const classRows = parsed.classes
    .filter((r) => r.name)
    .map((r) => ({
      school_id: schoolId,
      name: r.name,
      gvcn: byEmail.get(r.teacher.toLowerCase()) ?? null,
    }))
  if (classRows.length) {
    const { error } = await supabase
      .from('classes')
      .upsert(classRows, { onConflict: 'school_id,name' })
    if (error) throw error
  }

  const { data: classes } = await supabase
    .from('classes')
    .select('id,name')
    .eq('school_id', schoolId)
  const byName = new Map((classes ?? []).map((c) => [c.name.trim().toLowerCase(), c.id]))

  const linked = (rows) =>
    rows
      .filter((r) => r.name)
      .map((r) => ({
        school_id: schoolId,
        name: r.name,
        class_id: byName.get(r.class.trim().toLowerCase()) ?? null,
      }))

  const roomRows = linked(parsed.rooms)
  const areaRows = linked(parsed.areas)

  if (roomRows.length) {
    const { error } = await supabase.from('rooms').upsert(roomRows, { onConflict: 'school_id,name' })
    if (error) throw error
  }
  if (areaRows.length) {
    const { error } = await supabase.from('areas').upsert(areaRows, { onConflict: 'school_id,name' })
    if (error) throw error
  }

  return { classes: classRows.length, rooms: roomRows.length, areas: areaRows.length }
}

export async function exportWeek({ label, scores, items }) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()

  const summary = [['STT', 'Lớp', 'Lớp học', 'Khu vực', 'Kí túc', 'Tổng']]
  scores.forEach((s, i) => {
    summary.push([
      i + 1,
      s.class_name,
      Number(s.class_points),
      Number(s.area_points),
      Number(s.dorm_points),
      Number(s.total),
    ])
  })
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Tong_hop')

  const groups = [
    ['class', 'Lop_hoc'],
    ['area', 'Khu_vuc'],
    ['dorm', 'Ki_tuc'],
  ]
  for (const [tab, sheetName] of groups) {
    const rows = [['Đối tượng', 'Tiêu chí', 'Điểm', 'Tối đa', 'Ghi chú', 'Người chấm', 'Thời gian']]
    items
      .filter((e) => e.tab === tab)
      .forEach((e) => {
        rows.push([
          targetName(e),
          e.criterion_name,
          Number(e.score),
          Number(e.max_score),
          e.note ?? '',
          e.scorer_name,
          fmtTime(e.created_at),
        ])
      })
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheetName)
  }

  XLSX.writeFile(wb, `bao-cao-${label.replace(/[^0-9]+/g, '-')}.xlsx`)
}
