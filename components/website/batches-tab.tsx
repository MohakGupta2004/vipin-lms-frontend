"use client"

import { useCallback, useEffect, useState } from "react"

import { toast } from "@/components/toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import {
  createSiteBatch,
  deleteSiteBatch,
  listSiteBatches,
  updateSiteBatch,
  type SiteBatch,
  type SiteBatchInput,
  type SiteBatchScheduleType,
  type SiteBatchStatus,
} from "@/lib/api"

/** The website's courses that run group batches (slug → label). */
const COURSES: { slug: string; label: string }[] = [
  { slug: "ifc", label: "IFC" },
  { slug: "csc-1", label: "CSC Exam 1" },
  { slug: "csc-2", label: "CSC Exam 2" },
  { slug: "cire", label: "CIRE" },
  { slug: "rse", label: "RSE" },
  { slug: "llqp", label: "LLQP" },
]
const courseLabel = (slug: string) => COURSES.find((c) => c.slug === slug)?.label ?? slug

/** Hours each zone is ahead of Pacific. PT = stored time - offset. */
const HOURS_AHEAD_OF_PT: Record<string, number> = {
  "America/Vancouver": 0,
  "America/Edmonton": 1,
  "America/Winnipeg": 2,
  "America/Toronto": 3,
  "America/Halifax": 4,
}

/** Adds hours to an "HH:MM" time, wrapping at 24h. Empty stays empty. */
function addHours(hhmm: string, hours: number): string {
  if (hhmm === "") return ""
  const [h, m] = hhmm.split(":")
  const newHour = (Number(h) + hours + 24) % 24
  return `${String(newHour).padStart(2, "0")}:${m}`
}

/** "09:00" -> "9 am", "14:30" -> "2:30 pm" */
function clockText(hhmm: string): string {
  const [h, m] = hhmm.split(":")
  const hour = Number(h)
  const suffix = hour >= 12 ? "pm" : "am"
  const hour12 = hour % 12 === 0 ? 12 : hour % 12
  return m === "00" ? `${hour12} ${suffix}` : `${hour12}:${m} ${suffix}`
}

