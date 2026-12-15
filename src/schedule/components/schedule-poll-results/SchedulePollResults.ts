import { html, type PropertyValues } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { graph, Query, st, sym, variable, type Literal, type NamedNode, type Node as RdfNode, type Statement } from 'rdflib'
import { WebComponent, log, login, matrix, ns, utils, widgets } from 'solid-ui'

import 'solid-ui/components/button'
import 'solid-ui/components/combobox'
import 'solid-ui/components/combobox-option'
import '~icons/lucide/square-pen'
import '~icons/lucide/refresh-cw'
import '../schedule-share'
import styles from './SchedulePollResults.styles.css'

type ScheduleStore = ReturnType<typeof graph>

type ResponseQueryVars = {
  time: ReturnType<typeof variable>
  respondent: ReturnType<typeof variable>
  value: ReturnType<typeof variable>
  resp: ReturnType<typeof variable>
  cell: ReturnType<typeof variable>
}

type MatrixOptionsLike = {
  set_x: RdfNode[]
  set_y: RdfNode[]
  cellFunction?: (cell: HTMLElement, x: RdfNode, y: RdfNode, value: NamedNode | null) => string
}

type ScheduleCombobox = HTMLElement & {
  disabled: boolean
  placeholder: string
  value: string
}

export type SchedulePollResultsContext = {
  dom: Document
  kb: ScheduleStore
  invitation: NamedNode
  subject: NamedNode
  resultsDoc: NamedNode
  possibleAvailabilities: NamedNode[]
  canEdit: boolean
  newInstanceButton: (layout?: 'desktop' | 'mobile') => HTMLElement
  onEdit: () => void
  onError: (ok: boolean, message: string) => void
}

