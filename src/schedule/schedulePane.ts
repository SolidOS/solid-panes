/*   Scheduler Pane
 **
 **
 */
/* global alert */

import 'solid-ui/components/button'
import 'solid-ui/components/error-state'
import '~icons/lucide/mail'
import '~icons/lucide/pencil'
import '~icons/lucide/plus'
import '~icons/lucide/refresh-cw'
import '~icons/lucide/user-round-pen'
import { authn } from 'solid-logic'
import { icons, ns, widgets, login, log, matrix, utils } from 'solid-ui'
import type { DataBrowserContext, RenderEnvironment } from 'pane-registry'
import { graph, literal, parse, serialize, Query, st, sym, variable, type NamedNode, type Node as RdfNode, type Statement, type Variable } from 'rdflib'
import formText from './formsForSchedule.ttl'
import './schedulePane.css'
import '../styles/utilities.css'

// @@ Give other combos too-- see schedule ontology
const possibleAvailabilities = [
  ns.sched('No'),
  ns.sched('Maybe'),
  ns.sched('Yes')
]

type AgendaTask = () => void

type CopySpec = {
  local: string
  contentType: string
}

type MintOptions = {
  newBase: string
  useExisting?: NamedNode
  noIndexHTML?: boolean
  me?: NamedNode | null
  newInstance?: NamedNode
  thisInstance?: NamedNode
}

type MatrixOptionsLike = {
  set_x: RdfNode[]
  set_y: RdfNode[]
  cellFunction?: (cell: HTMLElement, x: RdfNode, y: RdfNode, value: NamedNode | null) => string
}

type ResponseQueryVars = {
  time: Variable
  author: Variable
  value: Variable
  resp: Variable
  cell: Variable
}

type LoginStatusBoxLike = {
  refresh: () => void
}

function runNextAgendaItem (agenda: AgendaTask[]): void {
  const nextTask = agenda.shift()
  if (nextTask) {
    nextTask()
  }
}

function styleAuthorFields (slide: HTMLElement): void {
  const form = slide.firstElementChild
  if (!form || form.children.length !== 6) return
  const authors = form.lastElementChild as HTMLElement | null
  const body = authors?.firstElementChild
  if (!authors || !body) return

  authors.classList.add('schedule-pane__authors')
  body.classList.add('schedule-pane__authors-body')
  const headingRow = slide.ownerDocument.createElement('div')
  headingRow.classList.add('schedule-pane__authors-heading-row')
  const heading = slide.ownerDocument.createElement('h4')
  heading.classList.add('schedule-pane__authors-heading')
  const headingIcon = slide.ownerDocument.createElement('icon-lucide-user-round-pen')
  headingIcon.setAttribute('aria-hidden', 'true')
  heading.appendChild(headingIcon)
  heading.appendChild(slide.ownerDocument.createTextNode('Event authors'))
  headingRow.appendChild(heading)
  authors.insertBefore(headingRow, body)

  const labelFields = () => {
    Array.from(body.querySelectorAll('input')).forEach((input, index) => {
      const label = index % 2 === 0 ? 'Author name' : 'Author email'
      input.setAttribute('aria-label', label)
      input.setAttribute('placeholder', label)
    })
  }
  labelFields()
  new MutationObserver(labelFields).observe(body, { childList: true })

  const addControl = body.nextElementSibling as HTMLElement | null
  if (addControl) {
    addControl.classList.add('schedule-pane__authors-generated-add')
    addControl.setAttribute('aria-hidden', 'true')

    const addButton = slide.ownerDocument.createElement('solid-ui-button')
    addButton.classList.add('schedule-pane__authors-add')
    addButton.setAttribute('variant', 'tertiary')
    addButton.setAttribute('type', 'button')
    addButton.setAttribute('aria-label', 'Add more authors')
    const addIcon = slide.ownerDocument.createElement('icon-lucide-plus')
    addIcon.setAttribute('slot', 'left-icon')
    addIcon.setAttribute('aria-hidden', 'true')
    addButton.appendChild(addIcon)
    addButton.appendChild(slide.ownerDocument.createTextNode('Add more'))
    addButton.addEventListener('click', () => addControl.click())
    headingRow.appendChild(addButton)
  }
}

