"use client"

import { useEffect, useRef, useState } from "react"
import { cn } from "cn"

import { toast } from "@/components/toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { getSiteBanner, listSiteBatches, saveSiteBanner, type SiteBannerInput, type SiteBatch } from "@/lib/api"

/*
 * The website's top banner, drawn with the same layout, colours and sizes as the website's
 * components/layout/announcement-bar.tsx, so what Vipin edits here is what visitors see.
 * Click any text in the bar to change it.
 */

const LIMITS = { badge: 28, title: 40, message: 120, linkLabel: 40 } as const
type TextField = keyof typeof LIMITS

const FIELD_LABEL: Record<TextField, string> = { badge: "Badge", title: "Title", message: "Message", linkLabel: "Link text" }

// The website's colours (app/globals.css): --surface-inverse, --inverse-fg, --inverse-muted, --inverse-link.
const NAVY = "#102a42"
const LINK = "#9cc0ff"
const MUTED = "#b8c7d9"
const SYSTEM_FONT = 'system-ui, -apple-system, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

/* The website's neutral banner when no batch qualifies (lib/data/batches.ts GENERIC_BANNER). */
const GENERIC = { title: "Upcoming Batches", message: "Explore Group Classes & Start Dates", linkLabel: "View Upcoming Batches" }

const COURSE_CODE: Record<string, string> = { ifc: "IFC", "csc-1": "CSC 1", "csc-2": "CSC 2", cire: "CIRE", rse: "RSE", llqp: "LLQP" }

const to12h = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number)
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h >= 12 ? "pm" : "am"}`
}
const range = (a: string, b: string | null) => {
  if (!b) return to12h(a)
  const [from, to] = [to12h(a), to12h(b)]
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)}–${to}` : `${from}–${to}`
}
const shift = (hhmm: string, hours: number) => {
  const [h, m] = hhmm.split(":").map(Number)
  return `${String((h + hours + 24) % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

/** What the website's banner says in "From my batches" mode (same rule as the website's bannerCohort). */
function cohortBanner(batches: SiteBatch[]) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Vancouver" })
  const next = batches
    .filter((b) => b.published && b.status === "open" && b.startDate && b.startDate > today)
    .sort((a, b) => (a.startDate as string).localeCompare(b.startDate as string))[0]
  if (!next?.startDate) return { badge: "", ...GENERIC }
  const date = new Date(`${next.startDate}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  })
  let time = ""
  if (next.startTime) {
    const pacific = next.timezone === "America/Vancouver"
    time = `${range(next.startTime, next.endTime)} ${pacific ? "PT" : next.timezone}`
    if (pacific) time += ` / ${range(shift(next.startTime, 3), next.endTime && shift(next.endTime, 3))} ET`
  }
  return {
    badge: "Upcoming group classes",
    title: COURSE_CODE[next.courseSlug] ?? next.courseSlug,
    message: time ? `${date} · ${time}` : date,
    linkLabel: GENERIC.linkLabel,
  }
}

const emptyBanner: SiteBannerInput = {
  enabled: false,
  source: "manual",
  badge: "",
  title: "",
  message: "",
  linkLabel: "",
  linkHref: "",
  dismissible: true,
}