@customElement('solid-panes-schedule-poll-results')
export default class SchedulePollResults extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor context: SchedulePollResultsContext | undefined

  @property({ reflect: true })
  accessor layout: 'desktop' | 'mobile' = 'desktop'

  private renderQueue: Promise<void> = Promise.resolve()

  private get headerContent () {
    return this.renderRoot.querySelector<HTMLElement>('.schedule-poll-results__heading')
  }

  private get matrixContainer () {
    return this.renderRoot.querySelector<HTMLElement>('.schedule-poll-results__matrix-container')
  }

  private clearContent () {
    const matrixContainer = this.matrixContainer
    if (matrixContainer) while (matrixContainer.firstChild) matrixContainer.removeChild(matrixContainer.firstChild)
    this.renderRoot.querySelector('.schedule-poll-results__option-cards-container')?.replaceChildren()
    return matrixContainer
  }

  private refreshCellColor (cell: HTMLElement, value: NamedNode) {
    const background = this.context?.kb.any(value, ns.ui('backgroundColor'))
    if (background) {
      cell.classList.add('schedule-pane__cell')
      cell.style.backgroundColor = background.value
    }
  }

  private async displayMatrix (
    dataPointForNT: Record<string, NamedNode>,
    possibleTimes: Literal[],
    me: NamedNode
  ) {
    const context = this.context
    if (!context) return
    const { dom, kb, resultsDoc, invitation } = context
    const { fetcher, updater } = kb
    if (!fetcher || !updater) {
      context.onError(false, 'Poll responses require a fetcher and update manager.')
      return
    }
    this.renderRoot.querySelector('[aria-label="Refresh responses"]')?.remove()
    const refreshButton = dom.createElement('solid-ui-button')
    refreshButton.setAttribute('variant', 'ghost')
    refreshButton.setAttribute('type', 'button')
    refreshButton.setAttribute('disabled', '')
    refreshButton.setAttribute('aria-label', 'Refresh responses')
    refreshButton.setAttribute('title', 'Refresh responses')
    const refreshIcon = dom.createElement('icon-lucide-refresh-cw')
    refreshIcon.setAttribute('slot', 'icon')
    refreshIcon.setAttribute('aria-hidden', 'true')
    refreshButton.appendChild(refreshIcon)
    refreshButton.addEventListener('click', () => {
      refreshButton.setAttribute('disabled', '')
      fetcher.refresh(resultsDoc, (ok, body) => {
        if (!ok) {
          refreshButton.removeAttribute('disabled')
          context.onError(false, 'Could not refresh responses: ' + body)
          return
        }
        this.renderPoll().finally(() => refreshButton.removeAttribute('disabled'))
      })
    })
    this.renderRoot.querySelector('.schedule-poll-results__availability-actions')?.appendChild(refreshButton)

    const responses = kb.each(invitation, ns.sched('response'))
    const responseAuthors = responses
      .map(response => kb.any(response as NamedNode, ns.dc('author')))
      .filter((respondent): respondent is NamedNode => respondent?.termType === 'NamedNode')
    const normalizeEmail = (person: NamedNode) => (
      kb.any(person, ns.foaf('mbox'))?.value
        .replace(/^mailto:/, '')
        .trim()
        .toLowerCase()
    )
    const participants = [
      ...kb.each(invitation, ns.sched('invitee'))
        .filter((invitee): invitee is NamedNode => invitee.termType === 'NamedNode'),
      ...responseAuthors,
      me
    ]
    const respondents = new Map(participants.map(person => [person.toNT(), person] as const))
    const participantElements = new Map<string, Array<{ element: HTMLElement; placeholder: Comment }>>()
    const updateLabelsByDoc = new Map<string, Array<() => void>>()
    const trackParticipant = (person: NamedNode, element: HTMLElement) => {
      const key = person.toNT()
      const elements = participantElements.get(key) ?? []
      elements.push({ element, placeholder: dom.createComment('Duplicate participant') })
      participantElements.set(key, elements)
    }
    const reconcileParticipants = () => {
      // Prefer response authors over invitation-only aliases, and the current viewer over both.
      const canonicalByEmail = new Map<string, string>()
      for (const person of participants) {
        const email = normalizeEmail(person)
        if (email) canonicalByEmail.set(email, person.toNT())
      }
      for (const [key, person] of respondents) {
        const email = normalizeEmail(person)
        const duplicate = Boolean(
          email && canonicalByEmail.get(email) !== key &&
          !responseAuthors.some(author => author.sameTerm(person))
        )
        participantElements.get(key)?.forEach(({ element, placeholder }) => {
          if (duplicate) element.replaceWith(placeholder)
          else placeholder.replaceWith(element)
        })
      }
    }
    const insertables: Statement[] = []
    const id = widgets.newThing(resultsDoc).uri
    let myResponse: NamedNode | null = null
    responses.forEach(response => {
      if (kb.holds(response, ns.dc('author'), me)) {
        myResponse = response as NamedNode
      }
    })
    if (myResponse === null) {
      myResponse = sym(id + '_response')
      insertables.push(st(invitation, ns.sched('response'), myResponse, resultsDoc))
      insertables.push(st(myResponse, ns.dc('author'), me, resultsDoc))
    } else {
      kb.each(myResponse, ns.sched('cell')).forEach(dataPoint => {
        const time = kb.any(dataPoint as NamedNode, ns.cal('dtstart'))
        if (time) dataPointForNT[time.toNT()] = dataPoint as NamedNode
      })
    }
    possibleTimes.forEach((possibleTime, index) => {
      if (dataPointForNT[possibleTime.toNT()]) return
      const dataPoint = sym(id + '_' + index)
      insertables.push(st(myResponse as NamedNode, ns.sched('cell'), dataPoint, resultsDoc))
      insertables.push(st(dataPoint, ns.cal('dtstart'), possibleTime, resultsDoc))
      dataPointForNT[possibleTime.toNT()] = dataPoint
    })
    const availabilitySelects = new Map<string, ScheduleCombobox[]>()
    const createAvailabilitySelect = (time: NamedNode | Literal, label: string) => {
      const cellSubject = dataPointForNT[time.toNT()]
      const combobox = dom.createElement('solid-ui-combobox') as ScheduleCombobox
      combobox.className = 'schedule-poll-results__availability-select'
      combobox.setAttribute('select-only', '')
      combobox.setAttribute('aria-label', label)
      combobox.setAttribute('placeholder', 'Select your availability')
      context.possibleAvailabilities.forEach(availability => {
        const option = dom.createElement('solid-ui-combobox-option')
        option.setAttribute('value', availability.uri)
        option.textContent = utils.label(availability)
        combobox.appendChild(option)
      })
      combobox.placeholder = 'Select your availability'
      const currentAvailability = kb.any(cellSubject, ns.sched('availabilty'), null, resultsDoc)
      if (currentAvailability?.termType === 'NamedNode') combobox.value = currentAvailability.value
      const group = availabilitySelects.get(time.toNT()) ?? []
      group.push(combobox)
      availabilitySelects.set(time.toNT(), group)
      combobox.addEventListener('change', event => {
        const selectedValue = (event as CustomEvent<{ option: { value: string } }>).detail.option.value
        const deletes = kb.each(cellSubject, ns.sched('availabilty'), null, resultsDoc)
          .map(value => st(cellSubject, ns.sched('availabilty'), value, resultsDoc))
        group.forEach(select => {
          select.value = selectedValue
          select.disabled = true
        })
        updater.update(deletes, [st(cellSubject, ns.sched('availabilty'), sym(selectedValue), resultsDoc)], (_uri, success, errorBody) => {
          const savedAvailability = kb.any(cellSubject, ns.sched('availabilty'), null, resultsDoc)
          group.forEach(select => {
            select.disabled = false
            if (!success) select.value = savedAvailability?.termType === 'NamedNode' ? savedAvailability.value : ''
          })
          if (!success) context.onError(false, errorBody || 'Could not save availability.')
        })
      })
      return combobox
    }
    const createPerson = (respondent: NamedNode) => {
      const person = dom.createElement('span')
      person.className = 'schedule-poll-results__person'
      const details = dom.createElement('span')
      details.className = 'schedule-poll-results__person-details'
      const name = dom.createElement('span')
      name.className = 'schedule-poll-results__person-name'
      const avatar = dom.createElement('span')
      avatar.className = 'schedule-poll-results__person-avatar'
      avatar.setAttribute('aria-hidden', 'true')
      person.append(avatar, details)
      details.appendChild(name)
      const emailElement = dom.createElement('span')
      emailElement.className = 'schedule-poll-results__person-email'
      details.appendChild(emailElement)
      const updatePerson = () => {
        const personName = kb.any(respondent, ns.foaf('name'))?.value ||
          kb.any(respondent, ns.vcard('fn'))?.value ||
          kb.any(respondent, ns.foaf('nick'))?.value || ''
        const email = kb.any(respondent, ns.foaf('mbox'))
        const emailValue = email?.value.replace(/^mailto:/, '') || ''
        const displayName = personName || emailValue || 'Participant'
        name.textContent = displayName
        avatar.textContent = displayName.trim().charAt(0).toUpperCase()
        emailElement.textContent = emailValue
        emailElement.hidden = !(personName && emailValue)
      }
      updatePerson()
      const profileUri = respondent.doc().uri
      if (/^https?:\/\//i.test(profileUri)) {
        const updateLabels = updateLabelsByDoc.get(profileUri) ?? []
        updateLabels.push(updatePerson)
        updateLabelsByDoc.set(profileUri, updateLabels)
      }
      return person
    }
    const availabilityFor = (respondent: NamedNode, time: Literal) => {
      const response = kb.each(invitation, ns.sched('response'))
        .find(candidate => kb.holds(candidate, ns.dc('author'), respondent))
      if (!response) return null
      const cell = kb.each(response as NamedNode, ns.sched('cell'))
        .find(candidate => kb.any(candidate as NamedNode, ns.cal('dtstart'))?.sameTerm(time))
      const value = cell ? kb.any(cell as NamedNode, ns.sched('availabilty')) : null
      return value?.termType === 'NamedNode' ? value as NamedNode : null
    }
    const renderOptionCards = (sortedTimes: Literal[], formatTime: (time: Literal) => string) => {
      const list = dom.createElement('ol')
      list.className = 'schedule-poll-results__option-cards'
      list.setAttribute('aria-label', 'Availability by option')
      const others = [...respondents.values()].filter(respondent => !respondent.sameTerm(me))
      sortedTimes.forEach((time, index) => {
        const card = dom.createElement('li')
        card.className = 'schedule-poll-results__option-card'
        const heading = dom.createElement('h3')
        const optionLabel = dom.createElement('span')
        optionLabel.className = 'schedule-poll-results__matrix-option-label'
        optionLabel.textContent = `Option ${index + 1}`
        const date = dom.createElement('span')
        date.className = 'schedule-poll-results__matrix-date'
        date.textContent = formatTime(time)
        heading.append(optionLabel, date)
        const yourAvailability = dom.createElement('div')
        yourAvailability.className = 'schedule-poll-results__option-card-mine'
        yourAvailability.append(
          createPerson(me),
          createAvailabilitySelect(time, `Your availability for option ${index + 1}, ${date.textContent}`)
        )
        const responsesList = dom.createElement('ul')
        responsesList.className = 'schedule-poll-results__option-card-responses'
        responsesList.setAttribute('aria-label', `Responses for option ${index + 1}`)
        others.forEach(respondent => {
          const item = dom.createElement('li')
          const value = availabilityFor(respondent, time)
          const chip = dom.createElement('span')
          chip.className = 'schedule-poll-results__availability-chip'
          chip.dataset.availability = value ? (value.uri.split(/[#/]/).pop() || '').toLowerCase() : 'none'
          chip.textContent = value ? utils.label(value) : 'No response'
          item.append(createPerson(respondent), chip)
          trackParticipant(respondent, item)
          responsesList.appendChild(item)
        })
        card.append(heading, yourAvailability)
        if (others.length) card.appendChild(responsesList)
        list.appendChild(card)
      })
      this.renderRoot.querySelector('.schedule-poll-results__option-cards-container')?.replaceChildren(list)
    }
    const renderResponseMatrix = () => {
      if (!this.isConnected || this.context !== context) return
      availabilitySelects.clear()
      const query = new Query('Responses', 0)
      const variables = {
        time: variable('time'),
        respondent: variable('respondent'),
        value: variable('value'),
        resp: variable('resp'),
        cell: variable('cell')
      } satisfies ResponseQueryVars
      query.vars.push(variables.time, variables.respondent, variables.value, variables.resp, variables.cell)
      query.pat.add(invitation, ns.sched('response'), variables.resp)
      query.pat.add(variables.resp, ns.dc('author'), variables.respondent)
      query.pat.add(variables.resp, ns.sched('cell'), variables.cell)
      query.pat.add(variables.cell, ns.sched('availabilty'), variables.value)
      query.pat.add(variables.cell, ns.cal('dtstart'), variables.time)

      const options: MatrixOptionsLike = {
        set_x: possibleTimes,
        set_y: [...respondents.values()]
      }
      options.set_y = options.set_y.filter(respondent => !respondent.sameTerm(me))
      options.set_y.push(me)
      options.cellFunction = (cell, x, y, value) => {
        if (value !== null) {
          fetcher.nowOrWhenFetched(value.uri.split('#')[0], undefined, ok => {
            if (ok) this.refreshCellColor(cell, value)
          })
        }
        if (y.sameTerm(me)) {
          if (!x) return ''
          cell.appendChild(createAvailabilitySelect(x as Literal, 'Select your availability'))
        } else if (value !== null) {
          cell.textContent = utils.label(value)
        } else {
          cell.textContent = '—'
        }
        return ''
      }
      const responseMatrix: HTMLTableElement = matrix.matrixForQuery(
        dom,
        query,
        variables.time,
        variables.respondent,
        variables.value,
        options,
        () => {}
      )
      responseMatrix.setAttribute('class', 'matrix schedule-poll-results__response-matrix')
      const formatTime = (possibleTime: Literal) => {
        const dateOptions: Intl.DateTimeFormatOptions = {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        }
        if (possibleTime.value.includes('T')) {
          dateOptions.hour = 'numeric'
          dateOptions.minute = '2-digit'
        } else {
          dateOptions.timeZone = 'UTC'
        }
        return new Date(possibleTime.value).toLocaleString('en-US', dateOptions)
      }
      const headerCells = responseMatrix.querySelectorAll<HTMLTableCellElement>('tr:first-child > td')
      headerCells.forEach(cell => cell.removeAttribute('style'))
      headerCells[0].textContent = 'People'
      const sortedTimes = [...new Map(possibleTimes.map(time => [time.toNT(), time])).values()]
        .sort((a, b) => a.toNT() < b.toNT() ? -1 : a.toNT() > b.toNT() ? 1 : 0)
      sortedTimes.forEach((possibleTime, index) => {
        const headerCell = headerCells[index + 1]
        if (!headerCell) return
        headerCell.replaceChildren()
        const optionLabel = dom.createElement('span')
        optionLabel.className = 'schedule-poll-results__matrix-option-label'
        optionLabel.textContent = `Option ${index + 1}`
        const date = dom.createElement('span')
        date.className = 'schedule-poll-results__matrix-date'
        date.textContent = formatTime(possibleTime)
        headerCell.append(optionLabel, date)
      })
      responseMatrix.querySelectorAll<HTMLTableRowElement>('tr:not(:first-child)').forEach(row => {
        const rowData = row as HTMLTableRowElement & { dataValueNT?: string }
        const respondent = rowData.dataValueNT ? respondents.get(rowData.dataValueNT) : undefined
        const previousCell = row.firstElementChild
        if (!respondent || !previousCell) return
        const respondentCell = dom.createElement('td')
        previousCell.replaceWith(respondentCell)
        respondentCell.appendChild(createPerson(respondent))
        trackParticipant(respondent, row)
      })
      const matrixContainer = this.matrixContainer
      if (!matrixContainer) {
        context.onError(false, 'Poll results could not find the availability table.')
        return
      }
      matrixContainer.replaceChildren(responseMatrix)
      renderOptionCards(sortedTimes, formatTime)
      reconcileParticipants()
      for (const [profileUri, updateLabels] of updateLabelsByDoc) {
        fetcher.load(sym(profileUri)).then(() => {
          if (!this.isConnected || this.context !== context || !responseMatrix.isConnected) return
          updateLabels.forEach(updateLabel => updateLabel())
          reconcileParticipants()
        }).catch(error => {
          log.debug('Could not load profile for poll consolidation: ' + (error instanceof Error ? error.message : String(error)))
        })
      }
    }
    try {
      if (insertables.length) {
        await new Promise<void>((resolve, reject) => {
          updater.update([], insertables, (_uri, success, errorBody) => {
            if (success) resolve()
            else reject(new Error(errorBody || 'Could not save poll responses.'))
          })
        })
      }
      renderResponseMatrix()
    } finally {
      refreshButton.removeAttribute('disabled')
    }
  }

  private renderPoll (): Promise<void> {
    const render = this.renderQueue.then(() => this.renderPollInternal())
    this.renderQueue = render.catch(() => {})
    return render
  }

  private async renderPollInternal () {
    const context = this.context
    const content = this.clearContent()
    if (!context || !content) return
    const { kb, invitation, subject } = context
    if (!kb.fetcher || !kb.updater) {
      context.onError(false, 'Poll responses require a fetcher and update manager.')
      return
    }
    const heading = this.headerContent
    const title = kb.any(invitation, ns.cal('summary'))
    const comment = kb.any(invitation, ns.cal('comment'))
    const location = kb.any(invitation, ns.cal('location'))
    const organizerNames = kb.each(invitation, ns.dc('author'))
      .map(organizer => {
        const name = kb.any(organizer as NamedNode, ns.foaf('name')) ||
          kb.any(organizer as NamedNode, ns.vcard('fn')) ||
          kb.any(organizer as NamedNode, ns.foaf('nick'))
        if (name?.value) return name.value
        const email = kb.any(organizer as NamedNode, ns.foaf('mbox'))
        return email?.value ? email.value.replace(/^mailto:/, '') : undefined
      })
      .filter((name): name is string => typeof name === 'string' && !/^id\d+$/.test(name))
    const allDayValue = kb.anyValue(subject, ns.sched('allDay'))?.toLowerCase()
    const allDay = allDayValue !== 'false' && allDayValue !== '0'
    const duration = kb.any(subject, ns.sched(allDay ? 'durationInDays' : 'durationInMinutes'))
    const durationUnit = allDay ? 'day' : 'minute'
    if (heading) {
      const titleElement = heading.querySelector<HTMLElement>('[data-poll-title]')
      if (titleElement) {
        titleElement.textContent = title?.value || ''
        titleElement.hidden = !title
      }
      const locationElement = heading.querySelector<HTMLElement>('[data-poll-location]')
      if (locationElement) {
        locationElement.textContent = location?.value || ''
        locationElement.hidden = !location
      }
      const organizerElement = heading.querySelector<HTMLElement>('[data-poll-organizer]')
      if (organizerElement) {
        organizerElement.replaceChildren()
        if (organizerNames.length) {
          const label = this.ownerDocument.createElement('span')
          label.className = 'schedule-poll-results__organizer-label'
          label.textContent = 'Organized by '
          const names = this.ownerDocument.createElement('strong')
          names.className = 'schedule-poll-results__organizer-names'
          names.textContent = organizerNames.join(', ')
          organizerElement.append(label, names)
        }
        organizerElement.hidden = organizerNames.length === 0
      }
      const durationBadge = heading.querySelector<HTMLElement>('[data-poll-duration]')
      if (durationBadge) {
        durationBadge.textContent = duration
          ? `${duration.value} ${durationUnit}${duration.value === '1' ? '' : 's'}`
          : ''
        durationBadge.hidden = !duration
      }
      const commentElement = heading.querySelector<HTMLElement>('[data-poll-comment]')
      if (commentElement) {
        commentElement.textContent = comment?.value || ''
        commentElement.hidden = !comment
      }
    }

    const possibleTimes = kb.each(invitation, ns.sched('option')).map(option =>
      kb.any(option as NamedNode, ns.cal('dtstart'))
    ).filter((time): time is Literal => time?.termType === 'Literal')
    const dataPointForNT: Record<string, NamedNode> = {}

    try {
      const loginContext = await login.ensureLoggedIn({ div: content, dom: context.dom })
      if (!this.isConnected || this.context !== context) return
      const me = loginContext.me
      if (!me) return
      await this.displayMatrix(dataPointForNT, possibleTimes, me)
    } catch (error) {
      context.onError(false, error instanceof Error ? error.message : String(error))
    }
  }

  private renderActions () {
    const actions = this.renderRoot.querySelector('.schedule-poll-results__actions')
    actions?.replaceChildren()
    if (!actions || !this.context) return
    const mobile = this.layout === 'mobile'
    if (this.context.canEdit) {
      const editButton = this.ownerDocument.createElement('solid-ui-button')
      editButton.classList.add('schedule-action-button')
      editButton.setAttribute('variant', mobile ? 'ghost' : 'secondary')
      editButton.setAttribute('type', 'button')
      editButton.setAttribute('aria-label', 'Edit poll')
      editButton.setAttribute('title', 'Edit poll')
      const editIcon = this.ownerDocument.createElement('icon-lucide-square-pen')
      editIcon.setAttribute('slot', mobile ? 'icon' : 'left-icon')
      editIcon.setAttribute('aria-hidden', 'true')
      editButton.appendChild(editIcon)
      if (!mobile) editButton.append('Edit')
      editButton.addEventListener('click', this.context.onEdit)
      actions.appendChild(editButton)
    }
    actions.appendChild(this.context.newInstanceButton(this.layout))
  }

  updated (changed: PropertyValues<this>) {
    if (!changed.has('context') && !changed.has('layout')) return
    this.renderActions()
    if (!changed.has('context')) return
    if (!this.context) {
      this.clearContent()
      return
    }
    this.renderPoll()
  }

  render () {
    return html`
      <header class="schedule-poll-results__header">
        <div class="schedule-poll-results__heading">
          <p class="schedule-poll-results__eyebrow">Availability poll</p>
          <h1 data-poll-title hidden></h1>
          <address data-poll-location hidden></address>
          <p class="schedule-poll-results__organizer" data-poll-organizer hidden></p>
          <div class="schedule-poll-results__duration" data-poll-duration hidden></div>
          <p data-poll-comment hidden></p>
        </div>
        <div class="schedule-poll-results__actions"></div>
      </header>
      <main class="schedule-poll-results__content">
        ${this.context?.canEdit
? html`
          <solid-panes-schedule-share
            .pollUrl=${this.context.subject.uri}
            .pollTitle=${this.context.kb.anyValue(this.context.subject, ns.cal('summary')) || ''}
            .layout=${this.layout}
            .recipients=${this.context.kb.each(this.context.subject, ns.sched('invitee'))
              .map(invitee => this.context?.kb.any(invitee as NamedNode, ns.foaf('mbox'))?.value || '')}
            .ready=${true}>
          </solid-panes-schedule-share>
        `
: ''}
        <section class="schedule-poll-results__availability-header">
          <div class="schedule-poll-results__availability-title">
            <h2>Everyone's availability</h2>
            <div class="schedule-poll-results__availability-actions"></div>
          </div>
          <p>Find your name and choose your availability for each option.</p>
          <p class="schedule-poll-results__save-status">
            <span aria-hidden="true"></span>
            Changes save automatically
          </p>
        </section>
        <div class="schedule-poll-results__response-matrix-wrap">
          <div class="schedule-poll-results__matrix-container"></div>
        </div>
        <div class="schedule-poll-results__option-cards-container"></div>
      </main>
    `
  }
}
