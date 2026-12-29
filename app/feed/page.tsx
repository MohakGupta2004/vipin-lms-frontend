"use client"

import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BookOpenTextIcon,
  CardsIcon,
  CaretRightIcon,
  CheckIcon,
  FilePdfIcon,
  CircleNotchIcon,
  ArchiveIcon,
  BroadcastIcon,
  PencilSimpleLineIcon,
  LockSimpleIcon,
  MegaphoneSimpleIcon,
  MoonStarsIcon,
  NotePencilIcon,
  PlayIcon,
  SunHorizonIcon,
  SunIcon,
  TrashIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { Icon } from "@phosphor-icons/react"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"

import { AppShell, ErrorNote, PageTitle, errMsg } from "@/components/app-shell"
import { AdminDashboard } from "@/components/admin-dashboard"
import { deckHref, deckName } from "@/components/flashcard-links"
import { PdfPreview } from "@/components/pdf-preview"
import { Bar, Empty, Figures, Loading, ResumeBand, SectionHead } from "@/components/learning"
import { Button, buttonVariants } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { useUser } from "@/hooks/use-user"
import { cn } from "@/lib/utils"
import {
  createPost,
  deletePost,
  downloadNote,
  batchLabel,
  getMyFlashcards,
  getMyProgress,
  latestBatches,
  listLessons,
  listCatalog,
  listMyCourses,
  listPosts,
  type CatalogCourse,
  type Course,
  type CourseStatus,
  type CourseProgress,
  type MyFlashcards,
  type Post,
  type ProgressSummary,
  type User,
} from "@/lib/api"

type NoteItem = { id: string; title: string; lessonTitle: string; courseTitle: string }
type NotesSummary = { count: number; recent: NoteItem[] }

/**
 * The newest notes as an inset grouped list, as in iOS Settings: one rounded card, a PDF tile and two lines of
 * text per row, hairlines that start at the text, and a last row that opens the whole library. A tap opens the
 * note itself, not a page that merely lists it.
 */
function NotesList({ notes, onOpen }: { notes: NotesSummary; onOpen: (n: NoteItem) => void }) {
  const row = "group flex min-h-16 w-full touch-manipulation items-center gap-3.5 px-4 py-3 text-left transition-colors duration-100 active:bg-black/[0.05]"
  return (
    <ul className="overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgba(16,42,67,0.05),0_0_0_0.5px_rgba(16,42,67,0.06)]">
      {notes.recent.map((n) => (
        <li key={n.id} className="relative [&:not(:first-child)>span]:block">
          <span aria-hidden="true" className="absolute top-0 right-0 left-[4.375rem] hidden h-px bg-border" />
          <button type="button" onClick={() => onOpen(n)} className={row}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-teal/10 text-teal">
              <FilePdfIcon weight="duotone" className="size-[22px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[15px] leading-snug font-medium text-heading">{n.title}</span>
              <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{n.lessonTitle}</span>
            </span>
            <CaretRightIcon weight="bold" className="size-3.5 shrink-0 text-heading/25" />
          </button>
        </li>
      ))}
      <li className="relative">
        <span aria-hidden="true" className="absolute top-0 right-0 left-4 h-px bg-border" />
        <Link href="/notes" className={cn(row, "min-h-12 py-2.5 text-[15px] font-medium text-primary")}>
          <span className="flex-1">
            {notes.count > notes.recent.length ? `See all ${notes.count} notes` : "Open notes"}
          </span>
          <CaretRightIcon weight="bold" className="size-3.5 shrink-0 text-primary/50" />
        </Link>
      </li>
    </ul>
  )
}

export default function FeedPage() {
  return (
    <AppShell>
      <Feed />
    </AppShell>
  )
}

/** Admins get the dashboard; instructors and students get the course shelf. */
function Feed() {
  const user = useUser()!
  if (user.role === "admin") return <AdminDashboard />
  return <CourseFeed user={user} />
}

