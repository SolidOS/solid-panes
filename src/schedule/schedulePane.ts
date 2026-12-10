/*   Scheduler Pane
 **
 **
 */
/* global alert */

import 'solid-ui/components/button'
import 'solid-ui/components/error-state'
import '~icons/lucide/mail'
import { authn } from 'solid-logic'
import { icons, ns, login, log } from 'solid-ui'
import type { DataBrowserContext, RenderEnvironment } from 'pane-registry'
import { graph, literal, parse, serialize, st, sym, type Literal, type NamedNode, type Statement } from 'rdflib'
import './components/schedule-section'
import './components/schedule-navbar'
import './components/schedule-header'
import ScheduleInvitees, { type ScheduleInviteesForm } from './components/schedule-invitees'
import SchedulePollResults, { type SchedulePollResultsContext } from './components/schedule-poll-results'
import ScheduleTimeProposals, { type ScheduleTimeProposalsForm } from './components/schedule-time-proposals'
import ScheduleDetails from './components/schedule-details'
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

function runNextAgendaItem (agenda: AgendaTask[]): void {
  const nextTask = agenda.shift()
  if (nextTask) {
    nextTask()
  }
}

type SectionOptions = {
  title: string
  description: string
  icon: string
  addLabel: string
  addAriaLabel: string
}

function styleMultipleSection (
  slide: HTMLElement,
  options: SectionOptions,
  add: () => void
): HTMLElement {
  const existingSection = slide.parentElement?.matches('solid-panes-schedule-section')
    ? slide.parentElement
    : null
  if (existingSection) {
    existingSection.setAttribute('description', options.description)
    return existingSection
  }

  const section = slide.ownerDocument.createElement('solid-panes-schedule-section')
  section.setAttribute('title', options.title)
  section.setAttribute('description', options.description)
  section.setAttribute('icon', options.icon)
  section.setAttribute('add-label', options.addLabel)
  section.setAttribute('add-aria-label', options.addAriaLabel)
  section.addEventListener('solid-panes-schedule-add', add)
  section.appendChild(slide)
  return section
}

function styleTimeProposalFields (slide: ScheduleTimeProposals, allDay: boolean): HTMLElement {
  return styleMultipleSection(slide, {
    title: 'Time proposals',
    description: allDay
      ? 'Suggest dates for this all-day event.'
      : 'Suggest possible times.',
    icon: 'calendar-days',
    addLabel: 'Add more',
    addAriaLabel: 'Add more time proposals'
  }, () => slide.activateAddControl())
}

function styleInviteeFields (slide: ScheduleInvitees): HTMLElement {
  return styleMultipleSection(slide, {
    title: 'Invitees',
    description: 'Invite people to respond to the availability poll.',
    icon: 'user-round-plus',
    addLabel: 'Add more',
    addAriaLabel: 'Add more invitees'
  }, () => slide.activateAddControl())
}

