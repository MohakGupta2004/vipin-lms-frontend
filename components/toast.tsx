"use client"

let el: HTMLDivElement | null = null
let timer: ReturnType<typeof setTimeout> | undefined

/** Shows a short message above the bottom of the screen; a new toast replaces the last one. */
export function toast(message: string) {
  if (typeof document === "undefined") return
  if (!el) {
    el = document.createElement("div")
    el.setAttribute("role", "status")
    el.className =
      "fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-navy px-4 py-2 text-sm font-medium text-white shadow-lg md:bottom-8"
    document.body.appendChild(el)
  }
  el.textContent = message
  clearTimeout(timer)
  timer = setTimeout(() => {
    el?.remove()
    el = null
  }, 3500)
}

/** "Also added to N other batches" after a create that synced. */
export function toastSynced(courseIds?: string[]) {
  const n = courseIds?.length ?? 0
  if (n) toast(`Also added to ${n} other ${n === 1 ? "batch" : "batches"}`)
}
