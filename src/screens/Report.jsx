import { useCallback, useEffect, useState } from 'react'
import { supabase, errorText } from '../lib/supabase'
import { exportWeek } from '../lib/excel'
import { monthBounds, todayInput, weekLabel, weekRange } from '../lib/time'
import { Alert, Button, Card, Empty, Field, Input, SectionTitle, Spinner } from '../components/ui'

const columns = [
  ['class_name', 'Lớp'],
  ['class_points', 'Lớp học'],
  ['area_points', 'Khu vực'],
  ['dorm_points', 'Kí túc'],
  ['total', 'Tổng'],
]

export function Report() {
  const [date, setDate] = useState(todayInput())
  const [scores, setScores] = useState([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const { from, to } = weekRange(date)
  const month = monthBounds()

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('class_scores', { p_from: from, p_to: to })
    if (error) setError(errorText(error))
    setScores(data ?? [])
  }, [from, to])

  useEffect(() => {
    load()
  }, [load])

  async function download() {
    setBusy('export')
    setError('')
    const { data: items, error } = await supabase
      .from('evaluations')
      .select(
        'tab,score,max_score,note,scorer_name,criterion_name,created_at,class_id,room_id,area_id,classes(name),rooms(name),areas(name)',
      )
      .gte('created_at', from)
      .lt('created_at', to)
    setBusy('')
    if (error) return setError(errorText(error))
    await exportWeek({ label: weekLabel(date), scores, items: items ?? [] })
  }

  const sorted = [...scores].sort((a, b) => Number(b.total) - Number(a.total))

  return (
    <div className="space-y-5">
      <Alert>{error}</Alert>

      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div className="w-full sm:w-40">
          <Field label="Tuần">
            <Input
              type="date"
              value={date}
              min={month.min}
              max={month.max}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-soft num">{weekLabel(date)}</p>
        </div>
        <Button
          className="w-full sm:w-auto"
          onClick={download}
          disabled={busy === 'export' || sorted.length === 0}
        >
          {busy === 'export' ? <Spinner /> : 'Xuất Excel'}
        </Button>
      </Card>

      <section>
        <SectionTitle right={<span className="text-xs text-soft num">{sorted.length} lớp</span>}>
          Tổng điểm
        </SectionTitle>
        {sorted.length === 0 ? (
          <Empty>Chưa có dữ liệu</Empty>
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-[13px] sm:text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[10px] uppercase tracking-[0.06em] text-soft sm:text-[11px] sm:tracking-[0.1em]">
                  {columns.map(([key, label]) => (
                    <th key={key} className="px-2 py-2 font-medium sm:px-3 sm:py-2.5">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => (
                  <tr key={row.class_id} className="border-b border-line last:border-0">
                    <td className="px-2 py-2.5 font-medium sm:px-3 sm:py-2.5">{row.class_name}</td>
                    <td className="px-2 py-2.5 text-soft num sm:px-3 sm:py-2.5">
                      {Number(row.class_points)}
                    </td>
                    <td className="px-2 py-2.5 text-soft num sm:px-3 sm:py-2.5">
                      {Number(row.area_points)}
                    </td>
                    <td className="px-2 py-2.5 text-soft num sm:px-3 sm:py-2.5">
                      {Number(row.dorm_points)}
                    </td>
                    <td className="px-2 py-2.5 font-semibold num sm:px-3 sm:py-2.5">
                      {Number(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

    </div>
  )
}
