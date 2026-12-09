import { afterEach, describe, expect, it, vi } from 'vitest'
import { Fetcher, graph, sym, UpdateManager } from 'rdflib'
import { authn } from 'solid-logic'
import { widgets } from 'solid-ui'
import { schedulePane } from '../../src/schedule/schedulePane'

vi.mock('solid-ui', async importOriginal => {
  const original = await importOriginal<typeof import('solid-ui')>()
  return { ...original, widgets: { ...original.widgets, appendForm: vi.fn() } }
})

describe('schedule setup navigation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('switches forms when native navbar-style tabs are activated', async () => {
    const store = graph()
    store.fetcher = {
      nowOrWhenFetched: (_uri, _options, onFetched) => onFetched(true, '')
    } as typeof store.fetcher
    store.updater = { editable: () => true } as typeof store.updater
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
    await vi.waitFor(() => expect(pane.querySelectorAll('[role="tab"]')).toHaveLength(3))

    const title = pane.querySelector('.schedule-pane__wizard-title')
    const tabs = pane.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    expect(title).toHaveTextContent('Schedule an Event')
    expect(title?.nextElementSibling).toBe(tabs[0].parentElement)
    const firstInput = pane.querySelector<HTMLInputElement>('input[aria-label="form1"]')
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(firstInput).not.toBeNull()
    if (!firstInput) throw new Error('First form is missing')
    firstInput.value = 'Draft'

    tabs[1].click()
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[0]).toHaveAttribute('aria-selected', 'false')
    expect(tabs[0]).toHaveAttribute('tabindex', '-1')
    expect(pane.querySelector('[role="tabpanel"]')).toHaveAttribute(
      'aria-labelledby',
      tabs[1].id
    )
    expect(pane.querySelector('input[aria-label="form2"]')).not.toBeNull()

    tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(document.activeElement).toBe(tabs[0])
    tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(pane.querySelector<HTMLInputElement>('input[aria-label="form1"]')?.value).toBe('Draft')
  })

  it('does not open an incomplete poll', async () => {
    const store = graph()
    store.fetcher = {
      nowOrWhenFetched: (_uri, _options, onFetched) => onFetched(true, '')
    } as typeof store.fetcher
    store.updater = { editable: () => true } as typeof store.updater
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))

    const pane = schedulePane.render(sym('https://pod.example/poll/index.ttl#this'), {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    await vi.waitFor(() => expect(pane.querySelectorAll('[role="tab"]')).toHaveLength(3))

    pane.querySelector<HTMLButtonElement>('[role="tab"]:nth-child(3)')?.click()
    const doneButton = Array.from(
      pane.querySelectorAll<HTMLElement>('solid-ui-button')
    ).find(button => button.textContent?.includes('Go to poll'))
    expect(doneButton).not.toBeNull()
    doneButton?.click()
    expect(pane.querySelector('solid-ui-error-state')).toHaveAttribute(
      'message',
      'Add an event title before opening the poll.'
    )
  })

  it('labels existing and newly added author fields and supports keyboard adding', async () => {
    const store = graph()
    store.fetcher = new Fetcher(store)
    store.updater = new UpdateManager(store)
    vi.spyOn(store.fetcher, 'nowOrWhenFetched').mockImplementation((_uri, _options, onFetched) => onFetched?.(true, ''))
    vi.spyOn(store.updater, 'editable').mockReturnValue(true)
    vi.spyOn(authn, 'checkUser').mockResolvedValue(sym('https://pod.example/profile#me'))
    vi.spyOn(widgets, 'appendForm').mockImplementation((_dom, container, _options, _subject, form) => {
      if (!form.value.endsWith('#form1')) return container
      const group = container.appendChild(document.createElement('div'))
      for (let i = 0; i < 5; i++) group.appendChild(document.createElement('div'))
      const authors = group.appendChild(document.createElement('div'))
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
      add.addEventListener('click', addRow)
      return group
    })

    const pane = schedulePane.render(sym('https://pod.example/poll/index.ttl#this'), {
      dom: document,
      session: { store }
    } as Parameters<typeof schedulePane.render>[1])
    document.body.appendChild(pane)
    await vi.waitFor(() => expect(pane.querySelector('.schedule-pane__authors')).not.toBeNull())

    expect(pane.querySelector('.schedule-pane__authors-heading')).toHaveTextContent('Event authors')
    const add = pane.querySelector<HTMLElement>('.schedule-pane__authors-add')
    expect(add).toHaveAttribute('variant', 'tertiary')
    expect(add).toHaveTextContent('Add more')
    expect(pane.querySelectorAll('input[aria-label="Author name"]')).toHaveLength(1)
    expect(pane.querySelector('input[aria-label="Author name"]')).toHaveAttribute('placeholder', 'Author name')
    expect(pane.querySelector('input[aria-label="Author email"]')).toHaveAttribute('placeholder', 'Author email')
    add?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => {
      expect(pane.querySelectorAll('input[aria-label="Author name"]')).toHaveLength(2)
      expect(pane.querySelectorAll('input[aria-label="Author email"]')).toHaveLength(2)
    })
  })
})
