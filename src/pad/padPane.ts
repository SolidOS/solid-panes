import { icons, ns, pad, widgets, login } from 'solid-ui'
import { authn, AppDetails, solidLogicSingleton } from 'solid-logic'
import { graph, log, NamedNode, Namespace, sym, serialize, Store } from 'rdflib'
import { PaneDefinition } from 'pane-registry'
import { managePadParticipation } from './padParticipation'
import './padPane.css'
/*   pad Pane
 **
 */

const PAD_PANE_ELEMENT = 'solid-panes-pad-pane'

type PadPaneElement = HTMLElement & {
  disposePadSubscription?: () => void
}

function createPadPaneElement (dom: Document): PadPaneElement {
  const view = dom.defaultView
  if (!view) {
    throw new Error('Pad pane requires a document with a window')
  }

  if (!view.customElements.get(PAD_PANE_ELEMENT)) {
    class PadPaneRoot extends view.HTMLElement {
      disposePadSubscription?: () => void

      disconnectedCallback () {
        queueMicrotask(() => {
          if (!this.isConnected) this.disposePadSubscription?.()
        })
      }
    }

    view.customElements.define(PAD_PANE_ELEMENT, PadPaneRoot)
  }

  return dom.createElement(PAD_PANE_ELEMENT) as PadPaneElement
}

