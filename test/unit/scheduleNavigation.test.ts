import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Fetcher, graph, literal, st, sym, UpdateManager } from 'rdflib'
import { authn, store as sharedStore } from 'solid-logic'
import { login, ns, widgets } from 'solid-ui'
import { schedulePane } from '../../src/schedule/schedulePane'
import SchedulePollResults from '../../src/schedule/components/schedule-poll-results/SchedulePollResults'
import ScheduleTimeProposals from '../../src/schedule/components/schedule-time-proposals/ScheduleTimeProposals'
import type ScheduleHeader from '../../src/schedule/components/schedule-header/ScheduleHeader'

vi.mock('solid-ui', async importOriginal => {
  const original = await importOriginal<typeof import('solid-ui')>()
  return {
    ...original,
    widgets: { ...original.widgets, appendForm: vi.fn() },
    login: { ...original.login, ensureLoggedIn: vi.fn(), newAppInstance: vi.fn() },
  }
})

describe('schedule setup navigation', () => {
  beforeEach(() => {
    const attachInternals = HTMLElement.prototype.attachInternals
    vi.spyOn(HTMLElement.prototype, 'attachInternals').mockImplementation(function (this: HTMLElement) {
      return Object.assign(attachInternals.call(this), {
        setFormValue: vi.fn(),
        setValidity: vi.fn()
      })
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('switches forms when native navbar-style tabs are activated', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    vi.spyOn(widgets, 'appendForm').mockImplementation((_dom, container, _options, _subject, form) => {
      const input = document.createElement('input')
      input.setAttribute('aria-label', form.value.split('#')[1])
      container.appendChild(input)
      return container
    })

    const pane = schedulePane.render(sym('https://pod.example/poll/index.ttl#this'), {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    const navbar = () => pane.querySelector('solid-panes-schedule-navbar')
    const tabs = () => navbar()?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    await vi.waitFor(() => expect(navbar()).not.toBeNull())
    await vi.waitFor(() => {
      const scheduleTabs = tabs()
      expect(scheduleTabs).not.toBeUndefined()
      expect(scheduleTabs).toHaveLength(3)
    })

    const headerComponent = pane.querySelector('solid-panes-schedule-header')
    const title = headerComponent?.shadowRoot?.querySelector('h2')
    const header = headerComponent?.shadowRoot?.querySelector('header')
    if (!title) throw new Error('Schedule heading is missing')
    const scheduleTabs = tabs()
    expect(title).toHaveTextContent('Schedule an Event')
    expect(header?.querySelector('icon-lucide-calendar-check-2')).toHaveAttribute('aria-hidden', 'true')
    expect(header).toContainElement(title)
    expect(title?.parentElement).toBe(header?.querySelector('p')?.parentElement)
    expect(headerComponent?.nextElementSibling).toHaveProperty('tagName', 'SOLID-PANES-SCHEDULE-SHARE')
    expect(headerComponent?.nextElementSibling?.nextElementSibling).toBe(navbar())
    const previewButton = Array.from(
      headerComponent?.shadowRoot?.querySelectorAll('solid-ui-button') ?? []
    ).find(button => button.textContent?.includes('Preview poll'))
    expect(previewButton).not.toBeNull()
    expect(previewButton?.querySelector('icon-lucide-eye')).not.toBeNull()
    expect(scheduleTabs).toHaveLength(3)
    if (!scheduleTabs) throw new Error('Schedule tabs are missing')
    expect(scheduleTabs[0]).toHaveAttribute('aria-controls', 'schedule-navbar-panel-0')
    expect(scheduleTabs[1]).toHaveAttribute('aria-controls', 'schedule-navbar-panel-1')
    const details = pane.querySelector('solid-panes-schedule-details')
    const firstInput = details?.shadowRoot?.querySelector<HTMLInputElement>('input[aria-label="eventTitle"]')
    expect(scheduleTabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(firstInput).not.toBeNull()
    if (!firstInput) throw new Error('First form is missing')
    const sections = () => pane.querySelectorAll<HTMLElement>('[role="tabpanel"]')
    expect(sections()).toHaveLength(3)
    expect(sections()[0].id).toBe('schedule-navbar-panel-0')
    expect(sections()[0]).toHaveAttribute('aria-labelledby', scheduleTabs[0].id)
    expect(details?.parentElement).toBe(sections()[0])
    expect(details).not.toHaveAttribute('role')
    expect(details?.shadowRoot?.querySelector('slot')).toBeNull()
    expect(sections()[0].shadowRoot?.querySelectorAll('header')).toHaveLength(1)
    expect(sections()[0].shadowRoot?.querySelector('h3')).toHaveTextContent('Event details')
    expect(sections()[0].shadowRoot?.querySelector('p')).toHaveTextContent('Add the details about your event.')
    expect(sections()[0].shadowRoot?.querySelector('h3')?.parentElement).toBe(
      sections()[0].shadowRoot?.querySelector('p')?.parentElement
    )
    expect(sections()[0]).not.toHaveAttribute('hidden')
    expect(sections()[1]).toHaveAttribute('hidden')
    expect(sections()[2]).toHaveAttribute('hidden')
    expect(sections()[1].querySelector('solid-panes-schedule-time-proposals')).not.toBeNull()
    expect(sections()[2].querySelector('solid-panes-schedule-invitees')).not.toBeNull()
    firstInput.value = 'Draft'

    scheduleTabs[1].click()
    await vi.waitFor(() => expect(scheduleTabs[1]).toHaveAttribute('aria-selected', 'true'))
    expect(scheduleTabs[0]).toHaveAttribute('aria-selected', 'false')
    expect(scheduleTabs[0]).toHaveAttribute('tabindex', '-1')
    expect(sections()[0]).toHaveAttribute('hidden')
    expect(sections()[1]).not.toHaveAttribute('hidden')
    expect(sections()[2]).toHaveAttribute('hidden')
    expect(pane.querySelectorAll('[role="tabpanel"]:not([hidden])')).toHaveLength(1)
    expect(pane.querySelector('[role="tabpanel"]:not([hidden])')).toHaveAttribute(
      'aria-labelledby',
      scheduleTabs[1].id
    )
    expect(sections()[1].querySelector('solid-panes-schedule-time-proposals')
      ?.shadowRoot?.querySelector('input[aria-label="AllDayForm2"]')).not.toBeNull()

    scheduleTabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    await vi.waitFor(() => expect(scheduleTabs[0]).toHaveAttribute('aria-selected', 'true'))
    expect(document.activeElement).toBe(scheduleTabs[0])
    expect(pane.querySelectorAll('[role="tabpanel"]:not([hidden])')).toHaveLength(1)
    expect(details?.closest('[role="tabpanel"]')).not.toHaveAttribute('hidden')
    expect(details?.shadowRoot?.querySelector<HTMLInputElement>('input[aria-label="eventTitle"]')).toBe(firstInput)
    expect(firstInput.value).toBe('Draft')
  })

  it('does not open an incomplete poll', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))

    const pane = schedulePane.render(sym('https://pod.example/poll/index.ttl#this'), {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    const navbar = () => pane.querySelector('solid-panes-schedule-navbar')
    const tabs = () => navbar()?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    await vi.waitFor(() => expect(navbar()).not.toBeNull())
    await vi.waitFor(() => {
      const scheduleTabs = tabs()
      expect(scheduleTabs).not.toBeUndefined()
      expect(scheduleTabs).toHaveLength(3)
    })

    tabs()?.[2]?.click()
    const doneButton = pane.querySelector('solid-panes-schedule-header')
      ?.shadowRoot?.querySelector<HTMLElement>('solid-ui-button')
    expect(doneButton).not.toBeNull()
    expect(doneButton).toHaveAttribute('disabled')
  })

  it('uses the current proposal form for Add more after changing all-day mode', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.fetcher, 'refresh').mockImplementation((_doc, callback) => {
      if (callback) Reflect.apply(callback, null, [true, '', new Response(null, { headers: { ETag: '"draft"' } })])
    })
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, onUpdated) => {
      onUpdated?.('', true, '')
    })
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    const addProposal = vi.fn()
    vi.spyOn(widgets, 'appendForm').mockImplementation((dom, container, _options, _subject, form) => {
      if (form.value.endsWith('#eventType')) {
        const button = dom.createElement('button') as HTMLButtonElement & {
          state: boolean
          newState?: boolean
        }
        button.state = true
        button.addEventListener('click', () => { button.newState = false })
        container.appendChild(button)
      } else if (form.value.endsWith('#AllDayForm2') || form.value.endsWith('#NotAllDayForm2')) {
        const row = container.appendChild(dom.createElement('div'))
        const value = row.appendChild(dom.createElement('div'))
        value.className = 'formFieldValue'
        const input = value.appendChild(dom.createElement('input'))
        input.type = 'date'
        input.setAttribute('aria-label', form.value.split('#')[1])
        const generatedAdd = container.appendChild(dom.createElement('div'))
        const icon = generatedAdd.appendChild(dom.createElement('img'))
        icon.src = 'https://example.test/noun_19460_green.svg'
        generatedAdd.addEventListener('click', () => {
          addProposal(form.value)
          const addedRow = container.appendChild(dom.createElement('div'))
          const addedValue = addedRow.appendChild(dom.createElement('div'))
          addedValue.className = 'formFieldValue'
          const addedInput = addedValue.appendChild(dom.createElement('input'))
          addedInput.type = 'date'
        })
      }
      return container
    })

    const pane = schedulePane.render(sym('https://pod.example/poll/index.ttl#this'), {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    const proposals = () => pane.querySelector('solid-panes-schedule-time-proposals')?.shadowRoot
    await vi.waitFor(() => expect(proposals()?.querySelector('input')).toHaveAttribute('aria-label', 'AllDayForm2'))
    expect(proposals()?.querySelector('.schedule-pane__time-proposals-label')).toBeNull()
    const timeProposals = proposals()?.querySelector('.schedule-pane__time-proposals-form')
    expect(timeProposals).toBeTruthy()
    expect(timeProposals?.querySelector('.schedule-pane__time-proposal')).toBeTruthy()
    const section = pane.querySelector('solid-panes-schedule-time-proposals')?.parentElement
    const generatedAdd = () => proposals()?.querySelector('img[src*="noun_19460_green"]')?.parentElement
    const add = section?.shadowRoot?.querySelector<HTMLElement>('solid-ui-button[aria-label="Add more time proposals"]')
    expect(add).not.toBeNull()
    expect(generatedAdd()).toHaveClass('schedule-pane__section-generated-add')
    expect(generatedAdd()).toHaveAttribute('aria-hidden', 'true')
    add?.click()
    expect(addProposal.mock.calls[0][0]).toContain('#AllDayForm2')
    await vi.waitFor(() => expect(proposals()?.querySelectorAll('.schedule-pane__time-proposal')).toHaveLength(2))

    const allDay = pane.querySelector('solid-panes-schedule-details')?.shadowRoot
      ?.querySelector<HTMLButtonElement>('.all-day button')
    expect(allDay).not.toBeNull()
    allDay?.click()
    await vi.waitFor(() => expect(proposals()?.querySelector('input')).toHaveAttribute('aria-label', 'NotAllDayForm2'))
    await vi.waitFor(() => expect(section?.shadowRoot?.querySelector('p')).toHaveTextContent('Suggest possible times.'))
    expect(generatedAdd()).toHaveClass('schedule-pane__section-generated-add')
    expect(generatedAdd()).toHaveAttribute('aria-hidden', 'true')
    add?.click()
    expect(addProposal).toHaveBeenCalledTimes(2)
    expect(addProposal.mock.calls[1][0]).toContain('#NotAllDayForm2')
    await vi.waitFor(() => expect(proposals()?.querySelectorAll('.schedule-pane__time-proposal')).toHaveLength(2))
  })

  it('styles new time proposals after the component is reconnected', async () => {
    vi.spyOn(widgets, 'appendForm').mockImplementation((dom, container) => {
      const form = container.appendChild(dom.createElement('div'))
      const rows = form.appendChild(dom.createElement('div'))
      const addRow = () => {
        const row = rows.appendChild(dom.createElement('div'))
        const value = row.appendChild(dom.createElement('div'))
        value.className = 'formFieldValue'
        value.appendChild(dom.createElement('input')).type = 'date'
      }
      addRow()
      const addControl = form.appendChild(dom.createElement('div'))
      addControl.appendChild(dom.createElement('img')).src = 'https://example.test/noun_19460_green.svg'
      addControl.addEventListener('click', addRow)
      return form
    })

    const proposals = new ScheduleTimeProposals()
    proposals.form = {
      subject: sym('https://example.test/details.ttl#event'),
      document: sym('https://example.test/details.ttl'),
      allDayDefinition: sym('https://example.test/forms.ttl#AllDayForm2'),
      notAllDayDefinition: sym('https://example.test/forms.ttl#NotAllDayForm2'),
      onError: vi.fn()
    }
    document.body.appendChild(proposals)
    await proposals.updateComplete

    proposals.remove()
    document.body.appendChild(proposals)
    proposals.activateAddControl()

    await vi.waitFor(() => {
      expect(proposals.shadowRoot?.querySelectorAll('.schedule-pane__time-proposal')).toHaveLength(2)
    })
  })

  it('renders saved times and annotates rows added by the Solid UI form', async () => {
    const formDocument = sym('https://example.test/schedule-form.ttl')
    const detailsDocument = sym('https://example.test/schedule-details.ttl')
    const form = sym(formDocument.uri + '#times')
    const field = sym(formDocument.uri + '#time')
    const subject = sym(detailsDocument.uri + '#event')
    const firstOption = sym(detailsDocument.uri + '#first')
    const secondOption = sym(detailsDocument.uri + '#second')
    const realSolidUI = await vi.importActual<typeof import('solid-ui')>('solid-ui')
    vi.spyOn(widgets, 'appendForm').mockImplementation(realSolidUI.widgets.appendForm)
    vi.spyOn(sharedStore.updater, 'editable').mockReturnValue(true)
    vi.spyOn(sharedStore.updater, 'update').mockImplementation(async (_deletes, inserts) => {
      for (const statement of inserts) {
        sharedStore.add(statement.subject, statement.predicate, statement.object, statement.why)
      }
    })
    sharedStore.add(form, ns.rdf('type'), ns.ui('Multiple'), formDocument)
    sharedStore.add(form, ns.ui('property'), ns.sched('option'), formDocument)
    sharedStore.add(form, ns.ui('part'), field, formDocument)
    sharedStore.add(field, ns.rdf('type'), ns.ui('DateTimeField'), formDocument)
    sharedStore.add(field, ns.ui('property'), ns.cal('dtstart'), formDocument)
    sharedStore.add(subject, ns.sched('option'), firstOption, detailsDocument)
    sharedStore.add(subject, ns.sched('option'), secondOption, detailsDocument)
    sharedStore.add(firstOption, ns.cal('dtstart'), literal('2026-12-12T16:00', ns.xsd('dateTime')), detailsDocument)
    sharedStore.add(secondOption, ns.cal('dtstart'), literal('2026-12-14T18:00', ns.xsd('dateTime')), detailsDocument)

    try {
      const proposals = new ScheduleTimeProposals()
      proposals.allDay = false
      proposals.form = {
        subject,
        document: detailsDocument,
        allDayDefinition: form,
        notAllDayDefinition: form,
        onError: vi.fn()
      }
      document.body.appendChild(proposals)
      await proposals.updateComplete
      const inputs = () => proposals.shadowRoot?.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')
      expect(Array.from(inputs() ?? [], input => input.value)).toEqual([
        '2026-12-12T16:00', '2026-12-14T18:00'
      ])
      proposals.activateAddControl()
      await vi.waitFor(() => {
        expect(inputs()).toHaveLength(3)
        expect(proposals.shadowRoot?.querySelectorAll('.schedule-pane__time-proposal')).toHaveLength(3)
      })
    } finally {
      sharedStore.removeMatches(undefined, undefined, undefined, formDocument)
      sharedStore.removeMatches(undefined, undefined, undefined, detailsDocument)
    }
  })

  it('labels existing and newly added author fields and supports keyboard adding', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    vi.spyOn(widgets, 'appendForm').mockImplementation((_dom, container, _options, _subject, form) => {
      if (!form.value.endsWith('#eventAuthor')) return container
      const authors = container.appendChild(document.createElement('div'))
      const body = authors.appendChild(document.createElement('div'))
      const addRow = () => {
        const row = body.appendChild(document.createElement('div'))
        for (const label of ['Name', 'email']) {
          const field = row.appendChild(document.createElement('div'))
          field.className = 'formFieldName'
          field.textContent = label
          const value = row.appendChild(document.createElement('div'))
          value.className = 'formFieldValue'
          value.appendChild(document.createElement('input'))
        }
      }
      addRow()
      const add = authors.appendChild(document.createElement('div'))
      add.textContent = 'Add author'
      const addIcon = add.appendChild(document.createElement('img'))
      addIcon.src = 'https://solidos.github.io/solid-ui/src/icons/noun_19460_green.svg'
      add.addEventListener('click', addRow)
      return authors
    })

    const pane = schedulePane.render(sym('https://pod.example/poll/index.ttl#this'), {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    const details = () => pane.querySelector('solid-panes-schedule-details')?.shadowRoot
    await vi.waitFor(() => expect(details()?.querySelector('input[aria-label="Author name"]')).toBeTruthy())

    expect(details()?.querySelector('h4')).toHaveTextContent('Event authors')
    const add = details()?.querySelector<HTMLElement>('solid-ui-button[aria-label="Add more authors"]')
    expect(add).toHaveAttribute('variant', 'tertiary')
    expect(add).toHaveTextContent('Add more')
    expect(details()?.querySelectorAll('input[aria-label="Author name"]')).toHaveLength(1)
    expect(details()?.querySelector('input[aria-label="Author name"]')).toHaveAttribute('placeholder', 'Author name')
    expect(details()?.querySelector('input[aria-label="Author email"]')).toHaveAttribute('placeholder', 'Author email')
    add?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => {
      expect(details()?.querySelectorAll('input[aria-label="Author name"]')).toHaveLength(2)
      expect(details()?.querySelectorAll('input[aria-label="Author email"]')).toHaveLength(2)
    })
  })

  it('keeps poll actions in the results header', async () => {
    const pollResults = new SchedulePollResults()
    document.body.appendChild(pollResults)
    await pollResults.updateComplete

    expect(pollResults.shadowRoot?.querySelector('.schedule-poll-results__header .schedule-poll-results__actions')).not.toBeNull()
    expect(pollResults.shadowRoot?.querySelector('.schedule-poll-results__content')).not.toBeNull()
  })

  it('saves the all-day setting and normalized proposal dates together', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    const option = sym(subject.doc().uri + '#option')
    store.add(subject, ns.sched('allDay'), literal('true', ns.xsd('boolean')), subject.doc())
    store.add(subject, ns.sched('option'), option, subject.doc())
    store.add(option, ns.cal('dtstart'), literal('2026-12-12', ns.xsd('date')), subject.doc())
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.fetcher, 'refresh').mockImplementation((_doc, callback) => {
      if (callback) Reflect.apply(callback, null, [true, '', new Response(null, { headers: { ETag: '"draft"' } })])
    })
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    const update = vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, onUpdated) => {
      onUpdated?.('', false, '', Object.assign(new Error('Web error: 412'), {
        response: new Response(null, { status: 412 })
      }))
    })
    const pane = schedulePane.render(subject, {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    await vi.waitFor(() => expect(pane.querySelector('solid-panes-schedule-details')?.shadowRoot?.querySelector('.all-day button')).toBeTruthy())
    pane.querySelector('solid-panes-schedule-details')?.shadowRoot?.querySelector<HTMLButtonElement>('.all-day button')?.click()
    await vi.waitFor(() => expect(update).toHaveBeenCalledOnce())
    const [deletes, inserts] = update.mock.calls[0]
    expect(update.mock.calls[0][4]?.headers).toEqual({ 'If-Match': '"draft"' })
    expect(deletes).toHaveLength(2)
    expect(inserts).toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: ns.sched('allDay'), object: literal('false', ns.xsd('boolean')) }),
      expect.objectContaining({ predicate: ns.cal('dtstart'), object: literal('2026-12-12T00:00:00', ns.xsd('dateTime')) })
    ]))
    expect(store.anyValue(option, ns.cal('dtstart'))).toBe('2026-12-12')
    await vi.waitFor(() => expect(pane.querySelector('solid-ui-error-state')).toHaveAttribute(
      'message', 'The poll changed while saving. Reload before trying to change the all-day setting.'
    ))
    expect(pane.querySelector('solid-panes-schedule-details')?.shadowRoot?.querySelector('.all-day button')).toHaveAttribute('aria-pressed', 'true')
  })

  it('switches between timed and all-day proposals before publication', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    const option = sym(subject.doc().uri + '#option')
    store.add(subject, ns.sched('allDay'), literal('false', ns.xsd('boolean')), subject.doc())
    store.add(subject, ns.sched('option'), option, subject.doc())
    store.add(option, ns.cal('dtstart'), literal('2026-12-12T16:00', ns.xsd('dateTime')), subject.doc())
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    const refresh = vi.spyOn(store.fetcher, 'refresh').mockImplementation((_doc, callback) => {
      if (callback) Reflect.apply(callback, null, [true, '', new Response(null, { headers: { ETag: '"draft"' } })])
    })
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    const update = vi.spyOn(store.updater, 'update').mockImplementation((deletes, inserts, onUpdated) => {
      for (const statement of deletes) store.removeStatement(statement)
      for (const statement of inserts) store.add(statement.subject, statement.predicate, statement.object, statement.why)
      onUpdated?.('', true, '')
    })

    const pane = schedulePane.render(subject, {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    const toggle = () => pane.querySelector('solid-panes-schedule-details')?.shadowRoot
      ?.querySelector<HTMLButtonElement>('.all-day button')
    await vi.waitFor(() => expect(toggle()).toHaveAttribute('aria-pressed', 'false'))

    toggle()?.click()
    await vi.waitFor(() => expect(toggle()).toHaveAttribute('aria-pressed', 'true'))
    expect(store.each(subject, ns.sched('allDay'), undefined, subject.doc())).toEqual([literal('true', ns.xsd('boolean'))])
    expect(store.any(option, ns.cal('dtstart'), undefined, subject.doc())).toEqual(literal('2026-12-12', ns.xsd('date')))

    toggle()?.click()
    await vi.waitFor(() => expect(toggle()).toHaveAttribute('aria-pressed', 'false'))
    expect(store.each(subject, ns.sched('allDay'), undefined, subject.doc())).toEqual([literal('false', ns.xsd('boolean'))])
    expect(store.any(option, ns.cal('dtstart'), undefined, subject.doc())).toEqual(literal('2026-12-12T00:00:00', ns.xsd('dateTime')))
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(refresh.mock.calls.map(([doc]) => doc)).toEqual([subject.doc(), subject.doc()])
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('locks the all-day toggle if a stale draft has been published', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    store.add(subject, ns.sched('allDay'), literal('false', ns.xsd('boolean')), subject.doc())
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.fetcher, 'refresh').mockImplementation((_doc, callback) => {
      store.add(subject, ns.sched('ready'), literal('2026-12-12T10:00:00Z', ns.xsd('dateTime')), subject.doc())
      if (callback) Reflect.apply(callback, null, [true, '', new Response(null, { headers: { ETag: '"published"' } })])
    })
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    const update = vi.spyOn(store.updater, 'update')
    const pane = schedulePane.render(subject, {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    const toggle = () => pane.querySelector('solid-panes-schedule-details')?.shadowRoot
      ?.querySelector<HTMLButtonElement>('.all-day button')
    await vi.waitFor(() => expect(toggle()).toHaveAttribute('aria-pressed', 'false'))

    toggle()?.click()
    await vi.waitFor(() => expect(pane.querySelector('solid-ui-error-state')).toHaveAttribute(
      'message', 'The all-day setting cannot be changed after the poll is published.'
    ))
    expect(toggle()).toHaveAttribute('aria-pressed', 'false')
    expect(toggle()).toBeDisabled()
    expect(update).not.toHaveBeenCalled()
  })

  it('does not switch when publication cannot be checked', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    store.add(subject, ns.sched('allDay'), literal('false', ns.xsd('boolean')), subject.doc())
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.fetcher, 'refresh').mockImplementation((_doc, callback) => {
      if (callback) Reflect.apply(callback, null, [false, 'Could not load details'])
    })
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    const update = vi.spyOn(store.updater, 'update')
    const pane = schedulePane.render(subject, {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    const toggle = () => pane.querySelector('solid-panes-schedule-details')?.shadowRoot
      ?.querySelector<HTMLButtonElement>('.all-day button')
    await vi.waitFor(() => expect(toggle()).toHaveAttribute('aria-pressed', 'false'))

    toggle()?.click()
    await vi.waitFor(() => expect(pane.querySelector('solid-ui-error-state')).toHaveAttribute(
      'message', 'Could not load details'
    ))
    expect(toggle()).toHaveAttribute('aria-pressed', 'false')
    expect(update).not.toHaveBeenCalled()
  })

  it('does not switch when the server does not provide a strong ETag', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    store.add(subject, ns.sched('allDay'), literal('false', ns.xsd('boolean')), subject.doc())
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.fetcher, 'refresh').mockImplementation((_doc, callback) => {
      if (callback) Reflect.apply(callback, null, [true, '', new Response(null, { headers: { ETag: 'W/"draft"' } })])
    })
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    const update = vi.spyOn(store.updater, 'update')
    const pane = schedulePane.render(subject, {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    const toggle = () => pane.querySelector('solid-panes-schedule-details')?.shadowRoot
      ?.querySelector<HTMLButtonElement>('.all-day button')
    await vi.waitFor(() => expect(toggle()).toHaveAttribute('aria-pressed', 'false'))

    toggle()?.click()
    await vi.waitFor(() => expect(pane.querySelector('solid-ui-error-state')).toHaveAttribute(
      'message', 'Could not safely change the all-day setting: the server did not provide a strong ETag.'
    ))
    expect(toggle()).toHaveAttribute('aria-pressed', 'false')
    expect(update).not.toHaveBeenCalled()
  })

  it('shows a published poll to a respondent without details write access', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    const me = sym('https://pod.example/viewer/profile#me')
    store.add(subject, ns.sched('ready'), literal('true'), subject.doc())
    vi.spyOn(authn, 'checkUser').mockResolvedValue(me)
    vi.spyOn(login, 'ensureLoggedIn').mockImplementation(async context => ({ ...context, me }))
    vi.spyOn(store.updater, 'editable').mockReturnValue(false)
    const fetchSucceeded = true
    const updateSucceeded = true
    const noError = ''
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, callback) => callback?.(fetchSucceeded, noError))
    vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, callback) => callback?.(noError, updateSucceeded, noError))
    const pane = schedulePane.render(subject, {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    await vi.waitFor(() => expect(pane.querySelector('solid-panes-schedule-poll-results')).not.toBeNull())
    const poll = pane.querySelector('solid-panes-schedule-poll-results')
    await vi.waitFor(() => expect(poll?.shadowRoot?.querySelector('[aria-label="Edit poll"]')).toBeNull())
    expect(pane.querySelector('solid-panes-schedule-details')).toBeNull()
  })

  it('reuses the response when context changes during response initialization', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const me = sym('https://pod.example/profile#me')
    const invitation = sym('https://pod.example/poll/details.ttl#event')
    vi.spyOn(login, 'ensureLoggedIn').mockImplementation(async context => ({ ...context, me }))
    vi.spyOn(store.fetcher, 'load').mockResolvedValue(new Response())
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    let finishUpdate: (() => void) | undefined
    const update = vi.spyOn(store.updater, 'update').mockImplementation((_deletes, inserts, onUpdated) => {
      finishUpdate = () => {
        if (Array.isArray(inserts)) store.add(inserts)
        onUpdated?.('', true, '')
      }
    })
    const poll = new SchedulePollResults()
    poll.context = {
      dom: document,
      kb: store,
      invitation,
      subject: invitation,
      resultsDoc: sym('https://pod.example/poll/results.ttl'),
      possibleAvailabilities: [],
      canEdit: true,
      newInstanceButton: () => document.createElement('button'),
      onEdit: vi.fn(),
      onError: vi.fn()
    }
    document.body.appendChild(poll)
    await vi.waitFor(() => expect(update).toHaveBeenCalledOnce())
    const refresh = () => poll.shadowRoot?.querySelector('[aria-label="Refresh responses"]')
    const firstRefresh = refresh()
    expect(firstRefresh).toHaveAttribute('disabled')

    poll.context = { ...poll.context, canEdit: false }
    await poll.updateComplete
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(update).toHaveBeenCalledOnce()

    finishUpdate?.()
    await vi.waitFor(() => {
      expect(refresh()).not.toBe(firstRefresh)
      expect(refresh()).not.toHaveAttribute('disabled')
    })
    expect(update).toHaveBeenCalledOnce()
    const responses = store.each(invitation, ns.sched('response'))
    expect(responses).toHaveLength(1)
    expect(store.holds(responses[0], ns.dc('author'), me)).toBe(true)
    expect(poll.context.onError).not.toHaveBeenCalled()
  })

  it('replaces poll actions on context changes without duplicating refresh controls', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    vi.spyOn(login, 'ensureLoggedIn').mockImplementation(async context => ({
      ...context, me: sym('https://pod.example/profile#me')
    }))
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.fetcher, 'refresh').mockImplementation((_doc, onRefreshed) => onRefreshed?.(true, ''))
    vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, onUpdated) => onUpdated?.('', true, ''))
    const poll = new SchedulePollResults()
    poll.context = {
      dom: document,
      kb: store,
      invitation: sym('https://pod.example/poll/details.ttl#event'),
      subject: sym('https://pod.example/poll/details.ttl#event'),
      resultsDoc: sym('https://pod.example/poll/results.ttl'),
      possibleAvailabilities: [ns.sched('Yes'), ns.sched('No')],
      canEdit: true,
      newInstanceButton: () => document.createElement('button'),
      onEdit: vi.fn(),
      onError: vi.fn()
    }
    document.body.appendChild(poll)
    await vi.waitFor(() => expect(poll.shadowRoot?.querySelectorAll('[aria-label="Refresh responses"]')).toHaveLength(1))
    expect(poll.shadowRoot?.querySelector('[aria-label="Refresh responses"]')).toHaveAttribute('variant', 'ghost')
    poll.shadowRoot?.querySelector<HTMLElement>('[aria-label="Refresh responses"]')?.click()
    await vi.waitFor(() => expect(store.fetcher?.refresh).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(poll.shadowRoot?.querySelectorAll('[aria-label="Refresh responses"]')).toHaveLength(1))
    poll.requestUpdate()
    await poll.updateComplete
    expect(poll.shadowRoot?.querySelectorAll('[aria-label="Refresh responses"]')).toHaveLength(1)
    poll.context = { ...poll.context, canEdit: false }
    await vi.waitFor(() => expect(poll.shadowRoot?.querySelector('[aria-label="Edit poll"]')).toBeNull())
    await vi.waitFor(() => expect(poll.shadowRoot?.querySelectorAll('[aria-label="Refresh responses"]')).toHaveLength(1))
    const content = poll.shadowRoot?.querySelector('.schedule-poll-results__content')
    expect(content?.previousElementSibling).toHaveClass('schedule-poll-results__header')
    const newInstanceButton = vi.fn(() => document.createElement('button'))
    poll.context = { ...poll.context, canEdit: true, newInstanceButton }
    poll.layout = 'mobile'
    await vi.waitFor(() => expect(poll.shadowRoot?.querySelector('[aria-label="Edit poll"]')).toHaveAttribute('variant', 'ghost'))
    const editButton = poll.shadowRoot?.querySelector('[aria-label="Edit poll"]')
    expect(editButton?.textContent?.trim()).toBe('')
    expect(editButton?.querySelector('icon-lucide-square-pen')).toHaveAttribute('slot', 'icon')
    expect(newInstanceButton).toHaveBeenLastCalledWith('mobile')
    expect(poll.shadowRoot?.querySelectorAll('.schedule-poll-results__actions [aria-label="Edit poll"]')).toHaveLength(1)
  })

  it('opens results only once per click after repeatedly editing the poll', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    store.add(subject, ns.sched('ready'), literal('true'), subject.doc())
    store.add(subject, ns.cal('summary'), literal('Test poll'), subject.doc())
    const organizerOne = sym(subject.doc().uri + '#organizer-one')
    const organizerTwo = sym(subject.doc().uri + '#organizer-two')
    const unnamedOrganizer = sym(subject.doc().uri + '#unnamed-organizer')
    store.add(subject, ns.dc('author'), organizerOne, subject.doc())
    store.add(subject, ns.dc('author'), organizerTwo, subject.doc())
    store.add(subject, ns.dc('author'), unnamedOrganizer, subject.doc())
    store.add(organizerOne, ns.foaf('name'), literal('Sharon'), subject.doc())
    store.add(organizerTwo, ns.foaf('name'), literal('Alex'), subject.doc())
    for (const day of ['12', '14']) {
      const option = sym(subject.doc().uri + '#option' + day)
      store.add(subject, ns.sched('option'), option, subject.doc())
      store.add(option, ns.cal('dtstart'), literal('2026-12-' + day, ns.xsd('date')), subject.doc())
    }
    const invitee = sym(subject.doc().uri + '#invitee')
    store.add(subject, ns.sched('invitee'), invitee, subject.doc())
    store.add(invitee, ns.foaf('mbox'), sym('mailto:guest@example.test'), subject.doc())
    const fetched = vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, onUpdated) => onUpdated?.('', true, ''))
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    vi.mocked(login.ensureLoggedIn).mockImplementation(async context => ({ ...context, me: sym('https://pod.example/profile#me') }))
    vi.mocked(login.newAppInstance).mockImplementation(() => document.createElement('button'))
    const pane = schedulePane.render(subject, {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    for (let cycle = 0; cycle < 3; cycle++) {
      const results = () => pane.querySelector('solid-panes-schedule-poll-results')?.shadowRoot
      await vi.waitFor(() => expect(results()?.querySelector('[aria-label="Edit poll"]')).toBeTruthy())
      results()?.querySelector<HTMLElement>('[aria-label="Edit poll"]')?.click()
      const navbar = pane.querySelector('solid-panes-schedule-navbar')
      await vi.waitFor(() => expect(navbar?.querySelectorAll('[role="tab"]')).toHaveLength(3))
      navbar?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[2].click()
      const previewButton = () => pane.querySelector('solid-panes-schedule-header')
        ?.shadowRoot?.querySelector<HTMLElement>('solid-ui-button[aria-label="Preview poll"]')
      await vi.waitFor(() => expect(previewButton()).not.toBeNull())
      expect(previewButton()).not.toHaveAttribute('disabled')
      const header = pane.querySelector('solid-panes-schedule-header') as ScheduleHeader
      fetched.mockClear()
      previewButton()?.click()
      await vi.waitFor(() => expect(results()?.querySelector('.schedule-poll-results__response-matrix')).toBeTruthy())
      expect(results()?.querySelector('[data-poll-organizer]')).toHaveTextContent('Organized by Sharon, Alex')
      expect(fetched.mock.calls.filter(([uri]) => uri === 'https://pod.example/poll/results.ttl')).toHaveLength(1)
      expect(results()?.querySelectorAll('[aria-label="Refresh responses"]')).toHaveLength(1)
      const updateOldHeader = vi.spyOn(header, 'previewDisabled', 'set')
      pane.querySelector('.schedule-pane__main-cell')?.dispatchEvent(new Event('input', { bubbles: true }))
      await Promise.resolve()
      expect(updateOldHeader).not.toHaveBeenCalled()
    }
  })

  it('provides an explicit prompt for unselected availability', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    const option = sym(subject.doc().uri + '#option')
    const laterOption = sym(subject.doc().uri + '#later-option')
    const time = literal('2026-12-12T10:30:00', ns.xsd('dateTime'))
    const me = sym('https://pod.example/profile#me')
    store.add(subject, ns.sched('allDay'), literal('false'), subject.doc())
    store.add(subject, ns.sched('durationInMinutes'), literal('30'), subject.doc())
    store.add(subject, ns.sched('option'), laterOption, subject.doc())
    store.add(laterOption, ns.cal('dtstart'), literal('2026-12-14T10:30:00', ns.xsd('dateTime')), subject.doc())
    store.add(subject, ns.sched('option'), option, subject.doc())
    store.add(option, ns.cal('dtstart'), time, subject.doc())
    store.add(me, ns.foaf('name'), literal('Sharon'), me.doc())
    store.add(me, ns.foaf('mbox'), sym('mailto:sharon@example.test'), me.doc())
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, onUpdated) => onUpdated?.('', true, ''))
    vi.mocked(login.ensureLoggedIn).mockImplementation(async context => ({ ...context, me }))
    const poll = new SchedulePollResults()
    poll.context = {
      dom: document,
      kb: store,
      invitation: subject,
      subject,
      resultsDoc: sym('https://pod.example/poll/results.ttl'),
      possibleAvailabilities: [ns.sched('Yes'), ns.sched('No')],
      canEdit: false,
      newInstanceButton: () => document.createElement('button'),
      onEdit: vi.fn(),
      onError: vi.fn()
    }
    document.body.appendChild(poll)
    const combobox = await vi.waitFor(() => {
      const element = poll.shadowRoot?.querySelector('solid-ui-combobox')
      if (!element) throw new Error('Availability combobox is missing')
      return element
    })
    expect(combobox).toHaveAttribute('placeholder', 'Select your availability')
    expect(combobox).toHaveAttribute('aria-label', 'Select your availability')
    const pollHeader = poll.shadowRoot?.querySelector('header')
    expect(pollHeader).toHaveTextContent('30 minutes')
    expect(pollHeader).not.toHaveTextContent(/\b\d+\s+(?:options?|people|person)\b/i)
    expect(poll.shadowRoot?.querySelector('.schedule-poll-results__matrix-date')).toHaveTextContent('10:30 AM')
    expect(poll.shadowRoot?.querySelectorAll('.schedule-poll-results__matrix-date')[0]).toHaveTextContent('Dec 12')
    expect(poll.shadowRoot?.querySelectorAll('.schedule-poll-results__matrix-date')[1]).toHaveTextContent('Dec 14')
    expect(poll.shadowRoot?.querySelector('.schedule-poll-results__person-avatar')).toHaveTextContent('S')
    expect(poll.shadowRoot?.querySelector('.schedule-poll-results__person-name')).toHaveTextContent('Sharon')
    expect(poll.shadowRoot?.querySelector('.schedule-poll-results__person-email')).toHaveTextContent('sharon@example.test')
    expect(poll.shadowRoot?.querySelectorAll('.schedule-poll-results__response-matrix solid-ui-combobox')).toHaveLength(2)
    await (combobox as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete
    const comboboxInput = combobox.shadowRoot?.querySelector<HTMLInputElement>('input')
    expect(combobox.querySelectorAll('solid-ui-combobox-option')).toHaveLength(2)
    combobox.shadowRoot?.querySelectorAll<HTMLElement>('[role="option"]').forEach(option => {
      option.scrollIntoView = vi.fn()
    })
    comboboxInput?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }))
    await vi.waitFor(() => expect(comboboxInput).toHaveAttribute('aria-expanded', 'true'))
    expect(combobox.shadowRoot?.querySelectorAll('[role="option"]')).toHaveLength(2)
  })

  it('renders mobile option cards with response chips and syncs availability with the table', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    const resultsDoc = sym('https://pod.example/poll/results.ttl')
    const option = sym(subject.doc().uri + '#option')
    const time = literal('2026-12-12T10:30:00', ns.xsd('dateTime'))
    const me = sym('https://pod.example/profile#me')
    const guest = sym('https://guest.example/profile#me')
    const guestInvite = sym('mailto:guest@example.test')
    const silent = sym('https://silent.example/profile#me')
    const guestResponse = sym(resultsDoc.uri + '#guest')
    const guestCell = sym(resultsDoc.uri + '#guest-cell')
    store.add(subject, ns.sched('option'), option, subject.doc())
    store.add(option, ns.cal('dtstart'), time, subject.doc())
    store.add(subject, ns.sched('invitee'), silent, subject.doc())
    store.add(silent, ns.foaf('mbox'), sym('mailto:silent@example.test'), subject.doc())
    store.add(subject, ns.sched('invitee'), guestInvite, subject.doc())
    store.add(guestInvite, ns.foaf('mbox'), guestInvite, subject.doc())
    store.add(subject, ns.sched('response'), guestResponse, resultsDoc)
    store.add(guestResponse, ns.dc('author'), guest, resultsDoc)
    store.add(guestResponse, ns.sched('cell'), guestCell, resultsDoc)
    store.add(guestCell, ns.cal('dtstart'), time, resultsDoc)
    store.add(guestCell, ns.sched('availabilty'), ns.sched('Yes'), resultsDoc)
    let finishGuestProfile!: (response: Response) => void
    const guestProfile = new Promise<Response>(resolve => { finishGuestProfile = resolve })
    const pendingProfile = new Promise<Response>(() => {})
    vi.spyOn(store.fetcher, 'load').mockImplementation(doc =>
      !Array.isArray(doc) && (typeof doc === 'string' ? doc : doc.value) === guest.doc().uri ? guestProfile : pendingProfile
    )
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, onUpdated) => onUpdated?.('', true, ''))
    vi.mocked(login.ensureLoggedIn).mockImplementation(async context => ({ ...context, me }))
    const poll = new SchedulePollResults()
    poll.layout = 'mobile'
    poll.context = {
      dom: document,
      kb: store,
      invitation: subject,
      subject,
      resultsDoc,
      possibleAvailabilities: [ns.sched('Yes'), ns.sched('No')],
      canEdit: false,
      newInstanceButton: () => document.createElement('button'),
      onEdit: vi.fn(),
      onError: vi.fn()
    }
    document.body.appendChild(poll)
    const card = await vi.waitFor(() => {
      const element = poll.shadowRoot?.querySelector('.schedule-poll-results__option-card')
      if (!element) throw new Error('Option card is missing')
      return element
    })
    expect(poll).toHaveAttribute('layout', 'mobile')
    expect(card.querySelector('h3')).toHaveTextContent('Option 1')
    const chips = [...card.querySelectorAll<HTMLElement>('.schedule-poll-results__availability-chip')]
    expect(chips.map(chip => [chip.dataset.availability, chip.textContent])).toEqual(expect.arrayContaining([
      ['yes', expect.stringMatching(/yes/i)],
      ['none', 'No response']
    ]))
    const cardSelect = card.querySelector<HTMLElement & { value: string }>('solid-ui-combobox')
    const tableSelect = poll.shadowRoot?.querySelector<HTMLElement & { value: string }>('.schedule-poll-results__response-matrix solid-ui-combobox')
    expect(cardSelect).toHaveAttribute('aria-label', expect.stringContaining('Your availability for option 1'))
    cardSelect?.dispatchEvent(new CustomEvent('change', { detail: { option: { value: ns.sched('No').uri } } }))
    expect(tableSelect?.value).toBe(ns.sched('No').uri)
    expect(card).toHaveTextContent('guest@example.test')

    store.add(guest, ns.foaf('name'), literal('Guest Name'), guest.doc())
    store.add(guest, ns.foaf('mbox'), guestInvite, guest.doc())
    finishGuestProfile(new Response())
    await vi.waitFor(() => expect(card).toHaveTextContent('Guest Name'))
    expect(card.querySelectorAll('.schedule-poll-results__option-card-responses li')).toHaveLength(2)
    expect(card.querySelector('solid-ui-combobox')).toBe(cardSelect)
    expect(tableSelect?.value).toBe(ns.sched('No').uri)
  })

  it('does not create an anonymous response or ask for a respondent name', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const ensureLoggedIn = vi.spyOn(login, 'ensureLoggedIn').mockImplementation(async context => ({
      ...context,
      me: undefined
    }))
    const update = vi.spyOn(store.updater, 'update')
    const onError = vi.fn()
    const poll = new SchedulePollResults()
    poll.context = {
      dom: document,
      kb: store,
      invitation: sym('https://pod.example/poll/details.ttl#event'),
      subject: sym('https://pod.example/poll/details.ttl#event'),
      resultsDoc: sym('https://pod.example/poll/results.ttl'),
      possibleAvailabilities: [ns.sched('Yes'), ns.sched('No')],
      canEdit: false,
      newInstanceButton: () => document.createElement('button'),
      onEdit: vi.fn(),
      onError
    }

    document.body.appendChild(poll)

    await vi.waitFor(() => expect(ensureLoggedIn).toHaveBeenCalled())
    expect(update).not.toHaveBeenCalled()
    expect(poll.shadowRoot?.querySelector('.schedule-poll-results__response-matrix')).toBeNull()
    expect(poll.shadowRoot?.querySelector('input')).toBeNull()
    expect(onError).not.toHaveBeenCalled()
  })

  it('uses the logged-in WebID as the response author', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const me = sym('https://pod.example/profile#me')
    vi.spyOn(login, 'ensureLoggedIn').mockImplementation(async context => ({
      ...context,
      me
    }))
    const inserted: ReturnType<typeof st>[] = []
    vi.spyOn(store.updater, 'update').mockImplementation((_deletes, inserts, onUpdated) => {
      inserted.push(...inserts)
      onUpdated?.('', true, '')
    })
    const poll = new SchedulePollResults()
    poll.context = {
      dom: document,
      kb: store,
      invitation: sym('https://pod.example/poll/details.ttl#event'),
      subject: sym('https://pod.example/poll/details.ttl#event'),
      resultsDoc: sym('https://pod.example/poll/results.ttl'),
      possibleAvailabilities: [],
      canEdit: false,
      newInstanceButton: () => document.createElement('button'),
      onEdit: vi.fn(),
      onError: vi.fn()
    }

    document.body.appendChild(poll)

    await vi.waitFor(() => expect(inserted.some(statement =>
      statement.predicate.sameTerm(ns.dc('author')) &&
      statement.object.sameTerm(me)
    )).toBe(true))
    expect(poll.shadowRoot?.querySelector('input')).toBeNull()
  })
})
