/*   Scheduler Pane    */
import 'solid-ui/components/button'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-header'
import 'solid-ui/components/error-state'
import '~icons/lucide/x'
import '~icons/lucide/plus'
import { authn, solidLogicSingleton } from 'solid-logic'
import { icons, ns, login, log } from 'solid-ui'
import type { DataBrowserContext, RenderEnvironment } from 'pane-registry'
import { literal, parse, st, sym, type Literal, type NamedNode, type Statement } from 'rdflib'
import './components/schedule-section'
import './components/schedule-navbar'
import './components/schedule-header'
import './components/schedule-invitees'
import './components/schedule-poll-results'
import './components/schedule-time-proposals'
import './components/schedule-details'
import './components/schedule-share'
import type ScheduleNavbar from './components/schedule-navbar'
import type ScheduleHeader from './components/schedule-header'
import type ScheduleInvitees from './components/schedule-invitees'
import type { ScheduleInviteesForm } from './components/schedule-invitees'
import type SchedulePollResults from './components/schedule-poll-results'
import type { SchedulePollResultsContext } from './components/schedule-poll-results'
import type ScheduleTimeProposals from './components/schedule-time-proposals'
import type { ScheduleTimeProposalsForm } from './components/schedule-time-proposals'
import type ScheduleDetails from './components/schedule-details'
import type ScheduleShare from './components/schedule-share'
import formText from './formsForSchedule.ttl'
import { getScheduleResults, showBootstrap as renderBootstrap } from './helpers'
import './schedulePane.css'
import '../styles/utilities.css'