function styleEventDetailsSection (details: ScheduleDetails): HTMLElement {
  const section = details.ownerDocument.createElement('solid-panes-schedule-section')
  section.setAttribute('title', 'Event details')
  section.setAttribute('description', 'Give participants the basic information about this event.')
  section.setAttribute('icon', 'calendar-days')
  section.appendChild(details)
  return section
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
        log.debug(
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
        log.debug('Schedule pane mint requested without a logged-in user')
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

            const setThatACL = function () {
              setACL2(newURI, false, function (ok, message) {
                if (!ok) {
                  complainIfBad(
                    ok,
                    'FAILED to set ACL ' + newURI + ' : ' + message
                  )
                  log.debug('FAILED to set ACL ' + newURI + ' : ' + message)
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
                log.debug(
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
              log.debug(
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

    let me: NamedNode | null = null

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

    const getDetails = function () {
      fetcher.nowOrWhenFetched(detailsDoc.uri, undefined, function (ok, body) {
        if (!ok) return complainIfBad(ok, body)
        showAppropriateDisplay()
      })
    }

    const showAppropriateDisplay = function showAppropriateDisplay () {
      authn.checkUser().then(webId => {
        me = (webId as NamedNode | null) ?? null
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

    let removePreviewStateListeners = () => {}

    const showForms = function () {
      removePreviewStateListeners()
      clearElement(naviCenter) // Remove refresh button if nec
      const div = naviMain

      // form2 depends on sched:allDay; seed a local default for new polls
      if (!kb.any(subject, ns.sched('allDay'))) {
        kb.add(
          subject,
          ns.sched('allDay'),
          literal('1', sym('http://www.w3.org/2001/XMLSchema#boolean')),
          detailsDoc
        )
      }

      let gotEmailButton = false
      const stepLabels = ['Event details', 'Time proposals', 'Invitees']

      const asBoolean = function (term, fallback) {
        if (!term) return fallback
        const value = (term.value || '').toLowerCase()
        if (value === 'true' || value === '1') return true
        if (value === 'false' || value === '0') return false
        return fallback
      }

      const scheduleHeader = dom.createElement('solid-panes-schedule-header') as
        HTMLElement & { previewDisabled: boolean }
      const sections: HTMLElement[] = []
      const detailsSection = new ScheduleDetails()
      detailsSection.form = {
        subject,
        definition: form1,
        document: detailsDoc,
        onError: complainIfBad,
        onAllDayChange: saveAllDay
      }
      detailsSection.layout = div.closest<HTMLElement>('[data-layout]')?.dataset.layout ?? 'desktop'
      detailsSection.allDay = asBoolean(kb.any(subject, ns.sched('allDay')), true)
      const timeProposals = new ScheduleTimeProposals()
      const timeProposalForm: ScheduleTimeProposalsForm = {
        subject,
        allDayDefinition: sym(formsURI + '#AllDayForm2'),
        notAllDayDefinition: sym(formsURI + '#NotAllDayForm2'),
        document: detailsDoc,
        onError: complainIfBad
      }
      timeProposals.form = timeProposalForm
      timeProposals.allDay = detailsSection.allDay
      const invitees = new ScheduleInvitees()
      invitees.form = {
        subject,
        definition: form3,
        document: detailsDoc,
        onError: complainIfBad
      } satisfies ScheduleInviteesForm
      sections.push(
        styleEventDetailsSection(detailsSection),
        styleTimeProposalFields(timeProposals, detailsSection.allDay),
        styleInviteeFields(invitees)
      )

      const refreshConditionalForms = function (pendingAllDayValue?: boolean) {
        const allDayValue = pendingAllDayValue ??
            asBoolean(kb.any(subject, ns.sched('allDay')), true)
        timeProposals.allDay = allDayValue
        styleTimeProposalFields(timeProposals, allDayValue)
      }

      const hasAvailabilitySelections = function () {
        return kb.statementsMatching(
          undefined,
          ns.sched('availabilty'),
          undefined,
          resultsDoc
        ).length > 0
      }

      function saveAllDay (allDayValue: boolean): Promise<void> {
        const deletes = kb.statementsMatching(subject, ns.sched('allDay'), undefined, detailsDoc)
        const inserts: Statement[] = [
          st(subject, ns.sched('allDay'), literal(String(allDayValue), ns.xsd('boolean')), detailsDoc)
        ]
        const dateDatatype = sym('http://www.w3.org/2001/XMLSchema#date')
        const dateTimeDatatype = sym('http://www.w3.org/2001/XMLSchema#dateTime')

        kb.each(subject, ns.sched('option')).forEach(option => {
          if (option.termType !== 'NamedNode') return
          const optionNode = option as NamedNode
          const start = kb.any(optionNode, ns.cal('dtstart'))
          if (!start || start.termType !== 'Literal') return
          const startLiteral = start as Literal

          const value = startLiteral.value
          const normalizedValue = allDayValue
            ? value.split('T')[0]
            : value.includes('T')
              ? value
              : `${value}T00:00:00`
          const targetDatatype = allDayValue ? dateDatatype : dateTimeDatatype
          if (
            normalizedValue === value &&
              startLiteral.datatype.sameTerm(targetDatatype)
          ) {
            return
          }

          deletes.push(st(optionNode, ns.cal('dtstart'), startLiteral, detailsDoc))
          inserts.push(
            st(
              optionNode,
              ns.cal('dtstart'),
              literal(normalizedValue, targetDatatype),
              detailsDoc
            )
          )
        })

        return new Promise((resolve, reject) => {
          kb.updater.update(deletes, inserts, function (_uri, success, errorBody) {
            if (success) resolve()
            else reject(new Error(errorBody || 'Could not save the all-day setting and proposal dates.'))
          })
        })
      }

      detailsSection.addEventListener('solid-panes-schedule-before-all-day-change', event => {
        if (hasAvailabilitySelections()) {
          event.preventDefault()
          complainIfBad(
            false,
            'Change the all-day setting only before anyone has selected poll availability.'
          )
        }
      })
      detailsSection.addEventListener(
        'solid-panes-schedule-all-day-change',
        (event: Event) => {
          const value = (event as CustomEvent<{ value: boolean }>).detail.value
          refreshConditionalForms(value)
          updatePreviewButtonState()
        }
      )

      const navbarElement = dom.createElement('solid-panes-schedule-navbar') as
          HTMLElement & { labels: string[] }
      navbarElement.labels = stepLabels
      const setActiveSection = (index: number) => {
        sections.forEach((section, sectionIndex) => {
          const scheduleSection = section as HTMLElement & {
            active: boolean
            tabId: string
          }
          scheduleSection.active = sectionIndex === index
          scheduleSection.tabId = `schedule-navbar-tab-${sectionIndex}`
        })
      }
      setActiveSection(0)
      navbarElement.addEventListener(
        'solid-panes-schedule-slide-change',
        (event: Event) => {
          const index = (event as CustomEvent<{ index: number }>).detail.index
          setActiveSection(index)
          if (index === sections.length - 1 && !gotEmailButton) {
            naviCenter.appendChild(emailButton)
            gotEmailButton = true
          }
        }
      )
      clearElement(naviMain)
      naviMain.appendChild(scheduleHeader)
      naviMain.appendChild(navbarElement)
      sections.forEach(section => naviMain.appendChild(section))
      clearElement(naviLeft)
      clearElement(naviCenter)
      clearElement(naviRight)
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
        const detailsControls = naviMain.querySelector('solid-panes-schedule-details')
          ?.shadowRoot?.querySelectorAll('input, select, textarea, .schedule-pane__all-day-toggle') ?? []
        if (Array.from([
          ...div.querySelectorAll('input, select, textarea'),
          ...detailsControls
        ]).some(control => (control as HTMLInputElement).disabled)) {
          return 'Wait for the current form changes to finish saving before opening the poll.'
        }
        return null
      }

      const updatePreviewButtonState = () => {
        scheduleHeader.previewDisabled = validatePoll() !== null
      }

      const queuePreviewStateUpdate = () => queueMicrotask(updatePreviewButtonState)
      const previewStateEvents = ['input', 'change', 'click']
      previewStateEvents.forEach(type => naviMain.addEventListener(type, queuePreviewStateUpdate))
      removePreviewStateListeners = () => {
        previewStateEvents.forEach(type => naviMain.removeEventListener(type, queuePreviewStateUpdate))
      }
      updatePreviewButtonState()
      scheduleHeader.addEventListener(
        'solid-panes-schedule-preview',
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

          window.location.href = mailto
        },
        false
      )
    } // showForms

    // Read or create empty results file
    function getResults () {
      fetcher.nowOrWhenFetched(resultsDoc.uri, undefined, (ok, body, response) => {
        if (!ok) {
          if (response?.status === 404) {
            // /  Check explicitly for 404 error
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
                log.debug(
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
      removePreviewStateListeners()
      const instanceCreator = kb.any(subject, ns.foaf('maker'))
      const pollResults = new SchedulePollResults()
      pollResults.context = {
        dom,
        kb,
        invitation,
        subject,
        resultsDoc,
        possibleAvailabilities,
        canEdit: !instanceCreator || !me || instanceCreator.sameTerm(me),
        newInstanceButton,
        onEdit: () => {
          clearElement(naviMain)
          showForms()
        },
        onError: complainIfBad
      } satisfies SchedulePollResultsContext
      clearElement(naviMain)
      naviMain.appendChild(pollResults)
    }

    const div = dom.createElement('div')
    div.classList.add('schedule-pane')
    applyEnvironmentAttributes(div)
    const structure = div.appendChild(dom.createElement('table')) // @@ make responsive style
    structure.classList.add('schedule-pane__table')

    const naviTop = structure.appendChild(dom.createElement('tr'))
    const naviMain = naviTop.appendChild(dom.createElement('td'))
    naviMain.classList.add('schedule-pane__main-cell')
    naviMain.setAttribute('colspan', '3')

    const naviMenu = structure.appendChild(dom.createElement('tr'))
    naviMenu.classList.add('naviMenu', 'schedule-pane__nav')
    const naviLeft = naviMenu.appendChild(dom.createElement('td'))
    const naviCenter = naviMenu.appendChild(dom.createElement('td'))
    const naviRight = naviMenu.appendChild(dom.createElement('td'))

    getDetails()

    return div
  }
}