export const schedulePane = {
  icon: icons.iconBase + 'noun_346777.svg', // @@ better?

  name: 'schedule',

  audience: [ns.solid('PowerUser')],

  // Does the subject deserve an Scheduler pane?
  label: function (subject: NamedNode, context: DataBrowserContext) {
    const kb = context.session.store
    const t = kb.findTypeURIs(subject)
    if (t['http://www.w3.org/ns/pim/schedule#SchedulableEvent']) {
      return 'Scheduling poll'
    }
    return null // No under other circumstances
  },

  //  Mint a new Schedule poll
  mintClass: ns.sched('SchedulableEvent'),

  mintNew: function (context: DataBrowserContext, options: MintOptions) {
    return new Promise<MintOptions>(function (resolve, reject) {
      const kb = context.session.store
      const agenda: AgendaTask[] = []
      let settled = false
      let newBase = options.newBase
      const thisInstance =
        options.useExisting || sym(options.newBase + 'index.ttl#this')

      const fail = function (body: string) {
        if (settled) return
        settled = true
        agenda.length = 0
        console.log(
          'Error in Schedule Pane: Error constructing new scheduler: ' + body
        )
        reject(new Error(body))
      }

      const complainIfBad = function (ok: boolean, body: string) {
        if (ok) return
        fail(body)
      }

      // ////////////////////// Accesss control

      // The details document is readable by authenticated Solid agents, while
      // the results document is readable and writable by authenticated agents.
      // The creator retains read, write, and control access to both documents.
      // Invitee email addresses do not create individual ACL grants.

      const genACLtext = function (docURI: string, aclURI: string, allWrite: boolean) {
        const g = graph()
        const auth = ns.acl
        let a = g.sym(aclURI + '#a1')
        const acl = g.sym(aclURI)
        const doc = g.sym(docURI)
        g.add(a, ns.rdf('type'), auth('Authorization'), acl)
        g.add(a, auth('accessTo'), doc, acl)
        g.add(a, auth('agent'), options.me as NamedNode, acl)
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
        return serialize(acl, g, aclURI, 'text/turtle')
      }

      const setACL2 = function setACL2 (docURI, allWrite, callbackFunction) {
        let callbackCalled = false
        const callbackOnce = function (ok, message?) {
          if (callbackCalled) return
          callbackCalled = true
          callbackFunction(ok, message)
        }
        const aclDoc = kb.any(
          kb.sym(docURI),
          kb.sym('http://www.iana.org/assignments/link-relations/acl')
        ) as NamedNode | null // @@ check that this get set by web.js

        if (aclDoc) {
          // Great we already know where it is
          const aclText = genACLtext(docURI, aclDoc.uri, allWrite)

          return fetcher
            .webOperation('PUT', aclDoc.uri, {
              data: aclText,
              contentType: 'text/turtle'
            })
            .then(_result => callbackOnce(true))
            .catch(err => {
              callbackOnce(false, err.message)
            })
        } else {
          return fetcher
            .load(docURI)
            .then(() => {
              const aclDoc = kb.any(
                kb.sym(docURI),
                kb.sym('http://www.iana.org/assignments/link-relations/acl')
              ) as NamedNode | null

              if (!aclDoc) {
                throw new Error('No Link rel=ACL header for ' + docURI)
              }

              const aclText = genACLtext(docURI, aclDoc.uri, allWrite)

              return fetcher.webOperation('PUT', aclDoc.uri, {
                data: aclText,
                contentType: 'text/turtle'
              })
            })
            .then(_result => callbackOnce(true))
            .catch(err => {
              callbackOnce(false, err.message)
            })
        }
      }

      // Body of mintNew
      const fetcher = kb.fetcher
      const updater = kb.updater

      let me: NamedNode | null = options.me || authn.currentUser()
      if (!me) {
        console.log('MUST BE LOGGED IN')
        alert('NOT LOGGED IN')
        reject(new Error('Schedule pane requires a logged-in user'))
        return
      }

      const baseDir = thisInstance.dir()
      if (!baseDir) {
        throw new Error('Schedule pane needs a base directory to mint a new poll')
      }
      const base = baseDir.uri
      let newDetailsDoc: NamedNode
      let newInstance: NamedNode

      if (options.useExisting) {
        newInstance = options.useExisting
        const existingBaseDir = thisInstance.dir()
        if (!existingBaseDir) {
          throw new Error('Existing schedule instance needs a containing directory')
        }
        newBase = existingBaseDir.uri
        newDetailsDoc = newInstance.doc()
        if (options.newBase) {
          throw new Error(
            'mint new scheduler: Illegal - have both new base and existing event'
          )
        }
      } else {
        newDetailsDoc = kb.sym(newBase + 'details.ttl')
        newInstance = kb.sym(newDetailsDoc.uri + '#event')
      }

      const newResultsDoc = kb.sym(newBase + 'results.ttl')

      const toBeCopied: CopySpec[] = options.noIndexHTML
        ? []
        : [{ local: 'index.html', contentType: 'text/html' }]

      //   @@ This needs some form of visible progress bar
      for (let f = 0; f < toBeCopied.length; f++) {
        const item = toBeCopied[f]
        const fun = function copyItem (item: CopySpec) {
          agenda.push(function () {
            const newURI = newBase + item.local
            console.log('Copying ' + base + item.local + ' to ' + newURI)

            const setThatACL = function () {
              setACL2(newURI, false, function (ok, message) {
                if (!ok) {
                  complainIfBad(
                    ok,
                    'FAILED to set ACL ' + newURI + ' : ' + message
                  )
                  console.log('FAILED to set ACL ' + newURI + ' : ' + message)
                } else {
                  runNextAgendaItem(agenda) // beware too much nesting
                }
              })
            }

            kb.fetcher
              .webCopy(
                base + item.local,
                newBase + item.local,
                item.contentType
              )
              .then(() => authn.checkUser())
              .then(webId => {
                me = webId as NamedNode | null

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

      agenda.push(function createDetailsFile () {
        kb.add(
          newInstance,
          ns.rdf('type'),
          ns.sched('SchedulableEvent'),
          newDetailsDoc
        )
        if (me) {
          kb.add(newInstance, ns.dc('author'), me, newDetailsDoc) // Who is sending the invitation?
          kb.add(newInstance, ns.foaf('maker'), me, newDetailsDoc) // Uneditable - wh is allowed to edit this?
        }

        kb.add(
          newInstance,
          ns.dc('created'),
          literal(
            new Date().toISOString(),
            sym('http://www.w3.org/2001/XMLSchema#dateTime')
          ),
          newDetailsDoc
        )
        kb.add(newInstance, ns.sched('resultsDocument'), newDetailsDoc)

        updater.put(
          newDetailsDoc,
          kb.statementsMatching(undefined, undefined, undefined, newDetailsDoc),
          'text/turtle',
          function (uri2, ok, message) {
            if (ok) {
              runNextAgendaItem(agenda)
            } else {
              complainIfBad(
                ok,
                'FAILED to save new scheduler at: ' +
                  newDetailsDoc +
                  ' : ' +
                  message
              )
              console.log(
                'FAILED to save new scheduler at: ' +
                  newDetailsDoc +
                  ' : ' +
                  message
              )
            }
          }
        )
      })

      agenda.push(function () {
        kb.fetcher
          .webOperation('PUT', newResultsDoc.uri, {
            data: '',
            contentType: 'text/turtle'
          })
          .then(() => {
            runNextAgendaItem(agenda)
          })
          .catch(err => {
            complainIfBad(
              false,
              'Failed to initialize empty results file: ' + err.message
            )
          })
      })

      agenda.push(function () {
        setACL2(newResultsDoc.uri, true, function (ok, body) {
          complainIfBad(
            ok,
            'Failed to set Read-Write ACL on results file: ' + body
          )
          if (ok) runNextAgendaItem(agenda)
        })
      })

      agenda.push(function () {
        setACL2(newDetailsDoc.uri, false, function (ok, body) {
          complainIfBad(
            ok,
            'Failed to set read ACL on configuration file: ' + body
          )
          if (ok) runNextAgendaItem(agenda)
        })
      })

      agenda.push(function () {
        // give the user links to the new app
        if (settled) return
        settled = true
        console.log('Finished minting new scheduler')
        options.newInstance = newInstance
        resolve(options)
      })

      runNextAgendaItem(agenda)
      // Created new data files.
    }) // promise
  }, // mintNew

  //  Render one meeting schedule poll
  render: function (subject: NamedNode, context: DataBrowserContext) {
    const dom = context.dom
    const kb = context.session.store
    const invitation = subject
    const appPathSegment = 'app-when-can-we.w3.org' // how to allocate this string and connect to

    function applyEnvironmentAttributes (element: HTMLDivElement): void {
      const environment = (context.environment ?? {}) as Partial<RenderEnvironment>
      element.dataset.layout = environment.layout ?? 'desktop'
    }

    // ////////////////////////////////////////////

    const fetcher = kb.fetcher
    const updater = kb.updater
    let waitingForLogin = false

    const thisInstance = subject
    const detailsDoc = subject.doc()
    const baseDir = detailsDoc.dir()
    if (!baseDir) {
      throw new Error('Schedule pane needs a containing directory for its details document')
    }
    const base = baseDir.uri

    const resultsDoc = sym(base + 'results.ttl')
    // We can't in fact host stuff from there because of CORS
    const formsURI =
      'https://solidos.github.io/solid-panes/schedule/formsForSchedule.ttl'

    const form1 = sym(formsURI + '#form1')
    const form2 = sym(formsURI + '#form2')
    const form3 = sym(formsURI + '#form3')

    parse(formText, kb, formsURI, 'text/turtle') // Load forms directly

    // Utility functions

    const complainIfBad = function (ok, message) {
      if (!ok) {
        const errorState = dom.createElement('solid-ui-error-state')
        errorState.setAttribute('title', 'Schedule error')
        errorState.setAttribute('message', String(message || 'The schedule could not be updated.'))
        errorState.addEventListener('close', () => errorState.remove())
        div.appendChild(errorState)
      }
    }

    const clearElement = function (ele) {
      while (ele.firstChild) {
        ele.removeChild(ele.firstChild)
      }
      return ele
    }

    const refreshCellColor = function (cell, value) {
      const bg = kb.any(value, ns.ui('backgroundColor'))
      if (bg) {
        cell.classList.add('schedule-pane__cell')
        cell.setAttribute(
          'style',
          'background-color: ' + bg + ';'
        )
      }
    }

    let me: NamedNode | null = null

    authn.checkUser().then(webId => {
      me = (webId as NamedNode | null) ?? null

      if (logInOutButton) {
        logInOutButton.refresh()
      }
      if (webId && waitingForLogin) {
        waitingForLogin = false
        showAppropriateDisplay()
      }
    })
    console.log('me: ' + me) // @@ curently not actually used elsewhere

    // //////////////////////////////  Reproduction: spawn a new instance
    //
    // Viral growth path: user of app decides to make another instance
    //

    const newInstanceButton = function () {
      const b = login.newAppInstance(
        dom,
        { noun: 'scheduler', appPathSegment },
        function (workspace: string | null, newBase: string) {
          return initializeNewInstanceInWorkspace(
            sym(workspace || newBase)
          )
        }
      )
      return b
    } // newInstanceButton

    // ///////////////////////  Create new document files for new instance of app

    const initializeNewInstanceInWorkspace = function (ws: NamedNode) {
      const uriPrefix = kb.any(ws, ns.space('uriPrefix'))
      let newBase = ''
      if (!uriPrefix) {
        newBase = ws.uri.split('#')[0]
      } else {
        newBase = uriPrefix.value
      }
      if (newBase.slice(-1) !== '/') {
        log.error(appPathSegment + ': No / at end of uriPrefix ' + newBase) // @@ paramater?
        newBase = newBase + '/'
      }
      const now = new Date()
      newBase += appPathSegment + '/id' + now.getTime() + '/' // unique id

      initializeNewInstanceAtBase(thisInstance, newBase)
    }

    const initializeNewInstanceAtBase = function (thisInstance: NamedNode, newBase: string) {
      const options: MintOptions = { thisInstance, newBase }
      schedulePane.mintNew(context, options)
        .then(function (options) {
          if (!options.newInstance) {
            throw new Error('New scheduler instance was not returned')
          }
          const p = div.appendChild(dom.createElement('p'))
          p.setAttribute('style', 'font-size: 140%;')
          p.innerHTML =
            'Your <a href=\'' +
            options.newInstance.uri +
            '\'><b>new scheduler</b></a> is ready to be set up. ' +
            '<br/><br/><a href=\'' +
            options.newInstance.uri +
            '\'>Say when you what days work for you.</a>'
        })
        .catch(function (error) {
          complainIfBad(
            false,
            'Error createing new scheduler at ' +
              options.newInstance +
              ': ' +
              error
          )
        })
    }

    // ///////////////////////

    const getForms = function () {
      console.log('getforms()')
      getDetails()
    }

    const getDetails = function () {
      console.log('getDetails()') // Looking for blank screen hang-up
      fetcher.nowOrWhenFetched(detailsDoc.uri, undefined, function (ok, body) {
        console.log('getDetails() ok? ' + ok)
        if (!ok) return complainIfBad(ok, body)
        showAppropriateDisplay()
      })
    }

    const showAppropriateDisplay = function showAppropriateDisplay () {
      console.log('showAppropriateDisplay()')

      authn.checkUser().then(webId => {
        if (!webId) {
          return showSignon()
        }

        // On gh-pages, the turtle will not load properly (bad mime type)
        // but we can trap it as being a non-editable server.

        if (
          !kb.updater.editable(detailsDoc.uri, kb) ||
          kb.holds(subject, ns.rdf('type'), ns.wf('TemplateInstance'))
        ) {
          // This is read-only example e.g. on github pages, etc
          showBootstrap()
          return
        }

        const ready = kb.any(subject, ns.sched('ready'))

        if (!ready) {
          showForms()
        } else {
          // no editing not author
          getResults()
        }
      })
    }

    const showSignon = function showSignon () {
      clearElement(naviMain)
      const signonContext = { div, dom }
      login.ensureLoggedIn(signonContext).then(context => {
        me = context.me ?? null
        waitingForLogin = false // untested
        showAppropriateDisplay()
      })
    }

    const showBootstrap = function showBootstrap () {
      const div = clearElement(naviMain)
      div.appendChild(
        login.newAppInstance(
          dom,
          { noun: 'poll', appPathSegment },
          function (workspace: string | null, newBase: string) {
            return initializeNewInstanceInWorkspace(
              sym(workspace || newBase)
            )
          }
        )
      )

      div.appendChild(dom.createElement('hr')) // @@

      const p = div.appendChild(dom.createElement('p'))
      p.textContent =
        'Where would you like to store the data for the poll?  ' +
        'Give the URL of the directory where you would like the data stored.'
      const baseField = div.appendChild(dom.createElement('input'))
      baseField.setAttribute('type', 'text')
      baseField.size = 80 // really a string
      baseField.label = 'base URL'
      baseField.autocomplete = 'on'

      div.appendChild(dom.createElement('br')) // @@

      const button = div.appendChild(dom.createElement('solid-ui-button'))
      button.setAttribute('variant', 'primary')
      button.setAttribute('type', 'button')
      button.textContent = 'Start new poll at this URI'
      button.addEventListener('click', function (_e) {
        let newBase = baseField.value
        if (newBase.slice(-1) !== '/') {
          newBase += '/'
        }
        initializeNewInstanceAtBase(thisInstance, newBase)
      })
    }

    // ///////////// The forms to configure the poll

    const doneButton = dom.createElement('solid-ui-button')
    doneButton.setAttribute('variant', 'primary')
    doneButton.setAttribute('type', 'button')

    const showForms = function () {
      clearElement(naviCenter) // Remove refresh button if nec
      const div = naviMain

      // form2 depends on sched:allDay; seed a local default for new polls
      if (!kb.any(subject, ns.sched('allDay'))) {
        kb.add(
          subject,
          ns.sched('allDay'),
          literal('true', sym('http://www.w3.org/2001/XMLSchema#boolean')),
          detailsDoc
        )
      }

      const wizard = true
      let currentSlide = 0
      let gotDoneButton = false
      const stepLabels = ['Event details', 'Time proposals', 'Invitees']
      const wizardPanelId = 'schedule-pane-wizard-panel-' + Date.now()

      const hasFormControls = function (container) {
        return !!container.querySelector('input, select, textarea, button')
      }

      const asBoolean = function (term, fallback) {
        if (!term) return fallback
        const value = (term.value || '').toLowerCase()
        if (value === 'true' || value === '1') return true
        if (value === 'false' || value === '0') return false
        return fallback
      }

      const renderTimeProposalFallback = function (
        slide,
        pendingAllDayValue?: boolean
      ) {
        const allDayValue = pendingAllDayValue ??
          asBoolean(kb.any(subject, ns.sched('allDay')), true)
        const fallbackForm = kb.sym(
          formsURI + (allDayValue ? '#AllDayForm2' : '#NotAllDayForm2')
        )
        widgets.appendForm(
          document,
          slide,
          {},
          subject,
          fallbackForm,
          detailsDoc,
          complainIfBad
        )
      }

      const renderConditionalForm = function (container: HTMLElement, fragment: string) {
        clearElement(container)
        widgets.appendForm(
          document,
          container,
          {},
          subject,
          sym(formsURI + fragment),
          detailsDoc,
          complainIfBad
        )
        annotateRenderedForm(container)
      }

      const annotateRenderedForm = function (
        container: HTMLElement,
        includePrimaryFields: boolean = false
      ) {
        const controls = Array.from(
          container.querySelectorAll('input, select, textarea')
        ) as HTMLElement[]
        controls.forEach(control => {
          control.classList.add('schedule-pane__form-control')
          if (control.tagName.toLowerCase() === 'textarea') {
            control.classList.add('schedule-pane__form-control--textarea')
          }
        })

        const borderedPanels = Array.from(
          container.querySelectorAll('div[style*="border: 0.05em solid"]')
        ) as HTMLElement[]
        borderedPanels.forEach(panel => {
          panel.classList.add('schedule-pane__panel')
        })

        const headings = Array.from(container.querySelectorAll('h3')) as HTMLElement[]
        headings.forEach(heading => {
          heading.classList.add('schedule-pane__form-heading')
          const headingText = (heading.textContent || '').trim().toLowerCase()
          if (headingText === 'time proposals') {
            heading.classList.add('schedule-pane__form-heading--time-proposals')
            heading.closest('.schedule-pane__panel')?.classList.add(
              'schedule-pane__panel--time-proposals'
            )
          }
        })

        if (!includePrimaryFields) {
          return
        }

        const labels = Array.from(container.querySelectorAll('.formFieldName'))
        labels.forEach(labelElement => {
          const row = labelElement.parentElement as HTMLElement | null
          const labelText = (labelElement.textContent || '').trim().toLowerCase()
          if (!row) return
          if (labelText === 'summary' || labelText === 'location') {
            row.classList.add('schedule-pane__field-row--compact')
          }
          if (labelText === 'comment') {
            row.classList.add('schedule-pane__field-row--comment')
          }
        })

        const commentField = container.querySelector('textarea') as HTMLTextAreaElement | null
        const commentFieldWrapper = commentField?.parentElement as HTMLElement | null
        const commentValueCell = commentFieldWrapper?.parentElement as HTMLElement | null
        const commentRow = commentValueCell?.parentElement as HTMLElement | null
        if (commentRow) {
          commentRow.classList.add('schedule-pane__field-row--comment')
        }
        if (commentValueCell) {
          commentValueCell.classList.add('schedule-pane__field-value--comment')
        }
      }

      const unwrapSlide = function (slide: HTMLElement) {
        const firstElement = slide.firstElementChild as HTMLElement | null
        if (!firstElement || slide.childElementCount !== 1) {
          return slide
        }
        return firstElement
      }

      if (wizard) {
        const forms = [form1, form2, form3]
        const slides: HTMLElement[] = []
        const wizardTitle = dom.createElement('h2')
        wizardTitle.textContent = 'Schedule an Event'
        wizardTitle.classList.add('schedule-pane__wizard-title')
        currentSlide = 0
        for (let f = 0; f < forms.length; f++) {
          const slide = dom.createElement('div')
          widgets.appendForm(
            document,
            slide,
            {},
            subject,
            forms[f],
            detailsDoc,
            complainIfBad
          )
          if (f === 0) styleAuthorFields(slide)
          annotateRenderedForm(slide, f === 0)

          // Some stores end up with form2's ui:Options unresolved; force a usable input form.
          if (f === 1 && !hasFormControls(slide)) {
            renderTimeProposalFallback(slide)
            annotateRenderedForm(slide)
          }

          slides.push(unwrapSlide(slide))
        }

        const refreshConditionalForms = function (pendingAllDayValue?: boolean) {
          const allDayValue = pendingAllDayValue ??
            asBoolean(kb.any(subject, ns.sched('allDay')), true)
          const primaryForm = slides[0]
          const eventSwitch = primaryForm.children[3] as HTMLElement | undefined
          if (eventSwitch) {
            renderConditionalForm(eventSwitch, allDayValue ? '#AllDayForm' : '#NotAllDayForm')
          }

          const timeProposalForm = slides[1]
          clearElement(timeProposalForm)
          renderTimeProposalFallback(timeProposalForm, allDayValue)
          annotateRenderedForm(timeProposalForm)
        }

        const hasAvailabilitySelections = function () {
          return kb.statementsMatching(
            undefined,
            ns.sched('availabilty'),
            undefined,
            resultsDoc
          ).length > 0
        }

        const normalizeProposalDates = function (allDayValue: boolean) {
          const deletes: Statement[] = []
          const inserts: Statement[] = []
          const dateDatatype = sym('http://www.w3.org/2001/XMLSchema#date')
          const dateTimeDatatype = sym('http://www.w3.org/2001/XMLSchema#dateTime')

          kb.each(subject, ns.sched('option')).forEach(option => {
            const start = kb.any(option as NamedNode, ns.cal('dtstart'))
            if (!start || start.termType !== 'Literal') return

            const value = start.value
            const normalizedValue = allDayValue
              ? value.split('T')[0]
              : value.includes('T')
                ? value
                : `${value}T00:00:00`
            const targetDatatype = allDayValue ? dateDatatype : dateTimeDatatype
            if (
              normalizedValue === value &&
              start.datatype?.sameTerm(targetDatatype)
            ) {
              return
            }

            deletes.push(st(option, ns.cal('dtstart'), start, detailsDoc))
            inserts.push(
              st(
                option,
                ns.cal('dtstart'),
                literal(normalizedValue, targetDatatype),
                detailsDoc
              )
            )
          })

          if (deletes.length) {
            kb.updater.update(deletes, inserts, function (_uri, success, errorBody) {
              if (!success) {
                complainIfBad(false, errorBody)
              }
            })
          }
        }

        const allDayButton = slides[0].querySelector('button') as
          (HTMLButtonElement & { state?: boolean; newState?: boolean }) | null
        allDayButton?.addEventListener('click', event => {
          const nextAllDayValue = allDayButton.state !== true
          if (hasAvailabilitySelections()) {
            event.preventDefault()
            event.stopImmediatePropagation()
            complainIfBad(
              false,
              'Change the all-day setting only before anyone has selected poll availability.'
            )
            return
          }
          normalizeProposalDates(nextAllDayValue)
          setTimeout(() => {
            refreshConditionalForms(allDayButton.newState ?? nextAllDayValue)
          }, 0)
        }, true)

        const refresh = function () {
          clearElement(panel)
          panel.appendChild(slides[currentSlide])
          panel.setAttribute('aria-labelledby', tabs[currentSlide].id)

          tabs.forEach((tab, index) => {
            const selected = index === currentSlide
            tab.setAttribute('aria-selected', String(selected))
            tab.tabIndex = selected ? 0 : -1
          })

          if (currentSlide === slides.length - 1) {
            if (!gotDoneButton) {
              // Only expose at last slide seen
              naviCenter.appendChild(emailButton) // could also check data shape
              naviCenter.appendChild(doneButton) // could also check data shape
              gotDoneButton = true
            }
          }
        }
        const tabs = stepLabels.map((label, index) => {
          const tab = dom.createElement('button')
          tab.id = wizardPanelId + '-tab-' + index
          tab.setAttribute('type', 'button')
          tab.setAttribute('role', 'tab')
          tab.setAttribute('aria-selected', 'false')
          tab.setAttribute('aria-controls', wizardPanelId)
          tab.textContent = label
          tab.classList.add('schedule-pane__tab')
          tab.addEventListener('click', function () {
            currentSlide = index
            refresh()
          })
          tab.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              currentSlide = index
              refresh()
              tab.focus()
              return
            }
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
              return
            }
            event.preventDefault()
            const direction = event.key === 'ArrowLeft' || event.key === 'Home' ? -1 : 1
            const nextIndex =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? tabs.length - 1
                  : (index + direction + tabs.length) % tabs.length
            tabs[nextIndex].focus()
          })
          return tab
        })
        const tabList = dom.createElement('nav')
        tabList.classList.add('schedule-pane__tabs')
        tabList.setAttribute('role', 'tablist')
        tabList.setAttribute('aria-label', 'Schedule setup')
        tabs.forEach(tab => tabList.appendChild(tab))
        const panel = dom.createElement('div')
        panel.id = wizardPanelId
        panel.setAttribute('role', 'tabpanel')
        panel.setAttribute('tabindex', '0')
        panel.classList.add('schedule-pane__wizard-panel')
        clearElement(naviMain)
        naviMain.appendChild(wizardTitle)
        naviMain.appendChild(tabList)
        naviMain.appendChild(panel)
        clearElement(naviLeft)
        clearElement(naviCenter)
        clearElement(naviRight)

        refresh()
      } else {
        // not wizard one big form
        // @@@ create the initial config doc if not exist
        const table = div.appendChild(dom.createElement('table'))
        widgets.appendForm(
          document,
          table,
          {},
          subject,
          form1,
          detailsDoc,
          complainIfBad
        )
        annotateRenderedForm(table, true)
        widgets.appendForm(
          document,
          table,
          {},
          subject,
          form2,
          detailsDoc,
          complainIfBad
        )
        annotateRenderedForm(table)
        widgets.appendForm(
          document,
          table,
          {},
          subject,
          form3,
          detailsDoc,
          complainIfBad
        )
        annotateRenderedForm(table)
        naviCenter.appendChild(doneButton) // could also check data shape
      }
      // @@@  link config to results

      const insertables: Statement[] = []
      insertables.push(
        st(
          subject,
          ns.sched('availabilityOptions'),
          ns.sched('YesNoMaybe'),
          detailsDoc
        )
      )
      insertables.push(
        st(
          subject,
          ns.sched('ready'),
          literal(
            new Date().toISOString(),
            sym('http://www.w3.org/2001/XMLSchema#dateTime')
          ),
          detailsDoc
        )
      )
      insertables.push(
        st(subject, ns.sched('results'), resultsDoc, detailsDoc)
      ) // @@ also link in results

      const validatePoll = function (): string | null {
        if (!(kb.anyValue(subject, ns.cal('summary')) || '').trim()) {
          return 'Add an event title before opening the poll.'
        }
        const options = kb.each(subject, ns.sched('option'))
        const proposalTimes = options.map(option =>
          kb.any(option as NamedNode, ns.cal('dtstart'))
        )
        if (proposalTimes.some(time => !time || !time.value || Number.isNaN(Date.parse(time.value)))) {
          return 'Add valid dates or times for every proposal before opening the poll.'
        }
        const distinctOptions = new Set(
          proposalTimes.map(time => time?.value)
        )
        if (distinctOptions.size < 2) {
          return 'Add at least two different time proposals before opening the poll.'
        }
        const inviteeEmails = kb.each(subject, ns.sched('invitee')).map(invitee =>
          kb.any(invitee as NamedNode, ns.foaf('mbox'))?.value.trim()
        )
        if (inviteeEmails.length < 1 || inviteeEmails.some(email => !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) {
          return 'Add at least one valid invitee email before opening the poll.'
        }
        if (new Set(inviteeEmails).size !== inviteeEmails.length) {
          return 'Remove duplicate invitee emails before opening the poll.'
        }
        if (Array.from(document.querySelectorAll('input, select, textarea')).some(control =>
          (control as HTMLInputElement).disabled &&
          (control as HTMLElement).closest('.schedule-pane') !== null
        )) {
          return 'Wait for the current form changes to finish saving before opening the poll.'
        }
        return null
      }

      doneButton.textContent = 'Go to poll'
      doneButton.addEventListener(
        'click',
        function (_e) {
          const validationError = validatePoll()
          if (validationError) {
            complainIfBad(false, validationError)
            return
          }
          if (kb.any(subject, ns.sched('ready'))) {
            // already done
            getResults()
            naviRight.appendChild(emailButton)
          } else {
            naviRight.appendChild(emailButton)
            kb.updater.update([], insertables, function (
              uri,
              success,
              errorBody
            ) {
              if (!success) {
                complainIfBad(success, errorBody)
              } else {
                getResults()
              }
            })
          }
        },
        false
      )

      const emailButton = dom.createElement('solid-ui-button')
      emailButton.setAttribute('variant', 'secondary')
      emailButton.setAttribute('type', 'button')
      emailButton.setAttribute('aria-label', 'Email invitations')
      emailButton.setAttribute('title', 'Email invitations')
      const emailIcon = emailButton.appendChild(
        dom.createElement('icon-lucide-mail')
      )
      emailIcon.setAttribute('slot', 'icon')
      emailIcon.setAttribute('aria-hidden', 'true')
      emailButton.addEventListener(
        'click',
        function (_e) {
          const title =
            kb.anyValue(subject, ns.cal('summary')) ||
            kb.anyValue(subject, ns.dc('title')) ||
            ''
          const mailto =
            'mailto:' +
            kb
              .each(subject, ns.sched('invitee'))
              .map(function (who) {
                const mbox = kb.any(who as NamedNode, ns.foaf('mbox')) as NamedNode | null
                return mbox ? mbox.uri.replace('mailto:', '') : ''
              })
              .join(',') +
            '?subject=' +
            encodeURIComponent(title + '-- When can we meet?') +
            '&body=' +
            encodeURIComponent(
              title + '\n\nWhen can you?\n\nSee ' + subject + '\n'
            )
          // @@ assumed there is a data browser

          console.log('Mail: ' + mailto)
          window.location.href = mailto
        },
        false
      )
    } // showForms

    // Read or create empty results file
    function getResults () {
      fetcher.nowOrWhenFetched(resultsDoc.uri, undefined, (ok, body, response) => {
        if (!ok) {
          if (response.status === 404) {
            // /  Check explicitly for 404 error
            console.log('Initializing details file ' + resultsDoc)
            updater.put(resultsDoc, [], 'text/turtle', function (
              uri2,
              ok,
              message
            ) {
              if (ok) {
                clearElement(naviMain)
                showResults()
              } else {
                complainIfBad(
                  ok,
                  'FAILED to create results file at: ' +
                    resultsDoc.uri +
                    ' : ' +
                    message
                )
                console.log(
                  'FAILED to craete results file at: ' +
                    resultsDoc.uri +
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
          showResults()
        }
      })
    }

    function showResults () {
      //       Now the form for responsing to the poll
      //

      const title = kb.any(invitation, ns.cal('summary'))
      const comment = kb.any(invitation, ns.cal('comment'))
      const location = kb.any(invitation, ns.cal('location'))
      const div = naviMain
      if (title) div.appendChild(dom.createElement('h3')).textContent = title.value
      if (location) {
        div.appendChild(dom.createElement('address')).textContent =
          location.value
      }
      if (comment) {
        div.appendChild(dom.createElement('p')).textContent = comment.value
      }
      const author = kb.any(invitation, ns.dc('author')) as NamedNode | null
      if (author) {
        const authorName = kb.any(author, ns.foaf('name'))
        if (authorName) {
          div.appendChild(dom.createElement('p')).textContent = authorName.value
        }
      }

      const query = new Query('Responses', 0)
      const v = {} as ResponseQueryVars
      v.time = variable('time')
      v.author = variable('author')
      v.value = variable('value')
      v.resp = variable('resp')
      v.cell = variable('cell')
      query.vars.push(v.time, v.author, v.value, v.resp, v.cell)
      query.pat.add(invitation, ns.sched('response'), v.resp)
      query.pat.add(v.resp, ns.dc('author'), v.author)
      query.pat.add(v.resp, ns.sched('cell'), v.cell)
      query.pat.add(v.cell, ns.sched('availabilty'), v.value)
      query.pat.add(v.cell, ns.cal('dtstart'), v.time)

      // Sort by by person @@@

      const options: MatrixOptionsLike = { set_x: [], set_y: [] }
      options.set_x = kb.each(subject, ns.sched('option')) as RdfNode[] // @@@@@ option -> dtstart in future
      options.set_x = options.set_x.map(function (opt) {
        return kb.any(opt as NamedNode, ns.cal('dtstart'))
      }).filter(function (time) {
        return !!time
      })

      options.set_y = kb.each(subject, ns.sched('response')) as RdfNode[]
      options.set_y = options.set_y.map(function (resp) {
        return kb.any(resp as NamedNode, ns.dc('author'))
      }).filter(function (author) {
        return !!author
      })

      const possibleTimes = kb
        .each(invitation, ns.sched('option'))
        .map(function (opt) {
          return kb.any(opt as NamedNode, ns.cal('dtstart'))
        })
        .filter(function (time) {
          return !!time
        })

      const displayTheMatrix = function () {
        const matrixElement = div.appendChild(
          matrix.matrixForQuery(
            dom,
            query,
            v.time,
            v.author,
            v.value,
            options,
            function () {}
          )
        )

        matrixElement.setAttribute('class', 'matrix')

        const refreshButton = dom.createElement('solid-ui-button')
        refreshButton.setAttribute('variant', 'ghost')
        refreshButton.setAttribute('type', 'button')
        refreshButton.setAttribute('aria-label', 'Refresh responses')
        refreshButton.setAttribute('title', 'Refresh responses')
        const refreshIcon = dom.createElement('icon-lucide-refresh-cw')
        refreshIcon.setAttribute('slot', 'icon')
        refreshIcon.setAttribute('aria-hidden', 'true')
        refreshButton.appendChild(refreshIcon)
        refreshButton.addEventListener(
          'click',
          function (_e) {
            refreshButton.setAttribute('disabled', '')
            kb.fetcher.refresh(resultsDoc, function (ok, body) {
              if (!ok) {
                console.log('Cant refresh matrix' + body)
                refreshButton.removeAttribute('disabled')
              } else {
                matrixElement.refresh()
                refreshButton.removeAttribute('disabled')
              }
            })
          },
          false
        )

        clearElement(naviCenter)
        naviCenter.appendChild(refreshButton)
      }

      const dataPointForNT: Record<string, NamedNode> = {}

      const loginContext = { div: naviCenter, dom }
      login.ensureLoggedIn(loginContext).then(context => {
        const me = context.me
        if (!me) {
          return
        }
        const doc = resultsDoc
        options.set_y = options.set_y.filter(function (z) {
          return !z.sameTerm(me)
        })
        options.set_y.push(me) // Put me on the end

        options.cellFunction = function (cell, x, y, value) {
          if (value !== null) {
            kb.fetcher.nowOrWhenFetched(
              value.uri.split('#')[0],
              undefined,
              function (ok, _error) {
                if (ok) refreshCellColor(cell, value)
              }
            )
          }
          if (y.sameTerm(me)) {
            const callbackFunction = function () {
              refreshCellColor(cell, value)
              return ''
            } //  @@ may need that
            const selectOptions = {}
            const predicate = ns.sched('availabilty')
            if (!x) return ''
            const cellSubject = dataPointForNT[x.toNT()]
            const selector = widgets.makeSelectForOptions(
              dom,
              kb,
              cellSubject,
              predicate,
              possibleAvailabilities,
              selectOptions,
              resultsDoc,
              callbackFunction
            )
            cell.appendChild(selector)
          } else if (value !== null) {
            cell.textContent = utils.label(value)
          }
          return ''
        }

        const responses = kb.each(invitation, ns.sched('response'))
        let myResponse: NamedNode | null = null
        responses.forEach(function (r) {
          if (kb.holds(r, ns.dc('author'), me)) {
            myResponse = r as NamedNode
          }
        })

        const insertables: Statement[] = [] // list of statements to be stored

        const id = widgets.newThing(doc).uri
        if (myResponse === null) {
          myResponse = sym(id + '_response')
          insertables.push(
            st(invitation, ns.sched('response'), myResponse, doc)
          )
          insertables.push(st(myResponse, ns.dc('author'), me, doc))
        } else {
          const dps = kb.each(myResponse, ns.sched('cell'))
          dps.forEach(function (dataPoint) {
            const time = kb.any(dataPoint as NamedNode, ns.cal('dtstart'))
            if (!time) return
            dataPointForNT[time.toNT()] = dataPoint as NamedNode
          })
        }
        for (let j = 0; j < possibleTimes.length; j++) {
          const possibleTime = possibleTimes[j]
          if (!possibleTime) continue
          if (dataPointForNT[possibleTime.toNT()]) continue
          const dataPoint = sym(id + '_' + j)
          insertables.push(
            st(myResponse, ns.sched('cell'), dataPoint, doc)
          )
          insertables.push(
            st(dataPoint, ns.cal('dtstart'), possibleTime, doc)
          ) // @@
          dataPointForNT[possibleTime.toNT()] = dataPoint
        }
        if (insertables.length) {
          kb.updater.update([], insertables, function (
            uri,
            success,
            errorBody
          ) {
            if (!success) {
              complainIfBad(success, errorBody)
            } else {
              displayTheMatrix()
            }
          })
        } else {
          // no insertables
          displayTheMatrix()
        }
      }) // @@@@ end of .then

      // If I made this in the first place, allow me to edit it.
      // @@ optionally -- allows others to if according to original
      const instanceCreator = kb.any(subject, ns.foaf('maker')) // owner?
      if (!instanceCreator || !me || instanceCreator.sameTerm(me)) {
        const editButton = dom.createElement('solid-ui-button')
        editButton.setAttribute('variant', 'ghost')
        editButton.setAttribute('type', 'button')
        editButton.setAttribute('aria-label', 'Edit poll')
        editButton.setAttribute('title', 'Edit poll')
        const editIcon = dom.createElement('icon-lucide-pencil')
        editIcon.setAttribute('slot', 'icon')
        editIcon.setAttribute('aria-hidden', 'true')
        editButton.appendChild(editIcon)
        editButton.addEventListener(
          'click',
          function (_e) {
            clearElement(div)
            showForms()
          },
          false
        )
        clearElement(naviLeft)
        naviLeft.appendChild(editButton)
      }

      clearElement(naviRight)
      naviRight.appendChild(newInstanceButton())
    } // showResults

    const div = dom.createElement('div')
    div.classList.add('schedule-pane')
    applyEnvironmentAttributes(div)
    const structure = div.appendChild(dom.createElement('table')) // @@ make responsive style
    structure.classList.add('schedule-pane__table')

    const logInOutButton: LoginStatusBoxLike | null = null
    const naviTop = structure.appendChild(dom.createElement('tr'))
    const naviMain = naviTop.appendChild(dom.createElement('td'))
    naviMain.classList.add('schedule-pane__main-cell')
    naviMain.setAttribute('colspan', '3')

    const naviMenu = structure.appendChild(dom.createElement('tr'))
    naviMenu.classList.add('naviMenu', 'schedule-pane__nav')
    const naviLeft = naviMenu.appendChild(dom.createElement('td'))
    const naviCenter = naviMenu.appendChild(dom.createElement('td'))
    const naviRight = naviMenu.appendChild(dom.createElement('td'))

    getForms()

    return div
  } // render
} // property list
// ends