const paneDef: PaneDefinition = {
  // icon:  (module.__dirname || __dirname) + 'images/ColourOn.png',
  icon: icons.iconBase + 'noun_79217.svg',

  name: 'pad',

  audience: [ns.solid('PowerUser')],

  // Does the subject deserve an pad pane?
  label: function (subject, context) {
    // @ts-ignore
    const t = (context.session.store as Store).findTypeURIs(subject)
    if (t['http://www.w3.org/ns/pim/pad#Notepad']) {
      return 'Notepad'
    }
    return null // No under other circumstances
  },

  mintClass: ns.pad('Notepad'),

  mintNew: function (context, newPaneOptions: any) {
    // @ts-ignore
    const store = context.session.store as Store
    const updater = store.updater
    if (newPaneOptions.me && !newPaneOptions.me.uri) {
      throw new Error('notepad mintNew:  Invalid userid')
    }

    const newInstance = (newPaneOptions.newInstance =
      newPaneOptions.newInstance ||
      store.sym(newPaneOptions.newBase + 'index.ttl#this'))
    // const newInstance = kb.sym(newBase + 'pad.ttl#thisPad');
    const newPadDoc = newInstance.doc()

    store.add(newInstance, ns.rdf('type'), ns.pad('Notepad'), newPadDoc)
    store.add(newInstance, ns.dc('title'), 'Shared Notes', newPadDoc)
    store.add(newInstance, ns.dc('created'), new Date() as any, newPadDoc) // @@ TODO Remove casting
    if (newPaneOptions.me) {
      store.add(newInstance, ns.dc('author'), newPaneOptions.me, newPadDoc)
    }
    // kb.add(newInstance, ns.pad('next'), newInstance, newPadDoc);
    // linked list empty @@
    const chunk = store.sym(newInstance.uri + '_line0')
    store.add(newInstance, ns.pad('next'), chunk, newPadDoc) // Linked list has one entry
    store.add(chunk, ns.pad('next'), newInstance, newPadDoc)
    store.add(chunk, ns.dc('author'), newPaneOptions.me, newPadDoc)
    store.add(chunk, ns.sioc('content'), '', newPadDoc)

    return new Promise(function (resolve, reject) {
      if (!updater) {
        reject(new Error('Have no updater'))
        return
      }
      updater.put(
        newPadDoc,
        store.statementsMatching(undefined, undefined, undefined, newPadDoc),
        'text/turtle',
        function (uri2, ok, message) {
          if (ok) {
            resolve(newPaneOptions)
          } else {
            reject(
              new Error('FAILED to save new tool at: ' + uri2 + ' : ' + message)
            )
          }
        }
      )
    })
  },
  // and follow instructions there
  // @@ TODO Set better type for paneOptions
  render: function (subject, context, paneOptions: any) {
    const dom = context.dom
    // @ts-ignore
    const store = context.session.store as Store
    // Utility functions
    const complainIfBad = function (ok: boolean, message: string) {
      if (!ok) {
        div.appendChild(widgets.errorMessageBlock(dom, message, 'pink'))
      }
    }

    const clearElement = function (ele: HTMLElement) {
      while (ele.firstChild) {
        ele.removeChild(ele.firstChild)
      }
      return ele
    }

    let disposed = false
    let padReady = false
    let subscriptionGeneration = 0
    let notificationSubscription: { close: () => void } | null = null
    let pendingRefreshGeneration: number | null = null
    let subscriptionStatus: HTMLElement | null = null
    const setSubscriptionStatus = (text: string, state: string) => {
      if (subscriptionStatus) {
        subscriptionStatus.textContent = text
        subscriptionStatus.dataset.state = state
      }
    }
    const refreshPad = () => {
      const generation = pendingRefreshGeneration
      pendingRefreshGeneration = null
      if (!disposed && generation === subscriptionGeneration && notepadElement) {
        notepadElement.reloadAndSync()
      }
    }
    const requestPadRefresh = (generation: number) => {
      if (disposed || !notepadElement) return
      pendingRefreshGeneration = generation
      if (updater?.requestDownstreamAction) {
        updater.requestDownstreamAction(padDoc, refreshPad)
      } else {
        refreshPad()
      }
    }
    const closeNotificationSubscription = () => {
      subscriptionGeneration++
      pendingRefreshGeneration = null
      notificationSubscription?.close()
      notificationSubscription = null
    }

    const startNotificationSubscription = () => {
      const generation = ++subscriptionGeneration
      setSubscriptionStatus('Connecting to live updates…', 'connecting')
      const notification = (solidLogicSingleton as any).notification
      notification.subscribeToUpdates(padDoc.uri, {
        onChange: () => {
          if (!disposed && generation === subscriptionGeneration) {
            requestPadRefresh(generation)
          }
        },
        onError: error => {
          if (!disposed && generation === subscriptionGeneration) {
            log.error('Pad notifications failed: ' + error)
            setSubscriptionStatus(
              'Live updates unavailable — using manual refresh',
              'fallback'
            )
          }
        }
      }).then(subscription => {
        if (disposed || generation !== subscriptionGeneration) {
          subscription?.close()
          return
        }
        notificationSubscription = subscription
        if (!subscription) {
          setSubscriptionStatus(
            'Live updates unavailable — using manual refresh',
            'fallback'
          )
          log.warn(
            'Pad server does not advertise supported notifications: ' +
              padDoc.uri
          )
        } else {
          setSubscriptionStatus('Live updates connected', 'live')
        }
      }).catch(error => {
        if (!disposed && generation === subscriptionGeneration) {
          log.error('Could not subscribe to pad notifications: ' + error)
          setSubscriptionStatus(
            'Live updates unavailable — using manual refresh',
            'fallback'
          )
        }
      })
    }

    const onIdentityChange = () => {
      closeNotificationSubscription()
      if (!disposed && padReady && authn.currentUser()) {
        startNotificationSubscription()
      }
    }

    const sessionEvents = authn.authSession?.events
    const identityEvents = [
      'login',
      'logout',
      'sessionChange',
      'identityReplaced',
      'sessionRestore'
    ] as const
    identityEvents.forEach(event => sessionEvents?.on(event, onIdentityChange))

    const disposePadSubscription = () => {
      if (disposed) return
      disposed = true
      closeNotificationSubscription()
      identityEvents.forEach(event => sessionEvents?.off(event, onIdentityChange))
    }

    // Access control

    // Two constiations of ACL for this app, public read and public read/write
    // In all cases owner has read write control
    const genACLtext = function (
      docURI: string,
      aclURI: string,
      allWrite: boolean
    ) {
      const g = graph()
      const auth = Namespace('http://www.w3.org/ns/auth/acl#')
      let a = g.sym(aclURI + '#a1')
      const acl = g.sym(aclURI)
      const doc = g.sym(docURI)
      g.add(a, ns.rdf('type'), auth('Authorization'), acl)
      g.add(a, auth('accessTo'), doc, acl)
      g.add(a, auth('agent'), me, acl)
      g.add(a, auth('mode'), auth('Read'), acl)
      g.add(a, auth('mode'), auth('Write'), acl)
      g.add(a, auth('mode'), auth('Control'), acl)

      a = g.sym(aclURI + '#a2')
      g.add(a, ns.rdf('type'), auth('Authorization'), acl)
      g.add(a, auth('accessTo'), doc, acl)
      g.add(a, auth('agentClass'), ns.foaf('Agent'), acl)
      g.add(a, auth('mode'), auth('Read'), acl)
      if (allWrite) {
        g.add(a, auth('mode'), auth('Write'), acl)
      }
      // TODO: Figure out why `serialize` isn't on the type definition according to TypeScript:
      return serialize(acl, g, aclURI, 'text/turtle')
    }

    /**
     * @param docURI
     * @param allWrite
     * @param callbackFunction
     *
     * @returns {Promise<Response>}
     */
    const setACL = function setACL (
      docURI: string,
      allWrite: boolean,
      callbackFunction: Function
    ) {
      const aclDoc = store.any(
        sym(docURI),
        sym('http://www.iana.org/assignments/link-relations/acl')
      ) as NamedNode // @@ check that this get set by web.js
      if (!fetcher) {
        throw new Error('Have no fetcher')
      }
      if (aclDoc) {
        // Great we already know where it is
        const aclText = genACLtext(docURI, aclDoc.uri, allWrite)
        return fetcher
          .webOperation('PUT', aclDoc.uri, {
            data: aclText,
            contentType: 'text/turtle'
          })
          .then(() => callbackFunction(true))
          .catch(err => {
            callbackFunction(false, err.message)
          })
      } else {
        return fetcher
          .load(docURI)
          .catch((err: Error) => {
            callbackFunction(false, 'Getting headers for ACL: ' + err)
          })
          .then(() => {
            const aclDoc = store.any(
              sym(docURI),
              sym('http://www.iana.org/assignments/link-relations/acl')
            ) as NamedNode

            if (!aclDoc) {
              // complainIfBad(false, "No Link rel=ACL header for " + docURI);
              throw new Error('No Link rel=ACL header for ' + docURI)
            }

            const aclText = genACLtext(docURI, aclDoc.uri, allWrite)

            return fetcher.webOperation('PUT', aclDoc.uri, {
              data: aclText,
              contentType: 'text/turtle'
            })
          })
          .then(() => callbackFunction(true))
          .catch(err => {
            callbackFunction(false, err.message)
          })
      }
    }

    //  Reproduction: spawn a new instance
    //
    // Viral growth path: user of app decides to make another instance
    const newInstanceButton = function () {
      const button = div.appendChild(dom.createElement('button'))
      button.textContent = 'Start another pad'
      button.addEventListener('click', function () {
        return showBootstrap(subject, spawnArea, 'pad')
      })
      return button
    }

    // Option of either using the workspace system or just typing in a URI
    const showBootstrap = function showBootstrap (
      thisInstance: any,
      container: HTMLElement,
      noun: string
    ) {
      const div = clearElement(container)
      const appDetails = { noun: 'notepad' } as AppDetails
      div.appendChild(
        login.newAppInstance(dom, appDetails, (workspace: string | null, newBase) => {
          // FIXME: not sure if this will work at all, just
          // trying to get the types to match - Michiel.
          return initializeNewInstanceInWorkspace(new NamedNode(workspace || newBase))
        })
      )

      div.appendChild(dom.createElement('hr')) // @@

      const p = div.appendChild(dom.createElement('p'))
      p.textContent =
        'Where would you like to store the data for the ' +
        noun +
        '?  ' +
        'Give the URL of the directory where you would like the data stored.'
      const baseField = div.appendChild(dom.createElement('input'))
      baseField.setAttribute('type', 'text')
      baseField.size = 80 // really a string
      ;(baseField as any).label = 'base URL'
      baseField.autocomplete = 'on'

      div.appendChild(dom.createElement('br')) // @@

      const button = div.appendChild(dom.createElement('button'))
      button.textContent = 'Start new ' + noun + ' at this URI'
      button.addEventListener('click', function (_e) {
        let newBase = baseField.value
        if (newBase.slice(-1) !== '/') {
          newBase += '/'
        }
        initializeNewInstanceAtBase(thisInstance, newBase)
      })
    }

    //  Create new document files for new instance of app
    const initializeNewInstanceInWorkspace = function (ws: NamedNode) {
      // @@ TODO Clean up type for newBase
      let newBase: any = store.any(ws, ns.space('uriPrefix'))
      if (!newBase) {
        newBase = ws.uri.split('#')[0]
      } else {
        newBase = newBase.value
      }
      if (newBase.slice(-1) !== '/') {
        log.error(appPathSegment + ': No / at end of uriPrefix ' + newBase) // @@ paramater?
        newBase = newBase + '/'
      }
      const now = new Date()
      newBase += appPathSegment + '/id' + now.getTime() + '/' // unique id

      initializeNewInstanceAtBase(thisInstance, newBase)
    }

    const initializeNewInstanceAtBase = function (
      thisInstance: any,
      newBase: string
    ) {
      const here = sym(thisInstance.uri.split('#')[0])
      const base = here // @@ ???

      const newPadDoc = store.sym(newBase + 'pad.ttl')
      const newIndexDoc = store.sym(newBase + 'index.html')

      const toBeCopied = [{ local: 'index.html', contentType: 'text/html' }]

      const newInstance = store.sym(newPadDoc.uri + '#thisPad')

      // log.debug("\n Ready to put " + kb.statementsMatching(undefined, undefined, undefined, there)); //@@

      const agenda: Function[] = []

      let f //   @@ This needs some form of visible progress bar
      for (f = 0; f < toBeCopied.length; f++) {
        const item = toBeCopied[f]
        const fun = function copyItem (item: any) {
          agenda.push(function () {
            const newURI = newBase + item.local
            console.log('Copying ' + base + item.local + ' to ' + newURI)

            const setThatACL = function () {
              setACL(newURI, false, function (ok: boolean, message: string) {
                if (!ok) {
                  complainIfBad(
                    ok,
                    'FAILED to set ACL ' + newURI + ' : ' + message
                  )
                  console.log('FAILED to set ACL ' + newURI + ' : ' + message)
                } else {
                  agenda.shift()!() // beware too much nesting
                }
              })
            }
            if (!store.fetcher) {
              throw new Error('Store has no fetcher')
            }
            store.fetcher
              .webCopy(
                base + item.local,
                newBase + item.local,
                item.contentType
              )
              .then(() => authn.checkUser())
              .then(webId => {
                me = webId

                setThatACL()
              })
              .catch(err => {
                console.log(
                  'FAILED to copy ' + base + item.local + ' : ' + err.message
                )
                complainIfBad(
                  false,
                  'FAILED to copy ' + base + item.local + ' : ' + err.message
                )
              })
          })
        }
        fun(item)
      }

      agenda.push(function createNewPadDataFile () {
        store.add(newInstance, ns.rdf('type'), PAD('Notepad'), newPadDoc)

        // TODO @@ Remove casting of add
        store.add(
          newInstance,
          ns.dc('created'),
          new Date() as any, // @@ TODO Remove casting
          newPadDoc
        )
        if (me) {
          store.add(newInstance, ns.dc('author'), me, newPadDoc)
        }
        store.add(newInstance, PAD('next'), newInstance, newPadDoc) // linked list empty

        // Keep a paper trail   @@ Revisit when we have non-public ones @@ Privacy
        store.add(newInstance, ns.space('inspiration'), thisInstance, padDoc)
        store.add(newInstance, ns.space('inspiration'), thisInstance, newPadDoc)
        if (!updater) {
          throw new Error('Have no updater')
        }
        updater.put(
          newPadDoc,
          store.statementsMatching(undefined, undefined, undefined, newPadDoc),
          'text/turtle',
          function (_uri2, ok, message) {
            if (ok) {
              agenda.shift()!()
            } else {
              complainIfBad(
                ok,
                'FAILED to save new notepad at: ' +
                  newPadDoc.uri +
                  ' : ' +
                  message
              )
              console.log(
                'FAILED to save new notepad at: ' +
                  newPadDoc.uri +
                  ' : ' +
                  message
              )
            }
          }
        )
      })

      agenda.push(function () {
        setACL(newPadDoc.uri, true, function (ok: boolean, body: string) {
          complainIfBad(
            ok,
            'Failed to set Read-Write ACL on pad data file: ' + body
          )
          if (ok) agenda.shift()!()
        })
      })

      agenda.push(function () {
        // give the user links to the new app

        const p = div.appendChild(dom.createElement('p'))
        p.classList.add('pad-new-instance-message')
        p.innerHTML =
          'Your <a href=\'' +
          newIndexDoc.uri +
          '\'><b>new notepad</b></a> is ready. ' +
          '<br/><br/><a href=\'' +
          newIndexDoc.uri +
          '\'>Go to new pad</a>'
      })

      agenda.shift()!()
      // Created new data files.
    }

    //  Update on incoming changes
    const showResults = function (exists: boolean) {
      if (disposed) return
      console.log('showResults()')

      me = authn.currentUser()

      authn.checkUser().then((webId: unknown) => {
        if (!disposed) {
          me = webId as string
        }
      })

      const title =
        store.any(subject, ns.dc('title')) || store.any(subject, ns.vcard('fn'))
      if (paneOptions.solo && typeof window !== 'undefined' && title) {
        window.document.title = title.value
      }
      options.exists = exists
      notepadElement = pad.notepad(dom, padDoc, subject, me, options)
      padReady = true
      naviMain.appendChild(notepadElement)

      const partipationTarget =
        store.any(subject, ns.meeting('parentMeeting')) || subject
      managePadParticipation(
        dom,
        naviMiddle2,
        padDoc,
        partipationTarget as any,
        me,
        options,
        store
      )
      if (!store.updater) {
        throw new Error('Store has no updater')
      }

      startNotificationSubscription()
    }

    // Read or create empty data file
    const loadPadData = function () {
      if (!fetcher) {
        throw new Error('Have no fetcher')
      }
      fetcher.nowOrWhenFetched(padDoc.uri, undefined, function (
        ok: boolean,
        body: string,
        response: any
      ) {
        if (disposed) return
        if (!ok) {
          if (response.status === 404) {
            // /  Check explicitly for 404 error
            console.log('Initializing results file ' + padDoc)
            if (!updater) {
              throw new Error('Have no updater')
            }
            updater.put(padDoc, [], 'text/turtle', function (
              _uri2,
              ok,
              message
            ) {
              if (ok) {
                if (disposed) return
                clearElement(naviMain)
                showResults(false)
              } else {
                complainIfBad(
                  ok,
                  'FAILED to create results file at: ' +
                    padDoc.uri +
                    ' : ' +
                    message
                )
                console.log(
                  'FAILED to craete results file at: ' +
                    padDoc.uri +
                    ' : ' +
                    message
                )
              }
            })
          } else {
            // Other error, not 404 -- do not try to overwite the file
            complainIfBad(ok, 'FAILED to read results file: ' + body)
          }
        } else {
          // Happy read
          clearElement(naviMain)
          if (store.holds(subject, ns.rdf('type'), ns.wf('TemplateInstance'))) {
            showBootstrap(subject, naviMain, 'pad')
          }
          showResults(true)
          naviMiddle3.appendChild(newInstanceButton())
        }
      })
    }

    //  Body of Pane
    const appPathSegment = 'app-pad.timbl.com' // how to allocate this string and connect to

    const fetcher = store.fetcher
    const updater = store.updater
    let me: any

    const PAD = Namespace('http://www.w3.org/ns/pim/pad#')

    const thisInstance = subject
    const padDoc = subject.doc()

    let notepadElement

    const div = createPadPaneElement(dom)
    div.classList.add('pad-pane-root')
    div.disposePadSubscription = disposePadSubscription

    //  Build the DOM
    const structure = div.appendChild(dom.createElement('div')) // responsive flex layout
    structure.className = 'pad-layout'

    const naviLoginoutTR = structure.appendChild(dom.createElement('div'))
    naviLoginoutTR.className = 'pad-row'
    naviLoginoutTR.appendChild(dom.createElement('div')) // naviLoginout1
    naviLoginoutTR.appendChild(dom.createElement('div'))
    naviLoginoutTR.appendChild(dom.createElement('div'))

    const naviTop = structure.appendChild(dom.createElement('div')) // stuff
    naviTop.className = 'pad-row'
    const naviMain = naviTop.appendChild(dom.createElement('div'))
    naviMain.className = 'pad-main'

    const naviMiddle = structure.appendChild(dom.createElement('div')) // controls
    naviMiddle.className = 'pad-row pad-controls'
    const naviMiddle1 = naviMiddle.appendChild(dom.createElement('div'))
    naviMiddle1.className = 'pad-cell'
    const naviMiddle2 = naviMiddle.appendChild(dom.createElement('div'))
    naviMiddle2.className = 'pad-cell'
    const naviMiddle3 = naviMiddle.appendChild(dom.createElement('div'))
    naviMiddle3.className = 'pad-cell'

    const naviStatus = structure.appendChild(dom.createElement('div')) // status etc
    naviStatus.className = 'pad-row'
    subscriptionStatus = naviStatus.appendChild(dom.createElement('div'))
    subscriptionStatus.className = 'pad-subscription-status'
    subscriptionStatus.setAttribute('role', 'status')
    subscriptionStatus.setAttribute('aria-live', 'polite')
    const statusArea = naviStatus.appendChild(dom.createElement('div'))

    const naviSpawn = structure.appendChild(dom.createElement('div')) // create new
    naviSpawn.className = 'pad-row'
    const spawnArea = naviSpawn.appendChild(dom.createElement('div'))

    const naviMenu = structure.appendChild(dom.createElement('div'))
    naviMenu.setAttribute('class', 'pad-row naviMenu')
    naviMenu.appendChild(dom.createElement('div')) // naviLeft
    naviMenu.appendChild(dom.createElement('div'))
    naviMenu.appendChild(dom.createElement('div'))

    const options: any = { statusArea, timingArea: naviMiddle1 }

    loadPadData()

    return div
  }
}
// ends

export default paneDef