declare global {
  interface HTMLElementTagNameMap {
    'solid-panes-schedule-header': ScheduleHeader
    'solid-panes-schedule-navbar': ScheduleNavbar
    'solid-panes-schedule-details': ScheduleDetails
    'solid-panes-schedule-share': ScheduleShare
    'solid-panes-schedule-time-proposals': ScheduleTimeProposals
    'solid-panes-schedule-invitees': ScheduleInvitees
    'solid-panes-schedule-poll-results': SchedulePollResults
  }
}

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
  section.setAttribute('description', 'Add the details about your event.')
  section.setAttribute('icon', 'square-dashed-text')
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

      const fail = function (body: string | Error) {
        if (settled) return
        settled = true
        agenda.length = 0
        const message = body instanceof Error ? body.message : String(body)
        log.debug('Schedule creation failed: ' + message)
        log.debug(
          'Schedule creation stopped; resources created before the failure were not removed'
        )
        reject(body instanceof Error ? body : new Error(message))
      }

      const complainIfBad = function (ok: boolean, body: string | Error) {
        if (ok) return
        fail(body)
      }

      // Body of mintNew
      const updater = kb.updater
      const acl = solidLogicSingleton.acl

      let me: NamedNode | null = options.me || authn.currentUser()
      if (!me) {
        log.debug('Schedule pane mint requested without a logged-in user')
        reject(new Error('Schedule pane requires a logged-in user'))
        return
      }
      options.me = me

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
              if (!me) {
                complainIfBad(false, 'FAILED to set ACL ' + newURI + ': no logged-in user')
                return
              }
              acl.setACLUserPublic(newURI, me, { public: ['Read'] })
                .then(() => {
                  runNextAgendaItem(agenda) // beware too much nesting
                })
                .catch(error => {
                  const message = error instanceof Error ? error.message : String(error)
                  complainIfBad(false, 'FAILED to set ACL ' + newURI + ' : ' + message)
                  log.debug('FAILED to set ACL ' + newURI + ' : ' + message)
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
                'Failed to save Scheduler details at ' +
                  newDetailsDoc.uri +
                  ' : ' +
                  message
              )
              log.debug(
                'Failed to save Scheduler details at ' +
                  newDetailsDoc.uri +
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
              'Failed to initialize empty results file at ' +
                newResultsDoc.uri +
                ': ' +
                err.message
            )
          })
      })

      agenda.push(function () {
        if (!me) {
          complainIfBad(false, 'Failed to set Read-Write ACL on results file ' + newResultsDoc.uri + ': no logged-in user')
          return
        }
        acl.setACLUserPublic(newResultsDoc.uri, me, { public: ['Read', 'Write'] })
          .then(() => runNextAgendaItem(agenda))
          .catch(error => {
            const message = error instanceof Error ? error.message : String(error)
            complainIfBad(
              false,
              'Failed to set Read-Write ACL on results file ' +
                newResultsDoc.uri +
                ': ' +
                message
            )
          })
      })

      agenda.push(function () {
        if (!me) {
          complainIfBad(false, 'Failed to set read ACL on Scheduler details ' + newDetailsDoc.uri + ': no logged-in user')
          return
        }
        const owner = me
        kb.fetcher.load(newDetailsDoc)
          .then(result => {
            if (!result.ok) {
              throw new Error(
                'Failed to load Scheduler details before setting ACL ' +
                  newDetailsDoc.uri
              )
            }
            return acl.setACLUserPublic(newDetailsDoc.uri, owner, { public: ['Read'] })
          })
          .then(() => runNextAgendaItem(agenda))
          .catch(error => {
            const aclMessage = error instanceof Error ? error.message : String(error)
            complainIfBad(
              false,
              'Failed to set read ACL on Scheduler details ' +
                  newDetailsDoc.uri +
                  ': ' +
                  aclMessage
            )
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
    // Keep the form document URI stable while parsing the bundled Turtle text.
    const formsURI =
      'https://solidos.github.io/solid-panes/schedule/formsForSchedule.ttl'

    const eventDetailsFormDefinition = sym(formsURI + '#form1')
    const inviteesFormDefinition = sym(formsURI + '#form3')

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

    const newInstanceButton = function (layout: 'desktop' | 'mobile' = 'desktop') {
      const wrapper = dom.createElement('div')
      const trigger = dom.createElement('solid-ui-button')
      trigger.setAttribute('variant', layout === 'mobile' ? 'ghost' : 'primary')
      trigger.setAttribute('type', 'button')
      trigger.setAttribute('aria-label', 'Make new Scheduler')
      trigger.setAttribute('title', 'Make new Scheduler')
      trigger.classList.add('schedule-action-button')
      const plusIcon = dom.createElement('icon-lucide-plus')
      plusIcon.setAttribute('slot', 'left-icon')
      plusIcon.setAttribute('aria-hidden', 'true')
      trigger.appendChild(plusIcon)
      if (layout === 'desktop') trigger.append('Make new Scheduler')
      trigger.addEventListener('click', () => {
        const dialog = dom.createElement('solid-ui-dialog')
        dialog.setAttribute('title', 'Make new Scheduler')

        const closeDialog = () => {
          const nativeDialog = dialog.shadowRoot?.querySelector('dialog')
          if (nativeDialog?.open) nativeDialog.close()
          dialog.remove()
        }

        const header = dom.createElement('solid-ui-dialog-header')
        header.setAttribute('slot', 'header')
        const heading = dom.createElement('h2')
        heading.textContent = 'Make new Scheduler'
        const close = dom.createElement('solid-ui-button')
        close.setAttribute('variant', 'ghost')
        close.setAttribute('type', 'button')
        close.setAttribute('aria-label', 'Close Make new Scheduler dialog')
        const closeIcon = dom.createElement('icon-lucide-x')
        closeIcon.setAttribute('slot', 'icon')
        close.appendChild(closeIcon)
        close.addEventListener('click', closeDialog)
        header.append(heading, close)

        const content = dom.createElement('solid-ui-dialog-content')
        const workspacePicker = login.selectWorkspace(
          dom,
          { noun: 'scheduler', appPathSegment },
          (workspace: string | null, newBase: string) => {
            closeDialog()
            return initializeNewInstanceAtDestination(
              sym(workspace || newBase),
              true
            )
          }
        )
        content.appendChild(workspacePicker)

        dialog.append(header, content)
        dom.body.appendChild(dialog)
      })
      wrapper.appendChild(trigger)
      return wrapper
    } // newInstanceButton

    // ///////////////////////  Create new document files for new instance of app

    const initializeNewInstanceAtDestination = function (destination: NamedNode, noIndexHTML = false) {
      const uriPrefix = kb.any(destination, ns.space('uriPrefix'))
      let newBase = ''
      if (!uriPrefix) {
        newBase = destination.uri.split('#')[0]
      } else {
        newBase = uriPrefix.value
      }
      if (newBase.slice(-1) !== '/') {
        log.error(appPathSegment + ': No / at end of uriPrefix ' + newBase) // @@ paramater?
        newBase = newBase + '/'
      }
      const now = new Date()
      newBase += appPathSegment + '/id' + now.getTime() + '/' // unique id

      initializeNewInstanceAtBase(thisInstance, newBase, noIndexHTML)
    }

    const initializeNewInstanceAtBase = function (
      thisInstance: NamedNode,
      newBase: string,
      noIndexHTML = false
    ) {
      const options: MintOptions = { thisInstance, newBase, noIndexHTML }
      schedulePane.mintNew(context, options)
        .then(function (options) {
          if (!options.newInstance) {
            throw new Error('New scheduler instance was not returned')
          }
          const success = div.appendChild(dom.createElement('div'))
          success.className = 'schedule-pane__creation-success'
          success.setAttribute('role', 'status')
          success.setAttribute('aria-live', 'polite')

          const readyMessage = success.appendChild(dom.createElement('p'))
          readyMessage.append('Your ')
          const schedulerLink = readyMessage.appendChild(dom.createElement('a'))
          schedulerLink.href = options.newInstance.uri
          schedulerLink.textContent = 'new scheduler'
          schedulerLink.className = 'schedule-pane__creation-success-link'
          readyMessage.append(' is ready to be set up.')

          const setupMessage = success.appendChild(dom.createElement('p'))
          const setupLink = setupMessage.appendChild(dom.createElement('a'))
          setupLink.href = options.newInstance.uri
          setupLink.textContent = 'Choose the days that work for you.'
        })
        .catch(function (error) {
          complainIfBad(
            false,
            'Error creating new Scheduler at ' +
              newBase +
              ': ' +
              (error instanceof Error ? error.message : String(error))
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

        const ready = kb.any(subject, ns.sched('ready'))
        if (
          (!ready && !kb.updater.editable(detailsDoc.uri, kb)) ||
          kb.holds(subject, ns.rdf('type'), ns.wf('TemplateInstance'))
        ) {
          // This is read-only example e.g. on github pages, etc
          renderBootstrap({
            dom,
            container: naviMain,
            appPathSegment,
            initializeNewInstanceAtDestination,
            initializeNewInstanceAtBase,
            thisInstance
          })
          return
        }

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

      const stepLabels = ['Event details', 'Time proposals', 'Invitees']
      const onFormSaved = (ok: boolean, message: string) => {
        complainIfBad(ok, message)
        queueMicrotask(updatePreviewButtonState)
      }

      const readRdfBoolean = function (term, fallback) {
        if (!term) return fallback
        const value = (term.value || '').toLowerCase()
        if (value === 'true' || value === '1') return true
        if (value === 'false' || value === '0') return false
        return fallback
      }

      const scheduleHeader = dom.createElement('solid-panes-schedule-header')
      const share = dom.createElement('solid-panes-schedule-share')
      const layout = div.closest<HTMLElement>('[data-layout]')?.dataset.layout === 'mobile'
        ? 'mobile'
        : 'desktop'
      scheduleHeader.layout = layout
      share.layout = layout
      share.pollUrl = subject.uri
      const sections: HTMLElement[] = []
      const detailsSection = dom.createElement(
        'solid-panes-schedule-details'
      )
      detailsSection.form = {
        subject,
        definition: eventDetailsFormDefinition,
        document: detailsDoc,
        onError: onFormSaved,
        onAllDayChange: saveAllDay
      }
      detailsSection.layout = layout
      detailsSection.allDay = readRdfBoolean(kb.any(subject, ns.sched('allDay')), true)
      const timeProposals = dom.createElement(
        'solid-panes-schedule-time-proposals'
      )
      const timeProposalForm: ScheduleTimeProposalsForm = {
        subject,
        allDayDefinition: sym(formsURI + '#AllDayForm2'),
        notAllDayDefinition: sym(formsURI + '#NotAllDayForm2'),
        document: detailsDoc,
        onError: onFormSaved
      }
      timeProposals.form = timeProposalForm
      timeProposals.allDay = detailsSection.allDay
      timeProposals.layout = layout
      const invitees = dom.createElement(
        'solid-panes-schedule-invitees'
      )
      invitees.form = {
        subject,
        definition: inviteesFormDefinition,
        document: detailsDoc,
        onError: onFormSaved
      } satisfies ScheduleInviteesForm
      invitees.layout = layout
      sections.push(
        styleEventDetailsSection(detailsSection),
        styleTimeProposalFields(timeProposals, detailsSection.allDay),
        styleInviteeFields(invitees)
      )

      const refreshConditionalForms = function (pendingAllDayValue?: boolean) {
        const allDayValue = pendingAllDayValue ??
            readRdfBoolean(kb.any(subject, ns.sched('allDay')), true)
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

      async function saveAllDay (allDayValue: boolean): Promise<void> {
        const hasResponses = await new Promise<boolean>((resolve, reject) => {
          fetcher.refresh(resultsDoc, (ok, message, response) => {
            if (ok) resolve(hasAvailabilitySelections())
            else if (response?.status === 404) resolve(false)
            else reject(new Error(message || 'Could not check poll responses.'))
          })
        })
        if (hasResponses) {
          throw new Error('Change the all-day setting only before anyone has selected poll availability.')
        }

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

      detailsSection.addEventListener(
        'solid-panes-schedule-all-day-change',
        (event: Event) => {
          const value = (event as CustomEvent<{ value: boolean }>).detail.value
          refreshConditionalForms(value)
          updatePreviewButtonState()
        }
      )

      const navbarElement = dom.createElement('solid-panes-schedule-navbar')
      navbarElement.labels = stepLabels
      navbarElement.layout = layout
      const setActiveSection = (index: number) => {
        share.hidden = index !== 0
        sections.forEach((section, sectionIndex) => {
          const scheduleSection = section as HTMLElement & {
            active: boolean
            tabId: string
            layout: 'desktop' | 'mobile'
          }
          scheduleSection.active = sectionIndex === index
          scheduleSection.tabId = `schedule-navbar-tab-${sectionIndex}`
          scheduleSection.layout = layout
        })
      }
      setActiveSection(0)
      navbarElement.addEventListener(
        'solid-panes-schedule-slide-change',
        (event: Event) => {
          const index = (event as CustomEvent<{ index: number }>).detail.index
          setActiveSection(index)
        }
      )
      clearElement(naviMain)
      naviMain.appendChild(scheduleHeader)
      naviMain.appendChild(share)
      naviMain.appendChild(navbarElement)
      sections.forEach(section => naviMain.appendChild(section))
      clearElement(naviLeft)
      clearElement(naviCenter)
      clearElement(naviRight)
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
      )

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
        const formControls = [detailsSection, timeProposals, invitees].flatMap(component =>
          Array.from(component.shadowRoot?.querySelectorAll('input, select, textarea, .schedule-pane__all-day-toggle') ?? [])
        )
        if ([
          ...div.querySelectorAll('input, select, textarea'),
          ...formControls
        ].some(control => (control as HTMLInputElement).disabled)) {
          return 'Wait for the current form changes to finish saving before opening the poll.'
        }
        return null
      }

      const updatePreviewButtonState = () => {
        const valid = validatePoll() === null
        scheduleHeader.previewDisabled = !valid
        share.ready = valid && Boolean(kb.any(subject, ns.sched('ready')))
        share.pollTitle = kb.anyValue(subject, ns.cal('summary')) || ''
        share.recipients = kb.each(subject, ns.sched('invitee'))
          .map(invitee => kb.any(invitee as NamedNode, ns.foaf('mbox'))?.value || '')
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
          } else {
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
    } // showForms

    // Read or create empty results file
    function getResults () {
      getScheduleResults({
        resultsUri: resultsDoc.uri,
        fetchResults: callback => fetcher.nowOrWhenFetched(resultsDoc.uri, undefined, callback),
        createResults: callback => updater.put(resultsDoc, [], 'text/turtle', callback),
        clearMain: () => clearElement(naviMain),
        showResults,
        complainIfBad,
        logDebug: message => log.debug(message)
      })
    }

    function showResults () {
      removePreviewStateListeners()
      const instanceCreator = kb.any(subject, ns.foaf('maker'))
      const environment = (context.environment ?? {}) as Partial<RenderEnvironment>
      const pollResults = dom.createElement(
        'solid-panes-schedule-poll-results'
      )
      pollResults.layout = environment.layout ?? 'desktop'
      pollResults.context = {
        dom,
        kb,
        invitation,
        subject,
        resultsDoc,
        possibleAvailabilities,
        canEdit: Boolean(me && kb.updater.editable(detailsDoc.uri, kb) &&
          (!instanceCreator || instanceCreator.sameTerm(me))),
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
    const structure = div.appendChild(dom.createElement('div'))
    structure.classList.add('schedule-pane__layout')

    const naviTop = structure.appendChild(dom.createElement('div'))
    const naviMain = naviTop.appendChild(dom.createElement('div'))
    naviMain.classList.add('schedule-pane__main-cell')

    const naviMenu = structure.appendChild(dom.createElement('div'))
    naviMenu.classList.add('naviMenu', 'schedule-pane__nav')
    const naviLeft = naviMenu.appendChild(dom.createElement('div'))
    const naviCenter = naviMenu.appendChild(dom.createElement('div'))
    const naviRight = naviMenu.appendChild(dom.createElement('div'))

    getDetails()

    return div
  }
}