/** "9–11 am PT / 12–2 pm ET" */
function classTimeText(b: SiteBatch): string {
  if (!b.startTime || !b.endTime) return "Not set"
  const offset = HOURS_AHEAD_OF_PT[b.timezone] ?? 0
  const ptStart = addHours(b.startTime, -offset)
  const ptEnd = addHours(b.endTime, -offset)
  const range = (start: string, end: string, zone: string) => {
    const a = clockText(start)
    const z = clockText(end)
    const [aNum, aSuffix] = a.split(" ")
    // Same am/pm on both sides: "9–11 am"
    if (aSuffix === z.split(" ")[1]) return `${aNum}–${z} ${zone}`
    return `${a}–${z} ${zone}`
  }
  const pt = range(ptStart, ptEnd, "PT")
  const et = range(addHours(ptStart, 3), addHours(ptEnd, 3), "ET")
  const days = b.daysOfWeek.map((d) => d.slice(0, 3)).join(", ")
  return `${days ? days + " " : ""}${pt} / ${et}`
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

const STATUS_LABEL: Record<SiteBatchStatus, string> = {
  interest: "Interest list",
  open: "Registration open",
  closed: "Closed",
}

const SCHEDULE_LABEL: Record<SiteBatchScheduleType, string> = { weekday: "Weekday", weekend: "Weekend", tba: "To be announced" }

/** The form's own state: every field as the inputs hold it. */
type Draft = Omit<SiteBatchInput, "startDate" | "plannedMonth" | "startTime" | "endTime" | "coachingFee" | "sessionDates" | "numberOfSessions" | "sessionHours"> & {
  startDate: string
  plannedMonth: string
  startTime: string
  endTime: string
  etStartTime: string
  etEndTime: string
  coachingFee: string
  sessionDates: string
  numberOfSessions: string
  sessionHours: string
}

const emptyDraft = (): Draft => ({
  batchId: "",
  courseSlug: "ifc",
  title: "",
  startDate: "",
  plannedMonth: "",
  scheduleType: "tba",
  daysOfWeek: [],
  startTime: "",
  endTime: "",
  etStartTime: "",
  etEndTime: "",
  timezone: "America/Vancouver",
  numberOfSessions: "",
  sessionHours: "2",
  coachingFee: "",
  sessionDates: "",
  showSchedule: false,
  status: "interest",
  published: false,
  featured: false,
})

function toDraft(b: SiteBatch): Draft {
  const offset = HOURS_AHEAD_OF_PT[b.timezone] ?? 0
  const startTime = addHours(b.startTime ?? "", -offset)
  const endTime = addHours(b.endTime ?? "", -offset)
  return {
    ...b,
    startDate: b.startDate ?? "",
    plannedMonth: b.plannedMonth ?? "",
    startTime,
    endTime,
    etStartTime: addHours(startTime, 3),
    etEndTime: addHours(endTime, 3),
    timezone: "America/Vancouver",
    coachingFee: b.coachingFee === null ? "" : String(b.coachingFee),
    sessionDates: b.sessionDates.join("\n"),
    numberOfSessions: String(b.numberOfSessions),
    sessionHours: String(b.sessionHours),
  }
}

const orNull = (v: string) => (v.trim() === "" ? null : v.trim())

function toInput(d: Draft): SiteBatchInput {
  return {
    batchId: d.batchId.trim(),
    courseSlug: d.courseSlug,
    title: d.title.trim(),
    startDate: orNull(d.startDate),
    plannedMonth: orNull(d.plannedMonth),
    scheduleType: d.scheduleType,
    daysOfWeek: d.daysOfWeek,
    startTime: orNull(d.startTime),
    endTime: orNull(d.endTime),
    timezone: "America/Vancouver",
    numberOfSessions: Number(d.numberOfSessions) || 0,
    sessionHours: Number(d.sessionHours) || 0,
    coachingFee: orNull(d.coachingFee) === null ? null : Number(d.coachingFee),
    sessionDates: d.sessionDates
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean),
    showSchedule: d.showSchedule,
    status: d.status,
    published: d.published,
    featured: d.featured,
  }
}

function monthText(ym: string) {
  const [y, m] = ym.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-CA", { month: "long", year: "numeric", timeZone: "UTC" })
}

function startText(b: SiteBatch) {
  if (b.startDate) return new Date(`${b.startDate}T00:00:00Z`).toLocaleDateString("en-CA", { dateStyle: "medium", timeZone: "UTC" })
  if (b.plannedMonth) return `${monthText(b.plannedMonth)} (planned)`
  return "Not set"
}

