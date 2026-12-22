import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { apiFor, MODES, modeHref, readMode } from '@/api/mode'
import type { ApiError, Attempt, CatalogProfile, Domain } from '@/api/types'
import { LoginScreen } from '@/screens/LoginScreen'
import { HomeScreen } from '@/screens/HomeScreen'
import { CatalogScreen } from '@/screens/CatalogScreen'
import { FullTestGate } from '@/screens/FullTestGate'
import { PaperListScreen } from '@/screens/PaperListScreen'
import { papersApi, type PaperCatalog, type PaperChoice } from '@/api/papers'
import { guestPathOf, loadPublicDemo, startGuest, type PublicDemo } from '@/api/public'
import { enablePaperFullTests, simulationApi } from '@/api/simulation'
import { sectionProfile, type DeckMessage } from '@/components/MagicCards'
import { PixelCat } from '@/components/PixelCat'
import { Masthead, PageFooter } from '@/ui/Shell'

const AttemptScreen = lazy(() => import('@/screens/AttemptScreen').then((m) => ({ default: m.AttemptScreen })))
const SimulationScreen = lazy(() => import('@/screens/SimulationScreen').then((m) => ({ default: m.SimulationScreen })))
const AboutScreen = lazy(() => import('@/screens/AboutScreen').then((m) => ({ default: m.AboutScreen })))
const AdminScreen = lazy(() => import('@/screens/AdminScreen').then((m) => ({ default: m.AdminScreen })))

const ScreenFallback = ({ label = 'Đang tải trang…' }: { label?: string }) => (
  <main className="flex-1 grid place-items-center px-8 py-16" role="status"><PixelCat animation="walk" caption={label} /></main>
)

type View =
  | { name: 'loading' }
  // The synthetic A/B sign-in, only on servers without one-click guests.
  | { name: 'login'; message: string | null }
  // The page's cards: the home (four), "Thi từng phần" (three) or, on the full-test page, its gate.
  | { name: 'cards'; message: DeckMessage | null }
  // "Đề soạn sẵn" of one card: a section's original papers, or the full tests put together from them.
  | { name: 'papers'; scope: Domain | 'FULL'; catalog: PaperCatalog | null; message: DeckMessage | null }
  | { name: 'attempt'; attempt: Attempt }
  | { name: 'simulation' }

const page = readMode()
const query = new URLSearchParams(window.location.search).get('page')
const aboutPage = query === 'about'
const adminPage = query === 'admin'
const api = apiFor(page)
const OPEN_STATES = ['CREATED', 'IN_PROGRESS', 'SUBMITTED', 'EXPIRED']
const CLOSED_SECTION = 'Phần thi này chưa mở.'
const CLOSED_FULL_TEST = 'Bài thi thử đầy đủ chưa mở. Bạn vẫn có thể thi riêng từng phần.'
const OTHER_TEST_OPEN = 'Bạn đang có một bài thi khác chưa nộp (ví dụ bài thi thử đầy đủ). Hãy mở lại bài đó để làm tiếp hoặc nộp bài, rồi quay lại đây.'
// A pre-made paper is a fixed form, exactly as published.
const FIXED_FORM = { formMode: 'PUBLISHED_FIXED', reuseMode: 'FIXED_AS_PUBLISHED' }

function messageOf(error: unknown): string {
  return (error as ApiError)?.message || 'Yêu cầu chưa hoàn tất. Hãy thử lại.'
}

function isAuthError(error: unknown): boolean {
  const code = (error as ApiError)?.code
  return code === 'UNAUTHENTICATED' || code === 'FORBIDDEN'
}

const failure = (error: unknown): DeckMessage => ({ tone: 'error', text: messageOf(error) })
const notice = (text: string): DeckMessage => ({ tone: 'info', text })

