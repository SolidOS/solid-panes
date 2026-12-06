/* istanbul ignore file */
/* -*- coding: utf-8-dos -*-
   Outline Mode Manager
*/
import * as paneRegistry from 'pane-registry'
import './manager.css'
import * as $rdf from 'rdflib'
import * as UI from 'solid-ui'
import { solidLogicSingleton, store } from 'solid-logic'
import { propertyViews } from './propertyViews'
import { outlineIcons } from './outlineIcons.js' // @@ chec
import { UserInput } from './userInput.js'
import * as queryByExample from './queryByExample.js'
import { loadContainerRepresentation } from '../utils/podUtils'
import { isWebIdUri } from '../utils/webIdUtils'
import { deriveExplorerHeader, explorerHeaderForPane } from '../navigation/chrome'
import { isPageInViewerPod } from '../navigation/podContext'
import { nextHistoryState, writeNavigationHistory } from '../navigation/state'
import { announceNavigation } from '../navigation/events'
import { resolveFolderView, resolveSource } from '../navigation/options'
import { refreshNavbarVisibility } from '../navigation/navbarVisibility'
import { createOutlineDomHelpers } from './outlineDomHelpers'
import { getPaneIcon, getPaneItems } from './fileExplorerHelpers'
import 'solid-ui/components/file-explorer-provider'
import 'solid-ui/components/file-explorer-header'
import 'solid-ui/components/error-state'
import AccessControlModal from 'solid-ui/components/access-control-modal'

const EXPLORER_PROVIDER_TAG = 'solid-ui-file-explorer-provider'

export function dismissErrorStateOnClose (errorState) {
  errorState.addEventListener('close', () => errorState.remove())
}

