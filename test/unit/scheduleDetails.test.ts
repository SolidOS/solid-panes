import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sym } from 'rdflib'
import { widgets } from 'solid-ui'
import ScheduleDetails from '../../src/schedule/components/schedule-details/ScheduleDetails'

vi.mock('solid-ui', async importOriginal => {
  const original = await importOriginal<typeof import('solid-ui')>()
  return { ...original, widgets: { ...original.widgets, appendForm: vi.fn() } }
})

async function createDetails (onAllDayChange = vi.fn().mockResolvedValue(undefined)) {
  const details = new ScheduleDetails()
  details.form = {
    subject: sym('https://pod.example/poll/details.ttl#event'),
    definition: sym('https://example.test/forms.ttl#form1'),
    document: sym('https://pod.example/poll/details.ttl'),
    onError: vi.fn(),
    onAllDayChange
  }
  document.body.appendChild(details)
  await details.updateComplete
  const button = details.shadowRoot?.querySelector('button')
  if (!button) throw new Error('All Day form button is missing')
  return { details, button }
}

describe('ScheduleDetails', () => {
  beforeEach(() => {
    vi.mocked(widgets.appendForm).mockImplementation((dom, container, _already, _subject, form) => {
      if (form.value.endsWith('#eventType')) {
        const button = dom.createElement('button') as HTMLButtonElement & {
          state: boolean
          newState?: boolean
        }
        button.state = true
        button.addEventListener('click', () => { button.newState = !button.state })
        container.appendChild(button)
      } else {
        const control = form.value.endsWith('#eventComment')
          ? dom.createElement('textarea')
          : dom.createElement('input')
        if (form.value.endsWith('#AllDayForm') || form.value.endsWith('#NotAllDayForm')) {
          const label = dom.createElement('div')
          label.className = 'formFieldName'
          const value = dom.createElement('div')
          value.className = 'formFieldValue'
          value.appendChild(control)
          container.append(label, value)
        } else {
          container.appendChild(control)
        }
      }
      return container
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.resetAllMocks()
  })

  it('renders the authors Add more action as an icon-only ghost button on mobile', async () => {
    const { details } = await createDetails()
    const add = () => details.shadowRoot?.querySelector<HTMLElement>('solid-ui-button[aria-label="Add more authors"]')

    expect(add()).toHaveAttribute('variant', 'tertiary')
    expect(add()).toHaveTextContent('Add more')

    details.layout = 'mobile'
    await details.updateComplete

    expect(add()).toHaveAttribute('variant', 'ghost')
    expect(add()?.textContent?.trim()).toBe('')
    expect(add()?.querySelector('icon-lucide-plus')).toHaveAttribute('slot', 'icon')
  })

  it('refreshes only the duration form when All Day changes, preserving field edits', async () => {
    const { details, button } = await createDetails()
    const title = details.shadowRoot?.querySelector<HTMLInputElement>('.summary input')
    if (!title) throw new Error('Title form input is missing')
    title.value = 'Draft event'
    const authors = details.shadowRoot?.querySelector('.author-fields input')
    const changed = vi.fn()
    details.addEventListener('solid-panes-schedule-all-day-change', changed)
    vi.mocked(widgets.appendForm).mockClear()
    button.click()

    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce())
    await details.updateComplete
    expect(changed.mock.calls[0][0]).toMatchObject({
      detail: { value: false }
    })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(widgets.appendForm).toHaveBeenCalledOnce()
    expect(vi.mocked(widgets.appendForm).mock.calls[0][4].value).toBe(
      'https://example.test/forms.ttl#NotAllDayForm'
    )
    expect(details.shadowRoot?.querySelector('.summary input')).toBe(title)
    expect(title.value).toBe('Draft event')
    expect(details.shadowRoot?.querySelector('.author-fields input')).toBe(authors)
    expect(details.shadowRoot?.querySelector('slot')).toBeNull()
  })

  it('keeps the existing form subject, document and save callback', async () => {
    const { details } = await createDetails()
    const calls = vi.mocked(widgets.appendForm).mock.calls
    expect(calls).toHaveLength(5)
    for (const [dom, container, , subject, , document, onError] of calls) {
      expect(dom).toBe(details.ownerDocument)
      expect(details.shadowRoot?.contains(container)).toBe(true)
      expect(subject).toBe(details.form?.subject)
      expect(document).toBe(details.form?.document)
      expect(onError).toBe(details.form?.onError)
    }
  })

  it('adds the comment placeholder and character counter', async () => {
    const { details } = await createDetails()
    const comment = details.shadowRoot?.querySelector<HTMLTextAreaElement>('.comment textarea')
    const count = details.shadowRoot?.querySelector('.comment-count')
    if (!comment || !count) throw new Error('Comment field is missing')
    expect(comment).toHaveAttribute(
      'placeholder',
      'Add an agenda, preparation notes, or anything participants should know.'
    )
    expect(comment).toHaveAttribute('maxlength', '1048')
    expect(count).toHaveTextContent('0/1048')
    comment.value = 'Notes'
    comment.dispatchEvent(new Event('input', { bubbles: true }))
    expect(count).toHaveTextContent('5/1048')
  })

  it('labels the duration field with the active unit', async () => {
    const { details } = await createDetails()
    expect(details.shadowRoot?.querySelector('.duration .formFieldName')).toHaveTextContent('Duration in days')
    expect(details.shadowRoot?.querySelector('.duration-unit')).toHaveTextContent('days')
  })

  it('does not toggle when the parent rejects the change', async () => {
    const { details, button } = await createDetails()
    const nativeClick = vi.fn()
    button.addEventListener('click', nativeClick)

    details.addEventListener('solid-panes-schedule-before-all-day-change', event => {
      event.preventDefault()
    })
    const changed = vi.fn()
    details.addEventListener('solid-panes-schedule-all-day-change', changed)
    button.click()

    await new Promise(resolve => setTimeout(resolve, 0))
    expect(changed).not.toHaveBeenCalled()
    expect(details.allDay).toBe(true)
  })

  it('waits for a successful save before changing the duration form', async () => {
    let finishSave!: () => void
    const save = vi.fn(() => new Promise<void>(resolve => { finishSave = resolve }))
    const { details, button } = await createDetails(save)
    const changed = vi.fn()
    details.addEventListener('solid-panes-schedule-all-day-change', changed)
    let saveCompletedAfterRender = false
    details.addEventListener('solid-panes-schedule-all-day-save-complete', () => {
      saveCompletedAfterRender = !button.disabled
    })
    button.click()
    await details.updateComplete
    expect(button).toBeDisabled()
    expect(details.allDay).toBe(true)
    expect(changed).not.toHaveBeenCalled()
    button.click()
    expect(save).toHaveBeenCalledOnce()

    finishSave()
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce())
    expect(details.allDay).toBe(false)
    expect(button).not.toBeDisabled()
    expect(saveCompletedAfterRender).toBe(true)
  })

  it('preserves the saved mode and reports failed saves', async () => {
    const { details, button } = await createDetails(vi.fn().mockRejectedValue(new Error('Save failed')))
    const changed = vi.fn()
    details.addEventListener('solid-panes-schedule-all-day-change', changed)
    let saveCompletedDetail: { value: boolean; saved: boolean } | undefined
    details.addEventListener('solid-panes-schedule-all-day-save-complete', event => {
      saveCompletedDetail = (event as CustomEvent<{ value: boolean; saved: boolean }>).detail
      expect(button).not.toBeDisabled()
    })
    button.click()
    await vi.waitFor(() => expect(details.form?.onError).toHaveBeenCalledWith(false, 'Save failed'))
    await details.updateComplete
    expect(details.allDay).toBe(true)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).not.toBeDisabled()
    expect(changed).not.toHaveBeenCalled()
    expect(saveCompletedDetail).toEqual({ value: true, saved: false })
  })
})
