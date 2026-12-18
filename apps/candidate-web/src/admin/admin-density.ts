import { useCallback, useState } from 'react'

/** Row density of the admin tables: comfortable rows are at least 40 px, compact rows 32 px. */
export type AdminDensity = 'comfortable' | 'compact'

const STORAGE_KEY = 'tsa_admin_density'

export function readStoredAdminDensity(storage: Pick<Storage, 'getItem'> | null | undefined): AdminDensity {
  try {
    return storage?.getItem(STORAGE_KEY) === 'compact' ? 'compact' : 'comfortable'
  } catch {
    return 'comfortable'
  }
}

function browserStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

export function useAdminDensity() {
  const [density, setDensity] = useState<AdminDensity>(() => readStoredAdminDensity(browserStorage()))
  const toggleDensity = useCallback(() => {
    setDensity((prev) => {
      const next: AdminDensity = prev === 'compact' ? 'comfortable' : 'compact'
      try {
        browserStorage()?.setItem(STORAGE_KEY, next)
      } catch {
        // Ignore storage errors in private browsing.
      }
      return next
    })
  }, [])
  return { density, toggleDensity }
}
