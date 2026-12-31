/** localStorage can throw inside a sandboxed frame. Losing a best score is fine; crashing is not. */
export const load = (key) => {
  try {
    return window.localStorage.getItem(`control-lab:${key}`)
  } catch {
    return null
  }
}
export const save = (key, value) => {
  try {
    window.localStorage.setItem(`control-lab:${key}`, String(value))
  } catch {
    // Storage is blocked. Keep the value in memory only.
  }
}