export default function App() {
  const [view, setView] = useState<View>({ name: 'loading' })
  const [profiles, setProfiles] = useState<CatalogProfile[] | null>(null)
  const [signedIn, setSignedIn] = useState(false)
  const [actor, setActor] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  // The card whose test is being opened: a domain, or FULL for the full test.
  const [opening, setOpening] = useState<string | null>(null)
  // A sign-out request is running: the cards wait, and nothing says a test is opening.
  const [signingOut, setSigningOut] = useState(false)
  // Whether the server offers a full test; unknown until a signed-in visitor's home has read the full-test catalog.
  const [fullTestOffered, setFullTestOffered] = useState<boolean | null>(null)
  // A full test in progress hides the site header and footer, as a section test does.
  const [examFocus, setExamFocus] = useState(false)
  const [publicDemo, setPublicDemo] = useState<PublicDemo | null>(null)
  const demo = useRef<PublicDemo | null>(null)

  useEffect(() => {
    document.documentElement.lang = 'vi'
  }, [])

  // Without a session the cards stay: a click starts this browser's guest. Servers without guests keep the A/B sign-in.
  const toEntry = useCallback((message: DeckMessage | null) => {
    setSignedIn(false)
    setProfiles(null)
    setFullTestOffered(null)
    setView(guestPathOf(demo.current) ? { name: 'cards', message } : { name: 'login', message: message?.text ?? null })
  }, [])

  // One function for the life of the page: a test screen's effects never restart because App rendered again.
  const sessionLost = useCallback((message: string) => toEntry(notice(message)), [toEntry])

  // The cards of a signed-in visitor show the catalog's own counts and which sections are open.
  const showCards = useCallback(async (message: DeckMessage | null = null) => {
    setView({ name: 'cards', message })
    try {
      const { domains } = await api.loadCatalog()
      setProfiles(domains)
    } catch (error) {
      if (isAuthError(error)) toEntry(notice(messageOf(error)))
      // A card click may have opened a test meanwhile; the message belongs on the cards only.
      else { setProfiles(null); setView((current) => current.name === 'cards' ? { name: 'cards', message: failure(error) } : current) }
    }
  }, [toEntry])

  // Resume an open attempt first; otherwise show the page's cards. A page load never starts a guest or picks an account.
  const restore = useCallback(async () => {
    try {
      if (page === 'simulation') {
        await api.requireCandidateSession()
        setSignedIn(true)
        setView({ name: 'simulation' })
        return
      }
      const { attempt } = await api.openDemoSession()
      setSignedIn(true)
      if (attempt && OPEN_STATES.includes(attempt.state)) setView({ name: 'attempt', attempt })
      else await showCards()
    } catch (error) {
      toEntry(isAuthError(error) ? null : failure(error))
    }
  }, [showCards, toEntry])

  // Learn whether this server starts guests (and where its admin page is) before choosing what to show.
  useEffect(() => {
    let alive = true
    void loadPublicDemo().then((value) => {
      if (!alive) return
      demo.current = value
      // Full tests, pre-made or random, are then read through the views that know pre-made forms.
      if (value.papers) enablePaperFullTests()
      setPublicDemo(value)
      if (!adminPage && !aboutPage) void restore()
    })
    return () => { alive = false }
  }, [restore])

  // The home's full-test card closes when the server offers no full test. The full-test catalog needs a session, so it
  // is read only once the home shows a signed-in visitor's cards and no card is opening a test; a failed read leaves the
  // card open, and the full-test page explains a missing test itself.
  const readsFullTestOffer = page === 'home' && view.name === 'cards' && signedIn && opening === null && fullTestOffered === null
  useEffect(() => {
    if (!readsFullTestOffer) return
    let alive = true
    simulationApi.catalog().then((offers) => { if (alive) setFullTestOffered(offers.length > 0) }, () => {})
    return () => { alive = false }
  }, [readsFullTestOffer])

  // A page restored from the back/forward cache comes back as it was left, with the full-test card still opening.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      setBusy(false)
      setOpening(null)
    }
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  const login = async (actorKey: 'studentA' | 'studentB') => {
    setBusy(true)
    try {
      await api.loginCandidate(actorKey)
      setActor(actorKey === 'studentA' ? 'A' : 'B')
      await restore()
    } catch (error) {
      setView({ name: 'login', message: messageOf(error) })
    } finally { setBusy(false) }
  }

  const guestPath = guestPathOf(publicDemo)
  // A card click signs a new visitor in as this browser's guest (the server resumes one this browser already has).
  const ensureSession = async () => {
    if (signedIn || !guestPath) return
    await startGuest(guestPath)
    setSignedIn(true)
  }

  const logout = async () => {
    setSigningOut(true)
    try { await api.logout() } catch { /* the session is cleared locally either way */ }
    setActor(undefined)
    setSigningOut(false)
    toEntry(notice('Đã đăng xuất.'))
  }

  // The visitor already has an open attempt: a section test resumes here; another kind (the full test) calls onOther.
  const resumeExisting = async (existing: string, onOther: () => void) => {
    try {
      const { attempt } = await api.readAttempt(existing)
      const resumed = attempt.state === 'CREATED' ? (await api.startReservedAttempt(existing)).attempt : attempt
      setView({ name: 'attempt', attempt: resumed })
    } catch (inner) {
      if (isAuthError(inner)) toEntry(notice(messageOf(inner)))
      else onOther()
    }
  }
  const existingOf = (error: unknown): string | null => {
    const existing = (error as ApiError)?.details?.existingAttemptId
    return (error as ApiError)?.code === 'CONCURRENT_ATTEMPT_EXISTS' && typeof existing === 'string' ? existing : null
  }
  const otherTestOpen = () => setView({ name: 'cards', message: { tone: 'error', text: OTHER_TEST_OPEN } })

  // Reserve the section test and open it; an open attempt of this visitor is resumed instead.
  const start = async (profile: CatalogProfile) => {
    try {
      const { attempt } = await api.startDemo(profile.domain, profile.blueprintVersionId)
      setView({ name: 'attempt', attempt })
    } catch (error) {
      const existing = existingOf(error)
      if (existing) await resumeExisting(existing, otherTestOpen)
      else if (isAuthError(error)) toEntry(notice(messageOf(error)))
      else setView({ name: 'cards', message: failure(error) })
    }
  }

  // "Đề soạn sẵn" on a card: sign in when needed, then list that section's original papers or the full tests.
  const openPapers = async (scope: Domain | 'FULL') => {
    if (busy) return
    setBusy(true)
    setOpening(scope)
    // The full-test page is already signed in: it goes straight to the list instead of showing its gate again.
    setView(page === 'simulation' ? { name: 'papers', scope, catalog: null, message: null } : { name: 'cards', message: null })
    try {
      await ensureSession()
      setView({ name: 'papers', scope, catalog: null, message: null })
      const catalog = await papersApi.list(scope)
      setView({ name: 'papers', scope, catalog, message: null })
    } catch (error) {
      if (isAuthError(error)) toEntry(notice(messageOf(error)))
      else setView({ name: 'cards', message: failure(error) })
    } finally {
      setBusy(false)
      setOpening(null)
    }
  }

  // The full test runs on its own page, which resumes the one just reserved; on that page it opens in place.
  const showFullTest = () => {
    if (page !== 'simulation') { window.location.assign(modeHref('simulation')); return }
    setView({ name: 'simulation' })
    setBusy(false)
    setOpening(null)
  }

  // A full test from the list: reserve it and open the full-test page. An open section test resumes here instead.
  const startFullPaper = async (test: PaperChoice, shown: Extract<View, { name: 'papers' }>) => {
    setBusy(true)
    setOpening(test.id)
    try {
      await papersApi.create(test.id, 'FULL')
      showFullTest()
      return
    } catch (error) {
      const existing = existingOf(error)
      if (existing) {
        let leaving = false
        await resumeExisting(existing, () => { leaving = true; showFullTest() })
        if (leaving) return
      } else if (isAuthError(error)) toEntry(notice(messageOf(error)))
      else setView({ ...shown, message: failure(error) })
    }
    setBusy(false)
    setOpening(null)
  }

  // One original paper: reserve its fixed form and open it as a section test.
  const startPaper = async (paper: PaperChoice) => {
    if (busy || view.name !== 'papers') return
    const shown = view
    if (shown.scope === 'FULL') { await startFullPaper(paper, shown); return }
    setBusy(true)
    setOpening(paper.id)
    try {
      const receipt = await papersApi.create(paper.id, shown.scope)
      const { attempt } = await api.startReservedAttempt(receipt.attemptId, { ...FIXED_FORM, formId: receipt.formId })
      setView({ name: 'attempt', attempt })
    } catch (error) {
      const existing = existingOf(error)
      if (existing) await resumeExisting(existing, otherTestOpen)
      else if (isAuthError(error)) toEntry(notice(messageOf(error)))
      else setView({ ...shown, message: failure(error) })
    } finally {
      setBusy(false)
      setOpening(null)
    }
  }

  // A section card: sign in when needed, read the catalog, then open that section's test.
  const openSection = async (domain: Domain) => {
    if (busy) return
    setBusy(true)
    setOpening(domain)
    setView({ name: 'cards', message: null })
    try {
      await ensureSession()
      const { domains } = await api.loadCatalog()
      setProfiles(domains)
      const profile = sectionProfile(domains, domain)
      if (profile?.available) await start(profile)
      else setView({ name: 'cards', message: { tone: 'error', text: CLOSED_SECTION } })
    } catch (error) {
      if (isAuthError(error)) toEntry(notice(messageOf(error)))
      else setView({ name: 'cards', message: failure(error) })
    } finally {
      setBusy(false)
      setOpening(null)
    }
  }

  // The home's full-test card links to the full test. For a new visitor the click starts the guest first, then opens the
  // full test only when the server offers one.
  const openFullTest = async (event: React.MouseEvent<HTMLElement>) => {
    const newTab = event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
    if (signedIn || !guestPath || newTab) return
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setOpening('FULL')
    setView({ name: 'cards', message: null })
    try {
      await ensureSession()
      const offered = (await simulationApi.catalog()).length > 0
      setFullTestOffered(offered)
      if (offered) {
        // This page stays until the full test's page loads: the card keeps opening and the other cards stay disabled.
        window.location.assign(modeHref('simulation'))
        return
      }
      setView({ name: 'cards', message: notice(CLOSED_FULL_TEST) })
    } catch (error) {
      if (isAuthError(error)) toEntry(notice(messageOf(error)))
      else setView({ name: 'cards', message: failure(error) })
    }
    setBusy(false)
    setOpening(null)
  }

  // The full-test gate: start the guest, then show the full test in place.
  const enterFullTest = async () => {
    if (busy) return
    setBusy(true)
    setView({ name: 'cards', message: null })
    try {
      await ensureSession()
      setView({ name: 'simulation' })
    } catch (error) {
      setView({ name: 'cards', message: failure(error) })
    } finally { setBusy(false) }
  }

  const isPublic = publicDemo?.enabled === true
  const papersOn = publicDemo?.papers === true
  const adminPath = publicDemo?.adminPath
  if (adminPage) {
    return (
      // The AI studio (data-admin-fit) fills the screen from 1024 px like a chat app; the other tabs grow the page.
      <div className="min-h-dvh lg:has-[[data-admin-fit]]:h-dvh flex flex-col bg-paper text-ink">
        <Masthead mode={page} sticky={false} adminPath={adminPath} adminCurrent compact />
        <Suspense fallback={<ScreenFallback label="Đang mở trang quản trị…" />}>
          <AdminScreen />
        </Suspense>
      </div>
    )
  }
  if (aboutPage) {
    return (
      <div className="student-site min-h-dvh flex flex-col bg-paper text-ink">
        <Masthead mode={page} adminPath={adminPath} />
        <Suspense fallback={<ScreenFallback />}>
          <AboutScreen />
        </Suspense>
        <PageFooter />
      </div>
    )
  }
  // During a test the test is the whole screen: no site header, no footer.
  const focused = view.name === 'attempt' || (view.name === 'simulation' && examFocus)
  return (
    <div className="student-site min-h-dvh flex flex-col bg-paper text-ink">
      {!focused && <Masthead mode={page} actorLabel={actor} onLogout={signedIn && !isPublic ? logout : undefined} adminPath={adminPath}
        sticky={view.name !== 'simulation'} />}
      {view.name === 'loading' && <ScreenFallback label="Đang mở phiên luyện tập…" />}
      {view.name === 'login' && <LoginScreen busy={busy} message={view.message} onLogin={login} />}
      {view.name === 'cards' && page === 'home' && (
        <HomeScreen profiles={profiles} busy={busy || signingOut} opening={opening} fullTestClosed={fullTestOffered === false}
          message={view.message} intro={isPublic ? 'public' : guestPath ? 'guest' : 'accounts'} onOpenSection={openSection}
          onOpenFullTest={openFullTest} onOpenPapers={papersOn ? openPapers : undefined} onOpenFullPaper={papersOn ? () => void openPapers('FULL') : undefined} />
      )}
      {view.name === 'cards' && page === 'practice' && (
        <CatalogScreen profiles={profiles} busy={busy || signingOut} opening={opening} message={view.message} onOpenSection={openSection}
          onOpenPapers={papersOn ? openPapers : undefined} />
      )}
      {view.name === 'papers' && (
        <PaperListScreen scope={view.scope} catalog={view.catalog} busy={busy} opening={opening} message={view.message}
          onStart={(paper) => void startPaper(paper)} onRandom={() => { if (view.scope === 'FULL') showFullTest(); else void openSection(view.scope) }}
          onBack={() => { if (page === 'simulation') setView({ name: 'simulation' }); else void showCards() }} />
      )}
      {view.name === 'cards' && page === 'simulation' && <FullTestGate busy={busy} message={view.message} onEnter={enterFullTest} />}
      {view.name === 'attempt' && (
        <Suspense fallback={<ScreenFallback label="Đang mở bài luyện tập…" />}>
          <AttemptScreen
            api={api}
            apiVersion={MODES.practice.apiVersion}
            initial={view.attempt}
            onExit={(message) => void showCards(message ? notice(message) : null)}
            onSessionLost={sessionLost}
          />
        </Suspense>
      )}
      {view.name === 'simulation' && (
        <Suspense fallback={<ScreenFallback label="Đang mở bài thi thử đầy đủ…" />}>
          <SimulationScreen onSessionLost={sessionLost} onFocusChange={setExamFocus} papers={papersOn}
            onOpenPapers={() => void openPapers('FULL')} />
        </Suspense>
      )}
      {!focused && <PageFooter />}
    </div>
  )
}
