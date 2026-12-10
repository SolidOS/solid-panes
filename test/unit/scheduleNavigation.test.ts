import { afterEach, describe, expect, it, vi } from 'vitest'
import { Fetcher, graph, literal, sym, UpdateManager } from 'rdflib'
import { authn } from 'solid-logic'
import { login, matrix, ns, widgets } from 'solid-ui'
import { schedulePane } from '../../src/schedule/schedulePane'
import SchedulePollResults from '../../src/schedule/components/schedule-poll-results/SchedulePollResults'
import type ScheduleHeader from '../../src/schedule/components/schedule-header/ScheduleHeader'

vi.mock('solid-ui', async importOriginal => {
  const original = await importOriginal<typeof import('solid-ui')>()
  return {
    ...original,
    widgets: { ...original.widgets, appendForm: vi.fn() },
    login: { ...original.login, ensureLoggedIn: vi.fn(), newAppInstance: vi.fn() },
    matrix: { ...original.matrix, matrixForQuery: vi.fn() }
  }
})

describe('schedule setup navigation', () => {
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
    const tabs = () => navbar()?.shadowRoot?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    await vi.waitFor(() => expect(navbar()).not.toBeNull())
    await vi.waitFor(() => {
      const scheduleTabs = tabs()
      expect(scheduleTabs).not.toBeUndefined()
      expect(scheduleTabs).toHaveLength(3)
    })

    const headerComponent = pane.querySelector('solid-panes-schedule-header')
    const title = headerComponent?.shadowRoot?.querySelector('h2')
    const header = headerComponent?.shadowRoot?.querySelector('header')
    const scheduleTabs = tabs()
    expect(title).toHaveTextContent('Schedule an Event')
    expect(header?.querySelector('icon-lucide-calendar-check-2')).toHaveAttribute('aria-hidden', 'true')
    expect(header).toContainElement(title)
    expect(title?.parentElement).toBe(header?.querySelector('p')?.parentElement)
    expect(headerComponent?.nextElementSibling).toBe(navbar())
    const previewButton = Array.from(
      headerComponent?.shadowRoot?.querySelectorAll('solid-ui-button') ?? []
    ).find(button => button.textContent?.includes('Preview poll'))
    expect(previewButton).not.toBeNull()
    expect(previewButton?.querySelector('icon-lucide-eye')).not.toBeNull()
    expect(scheduleTabs).toHaveLength(3)
    if (!scheduleTabs) throw new Error('Schedule tabs are missing')
    const details = pane.querySelector('solid-panes-schedule-details')
    const firstInput = details?.shadowRoot?.querySelector<HTMLInputElement>('input[aria-label="eventTitle"]')
    expect(scheduleTabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(firstInput).not.toBeNull()
    if (!firstInput) throw new Error('First form is missing')
    const sections = () => pane.querySelectorAll<HTMLElement>('[role="tabpanel"]')
    expect(sections()).toHaveLength(3)
    expect(details?.parentElement).toBe(sections()[0])
    expect(details).not.toHaveAttribute('role')
    expect(details?.shadowRoot?.querySelector('slot')).toBeNull()
    expect(sections()[0].shadowRoot?.querySelectorAll('header')).toHaveLength(1)
    expect(sections()[0].shadowRoot?.querySelector('h3')).toHaveTextContent('Event details')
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
    expect(pane.querySelector('input[aria-label="AllDayForm2"]')).not.toBeNull()

    scheduleTabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    await vi.waitFor(() => expect(scheduleTabs[0]).toHaveAttribute('aria-selected', 'true'))
    expect(navbar()?.shadowRoot?.activeElement).toBe(scheduleTabs[0])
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
    const tabs = () => navbar()?.shadowRoot?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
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
        const input = container.appendChild(dom.createElement('input'))
        input.setAttribute('aria-label', form.value.split('#')[1])
        const generatedAdd = container.appendChild(dom.createElement('div'))
        const icon = generatedAdd.appendChild(dom.createElement('img'))
        icon.src = 'https://example.test/noun_19460_green.svg'
        generatedAdd.addEventListener('click', () => addProposal(form.value))
      }
      return container
    })

    const pane = schedulePane.render(sym('https://pod.example/poll/index.ttl#this'), {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    const proposals = () => pane.querySelector('solid-panes-schedule-time-proposals')
    await vi.waitFor(() => expect(proposals()?.querySelector('input')).toHaveAttribute('aria-label', 'AllDayForm2'))
    const section = proposals()?.parentElement
    const generatedAdd = () => proposals()?.querySelector('img[src*="noun_19460_green"]')?.parentElement
    const add = section?.shadowRoot?.querySelector<HTMLElement>('solid-ui-button[aria-label="Add more time proposals"]')
    expect(add).not.toBeNull()
    expect(generatedAdd()).toHaveClass('schedule-pane__section-generated-add')
    expect(generatedAdd()).toHaveAttribute('aria-hidden', 'true')
    add?.click()
    expect(addProposal.mock.calls[0][0]).toContain('#AllDayForm2')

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

  it('keeps poll actions below the response results', async () => {
    const pollResults = new SchedulePollResults()
    document.body.appendChild(pollResults)
    await pollResults.updateComplete

    expect(pollResults.children[0]).toHaveClass('schedule-poll-results__content')
    expect(pollResults.children[1]).toHaveClass('schedule-poll-results__actions')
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
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    const update = vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, onUpdated) => {
      onUpdated?.('', false, 'Save failed')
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
    expect(deletes).toHaveLength(2)
    expect(inserts).toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: ns.sched('allDay'), object: literal('false', ns.xsd('boolean')) }),
      expect.objectContaining({ predicate: ns.cal('dtstart'), object: literal('2026-12-12T00:00:00', ns.xsd('dateTime')) })
    ]))
    expect(store.anyValue(option, ns.cal('dtstart'))).toBe('2026-12-12')
    await vi.waitFor(() => expect(pane.querySelector('solid-ui-error-state')).toHaveAttribute('message', 'Save failed'))
    expect(pane.querySelector('solid-panes-schedule-details')?.shadowRoot?.querySelector('.all-day button')).toHaveAttribute('aria-pressed', 'true')
  })

  it('replaces poll actions on context changes without duplicating refresh controls', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    vi.spyOn(login, 'ensureLoggedIn').mockImplementation(async context => ({
      ...context, me: sym('https://pod.example/profile#me')
    }))
    vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, onUpdated) => onUpdated?.('', true, ''))
    vi.spyOn(matrix, 'matrixForQuery').mockImplementation(() => document.createElement('table'))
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
    await vi.waitFor(() => expect(poll.querySelectorAll('[aria-label="Refresh responses"]')).toHaveLength(1))
    poll.requestUpdate()
    await poll.updateComplete
    expect(poll.querySelectorAll('[aria-label="Refresh responses"]')).toHaveLength(1)
    poll.context = { ...poll.context, canEdit: false }
    await vi.waitFor(() => expect(poll.querySelector('[aria-label="Edit poll"]')).toBeNull())
    await vi.waitFor(() => expect(poll.querySelectorAll('[aria-label="Refresh responses"]')).toHaveLength(1))
    expect(poll.querySelectorAll('.matrix')).toHaveLength(1)
    const content = poll.querySelector('.schedule-poll-results__content')
    expect(content?.nextElementSibling).toHaveClass('schedule-poll-results__actions')
  })

  it('opens results only once per click after repeatedly editing the poll', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    const subject = sym('https://pod.example/poll/details.ttl#event')
    store.add(subject, ns.sched('ready'), literal('true'), subject.doc())
    store.add(subject, ns.cal('summary'), literal('Test poll'), subject.doc())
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
    vi.mocked(matrix.matrixForQuery).mockImplementation(() => document.createElement('table'))
    const pane = schedulePane.render(subject, {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    for (let cycle = 0; cycle < 3; cycle++) {
      await vi.waitFor(() => expect(pane.querySelector('[aria-label="Edit poll"]')).not.toBeNull())
      pane.querySelector<HTMLElement>('[aria-label="Edit poll"]')?.click()
      const navbar = pane.querySelector('solid-panes-schedule-navbar')
      await vi.waitFor(() => expect(navbar?.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(3))
      navbar?.shadowRoot?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[2].click()
      const previewButton = () => pane.querySelector('solid-panes-schedule-header')
        ?.shadowRoot?.querySelector<HTMLElement>('solid-ui-button[aria-label="Preview poll"]')
      await vi.waitFor(() => expect(previewButton()).not.toBeNull())
      expect(previewButton()).not.toHaveAttribute('disabled')
      const header = pane.querySelector('solid-panes-schedule-header') as ScheduleHeader
      fetched.mockClear()
      previewButton()?.click()
      await vi.waitFor(() => expect(pane.querySelector('.matrix')).not.toBeNull())
      expect(fetched.mock.calls.filter(([uri]) => uri === 'https://pod.example/poll/results.ttl')).toHaveLength(1)
      expect(pane.querySelectorAll('[aria-label="Refresh responses"]')).toHaveLength(1)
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
    const time = literal('2026-12-12', ns.xsd('date'))
    const me = sym('https://pod.example/profile#me')
    store.add(subject, ns.sched('option'), option, subject.doc())
    store.add(option, ns.cal('dtstart'), time, subject.doc())
    vi.spyOn(store.updater, 'update').mockImplementation((_deletes, _inserts, onUpdated) => onUpdated?.('', true, ''))
    vi.mocked(login.ensureLoggedIn).mockImplementation(async context => ({ ...context, me }))
    vi.mocked(matrix.matrixForQuery).mockImplementation((_dom, _query, _x, _y, _value, options) => {
      const table = document.createElement('table')
      options.cellFunction?.(table, time, me, null)
      return table
    })
    const select = vi.spyOn(widgets, 'makeSelectForOptions')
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
    await vi.waitFor(() => expect(select).toHaveBeenCalledOnce())
    expect(select.mock.calls[0][5]).toEqual({ nullLabel: 'Select availability' })
    expect(poll.querySelector('select')?.selectedOptions[0]).toHaveTextContent('Select availability')
  })
})