export default function (context) {
  const dom = context.dom
  const explorerStates = new WeakMap()
  const renderedPanes = new WeakMap()
  const explorerProviderListeners = new WeakSet()

  this.document = context.dom
  this.context = context
  this.outlineIcons = outlineIcons
  this.labeller = this.labeller || {}
  this.labeller.LanguagePreference = '' // for now
  const outline = this // Kenny: do we need this?
  const thisOutline = this
  let selection = []
  this.selection = selection
  this.ancestor = UI.utils.ancestor // make available as outline.ancestor in callbacks
  this.sparql = $rdf.UpdateManager
  this.kb = store
  const kb = store
  const sf = store.fetcher
  dom.outline = this
  this.qs = new queryByExample.QuerySource() // Track queries in queryByExample

  // var selection = []  // Array of statements which have been selected
  // this.focusTd // the <td> that is being observed
  this.UserInput = new UserInput(this)
  this.clipboardAddress = 'tabulator:clipboard' // Weird
  this.UserInput.clipboardInit(this.clipboardAddress)

  const {
    outlineObjectDiv,
    outlinePredicateDiv,
    termWidget
  } = createOutlineDomHelpers({
    dom,
    UI,
    kb: store,
    outlineIcons,
    expandMouseDownListener,
    selectableTDClickListener,
    setSelected,
    viewAsBoringDefault,
    removeNodeIconMouseDownListener
  })

  this.outlineObjectDiv = outlineObjectDiv
  this.outlinePredicateDiv = outlinePredicateDiv
  // old name: outlineObjectTD
  this.outlineObjectTD = outlineObjectDiv
  // old name: outlinePredicateTD
  this.outlinePredicateTD = outlinePredicateDiv
  this.termWidget = termWidget

  this.init = function () {
    const outlineHost = getOutlineContainer()
    outlineHost.outline = this
  }

  this.getLayoutMode = function () {
    const envLayout = this.context?.environment?.layout
    if (envLayout === 'mobile' || envLayout === 'desktop') return envLayout

    if (typeof window !== 'undefined' && window.matchMedia) {
      const viewportWidth = Math.round(Math.min(window.innerWidth, window.visualViewport?.width || window.innerWidth))
      const isTouchInput = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0

      return viewportWidth <= 768 || (isTouchInput && viewportWidth <= 1024) ? 'mobile' : 'desktop'
    }

    return 'desktop'
  }

  /** benchmark a function **/
  benchmark.lastkbsize = 0

  function benchmark (f) {
    const args = []
    for (let i = arguments.length - 1; i > 0; i--) args[i - 1] = arguments[i]
    // UI.log.debug('BENCHMARK: args=' + args.join());
    const begin = new Date().getTime()
    const returnValue = f.apply(f, args)
    const end = new Date().getTime()
    UI.log.info(
      'BENCHMARK: kb delta: ' +
        (kb.statements.length - benchmark.lastkbsize) +
        ', time elapsed for ' +
        f +
        ' was ' +
        (end - begin) +
        'ms'
    )
    benchmark.lastkbsize = kb.statements.length
    return returnValue
  } // benchmark

  // / ////////////////////// Representing data

  //  Represent an object in summary form as a content block

  function appendRemoveIcon (node, subject, removeNode) {
    const image = UI.utils.AJARImage(
      outlineIcons.src.icon_remove_node,
      'remove',
      undefined,
      dom
    )
    image.addEventListener('click', removeNodeIconMouseDownListener)
    // image.setAttribute('align', 'right')  Causes icon to be moved down
    image.node = removeNode
    image.setAttribute('about', subject.toNT())
    image.style.marginLeft = '5px'
    image.style.marginRight = '10px'
    // image.style.border='solid #777 1px';
    node.appendChild(image)
    return image
  }

  this.appendAccessIcons = function (kb, node, obj) {
    if (obj.termType !== 'NamedNode') return
    const uris = kb.uris(obj)
    uris.sort()
    let last = null
    for (let i = 0; i < uris.length; i++) {
      if (uris[i] === last) continue
      last = uris[i]
      thisOutline.appendAccessIcon(node, last)
    }
  }

  this.appendAccessIcon = function (node, uri) {
    if (!uri) return ''
    const docuri = $rdf.uri.docpart(uri)
    if (docuri.slice(0, 5) !== 'http:') return ''
    const state = sf.getState(docuri)
    let icon, alt, listener
    switch (state) {
      case 'unrequested':
        icon = outlineIcons.src.icon_unrequested
        alt = 'fetch'
        listener = unrequestedIconMouseDownListener
        break
      case 'requested':
        icon = outlineIcons.src.icon_requested
        alt = 'fetching'
        listener = failedIconMouseDownListener // new: can retry yello blob
        break
      case 'fetched':
        icon = outlineIcons.src.icon_fetched
        listener = fetchedIconMouseDownListener
        alt = 'loaded'
        break
      case 'failed':
        icon = outlineIcons.src.icon_failed
        alt = 'failed'
        listener = failedIconMouseDownListener
        break
      case 'unpermitted':
        icon = outlineIcons.src.icon_failed
        listener = failedIconMouseDownListener
        alt = 'no perm'
        break
      case 'unfetchable':
        icon = outlineIcons.src.icon_failed
        listener = failedIconMouseDownListener
        alt = 'cannot fetch'
        break
      default:
        UI.log.error('?? state = ' + state)
        break
    } // switch
    const img = UI.utils.AJARImage(
      icon,
      alt,
      outlineIcons.tooltips[icon].replace(/[Tt]his resource/, docuri),
      dom
    )
    img.classList.add('objectValueAccessIcon')
    img.setAttribute('uri', uri)
    img.addEventListener('click', listener) // @@ seemed to be missing 2017-08
    addButtonCallbacks(img, docuri)
    node.appendChild(img)
    return img
  } // appendAccessIcon

  function getOutlineContainer () {
    return getOrCreateContainer('OutlineView', 'Resource browser')
  }

  function showSolidPanesNavbar (subject) {
    refreshNavbarVisibility(subject.uri)
      .catch(error => UI.log.error('Failed to update navbar visibility: ' + error))
  }

  /**
   * Get element with id or create a new on the fly with that id
   *
   * @param {string} id The ID of the element you want to get or create
   * @param {string} [ariaLabel] Optional aria-label for accessibility
   * @returns {HTMLElement}
   */
  function getOrCreateContainer (id) {
    // OutlineView is a simple block container
    if (id === 'OutlineView') {
      const existingOutline = document.getElementById('OutlineView')
      if (existingOutline) {
        return existingOutline
      }

      const containerHost =
      document.getElementById('MainContent') ||
      document.body

      if (containerHost) {
        const OutlineView = document.createElement('div')
        OutlineView.id = 'OutlineView'
        OutlineView.classList.add('outline-view')
        OutlineView.setAttribute('aria-label', 'Resource browser')
        containerHost.appendChild(OutlineView)
        return OutlineView
      }
    }
  }

  async function loadRelevantPanes (subject, context) {
    // make sure container representation is loaded (when server returns index.html)
    if (subject.uri.endsWith('/')) { await loadContainerRepresentation(subject) }
    return UI.getRelevantPanes(subject, context, {
      excludedPaneNames: ['sharing'],
      fallbackPaneName: 'internal'
    })
  }

  function setQueryButtonVisibility (shouldShow) {
    const queryButton = dom.getElementById('queryButton')
    if (!queryButton) return
    if (shouldShow) {
      queryButton.removeAttribute('style')
    } else {
      queryButton.setAttribute('style', 'display:none;')
    }
  }

  function renderPaneIntoProvider (provider, subject, pane, options) {
    if (!provider || !pane) return

    let paneDiv
    try {
      UI.log.info('outline: Rendering pane (menu): ' + pane.name)
      paneDiv = pane.render(subject, context, options)
    } catch (e) {
      paneDiv = dom.createElement('div')
      paneDiv.setAttribute('class', 'exceptionPane')
      const pre = dom.createElement('pre')
      paneDiv.appendChild(pre)
      pre.appendChild(dom.createTextNode(UI.utils.stackString(e)))
    }

    composeExplorer(provider, subject, pane, paneDiv)
    renderedPanes.set(provider, { pane, subjectUri: subject.uri })
  }

  function openPaneInPlace (provider, subject, pane) {
    if (!pane) {
      UI.log.warn('outline: Unable to open pane in place: pane is undefined.')
      return
    }

    setQueryButtonVisibility(!!pane.requireQueryButton)
    provider.pane = pane
    renderPaneIntoProvider(provider, subject, pane, explorerStates.get(provider)?.options || {})
  }

  this.refreshActiveExplorerPanes = function () {
    const providers = Array.from(dom.querySelectorAll(EXPLORER_PROVIDER_TAG))
    for (const provider of providers) {
      const subjectUri = provider.subjectUri
      const pane = provider.pane
      if (!subjectUri || !pane) continue

      const currentPane = provider.querySelector(':scope > .paneDiv')
      if (!currentPane) continue
      if (currentPane.matches('[data-preserve-pane-on-resize="true"]') ||
        currentPane.querySelector('[data-preserve-pane-on-resize="true"]')) continue
      // Re-rendering the folder shell recreates its view and loses the resource
      // selected inside it. Nested providers can refresh their active resource
      // pane without replacing the shell.
      if (currentPane.querySelector(':scope > folder-pane-view')) continue

      let paneElement
      try {
        paneElement = pane.render(
          $rdf.sym(subjectUri),
          context,
          provider.paneRenderOptions || explorerStates.get(provider)?.options || {}
        )
      } catch (error) {
        UI.log.error('outline: Failed to refresh pane layout: ' + UI.utils.stackString(error))
        continue
      }

      paneElement.classList.add('paneDiv')
      currentPane.replaceWith(paneElement)
      renderedPanes.set(provider, { pane, subjectUri })
    }
  }

  function composeExplorer (provider, subject, pane, paneElement) {
    const state = explorerStates.get(provider)
    UI.composeExplorer(provider, {
      context,
      subjectUri: subject.uri,
      pane,
      relevantPanes: provider.relevantPanes || [],
      header: state && explorerHeaderForPane(state.showHeader, pane?.name, state.options.folderView, state.options.solo)
        ? {
            paneIcon: getPaneIcon(pane, subject, context),
            menuItems: state.menuItems,
            showBack: !state.options.solo
          }
        : undefined,
      paneElement
    })
  }

  async function expandedProviderTR (subject, requiredPane, options, provider) {
    options = options || {}

    // Keep storage navigation around direct resources as well as listings.
    // Pane changes then belong to the folder shell instead of replacing it.
    if (options.solo && !requiredPane && !options.folderView && !isWebIdUri(subject)) {
      const folder = context.session.paneRegistry.byName('folder')
      if (folder?.name === 'folder' && typeof folder.render === 'function') {
        return expandedProviderTR(subject, folder, { ...options, folderView: 'container' }, provider)
      }
    }

    provider = provider || dom.createElement(EXPLORER_PROVIDER_TAG)
    const previousState = explorerStates.get(provider)
    const state = {
      generation: (previousState?.generation || 0) + 1,
      menuItems: [],
      options
    }
    explorerStates.set(provider, state)
    provider.classList.add('paneView', 'tdFlex')
    provider.setAttribute('notSelectable', 'true')
    provider.setAttribute('role', 'grid')
    provider.setAttribute('about', subject.toNT())
    if (options.hover) {
      // By default no hide till hover as community deems it confusing
      provider.classList.add('hoverControl')
    }

    provider.context = context
    provider.subjectUri = subject.uri
    // Preserve legacy solo-pane signal (set via options.solo, see GotoSubject) on the
    // file-explorer provider element. No current consumer reads FileExplorerProvider.soloPane
    // (solid-ui/src/components/file-explorer-provider/FileExplorerProvider.ts), but the property
    // is part of its public API, so keep populating it instead of silently dropping the value.
    provider.soloPane = options.solo
    if (!explorerProviderListeners.has(provider)) {
      provider.addEventListener(UI.FILE_EXPLORER_BACK_EVENT, event => {
        if (!UI.isExplorerEvent(event, provider)) return
        event.stopPropagation()
        collapseMouseDownListener({ target: provider })
      })
      provider.addEventListener(UI.FILE_EXPLORER_MANAGE_ACCESS_EVENT, event => {
        event.stopPropagation()
        const accessSubject = $rdf.sym(event.detail.subjectUri).doc()
        solidLogicSingleton.acl.findAccessGrants(accessSubject).then(accessGrants => {
          UI.showDialog(AccessControlModal, {
            props: {
              subjectUri: accessSubject.uri,
              accessGrants
            }
          })
        }).catch(error => {
          UI.log.error('outline: Failed to open access controls: ' + UI.utils.stackString(error))
        })
      })
      provider.addEventListener(UI.FILE_EXPLORER_OPEN_PANE_EVENT, event => {
        if (!UI.isExplorerEvent(event, provider)) return
        event.stopPropagation()
        const pane = context.session.paneRegistry.byName(event.detail.paneName)
        openPaneInPlace(provider, $rdf.sym(event.detail.subjectUri), pane)
      })
      explorerProviderListeners.add(provider)
    }

    let relevantPanes = options.hideList
      ? []
      : await loadRelevantPanes(subject, context)
    if (explorerStates.get(provider) !== state) return provider

    // Resolve indexed containers only for a resource URL, never for an explicit storage or folder view.
    const resourceLogic = context.session.logic?.resource || solidLogicSingleton.resource
    const indexDocument = subject.uri.endsWith('/')
      ? $rdf.sym(`${subject.uri}index.ttl`)
      : null
    const hasIndexDocument = options.solo && !requiredPane && !options.folderView && indexDocument && (
      (typeof resourceLogic?.containerHasIndexDocument === 'function' &&
        resourceLogic.containerHasIndexDocument(subject)) ||
      kb.holds(subject, UI.ns.ldp('contains'), indexDocument, subject.doc())
    )
    let resolvedDetails = false
    if (hasIndexDocument) {
      subject = typeof resourceLogic?.getContainerIndexThing === 'function'
        ? resourceLogic.getContainerIndexThing(subject)
        : $rdf.sym(`${indexDocument.uri}#this`)
      await kb.fetcher.load(subject.doc())
      relevantPanes = await loadRelevantPanes(subject, context)
      if (explorerStates.get(provider) !== state) return provider
      provider.subjectUri = subject.uri
      provider.setAttribute('about', subject.toNT())
    } else if (options.solo && !requiredPane && !options.folderView && subject.uri.endsWith('/')) {
      const detailsDocument = $rdf.sym(`${subject.uri}details.ttl`)
      if (kb.holds(subject, UI.ns.ldp('contains'), detailsDocument, subject.doc())) {
        let detailsLoaded = false
        try {
          await kb.fetcher.load(detailsDocument)
          detailsLoaded = true
        } catch (error) {
          UI.log.error('outline: Failed to load scheduling details: ' + UI.utils.stackString(error))
        }
        if (explorerStates.get(provider) !== state) return provider
        const event = $rdf.sym(`${detailsDocument.uri}#event`)
        if (detailsLoaded && kb.findTypeURIs(event)['http://www.w3.org/ns/pim/schedule#SchedulableEvent']) {
          subject = event
          resolvedDetails = true
          relevantPanes = await loadRelevantPanes(subject, context)
          if (explorerStates.get(provider) !== state) return provider
          provider.subjectUri = subject.uri
          provider.setAttribute('about', subject.toNT())
        }
      }
    }

    provider.relevantPanes = relevantPanes
    provider.pane = requiredPane || UI.getPreferredPane(subject, context, relevantPanes)
    const isRootResource = !!(subject && subject.uri && subject.site && subject.site().uri === subject.uri)
    const viewerPodOnly = !!options.headerOnlyInViewerPod
    const showHeader = !resolvedDetails && !subject.uri.endsWith('/index.ttl#this') && deriveExplorerHeader({
      isRootResource,
      isWebId: isWebIdUri(subject),
      viewerPodOnly,
      // Only worth looking up when the view does not show the page URL's own resource.
      inViewerPod: viewerPodOnly ? await isPageInViewerPod(dom.location.href) : true
    })
    if (explorerStates.get(provider) !== state) return provider
    state.showHeader = showHeader
    provider.paneRenderOptions = options
    provider.soloPane = options.solo
    provider.openPane = (paneSubject, paneName) => openPaneInPlace(provider, paneSubject, paneRegistry.byName(paneName))
    provider.handleAccessClick = async () => {
      try {
        const accessSubject = subject.doc()
        const accessGrants = await solidLogicSingleton.acl.findAccessGrants(accessSubject)

        UI.showDialog(AccessControlModal, {
          props: {
            subjectUri: accessSubject.uri,
            accessGrants
          }
        })
      } catch (error) {
        UI.log.error('outline: Failed to open access controls: ' + UI.utils.stackString(error))
      }
    }

    const renderedPane = renderedPanes.get(provider)
    const paneAlreadyRendered = provider.pane?.managesUpdates === true &&
      renderedPane?.pane === provider.pane &&
      renderedPane.subjectUri === subject.uri &&
      !options.refresh &&
      !!provider.querySelector(':scope > .paneDiv')
    if (paneAlreadyRendered) {
      // Only panes that update their own DOM can safely reuse a render. Other
      // panes may read changing store data (including defaultPane).
      composeExplorer(provider, subject, provider.pane)
    } else if (provider.pane) {
      renderPaneIntoProvider(provider, subject, provider.pane, options)
    } else {
      composeExplorer(provider, subject, provider.pane)
    }

    if (showHeader) {
      const menuItems = await getPaneItems(subject, context, relevantPanes, (paneSubject, paneName) => {
        provider.dispatchEvent(new CustomEvent(UI.FILE_EXPLORER_OPEN_PANE_EVENT, {
          bubbles: true,
          composed: true,
          detail: {
            subjectUri: paneSubject.uri,
            paneName
          }
        }))
      })
      if (explorerStates.get(provider) === state) {
        state.menuItems = menuItems
        composeExplorer(provider, subject, provider.pane)
      }
    }
    return provider
  }

  // / //////////////////////////////////////////////////////////////////////////

  /*  PANES
   **
   **     Panes are regions of the outline view in which a particular subject is
   ** displayed in a particular way.  They are like views but views are for query results.
   ** subject panes are currently stacked vertically.
   */

  // / ////////////////////  Specific panes are in panes/*.js
  //
  // The defaultPane is the first one registered for which the label method exists
  // Those registered first take priority as a default pane.
  // That is, those earlier in this file

  /**
   * Pane registration
   */

  // the second argument indicates whether the query button is required

  // / ///////////////////////////////////////////////////////////////////////////

  // Remove a node from the DOM so that Firefox refreshes the screen OK
  // Just deleting it cause whitespace to accumulate.
  function removeAndRefresh (d) {
    const parent = d.parentNode
    const grandParent = parent.parentNode
    const placeholder = dom.createElement('div')
    grandParent.replaceChild(placeholder, parent)
    parent.removeChild(d)
    grandParent.replaceChild(parent, placeholder) // Attempt to
  }

  const propertyTable = (this.propertyTable = function propertyTable (
    subject,
    table,
    requiredPane,
    options
  ) {
    UI.log.debug('Property block for: ' + subject)
    subject = kb.canon(subject)
    // if (!requiredPane) requiredPane = panes.defaultPane;

    const provider = table
      ? table.matches?.(EXPLORER_PROVIDER_TAG)
        ? table
        : table.firstElementChild || table
      : dom.createElement(EXPLORER_PROVIDER_TAG)

    expandedProviderTR(subject, requiredPane, options, provider).catch(error => {
      UI.log.error('outline: Failed to set up file explorer: ' + UI.utils.stackString(error))
    })
    if (table) UI.log.info('Re-expand: ' + table)
    return table || provider
  }) /* propertyTable */

  function propertyTR (doc, st, inverse) {
    const tr = doc.createElement('div')
    tr.AJAR_statement = st
    tr.AJAR_inverse = inverse
    // tr.AJAR_variable = null; // @@ ??  was just 'tr.AJAR_variable'
    tr.setAttribute('predTR', 'true')
    tr.setAttribute('role', 'row')
    const predicateTD = thisOutline.outlinePredicateDiv(st.predicate, tr, inverse)
    tr.appendChild(predicateTD) // @@ add 'internal' to predicateTD's class for style? mno
    return tr
  }
  this.propertyTR = propertyTR

  // / ////////// Property list
  function appendPropertyTRs (parent, plist, inverse, predicateFilter) {
    UI.log.debug('Property list length = ' + plist.length)
    if (plist.length === 0) return ''
    let sel, j, k
    if (inverse) {
      sel = function (x) {
        return x.subject
      }
      plist = plist.sort(UI.utils.RDFComparePredicateSubject)
    } else {
      sel = function (x) {
        return x.object
      }
      plist = plist.sort(UI.utils.RDFComparePredicateObject)
    }

    const max = plist.length
    for (j = 0; j < max; j++) {
      // squishing together equivalent properties I think
      let s = plist[j]
      //      if (s.object == parentSubject) continue; // that we knew

      // Avoid predicates from other panes
      if (predicateFilter && !predicateFilter(s.predicate, inverse)) continue

      const tr = propertyTR(dom, s, inverse)
      parent.appendChild(tr)
      const predicateTD = tr.firstChild // we need to kludge the rowspan later

      let defaultpropview = views.defaults[s.predicate.uri]

      //   LANGUAGE PREFERENCES WAS AVAILABLE WITH FF EXTENSION - get from elsewhere?

      let dups = 0 // How many rows have the same predicate, -1?
      let langTagged = 0 // how many objects have language tags?
      let myLang = 0 // Is there one I like?

      for (
        k = 0;
        k + j < max && plist[j + k].predicate.sameTerm(s.predicate);
        k++
      ) {
        if (k > 0 && sel(plist[j + k]).sameTerm(sel(plist[j + k - 1]))) dups++
        if (sel(plist[j + k]).lang && outline.labeller.LanguagePreference) {
          langTagged += 1
          if (
            sel(plist[j + k]).lang.indexOf(
              outline.labeller.LanguagePreference
            ) >= 0
          ) {
            myLang++
          }
        }
      }

      /* Display only the one in the preferred language
          ONLY in the case (currently) when all the values are tagged.
          Then we treat them as alternatives. */

      if (myLang > 0 && langTagged === dups + 1) {
        for (let k = j; k <= j + dups; k++) {
          if (
            outline.labeller.LanguagePreference &&
            sel(plist[k]).lang.indexOf(outline.labeller.LanguagePreference) >= 0
          ) {
            tr.appendChild(
              thisOutline.outlineObjectDiv(
                sel(plist[k]),
                defaultpropview,
                undefined,
                s
              )
            )
            break
          }
        }
        j += dups // extra push
        continue
      }

      tr.appendChild(
        thisOutline.outlineObjectDiv(sel(s), defaultpropview, undefined, s)
      )

      /* Note: showNobj shows between n to 2n objects.
       * This is to prevent the case where you have a long list of objects
       * shown, and dangling at the end is '1 more' (which is easily ignored)
       * Therefore more objects are shown than hidden.
       */

      tr.showNobj = function (n) {
        const predDups = k - dups
        const show = 2 * n < predDups ? n : predDups
        const showLaterArray = []
        if (predDups !== 1) {
          predicateTD.setAttribute(
            'rowspan',
            show === predDups ? predDups : n + 1
          )
          let l
          if (show < predDups && show === 1) {
            // what case is this...
            predicateTD.setAttribute('rowspan', 2)
          }
          let displayed = 0 // The number of cells generated-1,
          // all duplicate thing removed
          for (l = 1; l < k; l++) {
            // This detects the same things
            if (
              !kb
                .canon(sel(plist[j + l]))
                .sameTerm(kb.canon(sel(plist[j + l - 1])))
            ) {
              displayed++
              s = plist[j + l]
              defaultpropview = views.defaults[s.predicate.uri]
              const trObj = dom.createElement('div')
              trObj.style.colspan = '1'
              trObj.appendChild(
                thisOutline.outlineObjectDiv(
                  sel(plist[j + l]),
                  defaultpropview,
                  undefined,
                  s
                )
              )
              trObj.AJAR_statement = s
              trObj.AJAR_inverse = inverse
              parent.appendChild(trObj)
              if (displayed >= show) {
                trObj.style.display = 'none'
                showLaterArray.push(trObj)
              }
            } else {
              // ToDo: show all the data sources of this statement
              UI.log.info('there are duplicates here: %s', plist[j + l - 1])
            }
          }
          // @@a quick fix on the messing problem.
          if (show === predDups) {
            predicateTD.setAttribute('rowspan', displayed + 1)
          }
        } // end of if (predDups!==1)

        if (show < predDups) {
          // Add the "x more" object block here.
          const moreTR = dom.createElement('div')
          const moreTD = moreTR.appendChild(dom.createElement('div'))
          moreTD.setAttribute(
            'style',
            'margin: 0.2em; border: none; padding: 0; vertical-align: top;'
          )
          moreTD.classList.add('obj')
          moreTD.setAttribute('notSelectable', 'false')
          if (predDups > n) {
            // what is this for??
            const small = dom.createElement('a')
            moreTD.appendChild(small)

            const predToggle = (function (f) {
              return f(predicateTD, k, dups, n)
            })(function (predicateTD, k, dups, n) {
              return function (display) {
                small.innerHTML = ''
                if (display === 'none') {
                  small.appendChild(
                    UI.utils.AJARImage(
                      UI.icons.originalIconBase + 'tbl-more-trans.png',
                      'more',
                      'See all',
                      dom
                    )
                  )
                  small.appendChild(
                    dom.createTextNode(predDups - n + ' more...')
                  )
                  predicateTD.setAttribute('rowspan', n + 1)
                } else {
                  small.appendChild(
                    UI.utils.AJARImage(
                      UI.icons.originalIconBase + 'tbl-shrink.png',
                      '(less)',
                      undefined,
                      dom
                    )
                  )
                  predicateTD.setAttribute('rowspan', predDups + 1)
                }
                for (let i = 0; i < showLaterArray.length; i++) {
                  const trObj = showLaterArray[i]
                  trObj.style.display = display
                }
              }
            }) // ???
            let current = 'none'
            const toggleObj = function (event) {
              predToggle(current)
              current = current === 'none' ? '' : 'none'
              if (event) event.stopPropagation()
              return false // what is this for?
            }
            toggleObj()
            small.addEventListener('click', toggleObj, false)
          } // if(predDups>n)
          parent.appendChild(moreTR)
        } // if
      } // tr.showNobj

      tr.showAllobj = function () {
        tr.showNobj(k - dups)
      }

      tr.showNobj(10)

      j += k - 1 // extra push
    }
  } //  appendPropertyTRs

  this.appendPropertyTRs = appendPropertyTRs

  // / /////////////////////////////////////////////////// VALUE BROWSER VIEW

  // / /////////////////////////////////////////////////////// TABLE VIEW

  //  Summarize a thing as a table cell

  function addButtonCallbacks (target, fireOn) {
    UI.log.debug('Button callbacks for ' + fireOn + ' added')
    const makeIconCallback = function (icon) {
      return function IconCallback (req) {
        if (req.indexOf('#') >= 0) {
          // alert('Should have no hash in '+req)
        }
        if (!target) {
          return false
        }
        if (!outline.ancestor(target, 'DIV')) return false
        // if (term.termType != 'symbol') { return true } // should always ve
        if (req === fireOn) {
          target.src = icon
          target.title = outlineIcons.tooltips[icon]
        }
        return true
      }
    }
    sf.addCallback('request', makeIconCallback(outlineIcons.src.icon_requested))
    sf.addCallback('done', makeIconCallback(outlineIcons.src.icon_fetched))
    sf.addCallback('fail', makeIconCallback(outlineIcons.src.icon_failed))
  }

  //   Selection support

  function selected (node) {
    const a = node.getAttribute('class')
    if (a && a.indexOf('selected') >= 0) return true
    return false
  }

  // These woulkd be simpler using closer variables below
  function optOnIconMouseDownListener (e) {
    // outlineIcons.src.icon_opton  needed?
    const target = thisOutline.targetOf(e)
    const p = target.parentNode
    termWidget.replaceIcon(
      p.parentNode,
      outlineIcons.termWidgets.optOn,
      outlineIcons.termWidgets.optOff,
      optOffIconMouseDownListener
    )
    p.parentNode.parentNode.removeAttribute('optional')
  }

  function optOffIconMouseDownListener (e) {
    // outlineIcons.src.icon_optoff needed?
    const target = thisOutline.targetOf(e)
    const p = target.parentNode
    termWidget.replaceIcon(
      p.parentNode,
      outlineIcons.termWidgets.optOff,
      outlineIcons.termWidgets.optOn,
      optOnIconMouseDownListener
    )
    p.parentNode.parentNode.setAttribute('optional', 'true')
  }

  function setSelectedParent (node, inc) {
    const onIcon = outlineIcons.termWidgets.optOn
    const offIcon = outlineIcons.termWidgets.optOff
    const isPredicateRow = (element) => {
      return Boolean(
        element &&
        typeof element.getAttribute === 'function' &&
        (element.getAttribute('predTR') === 'true' || element.getAttribute('data-outline-node') === 'predicate')
      )
    }
    for (let n = node; n.parentNode; n = n.parentNode) {
      while (true) {
        if (isPredicateRow(n)) {
          let num = n.getAttribute('parentOfSelected')
          if (!num) num = 0
          else num = parseInt(num)
          if (num === 0 && inc > 0) {
            termWidget.addIcon(
              n.childNodes[0],
              n.getAttribute('optional') ? onIcon : offIcon,
              n.getAttribute('optional')
                ? optOnIconMouseDownListener
                : optOffIconMouseDownListener
            )
          }
          num = num + inc
          n.setAttribute('parentOfSelected', num)
          if (num === 0) {
            n.removeAttribute('parentOfSelected')
            termWidget.removeIcon(
              n.childNodes[0],
              n.getAttribute('optional') ? onIcon : offIcon
            )
          }
          break
        } else if (n.previousElementSibling) {
          n = n.previousElementSibling
        } else break
      }
    }
  }

  this.statusBarClick = function (event) {
    const target = UI.utils.getTarget(event)
    if (target.label) {
      window.content.location = target.label
      // The following alternative does not work in the extension.
      // var s = store.sym(target.label);
      // outline.GotoSubject(s, true);
    }
  }

  this.showURI = function showURI (about) {
    if (about && dom.getElementById('UserURI')) {
      dom.getElementById('UserURI').value =
        about.termType === 'NamedNode' ? about.uri : '' // blank if no URI
    }
  }

  /* global alert XPathResult sourceWidget */

  this.showSource = function showSource () {
    if (typeof sourceWidget === 'undefined') return
    // deselect all before going on, this is necessary because you would switch tab,
    // close tab or so on...
    for (const uri in sourceWidget.sources) {
      sourceWidget.sources[uri].setAttribute('class', '')
    } // .class doesn't work. Be careful!
    for (let i = 0; i < selection.length; i++) {
      if (!selection[i].parentNode) {
        continue
      }
      const st = selection[i].parentNode.AJAR_statement
      if (!st) continue // for root TD
      const source = st.why
      if (source && source.uri) {
        sourceWidget.highlight(source, true)
      }
    }
  }

  this.getSelection = function getSelection () {
    return selection
  }

  function setSelected (node, newValue) {
    // UI.log.info('selection has ' +selection.map(function(item){return item.textContent;}).join(', '));
    // UI.log.debug('@outline setSelected, intended to '+(newValue?'select ':'deselect ')+node+node.textContent);
    // if (newValue === selected(node)) return; //we might not need this anymore...
    if (node.nodeName !== 'TD' && node.nodeName !== 'DIV') {
      UI.log.debug('down' + node.nodeName)
      throw new Error(
        'Expected TD or DIV in setSelected: ' +
          node.nodeName +
          ' : ' +
          node.textContent
      )
    }
    UI.log.debug('pass')
    let cla = node.getAttribute('class')
    if (!cla) cla = ''
    if (newValue) {
      cla += ' selected'
      if (cla.indexOf('pred') >= 0 || cla.indexOf('obj') >= 0) {
        setSelectedParent(node, 1)
      }
      selection.push(node)
      // UI.log.info('Selecting '+node.textContent)

      const about = UI.utils.getTerm(node) // show uri for a newly selectedTd
      thisOutline.showURI(about)

      let st = node.AJAR_statement // show blue cross when the why of that triple is editable
      if (typeof st === 'undefined' && node.parentNode) st = node.parentNode.AJAR_statement
      // if (typeof st === 'undefined') return; // @@ Kludge?  Click in the middle of nowhere
      if (st) {
        // don't do these for headers or base nodes
        const source = st.why
        // var target = st.why
        const editable = store.updater.editable(source.uri, kb)
        if (!editable) {
          // let target = node.parentNode.AJAR_inverse ? st.object : st.subject
        } // left hand side
        // think about this later. Because we update to the why for now.
        // alert('Target='+target+', editable='+editable+'\nselected statement:' + st)
        if (editable && cla.indexOf('pred') >= 0) {
          termWidget.addIcon(node, outlineIcons.termWidgets.addTri)
        } // Add blue plus
      }
    } else {
      UI.log.debug('cla=$' + cla + '$')
      if (cla === 'selected') cla = '' // for header <TD>
      cla = cla.replace(' selected', '')
      if (cla.indexOf('pred') >= 0 || cla.indexOf('obj') >= 0) {
        setSelectedParent(node, -1)
      }
      if (cla.indexOf('pred') >= 0) {
        termWidget.removeIcon(node, outlineIcons.termWidgets.addTri)
      }

      selection = selection.filter(function (x) {
        return x === node
      })

      UI.log.info('Deselecting ' + node.textContent)
    }
    if (typeof sourceWidget !== 'undefined') thisOutline.showSource() // Update the data sources display
    // UI.log.info('selection becomes [' +selection.map(function(item){return item.textContent;}).join(', ')+']');
    // UI.log.info('Setting className ' + cla);
    node.setAttribute('class', cla)
  }

  function deselectAll () {
    const n = selection.length
    for (let i = n - 1; i >= 0; i--) setSelected(selection[i], false)
    selection = []
  }

  /* srcElement is the old IE-era version of event.target. */
  /** Get the target of an event **/
  this.targetOf = function (e) {
    let target
    if (!e) e = window.event
    if (e.target) {
      target = e.target
    } else if (e.srcElement) {
      target = e.srcElement
    } else {
      UI.log.error('can\'t get target for event ' + e)
      return false
    } // fail
    if (target.nodeType === 3) {
      // defeat Safari bug [sic]
      target = target.parentNode
    }
    return target
  } // targetOf

  this.walk = function walk (directionCode, inputTd) {
    const selectedTd = inputTd || selection[0]
    let newSelTd
    switch (directionCode) {
      case 'down':
        try {
          newSelTd = selectedTd.parentNode.nextSibling.lastChild
        } catch (e) {
          this.walk('up')
          return
        } // end
        deselectAll()
        setSelected(newSelTd, true)
        break
      case 'up':
        try {
          newSelTd = selectedTd.parentNode.previousSibling.lastChild
        } catch (e) {
          return
        } // top
        deselectAll()
        setSelected(newSelTd, true)
        break
      case 'right':
        {
          const provider = selectedTd.matches?.(EXPLORER_PROVIDER_TAG)
            ? selectedTd
            : selectedTd.querySelector?.(EXPLORER_PROVIDER_TAG)
          const firstPropertyObject = provider?.querySelector?.('[data-outline-node="object"]')
          if (provider) {
            if (firstPropertyObject) {
              deselectAll()
              setSelected(firstPropertyObject, true)
            }
            return
          }
        }
        deselectAll()
        if (
          selectedTd.nextSibling ||
          selectedTd.lastChild.tagName === 'strong'
        ) {
          setSelected(selectedTd.nextSibling, true)
        } else {
          const nextRow = selectedTd.parentNode && selectedTd.parentNode.nextSibling
          const newSelected = nextRow ? nextRow.lastChild : null
          if (!newSelected) {
            setSelected(selectedTd, true)
            return
          }
          setSelected(newSelected, true)
        }
        break
      case 'left':
        deselectAll()
        if (
          selectedTd.previousSibling &&
          selectedTd.previousSibling.className === 'undetermined'
        ) {
          setSelected(selectedTd.previousSibling, true)
          return true // do not shrink signal
        } else {
          const enclosingExpansion = findEnclosingExpansion(selectedTd)
          setSelected(
            enclosingExpansion?.block ||
            (selectedTd.parentNode && selectedTd.parentNode.firstChild),
            true
          )
        } // supplied by thieOutline.focusTd
        break
      case 'moveTo':
        // UI.log.info(selection[0].textContent+'->'+inputTd.textContent);
        deselectAll()
        setSelected(inputTd, true)
        break
    }
    if (directionCode === 'down' || directionCode === 'up') {
      if (!newSelTd.tabulatorSelect) this.walk(directionCode)
    }
    // return newSelTd;
  }

  // Keyboard Input: we can consider this as...
  // 1. a fast way to modify data - enter will go to next predicate
  // 2. an alternative way to input - enter at the end of a predicate will create a new statement
  this.OutlinerKeypressPanel = function OutlinerKeypressPanel (e) {
    UI.log.info('Key ' + e.keyCode + ' pressed')

    function showURI (about) {
      if (about && dom.getElementById('UserURI')) {
        dom.getElementById('UserURI').value =
          about.termType === 'NamedNode' ? about.uri : '' // blank if no URI
      }
    }

    function setSelectedAfterward (_uri) {
      if (arguments[3]) return true
      walk('right', selectedTd)
      showURI(UI.utils.getAbout(kb, selection[0]))
      return true
    }
    let target, editable

    if (UI.utils.getTarget(e).tagName === 'TEXTAREA') return
    if (UI.utils.getTarget(e).id === 'UserURI') return
    if (selection.length > 1) return
    if (selection.length === 0) {
      if (
        e.keyCode === 13 ||
        e.keyCode === 38 ||
        e.keyCode === 40 ||
        e.keyCode === 37 ||
        e.keyCode === 39
      ) {
        this.walk('right', thisOutline.focusTd)
        showURI(UI.utils.getAbout(kb, selection[0]))
      }
      return
    }
    const selectedTd = selection[0]
    // if not done, Have to deal with redraw...
    sf.removeCallback('done', 'setSelectedAfterward')
    sf.removeCallback('fail', 'setSelectedAfterward')

    switch (e.keyCode) {
      case 13: // enter
        if (UI.utils.getTarget(e).tagName === 'HTML') {
          // I don't know why 'HTML'
          const object = UI.utils.getAbout(kb, selectedTd)
          target = selectedTd.parentNode.AJAR_statement.why
          editable = store.updater.editable(target.uri, kb)
          if (object) {
            // <Feature about='enterToExpand'>
            outline.GotoSubject(object, true)
            /* //deal with this later
            deselectAll();
            var newTr=dom.getElementById('OutlineView').lastChild;
            setSelected(newTr.firstChild.firstChild.childNodes[1].lastChild,true);
            function setSelectedAfterward(uri){
                deselectAll();
                setSelected(newTr.firstChild.firstChild.childNodes[1].lastChild,true);
                showURI(getAbout(kb,selection[0]));
                return true;
            }
            sf.insertCallback('done',setSelectedAfterward);
            sf.insertCallback('fail',setSelectedAfterward);
            */
            // </Feature>
          } else if (editable) {
            // this is a text node and editable
            thisOutline.UserInput.Enter(selectedTd)
          }
        } else {
          // var newSelTd=thisOutline.UserInput.lastModified.parentNode.parentNode.nextSibling.lastChild;
          this.UserInput.Keypress(e)
          this.walk('down') // bug with input at the end
          // dom.getElementById('docHTML').focus(); //have to set this or focus blurs
          e.stopPropagation()
        }
        return
      case 38: // up
        // thisOutline.UserInput.clearInputAndSave();
        // ^^^ does not work because up and down not captured...
        this.walk('up')
        e.stopPropagation()
        e.preventDefault()
        break
      case 40: // down
        // thisOutline.UserInput.clearInputAndSave();
        this.walk('down')
        e.stopPropagation()
        e.preventDefault()
    } // switch

    if (UI.utils.getTarget(e).tagName === 'INPUT') return

    let walk
    switch (e.keyCode) {
      case 46: // delete
      case 8: // backspace
        target = selectedTd.parentNode.AJAR_statement.why
        editable = store.updater.editable(target.uri, kb)
        if (editable) {
          e.preventDefault() // prevent from going back
          this.UserInput.Delete(selectedTd)
        }
        break
      case 37: { // left
        if (this.walk('left')) return
        const enclosingExpansion = findEnclosingExpansion(selectedTd)
        if (!enclosingExpansion) break
        const subject = UI.utils.getAbout(kb, enclosingExpansion.provider)
        if (subject) outlineCollapse(enclosingExpansion.block, subject)
        break
      }
      case 39: // right
        // @@ TODO: Write away the need for exception on next line
        {
          const obj = UI.utils.getAbout(kb, selectedTd)
          if (obj) {
            walk = this.walk
            if (selectedTd.nextSibling) {
              // when selectedTd is a predicate
              this.walk('right')
              return
            }
            if (!selectedTd.firstElementChild?.matches(EXPLORER_PROVIDER_TAG)) {
              // not expanded
              sf.addCallback('done', setSelectedAfterward)
              sf.addCallback('fail', setSelectedAfterward)
              outlineExpand(selectedTd, obj, {
                pane: paneRegistry.byName('defaultPane')
              })
            }
            setSelectedAfterward()
          }
        }
        break
      case 38: // up
      case 40: // down
        break
      default:
        switch (e.charCode) {
          case 99: // c for Copy
            if (e.ctrlKey) {
              thisOutline.UserInput.copyToClipboard(
                thisOutline.clipboardAddress,
                selectedTd
              )
              break
            }
            break
          case 118: // v
          case 112: // p for Paste
            if (e.ctrlKey) {
              thisOutline.UserInput.pasteFromClipboard(
                thisOutline.clipboardAddress,
                selectedTd
              )
              // dom.getElementById('docHTML').focus(); //have to set this or focus blurs
              // window.focus();
              // e.stopPropagation();
              break
            }
            break
          default:
            if (UI.utils.getTarget(e).tagName === 'HTML') {
              /*
              //<Feature about='typeOnSelectedToInput'>
              thisOutline.UserInput.Click(e,selectedTd);
              thisOutline.UserInput.lastModified.value=String.fromCharCode(e.charCode);
              if (selectedTd.className==='undetermined selected') thisOutline.UserInput.AutoComplete(e.charCode)
              //</Feature>
              */
              // Events are not reliable...
              // var e2=document.createEvent('KeyboardEvent');
              // e2.initKeyEvent('keypress',true,true,null,false,false,false,false,e.keyCode,0);
              // UserInput.lastModified.dispatchEvent(e2);
            }
        }
    } // end of switch

    showURI(UI.utils.getAbout(kb, selection[0]))
  }
  this.OutlinerMouseclickPanel = function (e) {
    switch (thisOutline.UserInput._tabulatorMode) {
      case 0:
        TabulatorMousedown(e)
        break
      case 1:
        thisOutline.UserInput.Click(e)
        break
      default:
    }
  }

  /** things to do onmousedown in outline view **/
  /*
   **   To Do:  This big event handler needs to be replaced by lots
   ** of little ones individually connected to each icon.  This horrible
   ** switch below isn't modular. (Sorry!) - Tim
   */
  // expand
  // collapse
  // refocus
  // select
  // visit/open a page

  function expandMouseDownListener (e) {
    // For icon (UI.icons.originalIconBase + 'tbl-expand-trans.png')
    const target = thisOutline.targetOf(e)
    let object
    let subjectBlock
    for (let node = target; node && node !== dom; node = node.parentNode) {
      if (node.matches?.('[data-outline-node="object"]')) object = node
      if (node.matches?.('.outline-subject-block')) subjectBlock = node
    }
    const p = subjectBlock || object || target.parentNode
    const subject = UI.utils.getAbout(kb, target)
    const pane = e.altKey ? paneRegistry.byName('internal') : undefined // set later: was panes.defaultPane

    if (e.shiftKey) {
      // Shift forces a refocus - bring this to the top
      outlineRefocus(p, subject, pane)
    } else {
      if (e.altKey) {
        // To investigate screw ups, dont wait show internals
        outlineExpand(p, subject, {
          pane: paneRegistry.byName('internal'),
          immediate: true
        })
      } else {
        outlineExpand(p, subject)
      }
    }
  }

  function collapseMouseDownListener (e) {
    // for icon UI.icons.originalIconBase + 'tbl-collapse.png'
    const target = thisOutline.targetOf(e)
    const pane = e.altKey ? paneRegistry.byName('internal') : undefined
    const enclosingExpansion = findEnclosingExpansion(target)
    if (!enclosingExpansion) return
    const subject = UI.utils.getAbout(kb, enclosingExpansion.provider)
    if (!subject) return
    outlineCollapse(enclosingExpansion.block, subject, pane)
  }

  function findEnclosingExpansion (node) {
    for (let current = node; current && current !== dom; current = current.parentNode) {
      if (current.matches?.('[data-outline-node="object"]')) {
        const provider = current.querySelector?.(EXPLORER_PROVIDER_TAG)
        if (provider) return { block: current, provider }
      }

      if (current.matches?.(EXPLORER_PROVIDER_TAG)) {
        const block = current.closest?.('[data-outline-node="object"]') ||
          current.closest?.('.outline-subject-block') ||
          current
        return { block, provider: current }
      }
    }
    return null
  }

  function failedIconMouseDownListener (e) {
    // outlineIcons.src.icon_failed
    const target = thisOutline.targetOf(e)
    const uri = target.getAttribute('uri') // Put on access buttons
    if (e.altKey) {
      sf.fetch($rdf.uri.docpart(uri), {
        force: true
      }) // Add 'force' bit?
    } else {
      sf.refresh(kb.sym($rdf.uri.docpart(uri))) // just one
    }
  }

  function fetchedIconMouseDownListener (e) {
    // outlineIcons.src.icon_fetched
    const target = thisOutline.targetOf(e)
    const uri = target.getAttribute('uri') // Put on access buttons
    if (e.altKey) {
      sf.fetch($rdf.uri.docpart(uri), {
        force: true
      })
    } else {
      sf.refresh(kb.sym($rdf.uri.docpart(uri))) // just one
    }
  }

  function unrequestedIconMouseDownListener (e) {
    const target = thisOutline.targetOf(e)
    const uri = target.getAttribute('uri') // Put on access buttons
    sf.fetch($rdf.uri.docpart(uri))
  }

  function removeNodeIconMouseDownListener (e) {
    // icon_remove_node
    const target = thisOutline.targetOf(e)
    let node = target.node
    if (node.childNodes.length > 1) node = target.parentNode // parallel outline view @@ Hack
    removeAndRefresh(node) // @@ update icons for pane?
  }

  function selectableTDClickListener (e) {
    // Is we are in editing mode already
    if (thisOutline.UserInput._tabulatorMode) {
      return thisOutline.UserInput.Click(e)
    }

    const target = thisOutline.targetOf(e)
    // Originally this was set on the whole tree and could happen anywhere
    // var p = target.parentNode
    let node
    for (
      node = UI.utils.ancestor(target, 'td') || UI.utils.ancestor(target, 'tr') || UI.utils.ancestor(target, 'div');
      node && !(node.getAttribute('notSelectable') === 'false'); // Default now is not selectable
      node = UI.utils.ancestor(node.parentNode, 'td') || UI.utils.ancestor(node.parentNode, 'tr') || UI.utils.ancestor(node.parentNode, 'div')
    ) {
      // ...
    }
    if (!node) return

    // var node = target;

    const sel = selected(node)
    // var cla = node.getAttribute('class')
    UI.log.debug('Was node selected before: ' + sel)
    if (e.altKey) {
      setSelected(node, !selected(node))
    } else if (e.shiftKey) {
      setSelected(node, true)
    } else {
      // setSelected(node, !selected(node))
      deselectAll()
      thisOutline.UserInput.clearInputAndSave(e)
      setSelected(node, true)

      if (e.detail === 2) {
        // double click -> quit TabulatorMousedown()
        e.stopPropagation()
        return
      }
      // if the node is already selected and the corresponding statement is editable,
      // go to UserInput
      let st
      if (node.parentNode) st = node.parentNode.AJAR_statement
      if (!st) return // For example in the title block of an expanded pane
      const target = st.why
      const editable = store.updater.editable(target.uri, kb)
      if (sel && editable) thisOutline.UserInput.Click(e, selection[0]) // was next 2 lines
      // var text='TabulatorMouseDown@Outline()';
      // HCIoptions['able to edit in Discovery Mode by mouse'].setupHere([sel,e,thisOutline,selection[0]],text);
    }
    UI.log.debug(
      'Was node selected after: ' +
        selected(node) +
        ', count=' +
        selection.length
    )
    // var tr = node.parentNode
    /*
    if (tr.AJAR_statement) {
      // var why = tr.AJAR_statement.why
        // UI.log.info('Information from '+why);
    }
    */
    e.stopPropagation()
    // this is important or conflict between deselect and user input happens
  }

  function TabulatorMousedown (e) {
    UI.log.info('@TabulatorMousedown, dom.location is now ' + dom.location)
    const target = thisOutline.targetOf(e)
    if (!target) return
    const tname = target.tagName
    // UI.log.debug('TabulatorMousedown: ' + tname + ' shift='+e.shiftKey+' alt='+e.altKey+' ctrl='+e.ctrlKey);
    // var p = target.parentNode
    // var about = UI.utils.getAbout(kb, target)
    // var source = null
    if (tname === 'INPUT' || tname === 'TEXTAREA') {
      return
    }

    // not input then clear
    thisOutline.UserInput.clearMenu()

    // ToDo:remove this and recover X
    if (
      thisOutline.UserInput.lastModified &&
      thisOutline.UserInput.lastModified.parentNode.nextSibling
    ) {
      thisOutline.UserInput.backOut()
    }

    // if (typeof rav=='undefined') //uncomment this for javascript2rdf
    // have to put this here or this conflicts with deselectAll()

    if (
      !target.src ||
      (target.src.slice(target.src.indexOf('/icons/') + 1) !==
        outlineIcons.src.icon_show_choices &&
        target.src.slice(target.src.indexOf('/icons/') + 1) !==
          outlineIcons.src.icon_add_triple)
    ) {
      thisOutline.UserInput.clearInputAndSave(e)
    }

    if (
      !target.src ||
      target.src.slice(target.src.indexOf('/icons/') + 1) !==
        outlineIcons.src.icon_show_choices
    ) {
      thisOutline.UserInput.clearMenu()
    }

    if (e) e.stopPropagation()
  } // function TabulatorMousedown

  function setUrlBarAndTitle (subject) {
    dom.title = UI.utils.label(subject)
    if (dom.location.href.startsWith(subject.site().uri)) {
      // dom.location = subject.uri  // No causes reload
    }
  }

  /** Expand an outline view
   * @param p {Element} - container
   */
  function outlineExpand (p, subject1, options) {
    options = options || {}
    const pane = options.pane
    let already = !!options.already
    const immediate = options.immediate

    UI.log.info('@outlineExpand, dom is now ' + dom.location)
    // remove callback to prevent unexpected repaint
    sf.removeCallback('done', 'expand')
    sf.removeCallback('fail', 'expand')

    let subject = kb.canon(subject1)
    // var requTerm = subject.uri ? kb.sym($rdf.uri.docpart(subject.uri)) : subject
    // A solo view the viewer may not read shows only its access error, never a fallback view.
    let soloAccessDenied = false

    function render () {
      if (soloAccessDenied) {
        // A denial seen before the session was ready is lifted once the document loads.
        if (sf.getState(subject.doc().uri) !== 'fetched') return false
        soloAccessDenied = false
        already = false
      }
      subject = kb.canon(subject)
      if (!p || !p.parentNode || !p.parentNode.parentNode) return false

      let newTable
      UI.log.info('@@ REPAINTING ')
      if (!already) {
        // first expand
        newTable = propertyTable(subject, undefined, pane, options)
      } else {
        newTable = propertyTable(subject, p, pane, options)
      }
      already = true
      if (newTable !== p) {
        UI.utils.emptyNode(p).appendChild(newTable)
      }

      thisOutline.focusTd = p // I don't know why I couldn't use 'this'...because not defined in callbacks
      UI.log.debug('expand: Node for ' + subject + ' expanded')
      // fetch seeAlso when render()
      // var seeAlsoStats = sf.store.statementsMatching(subject, UI.ns.rdfs('seeAlso'))
      // seeAlsoStats.map(function (x) {sf.lookUpThing(x.object, subject,false);})
      const seeAlsoWhat = kb.each(subject, UI.ns.rdfs('seeAlso'))
      for (let i = 0; i < seeAlsoWhat.length; i++) {
        if (i === 25) {
          UI.log.warn(
            'expand: Warning: many (' +
              seeAlsoWhat.length +
              ') seeAlso links for ' +
              subject
          )
          // break; Not sure what limits the AJAX system has here
        }
        sf.lookUpThing(seeAlsoWhat[i], subject)
      }
    }

    function expand (uri) {
      if (arguments[3]) return true // already fetched indicator
      const cursubj = kb.canon(subject) // canonical identifier may have changed
      UI.log.info(
        '@@ expand: relevant subject=' +
          cursubj +
          ', uri=' +
          uri +
          ', already=' +
          already
      )
      // var term = kb.sym(uri)
      const docTerm = kb.sym($rdf.uri.docpart(uri))
      if (uri.indexOf('#') >= 0) {
        throw new Error('Internal error: hash in ' + uri)
      }

      const relevant = function () {
        // Is the loading of this URI relevam to the display of subject?
        if (!cursubj.uri) return true // bnode should expand()
        const as = kb.uris(cursubj)
        if (!as) return false
        for (let i = 0; i < as.length; i++) {
          // canon'l uri or any alias
          for (
            let rd = $rdf.uri.docpart(as[i]);
            rd;
            rd = kb.HTTPRedirects[rd]
          ) {
            if (uri === rd) return true
          }
        }
        if (kb.anyStatementMatching(cursubj, undefined, undefined, docTerm)) {
          return true
        } // Kenny: inverse?
        return false
      }
      if (relevant()) {
        UI.log.success(
          '@@ expand OK: relevant subject=' +
            cursubj +
            ', uri=' +
            uri +
            ', source=' +
            already
        )

        render()
        return false //  @@@@@@@@@@@ Will this allow just the first
      }
      return true
    }
    // Body of outlineExpand

    if (options.solo) {
      setUrlBarAndTitle(subject)
    }
    // Global panes render their own application view and do not depend on the page URL.
    // Do not let an inaccessible URL replace a dashboard or other global pane with an error.
    if (pane?.global) {
      render()
      return
    }
    UI.log.debug('outlineExpand: dereferencing ' + subject)
    const status = dom.createElement('span')
    p.appendChild(status)
    sf.addCallback('done', expand) // @@@@@@@ This can really mess up existing work
    sf.addCallback('fail', expand) // Need to do if there s one a gentle resync of page with store

    if (subject.uri && subject.uri.split(':')[0] === 'rdf') {
      // what is this? -tim
      render()
      return
    }

    if (
      subject.uri &&
      !immediate &&
      !UI.widgets.isAudio(subject) &&
      !UI.widgets.isVideo(subject)
    ) {
      const docUri = (subject.doc() && subject.doc().uri) ? subject.doc().uri : '' + subject.doc()
      /* handle auth errors more gracefully. For now just display a friendlier message
         perhaps we can have a different page that gets shown in the future */
      const outlineAuthMessage = function (statusCode) {
        const isRootResource = !!(subject && subject.uri && subject.site && subject.site().uri === subject.uri)
        if (statusCode === 403) {
          return isRootResource
            ? 'This root resource is not accessible with your current permissions. Try logging in with an authorized account or opening a public profile document.'
            : 'This resource is not accessible with your current permissions.'
        }
        return isRootResource
          ? 'This root resource is not publicly readable. Try logging in or opening a profile document.'
          : 'This resource is not publicly readable. Try logging in or opening a different public resource.'
      }
      const authErrorStatus = function (detail, errObj) {
        const detailText = typeof detail === 'string' ? detail : String(detail || '')
        const statusCode = errObj?.status || errObj?.response?.status
        if (statusCode === 401 || statusCode === 403) return statusCode
        if (detailText.includes('status: 403') || detailText.includes('status 403')) return 403
        if (detailText.includes('status: 401') || detailText.includes('status 401')) return 401
        return null
      }
      const soloAccessMessage = function () {
        const isRootResource = !!(subject && subject.uri && subject.site && subject.site().uri === subject.uri)
        const loggedIn = !!solidLogicSingleton.authn.currentUser()
        if (isRootResource) {
          return loggedIn
            ? 'You are logged in, but this root resource is not publicly readable. Select a storage location from the account menu to continue.'
            : 'This root resource is not publicly readable. Try logging in or opening a profile document.'
        }
        return loggedIn
          ? 'You are logged in, but your account does not have permission to view this resource.'
          : 'This resource is not publicly readable. Log in to view it.'
      }
      const showSoloAccessError = function () {
        soloAccessDenied = true
        const errorState = dom.createElement('solid-ui-error-state')
        errorState.setAttribute('title', 'Access denied')
        errorState.setAttribute('message', soloAccessMessage())
        if (docUri) errorState.setAttribute('data-outline-error-for', docUri)
        dismissErrorStateOnClose(errorState)
        UI.utils.emptyNode(p).appendChild(errorState)
        sf.addCallback('done', function soloAccessRecovered (uri) {
          if (!soloAccessDenied || !p.isConnected) return false
          if (uri !== docUri) return true
          render()
          return false
        })
        if (sf.getState(docUri) === 'fetched') render()
      }
      const appendOutlineError = function (detail, errObj) {
        if (p.querySelector && docUri) {
          const existing = p.querySelector('[data-outline-error-for="' + docUri + '"]')
          if (existing) return
        }
        const statusCode = authErrorStatus(detail, errObj)
        if (statusCode && options.solo) {
          // The denial may answer a request made before the session was restored.
          if (!retriedAuthenticated && solidLogicSingleton.authn.currentUser()) {
            retriedAuthenticated = true
            loadSubjectDocument(true)
            return
          }
          showSoloAccessError()
          return
        }
        const friendlyDetail = statusCode
          ? outlineAuthMessage(statusCode)
          : detail
        const message = UI.widgets.errorMessageBlock(
          dom,
          friendlyDetail,
          '#fee',
          errObj instanceof Error ? errObj : undefined
        )
        if (docUri) message.setAttribute('data-outline-error-for', docUri)
        p.appendChild(message)
      }
      // Wait till at least the main URI is loaded before expanding:
      let retriedAuthenticated = false
      const loadSubjectDocument = function (force) {
        let errorReported = false
        const fetchPromise = sf.nowOrWhenFetched(subject.doc(), force ? { force: true } : {}, function (ok, body) {
          if (ok) {
            sf.lookUpThing(subject)
            render() // inital open, or else full if re-open
            if (options.solo) {
              // Update window title with new information
              // dom.title = UI.utils.label(subject)
              setUrlBarAndTitle(subject)
            }
          } else {
            errorReported = true
            appendOutlineError(body, undefined)
          }
        })
        if (fetchPromise && typeof fetchPromise.catch === 'function') {
          fetchPromise.catch(function (err) {
            if (errorReported) return
            errorReported = true
            appendOutlineError(err, err)
          })
        }
      }
      // A solo view retries a document an earlier, possibly unauthenticated, request was denied.
      const previousStatus = sf.requested[docUri]
      loadSubjectDocument(!!options.solo && (previousStatus === 401 || previousStatus === 403))
    } else {
      render()
    }
  } // outlineExpand

  function outlineCollapse (p, subject) {
    const statement = p.AJAR_statement || (p.parentNode && p.parentNode.AJAR_statement)

    UI.log.debug('Collapsing subject ' + subject)
    let myview
    if (statement) {
      UI.log.debug('looking up pred ' + statement.predicate.uri + 'in defaults')
      myview = views.defaults[statement.predicate.uri]
    }
    UI.log.debug('view= ' + myview)
    let deleteNode
    if (p.parentNode && p.parentNode.id === 'outline') {
      deleteNode = p
    }
    thisOutline.replaceTD(
      thisOutline.outlineObjectDiv(subject, myview, deleteNode, statement),
      p
    )
  } // outlineCollapse

  this.replaceTD = function replaceTD (newTd, replacedTd) {
    let reselect
    if (selected(replacedTd)) reselect = true

    // deselects everything being collapsed. This goes backwards because
    // deselecting an element decreases selection.length
    for (let x = selection.length - 1; x > -1; x--) {
      for (let elt = selection[x]; elt.parentNode; elt = elt.parentNode) {
        if (elt === replacedTd) {
          setSelected(selection[x], false)
        }
      }
    }

    replacedTd.parentNode.replaceChild(newTd, replacedTd)
    if (reselect) setSelected(newTd, true)
  }

  function outlineRefocus (p, subject) {
    // Shift-expand or shift-collapse: Maximize
    UI.utils.emptyNode(p).appendChild(propertyTable(subject))
    setUrlBarAndTitle(subject)
    // dom.title = UI.utils.label(subject)
    p.setAttribute('about', subject.toNT())
  } // outlineRefocus

  outline.outlineRefocus = outlineRefocus

  // Inversion is turning the outline view inside-out
  // It may be called eversion
  /*
  function outlineInversion (p, subject) { // re-root at subject
    function move_root (rootTR, childTR) { // swap root with child
      // @@
    }
  }
*/
  this.GotoFormURI_enterKey = function (e) {
    if (e.keyCode === 13) outline.GotoFormURI(e)
  }
  this.GotoFormURI = function (_e) {
    GotoURI(dom.getElementById('UserURI').value)
  }

  function GotoURI (uri) {
    const subject = kb.sym(uri)
    this.GotoSubject(subject, true)
  }
  let openPathRequest = 0

  // Opens, one level at a time, the containers from `root` down to `target` (the last
  // one being the container or resource itself) inside the rows of a rendered container.
  function openPathWithin (table, root, target) {
    const request = ++openPathRequest
    const rootUri = root.uri
    const targetUri = target.uri.split('#')[0]
    if (!rootUri.endsWith('/') || !targetUri.startsWith(rootUri) || targetUri === rootUri) return

    const steps = []
    const parts = targetUri.slice(rootUri.length).split('/')
    let uri = rootUri
    parts.forEach((part, index) => {
      if (!part) return
      uri += index < parts.length - 1 ? part + '/' : part
      steps.push(uri)
    })

    const findRow = stepUri => Array.from(table.querySelectorAll('td.obj[about]'))
      .find(td => td.getAttribute('about') === kb.sym(stepUri).toNT())

    // The rows only exist once their container has been fetched and rendered
    const whenRow = stepUri => new Promise(resolve => {
      const existing = findRow(stepUri)
      if (existing) return resolve(existing)

      const timer = setTimeout(() => { observer.disconnect(); resolve(null) }, 10000)
      const observer = new MutationObserver(() => {
        const row = findRow(stepUri)
        if (!row && request === openPathRequest) return
        clearTimeout(timer)
        observer.disconnect()
        resolve(row)
      })
      observer.observe(table, { childList: true, subtree: true })
    })

    ;(async () => {
      for (const stepUri of steps) {
        const row = await whenRow(stepUri)
        if (!row || request !== openPathRequest) return
        if (!row.firstChild || row.firstChild.nodeName !== 'TABLE') {
          outlineExpand(row, kb.sym(stepUri))
        }
        if (stepUri === steps[steps.length - 1] && typeof row.scrollIntoView === 'function') {
          row.scrollIntoView({ block: 'nearest' })
        }
      }
    })().catch(err => UI.log.warn('outline: could not open ' + target.uri + ' inside ' + rootUri + ': ' + err))
  }

  this.GotoURIinit = function (uri) {
    const subject = kb.sym(uri)
    this.GotoSubject(subject)
  }

  /** Display the subject in an outline view

  @param subject -- RDF term for the thing to be presented
  @param expand  -- flag -- open the subject rather than keep folded closed
  @param pane    -- optional -- pane to be used for expanded display. When the pane has its own
                    subject (the profile, friends or storage of a person), that subject is displayed
                    instead of `subject`, which only stays the page URL. A storage pane owns
                    resource selection inside its own content target.
  @param solo    -- optional -- the window will be cleared out and only the subject displayed
  @param referer -- optional -- where did we hear about this from anyway?
  @param table   -- option  -- default is an HTML table element in which to put the outline.
  @param options -- optional -- who asked for the view: `{ source: 'accountMenu' }` for the viewer's
                    own content, which suppresses the automatic navbar reveal and is remembered in
                    the history entry. The old form, `false` for the account menu, is still accepted.
                    `folderView` ('explorer', 'storage' or 'container') says how a folder is presented.

  Afterwards, when `solo`, `solid-panes:navigated` is dispatched on the document.
*/
  this.GotoSubject = function (subject, expand, pane, solo, referrer, table, options) {
    const showNavbar = resolveSource(options) !== 'accountMenu'
    const outlineContainer = getOutlineContainer()
    if (showNavbar && (!table || table === outlineContainer)) {
      showSolidPanesNavbar(subject)
    }

    const host = table || outlineContainer
    if (solo) {
      host.style.width = '100%'
      UI.utils.emptyNode(host)
    }

    // The URL and history always follow `subject`; what is displayed may differ:
    // a pane with its own subject (profile, friends or storage of a person) is displayed
    // for that subject, not for the resource the page URL points at.
    const displayedSubject = pane && pane.subject && pane.subject.uri
      ? pane.subject
      : subject

    function createSubjectBlock () {
      const subjectBlock = dom.createElement('div')
      subjectBlock.classList.add('outline-subject-block')
      const block = thisOutline.outlineObjectDiv(displayedSubject, undefined, subjectBlock)
      subjectBlock.appendChild(block)
      host.appendChild(subjectBlock)
      return subjectBlock
    }

    const subjectBlock = solo ? createSubjectBlock() : host

    if (solo) setUrlBarAndTitle(displayedSubject) // dom.title = UI.utils.label(subject) // 'Tabulator: '+  No need to advertize

    if (expand) {
      outlineExpand(subjectBlock, displayedSubject, {
        pane,
        solo,
        folderView: resolveFolderView(options),
        headerOnlyInViewerPod: !showNavbar || !!(pane && pane.subject && pane.subject.uri)
      })
    } else if (!solo) {
      createSubjectBlock()
    }

    if (solo && dom && dom.defaultView && dom.defaultView.history) {
      const preserveUrl = options && typeof options === 'object' && options.preserveUrl === true
      const currentState = dom.defaultView.history.state || {}
      const leavingPage = document.location.href !== subject.uri
      const stateObj = nextHistoryState(currentState, {
        pane: pane
          ? { name: pane.name, subject: pane.subject && typeof pane.subject.uri === 'string' ? pane.subject.uri : undefined }
          : undefined,
        leavingPage,
        viaAccountMenu: !showNavbar
      })
      try {
        const currentUrl = new URL(dom.location.href)
        const targetUrl = new URL(subject.uri, dom.location.href)
        if (preserveUrl) {
          writeNavigationHistory(dom.defaultView.history, 'replaceState', stateObj, '')
        } else if (currentUrl.origin === targetUrl.origin) {
          if (leavingPage) {
            writeNavigationHistory(dom.defaultView.history, 'pushState', stateObj, subject.uri, subject.uri)
          } else if (JSON.stringify(currentState) !== JSON.stringify(stateObj)) {
            writeNavigationHistory(dom.defaultView.history, 'replaceState', stateObj, subject.uri, subject.uri)
          }
        }
      } catch (e) {
        UI.log.error('Failed to update navigation history: ' + UI.utils.stackString(e))
      }
    }

    if (solo) announceNavigation(dom)

    return subject
  }

  // / /////////////////////////////////////////////////////
  //
  //
  //                    VIEWS
  //
  //
  // / /////////////////////////////////////////////////////

  const views = propertyViews(dom)

  // var thisOutline = this   dup
  /** some builtin simple views **/

  function viewAsBoringDefault (obj) {
    // UI.log.debug('entered viewAsBoringDefault...');
    let rep // representation in html

    if (obj.termType === 'Literal') {
      rep = dom.createElement('span')
      rep.classList.add('objectValue', 'objectValue--literal')
      rep.textContent = obj.value
      // Newlines have effect and overlong lines wrapped automatically
      if (obj.datatype && obj.datatype.uri) {
        const xsd = UI.ns.xsd('').uri
        if (obj.datatype.uri.slice(0, xsd.length) === xsd) {
          rep.classList.add('objectValue--' + obj.datatype.uri.slice(xsd.length))
        }
      }
    } else if (obj.termType === 'NamedNode' || obj.termType === 'BlankNode') {
      rep = dom.createElement('span')
      rep.classList.add('objectValue', 'objectValue--resource')
      rep.setAttribute('about', obj.toNT())
      thisOutline.appendAccessIcons(kb, rep, obj)

      if (obj.termType === 'NamedNode') {
        if (obj.uri.slice(0, 4) === 'tel:') {
          const num = obj.uri.slice(4)
          const anchor = dom.createElement('a')
          rep.appendChild(dom.createTextNode(num))
          anchor.setAttribute('href', obj.uri)
          anchor.appendChild(
            UI.utils.AJARImage(
              outlineIcons.src.icon_telephone,
              'phone',
              'phone ' + num,
              dom
            )
          )
          rep.appendChild(anchor)
          anchor.firstChild.setAttribute('class', 'phoneIcon')
          anchor.firstChild.classList.add('objectValueLinkIcon')
        } else {
          // not tel:
          rep.appendChild(dom.createTextNode(UI.utils.label(obj)))
          const anchor = UI.widgets.linkIcon(dom, obj)
          if (anchor.firstChild) {
            anchor.firstChild.classList.add('objectValueLinkIcon')
          }
          rep.appendChild(anchor)
          UI.widgets.makeDraggable(rep, obj) // 2017
        }
      } else {
        // bnode
        rep.appendChild(dom.createTextNode(UI.utils.label(obj)))
      }
    } else if (obj.termType === 'Collection') {
      // obj.elements is an array of the elements in the collection
      rep = dom.createElement('div')
      rep.setAttribute('about', obj.toNT())
      /* Not sure which looks best -- with or without. I think without

                var tr = rep.appendChild(document.createElement('tr'));
                tr.appendChild(document.createTextNode(
                        obj.elements.length ? '(' + obj.elements.length+')' : '(none)'));
        */
      for (let i = 0; i < obj.elements.length; i++) {
        const elt = obj.elements[i]
        const row = rep.appendChild(dom.createElement('div'))
        const numcell = row.appendChild(dom.createElement('div'))
        numcell.classList.add('obj')
        numcell.setAttribute('notSelectable', 'false')
        numcell.setAttribute('about', obj.toNT())
        numcell.innerHTML = i + 1 + ')'
        row.appendChild(thisOutline.outlineObjectDiv(elt))
      }
    } else if (obj.termType === 'Graph') {
      rep = paneRegistry
        .byName('dataContentPane')
        .statementsAsTables(obj.statements, context)
      rep.setAttribute('class', 'nestedFormula')
    } else {
      UI.log.error('Object ' + obj + ' has unknown term type: ' + obj.termType)
      rep = dom.createTextNode('[unknownTermType:' + obj.termType + ']')
    } // boring defaults.
    UI.log.debug('contents: ' + rep.innerHTML)
    return rep
  } // boring_default

  this.createTabURI = function () {
    dom.getElementById('UserURI').value =
      dom.URL + '?uri=' + dom.getElementById('UserURI').value
  }

  // a way to expose variables to UserInput without making them propeties/methods
  this.UserInput.setSelected = setSelected
  this.UserInput.deselectAll = deselectAll
  this.UserInput.views = views
  this.outlineExpand = outlineExpand

  // this.panes = panes; // Allow external panes to register

  return this
} // END OF OUTLINE
