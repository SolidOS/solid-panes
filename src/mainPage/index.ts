/*   Main Page
 **
 **  This code is called in mashlib and renders the header and left side menu of the Databrowser.
 */

import { LiveStore, NamedNode } from 'rdflib'
import { authSession } from 'solid-logic'
import type { RenderEnvironment } from 'pane-registry'
import { getOutliner, OutlineManager } from '../index'
import { createHeader } from './header'
import { createNavbar } from './navbar'
import { navigationFor } from './navigation'
import { initializeProfileHeading, placeProfileHeading } from './profileHeading'
import { registerBrowserNavigation } from '../navigation/browserEvents'
import { clearPaneState, navigationSubjectUri } from '../navigation/state'
import { resetPodContexts } from '../navigation/podContext'
import { IFRAME_PREVIEW_FRAME_NAME } from '../humanReadable'

// Symbol used to stash the last render-relevant env snapshot on the outliner
// so refreshUI can skip a full GotoSubject re-render when nothing changed.
const LAST_RENDER_ENV_KEY = '__lastRenderEnvSignature'
let activeExplorerRefreshPending = false

function renderEnvSignature (env?: RenderEnvironment): string {
  if (!env) return ''
  return [
    env.layout,
    env.theme,
    env.inputMode,
    env.viewport?.width
  ].join('|')
}

function ensureMainContent () {
  let main = document.getElementById('MainContent') as HTMLElement | null
  if (!main) {
    main = document.createElement('main')
    main.id = 'MainContent'
    main.setAttribute('role', 'main')
    main.setAttribute('tabindex', '-1')
    document.body.appendChild(main)
  }
  if (!document.getElementById('MainContentStatus')) {
    const status = document.createElement('div')
    status.id = 'MainContentStatus'
    status.className = 'sr-only'
    status.setAttribute('role', 'status')
    status.setAttribute('aria-live', 'polite')
    status.setAttribute('aria-atomic', 'true')
    document.body.appendChild(status)
  }
  return main
}

export async function initMainPage (
  store: LiveStore,
  uri?: string | NamedNode | null,
  environment?: RenderEnvironment
) {
  // A page inside a preview frame navigated to a resource the server answered with the
  // data browser (e.g. a 401); never nest a second SolidOS inside the pane.
  if (window.name === IFRAME_PREVIEW_FRAME_NAME && window.self !== window.top) {
    document.body.textContent = 'This resource cannot be previewed here. Open it in a new tab instead.'
    return
  }
  ensureMainContent()
  uri = navigationSubjectUri() || uri || window.location.href
  const subject: NamedNode = typeof uri === 'string' ? store.sym(uri) : uri
  // A reload shows what the URL is, whatever the history entry last displayed through the navbar
  // or the account menu: the profile on a profile page, otherwise the resource or container itself.
  // This is also what Enter on the current URL ends in where the Navigation API is missing (see
  // NAVIGATION API FALLBACK in navigation/browserEvents.ts): the browser reloads the page.
  clearPaneState()
  await initializeProfileHeading()
  const outliner = getOutliner(document, environment)
  ;(outliner as any)[LAST_RENDER_ENV_KEY] = renderEnvSignature(environment)
  const navigation = navigationFor(outliner, store)
  registerBrowserNavigation(navigation)
  const refreshNavigationAfterAuth = () => {
    resetPodContexts()
    navigation.show({ kind: 'restore', forceHeading: true }).catch((error: unknown) => {
      console.error('Failed to refresh navigation after an authentication change.', error)
    })
  }
  authSession.events.on('login', refreshNavigationAfterAuth)
  authSession.events.on('sessionRestore', refreshNavigationAfterAuth)
  authSession.events.on('logout', refreshNavigationAfterAuth)
  authSession.events.on('sessionChange', refreshNavigationAfterAuth)
  authSession.events.on('identityReplaced', refreshNavigationAfterAuth)
  await navigation.show({ kind: 'restore', subject: subject.uri })

  const header = await createHeader(navigation)
  const navbar = await createNavbar(navigation)
  // The navbar went in at the top of the page; the heading belongs above it
  placeProfileHeading()
  return Promise.all([header, navbar])
}

export async function refreshUI (outliner: OutlineManager) {
  const store = outliner?.context?.session?.store

  // Only re-run GotoSubject (full pane re-render) when render-relevant
  // environment fields actually changed since the last render.
  const currentSignature = renderEnvSignature(outliner?.context?.environment)
  const previousSignature = (outliner as any)?.[LAST_RENDER_ENV_KEY] ?? ''
  const envChanged = currentSignature !== previousSignature

  // Folder explorers adapt through CSS. Recreating one from the page's
  // history entry discards its internal resource/pane selection on resize.
  const themeUnchanged = currentSignature.split('|')[1] === previousSignature.split('|')[1]
  const preserveExplorer = document.querySelector(
    '#MainContent folder-pane-view, #MainContent [data-preserve-pane-on-resize="true"]'
  )
  if (envChanged && themeUnchanged && preserveExplorer) {
    if (activeExplorerRefreshPending) return
    activeExplorerRefreshPending = true
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    try {
      ;(outliner as OutlineManager & { refreshActiveExplorerPanes?: () => void }).refreshActiveExplorerPanes?.()
      ;(outliner as any)[LAST_RENDER_ENV_KEY] = currentSignature
    } finally {
      activeExplorerRefreshPending = false
    }
    return
  }

  if (envChanged && store && typeof outliner?.GotoSubject === 'function') {
    // Re-render what the current history entry displays without changing the
    // URL or losing that it came from the account menu.
    await navigationFor(outliner, store).show({ kind: 'restore' })
    ;(outliner as any)[LAST_RENDER_ENV_KEY] = currentSignature
  }
}
