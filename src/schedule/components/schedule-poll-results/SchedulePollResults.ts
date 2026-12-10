import { html, type PropertyValues } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { graph, Query, st, sym, variable, type Literal, type NamedNode, type Node as RdfNode, type Statement } from 'rdflib'
import { WebComponent, login, matrix, ns, utils, widgets } from 'solid-ui'

import 'solid-ui/components/button'
import '~icons/lucide/pencil'
import '~icons/lucide/refresh-cw'

type ScheduleStore = ReturnType<typeof graph>

type ResponseQueryVars = {
  time: ReturnType<typeof variable>
  author: ReturnType<typeof variable>
  value: ReturnType<typeof variable>
  resp: ReturnType<typeof variable>
  cell: ReturnType<typeof variable>
}

type MatrixOptionsLike = {
  set_x: RdfNode[]
  set_y: RdfNode[]
  cellFunction?: (cell: HTMLElement, x: RdfNode, y: RdfNode, value: NamedNode | null) => string
}

export type SchedulePollResultsContext = {
  dom: Document
  kb: ScheduleStore
  invitation: NamedNode
  subject: NamedNode
  resultsDoc: NamedNode
  possibleAvailabilities: NamedNode[]
  canEdit: boolean
  newInstanceButton: () => HTMLElement
  onEdit: () => void
  onError: (ok: boolean, message: string) => void
}

@customElement('solid-panes-schedule-poll-results')
export default class SchedulePollResults extends WebComponent {
  @property({ attribute: false })
  accessor context: SchedulePollResultsContext | undefined

  createRenderRoot () {
    return this
  }

  private get content () {
    return this.querySelector<HTMLElement>('.schedule-poll-results__content')
  }

  private clearContent () {
    const content = this.content
    if (content) while (content.firstChild) content.removeChild(content.firstChild)
    return content
  }

  private refreshCellColor (cell: HTMLElement, value: NamedNode) {
    const background = this.context?.kb.any(value, ns.ui('backgroundColor'))
    if (background) {
      cell.classList.add('schedule-pane__cell')
      cell.style.backgroundColor = background.value
    }
  }

  private displayMatrix (
    content: HTMLElement,
    query: Query,
    variables: ResponseQueryVars,
    options: MatrixOptionsLike,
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
    const refreshButton = dom.createElement('solid-ui-button')
    refreshButton.setAttribute('variant', 'ghost')
    refreshButton.setAttribute('type', 'button')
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
        this.querySelector<HTMLElement & { refresh?: () => void }>('.matrix')?.refresh?.()
        refreshButton.removeAttribute('disabled')
      })
    })
    this.querySelector('.schedule-poll-results__actions')?.appendChild(refreshButton)

    options.cellFunction = (cell, x, y, value) => {
      if (value !== null) {
        fetcher.nowOrWhenFetched(value.uri.split('#')[0], undefined, ok => {
          if (ok) this.refreshCellColor(cell, value)
        })
      }
      if (y.sameTerm(me)) {
        const callbackFunction = () => {
          if (value !== null) this.refreshCellColor(cell, value)
          return ''
        }
        if (!x) return ''
        const cellSubject = dataPointForNT[x.toNT()]
        const selector = widgets.makeSelectForOptions(
          dom,
          kb,
          cellSubject,
          ns.sched('availabilty'),
          context.possibleAvailabilities,
          { nullLabel: 'Select availability' },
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
    const renderMatrix = () => {
      if (!this.isConnected || this.context !== context) return
      const matrixElement = matrix.matrixForQuery(
        dom,
        query,
        variables.time,
        variables.author,
        variables.value,
        options,
        () => {}
      )
      matrixElement.setAttribute('class', 'matrix')
      content.appendChild(matrixElement)
    }
    if (!insertables.length) {
      renderMatrix()
      return
    }
    updater.update([], insertables, (uri, success, errorBody) => {
      if (!success) {
        context.onError(false, errorBody || 'Could not save poll responses.')
        return
      }
      renderMatrix()
    })
  }

  private async renderPoll () {
    const context = this.context
    const content = this.clearContent()
    if (!context || !content) return
    const { kb, invitation, subject } = context
    if (!kb.fetcher || !kb.updater) {
      context.onError(false, 'Poll responses require a fetcher and update manager.')
      return
    }
    const title = kb.any(invitation, ns.cal('summary'))
    const comment = kb.any(invitation, ns.cal('comment'))
    const location = kb.any(invitation, ns.cal('location'))
    if (title) content.appendChild(Object.assign(context.dom.createElement('h3'), { textContent: title.value }))
    if (location) content.appendChild(Object.assign(context.dom.createElement('address'), { textContent: location.value }))
    if (comment) content.appendChild(Object.assign(context.dom.createElement('p'), { textContent: comment.value }))
    const author = kb.any(invitation, ns.dc('author')) as NamedNode | null
    const authorName = author && kb.any(author, ns.foaf('name'))
    if (authorName) content.appendChild(Object.assign(context.dom.createElement('p'), { textContent: authorName.value }))

    const query = new Query('Responses', 0)
    const variables = {
      time: variable('time'),
      author: variable('author'),
      value: variable('value'),
      resp: variable('resp'),
      cell: variable('cell')
    } satisfies ResponseQueryVars
    query.vars.push(variables.time, variables.author, variables.value, variables.resp, variables.cell)
    query.pat.add(invitation, ns.sched('response'), variables.resp)
    query.pat.add(variables.resp, ns.dc('author'), variables.author)
    query.pat.add(variables.resp, ns.sched('cell'), variables.cell)
    query.pat.add(variables.cell, ns.sched('availabilty'), variables.value)
    query.pat.add(variables.cell, ns.cal('dtstart'), variables.time)

    const options: MatrixOptionsLike = {
      set_x: kb.each(subject, ns.sched('option')).map(option =>
        kb.any(option as NamedNode, ns.cal('dtstart'))
      ).filter((time): time is Literal => time?.termType === 'Literal'),
      set_y: kb.each(subject, ns.sched('response')).map(response =>
        kb.any(response as NamedNode, ns.dc('author'))
      ).filter((person): person is RdfNode => !!person)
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
      options.set_y = options.set_y.filter(person => !person.sameTerm(me))
      options.set_y.push(me)
      this.displayMatrix(content, query, variables, options, dataPointForNT, possibleTimes, me)
    } catch (error) {
      context.onError(false, error instanceof Error ? error.message : String(error))
    }
  }

  updated (changed: PropertyValues<this>) {
    if (!changed.has('context')) return
    const actions = this.querySelector('.schedule-poll-results__actions')
    actions?.replaceChildren()
    if (!this.context) {
      this.clearContent()
      return
    }
    if (actions) {
      if (this.context.canEdit) {
        const editButton = this.ownerDocument.createElement('solid-ui-button')
        editButton.setAttribute('variant', 'ghost')
        editButton.setAttribute('type', 'button')
        editButton.setAttribute('aria-label', 'Edit poll')
        editButton.setAttribute('title', 'Edit poll')
        const editIcon = this.ownerDocument.createElement('icon-lucide-pencil')
        editIcon.setAttribute('slot', 'icon')
        editIcon.setAttribute('aria-hidden', 'true')
        editButton.appendChild(editIcon)
        editButton.addEventListener('click', this.context.onEdit)
        actions.appendChild(editButton)
      }
      actions.appendChild(this.context.newInstanceButton())
    }
    this.renderPoll()
  }

  render () {
    return html`
      <div class="schedule-poll-results__content"></div>
      <div class="schedule-poll-results__actions"></div>
    `
  }
}
