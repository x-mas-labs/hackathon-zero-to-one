// Keep game preferences usable if a browser rejects storage access, even mid-visit.
// Never install this shim on window. Authentication and payments require real persistence.
export function resilientStorage(resolve, onFailure) {
  const fallback = new Map()
  let notified = false
  function failed() {
    if (notified) return
    notified = true
    onFailure()
  }
  return {
    getItem(key) {
      if (fallback.has(key)) return fallback.get(key)
      try {
        return resolve().getItem(key)
      } catch {
        failed()
        return null
      }
    },
    setItem(key, value) {
      try {
        resolve().setItem(key, String(value))
        fallback.delete(key)
      } catch {
        fallback.set(key, String(value))
        failed()
      }
    },
    removeItem(key) {
      try {
        resolve().removeItem(key)
        fallback.delete(key)
      } catch {
        fallback.set(key, null)
        failed()
      }
    },
  }
}

function warn() {
  if (document.getElementById('storageNotice')) return
  const notice = document.createElement('button')
  notice.id = 'storageNotice'
  notice.textContent = '기기에 저장할 수 없어요. 새로고침하면 일부 기록이 사라져요.  ×'
  notice.setAttribute('aria-live', 'polite')
  notice.onclick = () => notice.remove()
  document.body.append(notice)
}

export const localStore = resilientStorage(() => window.localStorage, warn)
export const sessionStore = resilientStorage(() => window.sessionStorage, warn)