export function BatchesTab() {
  const [items, setItems] = useState<SiteBatch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  /** null = no form open; "new" = creating; otherwise the id being edited. */
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setItems(await listSiteBatches())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load batches")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  // Bring the form into view when a batch is opened (it sits below the list).
  useEffect(() => {
    if (editing) document.getElementById("batch-form")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [editing])

  function open(b?: SiteBatch) {
    setDraft(b ? toDraft(b) : emptyDraft())
    setEditing(b ? b.id : "new")
    setFormError(null)
  }

  /** Typing a PT time fills the ET time (+3h); typing ET fills PT (-3h). */
  function setTime(key: "startTime" | "endTime", zone: "PT" | "ET", value: string) {
    const etKey = key === "startTime" ? "etStartTime" : "etEndTime"
    if (zone === "PT") setDraft((d) => ({ ...d, [key]: value, [etKey]: addHours(value, 3) }))
    else setDraft((d) => ({ ...d, [etKey]: value, [key]: addHours(value, -3) }))
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))

  async function onSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setFormError(null)
    if (draft.status === "open" && draft.daysOfWeek.length === 0) {
      setFormError("Pick the class days before opening registration.")
      setSaving(false)
      return
    }
    try {
      const input = toInput(draft)
      if (editing === "new") await createSiteBatch(input)
      else if (editing) await updateSiteBatch(editing, input)
      toast("Batch saved. The website shows it now.")
      setEditing(null)
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save the batch")
    } finally {
      setSaving(false)
    }
  }

  async function onDelete(b: SiteBatch) {
    if (!confirm(`Delete "${b.title}"? To hide it but keep it, unpublish it instead. This can't be undone.`)) return
    try {
      await deleteSiteBatch(b.id)
      toast("Batch deleted")
      if (editing === b.id) setEditing(null)
      await load()
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not delete the batch")
    }
  }

  const timesRequired = draft.status === "open"

  return (
    <div className="space-y-4">
      <Card className="bg-white">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>Group batches</CardTitle>
            <CardDescription className="max-w-2xl">
              What the website shows on Upcoming Batches and each course page. Start a batch as planned (a month and an
              interest list), then confirm the date, times and fee, then publish the class schedule and open registration.
              Registration on the website is a request, not a paid enrollment.
            </CardDescription>
          </div>
          <Button type="button" size="sm" onClick={() => open()}>
            New batch
          </Button>
        </CardHeader>
        <CardContent>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No batches yet.</p>
          ) : (
            <Table>
              <TableHeader className="bg-muted/60">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-3">Course</TableHead>
                  <TableHead className="px-3">Batch</TableHead>
                  <TableHead className="px-3">Starts</TableHead>
                  <TableHead className="px-3">Class time</TableHead>
                  <TableHead className="px-3">Status</TableHead>
                  <TableHead className="px-3">Website</TableHead>
                  <TableHead className="px-3" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((b) => (
                  <TableRow key={b.id} data-state={editing === b.id ? "selected" : undefined}>
                    <TableCell className="px-3 font-medium">{courseLabel(b.courseSlug)}</TableCell>
                    <TableCell className="px-3">
                      <div>{b.title}</div>
                      <div className="text-xs text-muted-foreground">{b.batchId}</div>
                    </TableCell>
                    <TableCell className="px-3">{startText(b)}</TableCell>
                    <TableCell className="px-3">{classTimeText(b)}</TableCell>
                    <TableCell className="px-3">{STATUS_LABEL[b.status]}</TableCell>
                    <TableCell className="px-3">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={b.published ? "default" : "outline"}>{b.published ? "Published" : "Hidden"}</Badge>
                        {b.featured && <Badge variant="lime">Featured</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 text-right whitespace-nowrap">
                      <Button type="button" size="sm" variant="outline" onClick={() => open(b)}>
                        Edit
                      </Button>{" "}
                      <Button type="button" size="sm" variant="ghost" onClick={() => onDelete(b)}>
                        Delete
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {editing && (
        <Card id="batch-form" className="scroll-mt-20 bg-white">
          <CardHeader>
            <CardTitle>{editing === "new" ? "New batch" : `Edit ${draft.title || "batch"}`}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSave} className="space-y-6">
              <Section title="Batch">
                <Field label="Course">
                  <Select value={draft.courseSlug} onChange={(e) => set("courseSlug", e.target.value)}>
                    {COURSES.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Title" hint="As shown on the website, e.g. IFC – Weekend Batch">
                  <Input value={draft.title} onChange={(e) => set("title", e.target.value)} required maxLength={120} />
                </Field>
                <Field label="Batch id" hint="Lowercase and dashes, e.g. ifc-we-2027-01. Kept in enquiry links, so change it rarely.">
                  <Input value={draft.batchId} onChange={(e) => set("batchId", e.target.value)} required maxLength={64} />
                </Field>
              </Section>

              <Section title="When">
                <Field label="Start date" hint="Leave empty while the date is not confirmed.">
                  <Input type="date" value={draft.startDate} onChange={(e) => set("startDate", e.target.value)} />
                </Field>
                <Field label="Planned month" hint="Shown as “January 2027 (planned)” until there is a start date.">
                  <Input type="month" value={draft.plannedMonth} onChange={(e) => set("plannedMonth", e.target.value)} />
                </Field>
                <Field label="Weekday or weekend">
                  <Select value={draft.scheduleType} onChange={(e) => set("scheduleType", e.target.value as SiteBatchScheduleType)}>
                    {(Object.keys(SCHEDULE_LABEL) as SiteBatchScheduleType[]).map((k) => (
                      <option key={k} value={k}>
                        {SCHEDULE_LABEL[k]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Class days" wide>
                  <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
                    {DAYS.map((day) => (
                      <label key={day} className="flex items-center gap-1.5 text-sm">
                        <input
                          type="checkbox"
                          checked={draft.daysOfWeek.includes(day)}
                          onChange={(e) =>
                            set(
                              "daysOfWeek",
                              e.target.checked ? DAYS.filter((d) => d === day || draft.daysOfWeek.includes(d)) : draft.daysOfWeek.filter((d) => d !== day)
                            )
                          }
                        />
                        {day}
                      </label>
                    ))}
                  </div>
                </Field>
                <div className="grid gap-4 sm:col-span-3 sm:grid-cols-3">
                  <Field label="Starts (PT)">
                    <Input type="time" max="20:59" value={draft.startTime} onChange={(e) => setTime("startTime", "PT", e.target.value)} required={timesRequired} />
                  </Field>
                  <Field label="Ends (PT)">
                    <Input type="time" max="21:00" value={draft.endTime} onChange={(e) => setTime("endTime", "PT", e.target.value)} required={timesRequired} />
                  </Field>
                </div>
                <div className="grid gap-4 sm:col-span-3 sm:grid-cols-3">
                  <Field label="Starts (ET)">
                    <Input type="time" value={draft.etStartTime} onChange={(e) => setTime("startTime", "ET", e.target.value)} required={timesRequired} />
                  </Field>
                  <Field label="Ends (ET)">
                    <Input type="time" value={draft.etEndTime} onChange={(e) => setTime("endTime", "ET", e.target.value)} required={timesRequired} />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-3">
                  Eastern is always 3 hours ahead of Pacific. Fill either one; the other fills itself.
                </p>
              </Section>

              <Section title="Sessions and fee">
                <Field label="Number of sessions">
                  <Input type="number" min={1} max={200} value={draft.numberOfSessions} onChange={(e) => set("numberOfSessions", e.target.value)} required />
                </Field>
                <Field label="Hours per session">
                  <Input type="number" min={0.5} max={12} step={0.5} value={draft.sessionHours} onChange={(e) => set("sessionHours", e.target.value)} required />
                </Field>
                <Field label="Coaching fee (CAD)" hint="Leave empty to show “Ask Vipin”.">
                  <Input type="number" min={0} step={1} value={draft.coachingFee} onChange={(e) => set("coachingFee", e.target.value)} />
                </Field>
              </Section>

              <Section title="Class schedule">
                <Field label="Class dates" hint="Optional. One date per line (YYYY-MM-DD), one per session, first = start date. Leave empty to work them out from the start date and class days." wide>
                  <Textarea rows={4} value={draft.sessionDates} onChange={(e) => set("sessionDates", e.target.value)} placeholder="e.g. 2027-01-02, one per line" />
                </Field>
                <Check label="Publish the class schedule on the website (needs a start date and class days)" checked={draft.showSchedule} onChange={(v) => set("showSchedule", v)} />
              </Section>

              <Section title="Website">
                <Field label="Status" hint="Registration can open only once the start date is set.">
                  <Select value={draft.status} onChange={(e) => set("status", e.target.value as SiteBatchStatus)}>
                    {(Object.keys(STATUS_LABEL) as SiteBatchStatus[]).map((k) => (
                      <option key={k} value={k}>
                        {STATUS_LABEL[k]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="space-y-2 sm:col-span-2">
                  <Check label="Published (shown on the website)" checked={draft.published} onChange={(v) => set("published", v)} />
                  <Check label="Featured at the top of Upcoming Batches" checked={draft.featured} onChange={(v) => set("featured", v)} />
                </div>
              </Section>

              {formError && <p className="text-sm text-red-600">{formError}</p>}
              <div className="flex gap-2">
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving…" : "Save batch"}
                </Button>
                <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={saving}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-3">{children}</div>
    </fieldset>
  )
}

function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block text-sm ${wide ? "sm:col-span-3" : ""}`}>
      <span className="font-medium">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm sm:col-span-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}