function CourseFeed({ user }: { user: User }) {
  // Instructors own courses; students only take them.
  const canTeach = user.role !== "student"
  const [posts, setPosts] = useState<Post[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [progress, setProgress] = useState<ProgressSummary | null>(null)
  const [flashcards, setFlashcards] = useState<MyFlashcards | null>(null)
  const [notes, setNotes] = useState<NotesSummary | null | false>(null) // false: could not be loaded
  const [openNote, setOpenNote] = useState<NoteItem | null>(null)
  const [starter, setStarter] = useState<CatalogCourse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [c, p, pr, fc] = await Promise.all([
        listMyCourses(100, 0),
        listPosts(50, 0),
        // Students' numbers; the dashboard still works without them.
        canTeach ? null : getMyProgress().catch(() => null),
        canTeach ? null : getMyFlashcards().catch(() => null),
      ])
      // Someone with no courses yet sees real ones to try; the dashboard still works without them.
      setStarter(!canTeach && c.length === 0 ? starterCourses(await listCatalog().catch(() => [])) : [])
      setCourses(c)
      setPosts(p)
      setProgress(pr)
      setFlashcards(fc)
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setLoading(false)
    }
  }, [canTeach])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  // There is no "all my notes" endpoint: count them across the enrolled courses' lessons, off the main load so
  // the page never waits on it. A failure just leaves the section out.
  useEffect(() => {
    if (canTeach || courses.length === 0) return
    let cancelled = false
    Promise.all(courses.map((c) => listLessons(c.id).catch(() => [])))
      .then((all) => {
        if (cancelled) return
        const list = all.flatMap((ls) => ls.flatMap((l) => (l.notes ?? []).filter((n) => !n.locked).map((n) => ({ ...n, lessonTitle: l.title }))))
        const title = (id: string) => courses.find((c) => c.id === id)?.title ?? ""
        setNotes({
          count: list.length,
          recent: [...list]
            .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
            .slice(0, 3)
            .map((n) => ({ id: n.id, title: n.title, lessonTitle: n.lessonTitle, courseTitle: title(n.courseId) })),
        })
      })
      .catch(() => !cancelled && setNotes(false))
    return () => {
      cancelled = true
    }
  }, [canTeach, courses])

  const owned = new Set(courses.filter((c) => c.instructorId === user.id).map((c) => c.id))
  // Students open a course straight into its videos; owners go to the course page to manage it.
  const courseHref = (courseId: string) => (canTeach ? `/courses/${courseId}` : `/learn?course=${courseId}`)
  // Every batch of one course shares a cover colour, so "CPH" and "CPH 2.0" are recognisably the same course.
  const groupTone = new Map<string, number>()
  for (const c of courses) if (!groupTone.has(c.batchGroupId)) groupTone.set(c.batchGroupId, groupTone.size)
  // An instructor's courses grouped by status (Published, Drafts, Archived); empty groups are left out.
  const desk = DESK_ORDER.map((status) => ({ status, items: courses.filter((c) => c.status === status) })).filter((g) => g.items.length > 0)
  const resume = progress?.continueWatching[0]
  const shelf = !loading && !error && courses.length === 0 ? starter : []

  const hour = new Date().getHours()
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"
  // The sky for the time of day, drawn small beside the date: a warm sun by day, a lilac moon at night.
  const Sky = hour < 12 ? SunHorizonIcon : hour < 17 ? SunIcon : MoonStarsIcon
  const pctAll = progress?.totals.percent ?? 0
  // One short, honest line of encouragement drawn from where the student actually is.
  const nudge = !progress?.courseCount
    ? null
    : pctAll >= 100
      ? "Every course complete. Brilliant work."
      : resume
        ? "Good to see you back."
        : pctAll === 0
          ? "A great day to begin."
          : "Every session moves you forward."

  return (
    <>
      {/* The date sits under the greeting as a quiet line, not a caps label over it: the heading leads. */}
      <PageTitle
        title={canTeach ? "My courses" : `${greeting}, ${user.firstName}`}
        subtitle={
          canTeach
            ? "Courses you own and the updates you have shared."
            : (
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Sky weight="duotone" className={cn("size-[1.15em] shrink-0", hour < 17 ? "text-[#D9932B]" : "text-[#7A68C6]")} />
                  <span>{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</span>
                  {nudge && (
                    <>
                      <span aria-hidden className="text-heading/20">·</span>
                      <span className="text-heading/75">{nudge}</span>
                    </>
                  )}
                </span>
              )
        }
      />

      <ErrorNote error={error} />

      {/* Wide screens: a main column and a quiet side rail, as Notion and Apple lay out a home page. The wrapper has no box
          below that width (display: contents), so the sections stack and space exactly as they always have. */}
      <div
        className={cn(
          "stagger contents space-y-8 sm:space-y-10",
          // Nothing to put in the rail until there is a course, so the shelf takes the full width.
          !canTeach && (loading || courses.length > 0) && "xl:grid xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start xl:gap-x-10 xl:gap-y-10 xl:space-y-0 xl:[&>*]:col-start-1 xl:[&_h2.display]:text-[1.25rem] xl:[&_h2.display]:font-semibold"
        )}
      >
      {progress && progress.courseCount > 0 && (
        <section className="space-y-4">
          {resume && <ResumeBand video={resume} className="leaf" />}
          <div className={cn(!canTeach && "xl:hidden")}>
          <Figures
            items={[
              {
                label: "Overall progress",
                value: `${progress.totals.percent}%`,
                href: "/progress",
              },
              {
                label: "Videos completed",
                value: progress.totals.videosCompleted,
                of: progress.totals.videosTotal,
                href: "/learn",
              },
              {
                label: "Tests attempted",
                value: progress.totals.practiceDone + progress.totals.mockDone,
                of: progress.totals.practiceTotal + progress.totals.mockTotal,
                href: "/practice",
              },
              {
                label: "Average mock score",
                value: progress.totals.mockAvgPercent === null ? "–" : `${progress.totals.mockAvgPercent}%`,
                href: "/progress",
              },
            ]}
          />
          </div>
        </section>
      )}

      {!canTeach && courses.length > 0 && (progress?.courseCount || flashcards) && <Rail progress={progress} flashcards={flashcards} />}

      {!canTeach && notes !== false && courses.length > 0 && (
        <section className="space-y-4 xl:hidden">
          <SectionHead title="Notes" aside={notes && notes.count > 0 && <span className="tnum">{notes.count}</span>} />
          {notes === null ? (
            <Skeleton className="h-[11.75rem] rounded-2xl" />
          ) : notes.recent.length > 0 ? (
            <NotesList notes={notes} onOpen={setOpenNote} />
          ) : (
            <>
              <Empty icon={NotePencilIcon} title="No notes yet" text="Your instructors haven't shared any. They'll show up here for quick revision." className="md:hidden" />
              {/* Desktop: a quiet one-line notice rather than a tall empty box. */}
              <div className="leaf hidden items-center gap-4 bg-white px-5 py-4 shadow-(--shadow-surface) md:flex">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px_4px_12px_4px] bg-[#E5EEE6] text-[#264536]">
                  <NotePencilIcon weight="duotone" className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-heading">No notes yet</p>
                  <p className="text-[13px] text-heading/55">Your instructors haven&apos;t shared any. They&apos;ll show up here for quick revision.</p>
                </div>
              </div>
            </>
          )}
          {openNote && <PdfPreview title={openNote.title} load={() => downloadNote(openNote.id)} onClose={() => setOpenNote(null)} />}
        </section>
      )}

      <section className="space-y-4">
        <div className="space-y-1">
          <SectionHead
            title={shelf.length === 0 ? (canTeach ? "Courses" : "Your courses") : shelf.some(hasFree) ? "Start with a free lesson" : "Find your course"}
            aside={
              shelf.length > 0 ? (
                <Link href="/explore" className="-m-2 inline-flex items-center gap-1 p-2 font-semibold text-primary hover:underline">
                  See all courses <ArrowRightIcon weight="bold" className="size-3.5" />
                </Link>
              ) : (
                courses.length > 0 && <span className="tnum">{canTeach ? courses.length : `${courses.length} enrolled`}</span>
              )
            }
          />
          {shelf.some(hasFree) && <p className="text-sm text-muted-foreground">No enrollment needed.</p>}
        </div>
        {loading && (canTeach ? <Loading rows={3} /> : <CourseCardsLoading />)}
        {!loading && courses.length === 0 && !error && shelf.length === 0 && (
          <Empty
            icon={BookOpenTextIcon}
            title={canTeach ? "No courses yet" : "Start with a free lesson"}
            text={canTeach ? "You don't own any courses yet." : "Free lessons are open to everyone, no enrollment needed."}
            explore={!canTeach}
            exploreVariant="navy"
          />
        )}
        {shelf.length > 0 && (
          <ul className={cn("grid gap-4 md:gap-5", shelf.length === 1 && "sm:max-w-md", shelf.length > 1 && "sm:grid-cols-2", shelf.length > 2 && "lg:grid-cols-3")}>
            {shelf.map((c, i) => (
              // Three don't fit two columns: the odd one waits for the wider layout rather than sit alone on a row.
              <li key={c.id} className={cn("flex", i === 2 && "sm:max-lg:hidden")}>
                <StarterCourseCard course={c} index={i} />
              </li>
            ))}
          </ul>
        )}
        {/* Students: each course is a card of its own, the thing on this page they open most. */}
        {!canTeach && courses.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 md:gap-5">
            {courses.map((c, i) => (
              <li key={c.id} className={cn("flex", courses.length === 1 && "sm:col-span-2")}>
                <StudentCourseCard course={c} index={i} progress={progress?.courses.find((p) => p.courseId === c.id)} href={courseHref(c.id)} />
              </li>
            ))}
          </ul>
        )}
        {/* Instructors: a desk of courses to manage. Wide tiles with a small cover, unlike a student's tall covers, so the
            two never read alike; each says at a glance whether it is live. */}
        {canTeach && courses.length > 0 && (
          <div className="space-y-7">
            {desk.map(({ status, items }) => {
              const s = DESK_STATUS[status]
              return (
                <section key={status} aria-labelledby={`desk-${status}`} className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className={cn("flex size-7 items-center justify-center rounded-[9px_3px_9px_3px]", s.tag)}>
                      <s.icon weight="bold" className="size-3.5" />
                    </span>
                    <h3 id={`desk-${status}`} className="text-[15px] font-semibold text-heading">
                      {s.group} <span className="tnum font-normal text-heading/40">{items.length}</span>
                    </h3>
                  </div>
                  <ul className="grid gap-3 sm:grid-cols-2 md:gap-4">
                    {items.map((c) => (
                      <li key={c.id} className="flex">
                        <InstructorCourseCard course={c} tone={COVERS[groupTone.get(c.batchGroupId)! % COVERS.length]} href={courseHref(c.id)} />
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>
        )}
      </section>

      {canTeach && owned.size > 0 && <NewPost courses={courses} onPosted={load} />}

      {/* Someone with no courses has no instructors yet, so there is nothing to wait for here. */}
      {(canTeach || loading || courses.length > 0 || posts.length > 0) && (
      <section className="space-y-4">
        <SectionHead title={canTeach ? "Updates" : "From your instructors"} />
        {loading && <Loading rows={2} />}
        {!loading && posts.length === 0 && (
          <div className="leaf flex items-center gap-4 bg-white px-5 py-4 shadow-(--shadow-surface)">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px_4px_12px_4px] bg-[#EAE6F4] text-[#3A3163]">
              <MegaphoneSimpleIcon weight="duotone" className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-heading">No updates yet</p>
              <p className="text-[13px] text-heading/55">
                {canTeach ? "Updates you post to your courses appear here." : "Announcements and links from your instructors will appear here."}
              </p>
            </div>
          </div>
        )}
        {posts.length > 0 && (
          <ol className="divide-y divide-border rounded-xl bg-card px-4 shadow-[0_1px_2px_rgba(16,42,67,0.04),0_4px_16px_-6px_rgba(16,42,67,0.08)] md:rounded-none md:border-y md:border-border md:bg-transparent md:px-0 md:shadow-none">
            {posts.map((p) => (
              <li key={p.id} className="flex gap-4 py-5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-navy text-[13px] font-medium text-white">
                  {p.authorName.trim().charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[13px] text-muted-foreground">
                      <span className="font-medium text-heading">{p.authorName}</span>
                      <span className="mx-1.5 text-gray-300">·</span>
                      <Link href={courseHref(p.courseId)} className="hover:text-heading hover:underline">
                        {p.courseTitle}
                      </Link>
                      <span className="mx-1.5 text-gray-300">·</span>
                      <time dateTime={p.createdAt} title={new Date(p.createdAt).toLocaleString()}>
                        {relative(p.createdAt)}
                      </time>
                    </p>
                    {canTeach && owned.has(p.courseId) && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Delete post"
                        className="-mt-1 text-gray-400"
                        onClick={async () => {
                          if (!confirm("Delete this post?")) return
                          try {
                            await deletePost(p.id)
                            setPosts((x) => x.filter((y) => y.id !== p.id))
                          } catch (e) {
                            setError(errMsg(e))
                          }
                        }}
                      >
                        <TrashIcon />
                      </Button>
                    )}
                  </div>
                  {/* Rendered as text, never as HTML. */}
                  <p className="max-w-[68ch] text-[15px] leading-relaxed whitespace-pre-wrap text-gray-700">{p.content}</p>
                  {p.links && p.links.length > 0 && (
                    <ul className="space-y-1 text-sm">
                      {p.links.map((l) => (
                        <li key={l}>
                          <a
                            href={l}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="inline-flex items-center gap-1 break-all text-primary hover:underline"
                          >
                            {l}
                            <ArrowUpRightIcon className="size-3.5 shrink-0" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      )}
      </div>
    </>
  )
}

/*
 * Desktop colour, two hues with one job each, as in Apple's own apps. Blue is the accent: progress and the action to take.
 * Green is achievement: what's mastered or finished. Everything else stays navy and gray. Phones keep the navy bars.
 */
// Bars are 6px on desktop so their colour reads at a glance; 4px on phones as before.
const BAR = "md:[&_[data-slot=progress-track]]:h-1.5"
const PROGRESS_BAR = `${BAR} md:[&_[data-slot=progress-indicator]]:bg-primary md:[&_[data-slot=progress-track]]:bg-primary/[0.12]`
const DONE_BAR = `${BAR} md:[&_[data-slot=progress-indicator]]:bg-[#34C759] md:[&_[data-slot=progress-track]]:bg-[#34C759]/[0.15]`
const DONE_TEXT = "md:text-[#248A3D]"

/**
 * A course's short code and its title without it: "Investment Funds in Canada ( IFC )" → "IFC" and "Investment Funds in
 * Canada". Titles without a code in brackets keep their full name and use the initials of their first words. A one-word
 * title has no initials to speak of: a short one is its own code ("IFC"), a long one gives its first letters.
 */
function courseName(title: string) {
  // A number at the end (before any bracket) tells two parts of one course apart: "CSE-1" and "CSE-2".
  const numberMatch = title.match(/\b(\d{1,2})\s*(\([^)]*\))?\s*$/)
  const suffix = numberMatch ? `-${numberMatch[1]}` : ""
  const m = title.match(/^(.*?)\s*\(\s*([A-Za-z0-9&]{2,6})\s*\)\s*$/)
  if (m && m[1]) return { code: m[2].toUpperCase() + suffix, name: m[1] }
  const words = title.split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w))
  if (words.length === 1) return { code: (words[0].length <= 6 ? words[0] : words[0].slice(0, 3)).toUpperCase(), name: title }
  const initials = words.slice(0, 3).map((w) => w[0].toUpperCase()).join("")
  return { code: initials ? initials + suffix : "•", name: title }
}

/* Cover tones: soft paper colours, each with its own deep ink for the code, status and progress line, so a shelf of
   courses reads as calm colour rather than a row of dark slabs. Blue stays the page's accent for actions; the covers are
   identity, so none of them is blue. They follow list order, so neighbours never match. */
const COVERS = [
  { bg: "#E5EEE6", glow: "#F3F8F2", ink: "#264536", bar: "#3F8A63" }, // sage
  { bg: "#F4E8D9", glow: "#FBF5EC", ink: "#5B3A1E", bar: "#C27A35" }, // apricot
  { bg: "#EAE6F4", glow: "#F6F4FB", ink: "#3A3163", bar: "#7A68C6" }, // lilac
  { bg: "#F4E4E2", glow: "#FBF3F2", ink: "#5A2C2B", bar: "#C25A52" }, // rose clay
]

const STATUS = {
  new: { label: "Not started", cta: "Start" },
  started: { label: "In progress", cta: "Continue" },
  done: { label: "Completed", cta: "Review" },
} as const

/**
 * One course as a cover, the way Books and TV shelve things: the code set large on a soft tone and one round control. The
 * title link is stretched over it, so it is one target. Pointing at it deepens the card and lifts the code; pressing
 * settles the whole card. `cta` is a verb the control opens into on hover; at rest, and on touch, it stays round.
 */
function CoverCard({
  tone,
  code,
  name,
  description,
  href,
  icon,
  cta,
  progress,
  footer,
}: {
  tone: (typeof COVERS)[number]
  code: string
  name: string
  description?: string | null
  href: string
  icon: React.ReactNode
  cta?: string
  progress?: React.ReactNode
  footer: React.ReactNode
}) {
  return (
    <Card className="course-card tap group relative w-full gap-0 overflow-hidden py-0 has-[.tap-link:focus-visible]:outline-2 has-[.tap-link:focus-visible]:outline-offset-2 has-[.tap-link:focus-visible]:outline-ring">
      <div
        className="relative h-28 overflow-hidden px-5 pt-4 text-(--ink) shadow-[inset_0_1px_0_rgba(255,255,255,0.7),inset_0_-0.5px_0_rgba(0,0,0,0.05)]"
        style={
          {
            "--ink": tone.ink,
            "--bar": tone.bar,
            backgroundColor: tone.bg,
            backgroundImage: `radial-gradient(120% 140% at 0% 0%, ${tone.glow} 0%, transparent 60%)`,
          } as React.CSSProperties
        }
      >
        {/* One quiet disc of the cover's own ink behind the play control gives the flat colour depth; it eases
            outward under the pointer while a soft light rises in the corner. */}
        <span
          aria-hidden
          className="pointer-events-none absolute -right-12 -bottom-20 size-52 rounded-full bg-(--ink)/[0.055] transition-transform duration-500 ease-(--ease-out) group-hover:scale-110"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_120%_at_0%_0%,rgba(255,255,255,0.55),transparent_60%)] opacity-0 transition-opacity duration-300 ease-(--ease-out) group-hover:opacity-100"
        />
        <p
          aria-hidden
          className="display absolute bottom-5 left-5 text-[2.75rem] leading-none font-bold tracking-[-0.035em] text-(--ink) transition-transform duration-300 ease-(--ease-out) group-hover:-translate-y-0.5"
        >
          {code}
        </p>
        <span
          aria-hidden
          className="absolute right-4 bottom-4 flex h-10 items-center rounded-full bg-white/90 pr-3.5 pl-3 text-(--ink) shadow-[0_0_0_0.5px_rgba(0,0,0,0.06),0_1px_2px_rgba(0,0,0,0.05),0_8px_20px_-10px_rgba(0,0,0,0.3)] backdrop-blur-sm transition-[transform,background-color] duration-200 ease-(--ease-out) group-hover:bg-white group-active:scale-95"
        >
          {icon}
          {cta && (
            <span className="grid grid-cols-[0fr] transition-[grid-template-columns] duration-300 ease-(--ease-out) group-hover:grid-cols-[1fr]">
              <span className="overflow-hidden text-[13px] font-semibold whitespace-nowrap">
                <span className="pl-1.5">{cta}</span>
              </span>
            </span>
          )}
        </span>
        {progress}
      </div>

      <div className="flex flex-1 flex-col px-5 pt-4 pb-5">
        <h3 className="display line-clamp-2 text-[1.0625rem] leading-snug tracking-[-0.015em] text-heading">
          <Link href={href} className="tap-link outline-none [overflow-wrap:anywhere] after:absolute after:inset-0">
            {name}
          </Link>
        </h3>
        {description && <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
        <div className="mt-auto flex items-end justify-between gap-4 pt-4 text-[13px]">{footer}</div>
      </div>
    </Card>
  )
}

/** One enrolled course, with where you are along the bottom edge of its cover. */
function StudentCourseCard({ course, progress: p, href, index }: { course: Course; progress?: CourseProgress; href: string; index: number }) {
  const pct = Math.max(0, Math.min(100, p?.percent ?? 0))
  const key = pct >= 100 ? "done" : pct > 0 || (p && (p.videosInProgress > 0 || p.quizAttempts > 0)) ? "started" : "new"
  const status = STATUS[key]
  const cover = COVERS[index % COVERS.length]
  const { code, name } = courseName(course.title)
  const tests = p ? p.practiceTotal + p.mockTotal : 0
  // Only what the course actually has: a course with no videos doesn't say "0 of 0 videos".
  const meta = [
    p && p.videosTotal > 0 && `${p.videosCompleted} of ${p.videosTotal} videos`,
    p && tests > 0 && `${p.practiceDone + p.mockDone} of ${tests} tests`,
  ].filter(Boolean)
  return (
    <CoverCard
      tone={key === "done" ? { ...cover, bar: "#34C759" } : cover}
      code={code}
      name={name}
      description={course.shortDescription}
      href={href}
      icon={key === "done" ? <CheckIcon weight="bold" className="size-4" /> : <PlayIcon weight="fill" className="size-4" />}
      cta={status.cta}
      progress={
        <Progress
          value={pct}
          aria-label={`${name}: ${pct}% complete`}
          className="absolute inset-x-0 bottom-0 gap-0 [&_[data-slot=progress-indicator]]:rounded-none [&_[data-slot=progress-indicator]]:bg-(--bar) [&_[data-slot=progress-track]]:h-[3px] [&_[data-slot=progress-track]]:rounded-none [&_[data-slot=progress-track]]:bg-(--ink)/10"
        />
      }
      footer={
        // Where you stand, in words at full contrast beside what the course holds; the cover stays artwork.
        <>
          <p className="tnum min-w-0 text-muted-foreground">{meta.join("  ·  ")}</p>
          <p className="tnum inline-flex shrink-0 items-center gap-1.5 font-semibold text-heading">
            {key === "done" && <CheckIcon weight="bold" className="size-3.5 text-[#248A3D]" />}
            {key === "started" ? (
              <>
                {pct}%<span className="font-normal text-muted-foreground">complete</span>
              </>
            ) : (
              status.label
            )}
          </p>
        </>
      }
    />
  )
}

/* Each status has a word, an icon and a colour, so it reads even at a glance or without colour: green "Published" with a
   broadcast mark, amber "Draft" with a pencil, grey "Archived" with a box. */
const DESK_STATUS: Record<CourseStatus, { label: string; group: string; icon: Icon; tag: string }> = {
  published: {
    label: "Published",
    group: "Published",
    icon: BroadcastIcon,
    tag: "bg-[#E6F6EA] text-[#1D6E35]",
  },
  draft: {
    label: "Draft",
    group: "Drafts",
    icon: PencilSimpleLineIcon,
    tag: "bg-[#FFF2DB] text-[#8A5300]",
  },
  archived: {
    label: "Archived",
    group: "Archived",
    icon: ArchiveIcon,
    tag: "bg-black/[0.05] text-heading/60",
  },
}
const DESK_ORDER: CourseStatus[] = ["published", "draft", "archived"]

/**
 * One course on an instructor's desk. Where a student's card is a tall cover to open and play, this one is a wide row:
 * a small cover tile like an app icon, the name, and whether it is live. A draft's tile is outlined in dashes, still a
 * sketch; an archived one fades. The whole card opens the course to manage it.
 */
function InstructorCourseCard({ course, tone, href }: { course: Course; tone: (typeof COVERS)[number]; href: string }) {
  const { code, name } = courseName(course.title)
  const batch = batchLabel(course)
  const status = DESK_STATUS[course.status]
  return (
    <Card className="course-card tap group relative w-full flex-row items-start gap-4 px-4 py-4 has-[.tap-link:focus-visible]:outline-2 has-[.tap-link:focus-visible]:outline-offset-2 has-[.tap-link:focus-visible]:outline-ring sm:px-5">
      <div
        aria-hidden
        className={cn(
          "relative flex size-[4.25rem] shrink-0 items-end overflow-hidden rounded-[16px_5px_16px_5px] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),inset_0_0_0_0.5px_rgba(0,0,0,0.06)] transition-[transform,filter,opacity] duration-300 ease-(--ease-out) group-hover:-translate-y-0.5",
          course.status === "draft" && "outline-[1.5px] outline-offset-2 outline-(--ink)/35 outline-dashed",
          course.status === "archived" && "opacity-60 grayscale"
        )}
        style={
          {
            "--ink": tone.ink,
            backgroundColor: tone.bg,
            backgroundImage: `radial-gradient(120% 140% at 0% 0%, ${tone.glow} 0%, transparent 60%)`,
            color: tone.ink,
          } as React.CSSProperties
        }
      >
        <span className="pointer-events-none absolute -right-5 -bottom-7 size-16 rounded-full bg-current opacity-[0.07]" />
        <span className={cn("display relative leading-none font-bold tracking-[-0.03em]", code.length > 3 ? "text-[1.125rem]" : "text-[1.375rem]")}>
          {code}
        </span>
        {batch && (
          <span className="tnum absolute top-1.5 right-1.5 rounded-full bg-white/85 px-1.5 py-px text-[10px] font-semibold shadow-[0_0_0_0.5px_rgba(0,0,0,0.06)]">
            {batch}
          </span>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col self-stretch">
        <h3 className="display line-clamp-2 text-[1.0625rem] leading-snug tracking-[-0.015em] text-heading">
          <Link href={href} className="tap-link outline-none [overflow-wrap:anywhere] after:absolute after:inset-0">
            {name}
            {batch && <span className="sr-only">, batch {batch}</span>}
          </Link>
        </h3>
        {course.shortDescription && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">{course.shortDescription}</p>}
        <div className="mt-auto flex min-h-6 items-center gap-x-2.5 pt-3 text-[13px] text-muted-foreground">
          <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-full pr-2.5 pl-2 text-[12px] font-semibold", status.tag)}>
            <status.icon weight="bold" className="size-3.5" />
            {status.label}
          </span>
          {course.visibility === "private" && (
            <span className="inline-flex shrink-0 items-center gap-1">
              <LockSimpleIcon className="size-3.5" /> Private
            </span>
          )}
          {course.isFree && <span className="shrink-0">Free</span>}
          <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 font-medium text-heading/40 transition-[color,transform] duration-200 ease-(--ease-out) group-hover:translate-x-0.5 group-hover:text-primary group-focus-within:text-primary">
            Manage <CaretRightIcon weight="bold" className="size-3" />
          </span>
        </div>
      </div>
    </Card>
  )
}

const hasFree = (c: CatalogCourse) => c.isFree || c.freeLessonCount > 0 || c.freeVideoCount > 0

/** The courses to show someone with none yet: the newest batch of each, free ones first, none that are still empty. */
const starterCourses = (catalog: CatalogCourse[]) => {
  const filled = latestBatches(catalog).filter((c) => c.lessonCount > 0 || c.videoCount > 0)
  return [...filled.filter(hasFree), ...filled.filter((c) => !hasFree(c))].slice(0, 3)
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`

/** What a newcomer can open right now. Says "free" only when the course really has something free. */
function offer(c: CatalogCourse) {
  if (c.freeLessonCount > 0) return count(c.freeLessonCount, "free lesson")
  if (c.freeVideoCount > 0) return count(c.freeVideoCount, "free video")
  if (c.isFree) return "Free course"
  return c.lessonCount > 0 ? count(c.lessonCount, "lesson") : count(c.videoCount, "video")
}

/** A course someone can try before they are enrolled. No verb on the cover: it stays in words below, so touch sees it too. */
function StarterCourseCard({ course, index }: { course: CatalogCourse; index: number }) {
  const { code, name } = courseName(course.title)
  const watch = course.freeVideoCount > 0
  return (
    <CoverCard
      tone={COVERS[index % COVERS.length]}
      code={code}
      name={name}
      description={course.shortDescription}
      href={`/courses/${course.id}?from=explore`}
      icon={watch ? <PlayIcon weight="fill" className="size-4" /> : <ArrowRightIcon weight="bold" className="size-4" />}
      footer={
        <>
          <p className="tnum whitespace-nowrap text-muted-foreground">{offer(course)}</p>
          <p className="shrink-0 font-semibold text-primary">{watch ? "Watch free" : "Preview course"}</p>
        </>
      }
    />
  )
}

/** Placeholder covers shaped like the real ones, so nothing jumps when courses arrive. */
function CourseCardsLoading() {
  return (
    <ul aria-busy="true" aria-label="Loading courses" className="grid gap-4 sm:grid-cols-2">
      {[0, 1].map((i) => (
        <li key={i}>
          <Card className="course-card gap-0 overflow-hidden py-0">
            <Skeleton className="h-28 rounded-none" />
            <div className="px-5 pt-4 pb-5">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="mt-2.5 h-3 w-full" />
              <Skeleton className="mt-1.5 h-3 w-2/3" />
              <Skeleton className="mt-5 h-3 w-1/3" />
            </div>
          </Card>
        </li>
      ))}
    </ul>
  )
}

/**
 * Wide screens: the at-a-glance column. Progress reads as a short list of properties under one headline number,
 * and flashcards sit beneath it, so the main column is left for what you'll actually open.
 */
function Rail({ progress, flashcards }: { progress: ProgressSummary | null; flashcards: MyFlashcards | null }) {
  const t = progress?.totals
  const deck = flashcards?.recent ?? flashcards?.decks[0] ?? null
  return (
    <aside className="hidden space-y-4 xl:sticky xl:top-20 xl:col-start-2! xl:row-span-6 xl:row-start-1 xl:block">
      {t && (
        <RailCard title="Progress" href="/progress" link="Details">
          <div className="px-5 pt-1 pb-4">
            <p className="display tnum text-[2.25rem] leading-none text-heading">{t.percent}%</p>
            <p className="mt-1.5 text-[13px] text-heading/50">of all your course work</p>
            <Bar value={t.percent} className={cn("mt-3.5", t.percent >= 100 ? DONE_BAR : PROGRESS_BAR)} />
          </div>
          <dl className="border-t border-black/[0.06]">
            {[
              { label: "Videos completed", value: `${t.videosCompleted} of ${t.videosTotal}`, href: "/learn" },
              { label: "Tests attempted", value: `${t.practiceDone + t.mockDone} of ${t.practiceTotal + t.mockTotal}`, href: "/practice" },
              { label: "Average mock score", value: t.mockAvgPercent === null ? "–" : `${t.mockAvgPercent}%`, href: "/progress" },
            ].map((r) => (
              <Link
                key={r.label}
                href={r.href}
                className="group flex items-center justify-between gap-3 px-5 py-2.5 text-[13px] transition-colors duration-150 not-last:border-b not-last:border-black/[0.05] hover:bg-black/[0.02]"
              >
                <dt className="text-heading/60">{r.label}</dt>
                <dd className="tnum flex items-center gap-1.5 font-medium text-heading">
                  {r.value}
                  <CaretRightIcon weight="bold" className="size-3 text-heading/25 transition-transform duration-150 group-hover:translate-x-0.5" />
                </dd>
              </Link>
            ))}
          </dl>
        </RailCard>
      )}

      {flashcards && (
        <RailCard title="Flashcards" href={flashcards.decks.length > 0 ? "/flashcards" : undefined} link="All decks">
          {deck ? (
            <div className="space-y-3 px-5 pt-1 pb-5">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-heading">{deckName(deck)}</p>
                <p className="truncate text-[13px] text-heading/50">{deck.courseTitle}</p>
              </div>
              {/* What's mastered is an achievement, so this one bar is green. */}
              <Bar value={deck.cardCount ? (deck.myMastered / deck.cardCount) * 100 : 0} className={DONE_BAR} />
              <div className="flex items-center justify-between gap-3">
                <span className="tnum text-[13px] text-heading/55">
                  <span className={cn("font-semibold text-heading", deck.myMastered > 0 && DONE_TEXT)}>{deck.myMastered}</span> of {deck.cardCount} mastered
                </span>
                <Link href={deckHref(deck.id)} className={cn(buttonVariants({ size: "sm" }), "h-8 rounded-full bg-primary px-4 hover:bg-brand-blue-dark")}>
                  Study
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex gap-3.5 px-5 pt-1.5 pb-5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px_4px_11px_4px] bg-[#E5EEE6] text-[#264536]">
                <CardsIcon weight="duotone" className="size-[18px]" />
              </span>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                <span className="font-semibold text-heading">No decks yet.</span> When your instructors publish flashcards, they&apos;ll show up here for quick revision.
              </p>
            </div>
          )}
        </RailCard>
      )}
    </aside>
  )
}

function RailCard({ title, href, link, children }: { title: string; href?: string; link: string; children: React.ReactNode }) {
  return (
    <section className="leaf overflow-hidden bg-white shadow-(--shadow-surface)">
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <h2 className="text-[13px] font-semibold text-heading/60">{title}</h2>
        {href && (
          <Link href={href} className="text-[13px] font-medium text-primary transition-opacity hover:opacity-70">
            {link}
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

/** "5h ago", "2d ago", then a date. */
function relative(iso: string) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000)
  if (mins < 1) return "just now"
  if (mins < 60) return `${mins}m ago`
  const h = Math.round(mins / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.round(h / 24)
  if (d < 7) return `${d}d ago`
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
}

function NewPost({ courses, onPosted }: { courses: Course[]; onPosted: () => void }) {
  const me = useUser()!
  const [courseId, setCourseId] = useState("")
  const [content, setContent] = useState("")
  const [links, setLinks] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!courseId) return setError("Choose a course.")
    setSaving(true)
    try {
      await createPost({
        courseId,
        content: content.trim(),
        links: links.split("\n").map((l) => l.trim()).filter(Boolean),
      })
      setContent("")
      setLinks("")
      onPosted()
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="bg-white">
      <CardHeader>
        <CardTitle>Post an update</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field>
            <FieldLabel htmlFor="pcourse">Course</FieldLabel>
            <Select id="pcourse" required value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">Select a course…</option>
              {courses.filter((c) => c.instructorId === me.id).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="pcontent">Message</FieldLabel>
            <Textarea id="pcontent" required value={content} onChange={(e) => setContent(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="plinks">Links (one per line, http or https)</FieldLabel>
            <Textarea id="plinks" className="min-h-14" value={links} onChange={(e) => setLinks(e.target.value)} />
          </Field>
          <ErrorNote error={error} />
          <Button type="submit" disabled={saving} className="w-full sm:w-auto">
            {saving && <CircleNotchIcon className="animate-spin" />}
            Post
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