export function BannerTab() {
  const [saved, setSaved] = useState<SiteBannerInput | null>(null)
  const [draft, setDraft] = useState<SiteBannerInput>(emptyBanner)
  const [batches, setBatches] = useState<SiteBatch[]>([])
  const [device, setDevice] = useState<"desktop" | "phone">("desktop")
  const [focused, setFocused] = useState<TextField | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([getSiteBanner(), listSiteBatches()])
      .then(([b, list]) => {
        if (cancelled) return
        const input: SiteBannerInput = {
          enabled: b.enabled,
          source: b.source,
          badge: b.badge,
          title: b.title,
          message: b.message,
          linkLabel: b.linkLabel,
          linkHref: b.linkHref,
          dismissible: b.dismissible,
        }
        setSaved(input)
        setDraft(input)
        setBatches(list)
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Could not load the banner"))
    return () => {
      cancelled = true
    }
  }, [])

  const set = <K extends keyof SiteBannerInput>(key: K, value: SiteBannerInput[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const changed = saved !== null && JSON.stringify(saved) !== JSON.stringify(draft)
  const fromBatches = draft.source === "cohorts"
  const tooLong = (Object.keys(LIMITS) as TextField[]).filter((k) => draft[k].trim().length > LIMITS[k])

  async function onSave() {
    setSaving(true)
    setError(null)
    try {
      const out = await saveSiteBanner(draft)
      const input = { ...draft, ...out }
      delete (input as Partial<typeof out>).updatedAt
      setSaved(input)
      setDraft(input)
      toast("Banner saved. The website shows it now.")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the banner")
    } finally {
      setSaving(false)
    }
  }

  if (!saved) {
    return error ? <p className="text-sm text-red-600">{error}</p> : <p className="text-sm text-muted-foreground">Loading…</p>
  }

  const shown = fromBatches ? cohortBanner(batches) : draft

  return (
    <Card className="bg-white">
      <CardHeader className="space-y-1.5">
        <CardTitle>Top banner</CardTitle>
        <CardDescription className="max-w-2xl">
          The bar at the top of every page of the website, exactly as visitors see it.{" "}
          {fromBatches ? "It is built from your batches." : "Click any text in the bar to change it."} Saved changes show on
          the website straight away.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={draft.enabled} onChange={(e) => set("enabled", e.target.checked)} />
            Show the banner on the website
          </label>
          <div className="flex rounded-md border p-0.5 text-sm" role="group" aria-label="What the banner says">
            {(
              [
                ["manual", "My own text"],
                ["cohorts", "Next open batch"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={draft.source === value}
                onClick={() => set("source", value)}
                className={cn("rounded px-3 py-1", draft.source === value ? "bg-navy text-white" : "text-muted-foreground hover:text-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex rounded-md border p-0.5 text-sm" role="group" aria-label="Preview size">
            {(["desktop", "phone"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={device === d}
                onClick={() => setDevice(d)}
                className={cn("rounded px-3 py-1 capitalize", device === d ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        {/* The preview: a strip of the website with the bar on top, drawn at a real screen width. */}
        <ScaledFrame width={device === "phone" ? 375 : 1280}>
          <div className={cn(device === "phone" && "border-x")}>
            <div className={cn(!draft.enabled && "opacity-40")}>
              <BarPreview
                banner={shown}
                device={device}
                link={Boolean(draft.linkHref) || fromBatches}
                dismissible={draft.dismissible}
                editable={!fromBatches}
                onText={(k, v) => set(k, v)}
                onFocusField={setFocused}
              />
            </div>
            <div className="h-14 border-t bg-white/80 px-5 py-4 text-xs text-muted-foreground">Website header…</div>
          </div>
        </ScaledFrame>
        <p className="-mt-3 text-xs text-muted-foreground">
          {device === "phone" ? "Phone (375 px wide): the badge and link text are hidden, as on the website." : "Desktop (1280 px wide), scaled to fit."}
        </p>
        {!draft.enabled && <p className="-mt-3 text-sm text-muted-foreground">The banner is off: visitors see no bar.</p>}

        {!fromBatches && (
          <div className="grid gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-4">
            {(Object.keys(LIMITS) as TextField[]).map((k) => {
              const n = draft[k].trim().length
              return (
                <p key={k} className={cn(focused === k && "font-medium text-foreground", n > LIMITS[k] && "text-red-600")}>
                  {FIELD_LABEL[k]}: {n}/{LIMITS[k]}
                  {k !== "message" && n === 0 ? " · hidden" : ""}
                </p>
              )
            })}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {!fromBatches && (
            <label className="block text-sm">
              <span className="font-medium">Link goes to</span>
              <Input
                className="mt-1"
                value={draft.linkHref}
                onChange={(e) => set("linkHref", e.target.value)}
                placeholder="/upcoming-batches"
              />
              <span className="mt-1 block text-xs text-muted-foreground">
                A page of the site like /upcoming-batches, or a full https:// address. Empty = the bar is not a link.
              </span>
            </label>
          )}
          <label className="flex items-start gap-2 self-center text-sm">
            <input type="checkbox" className="mt-0.5" checked={draft.dismissible} onChange={(e) => set("dismissible", e.target.checked)} />
            <span>
              Visitors can close it (×)
              <span className="block text-xs text-muted-foreground">A closed bar comes back when its text changes.</span>
            </span>
          </label>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <Button type="button" onClick={onSave} disabled={saving || !changed || tooLong.length > 0}>
            {saving ? "Saving…" : "Save banner"}
          </Button>
          <Button type="button" variant="outline" onClick={() => setDraft(saved)} disabled={saving || !changed}>
            Undo changes
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

/** Lays its child out at `width` CSS pixels and zooms it down to fit the space, so text cuts off where a visitor's would. */
function ScaledFrame({ width, children }: { width: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => setZoom(Math.min(1, el.clientWidth / width))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [width])
  return (
    <div ref={ref} className="overflow-hidden rounded-lg border bg-[#fbfbfd]">
      <div className="mx-auto" style={{ width, zoom }}>
        {children}
      </div>
    </div>
  )
}

/**
 * The website's AnnouncementBar markup. Phone hides the badge and the link text (as the website does below
 * 640px and 560px); sizes follow the website's 375px and desktop (≥1024px) steps.
 */
function BarPreview({
  banner,
  device,
  link,
  dismissible,
  editable,
  onText,
  onFocusField,
}: {
  banner: { badge: string; title: string; message: string; linkLabel: string }
  device: "desktop" | "phone"
  link: boolean
  dismissible: boolean
  editable: boolean
  onText: (field: TextField, value: string) => void
  onFocusField: (field: TextField | null) => void
}) {
  const phone = device === "phone"
  const text = (field: TextField, className: string, placeholder: string, fallback?: string) =>
    editable ? (
      <EditableText field={field} value={banner[field]} placeholder={placeholder} className={className} onText={onText} onFocusField={onFocusField} />
    ) : (
      <span className={className}>{banner[field] || fallback}</span>
    )

  const showBadge = !phone && (editable || banner.badge)
  const showTitle = editable || banner.title

  return (
    <div style={{ backgroundColor: NAVY, color: "#fff", fontFamily: SYSTEM_FONT }} role="region" aria-label="Banner preview">
      <div className={cn("relative", phone ? "px-5" : "px-12")}>
        <div className={dismissible ? (phone ? "px-9" : "px-11") : undefined}>
          <div
            className={cn(
              "flex min-h-11 flex-nowrap items-center justify-center py-2 text-center leading-snug whitespace-nowrap",
              phone ? "gap-x-2 text-[0.6875rem]" : "gap-x-3 text-sm",
            )}
          >
            {showBadge || showTitle ? (
              <span className={cn("inline-flex min-w-0 shrink-0 items-center", phone ? "gap-x-2.5" : "gap-x-3")}>
                {showBadge
                  ? text(
                      "badge",
                      "shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 text-xs leading-4 font-semibold text-white/85 ring-1 ring-white/25 ring-inset",
                      "Badge",
                    )
                  : null}
                {showTitle ? text("title", "truncate font-semibold text-white", "Title") : null}
              </span>
            ) : null}
            {banner.title ? <span aria-hidden="true" className={cn("w-px shrink-0 bg-white/30", phone ? "h-3" : "h-4")} /> : null}
            <span className={cn("inline-flex max-w-full min-w-0 items-center", phone ? "gap-x-2" : "gap-x-3")}>
              {text("message", "min-w-0 truncate text-white/85", "Message")}
              {link ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold" style={{ color: LINK }}>
                  {!phone ? text("linkLabel", "", "Link text", "Learn more") : null}
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                    <path d="M7 7h10v10" />
                    <path d="M7 17 17 7" />
                  </svg>
                </span>
              ) : null}
            </span>
          </div>
        </div>
        {dismissible && (
          <span
            aria-hidden="true"
            className={cn("absolute top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full", phone ? "right-1.5" : "right-6")}
            style={{ color: MUTED }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </span>
        )}
      </div>
    </div>
  )
}

function selectAll(el: HTMLElement) {
  const range = document.createRange()
  range.selectNodeContents(el)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

/**
 * One piece of the bar's text, edited in place. Clicking selects it all so typing replaces it; Enter or Esc
 * finishes; pasted text arrives as plain text on one line.
 */
function EditableText({
  field,
  value,
  placeholder,
  className,
  onText,
  onFocusField,
}: {
  field: TextField
  value: string
  placeholder: string
  className: string
  onText: (field: TextField, value: string) => void
  onFocusField: (field: TextField | null) => void
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const enteringByClick = useRef(false)
  // Only write into the element when the value changed from outside (load, undo), so the caret stays put.
  useEffect(() => {
    if (ref.current && ref.current.textContent !== value) ref.current.textContent = value
  }, [value])

  return (
    <span
      ref={ref}
      role="textbox"
      aria-label={`Banner ${FIELD_LABEL[field].toLowerCase()}`}
      title={`Click to edit the ${FIELD_LABEL[field].toLowerCase()}`}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck
      data-placeholder={`+ ${placeholder}`}
      onInput={(e) => onText(field, (e.currentTarget.textContent ?? "").replace(/\s+/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      // The click that enters a piece selects all of it, so typing replaces it; a second click places the caret.
      onMouseDown={(e) => {
        enteringByClick.current = document.activeElement !== e.currentTarget
      }}
      onClick={(e) => {
        if (enteringByClick.current) selectAll(e.currentTarget)
        enteringByClick.current = false
      }}
      onFocus={(e) => {
        onFocusField(field)
        const el = e.currentTarget
        // Reached with Tab: select it too.
        if (!enteringByClick.current) requestAnimationFrame(() => document.activeElement === el && selectAll(el))
      }}
      onBlur={() => onFocusField(null)}
      className={cn(
        className,
        "min-w-4 cursor-text rounded-sm outline-none hover:ring-1 hover:ring-white/50 focus:ring-2 focus:ring-[#9cc0ff]",
        "empty:before:font-normal empty:before:text-white/45 empty:before:italic empty:before:content-[attr(data-placeholder)]",
      )}
    />
  )
}
