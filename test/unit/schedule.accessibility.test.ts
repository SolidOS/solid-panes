import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { axe } from 'vitest-axe'
import { sym } from 'rdflib'
import { widgets } from 'solid-ui'
import ScheduleDetails from '../../src/schedule/components/schedule-details/ScheduleDetails'
import ScheduleNavbar from '../../src/schedule/components/schedule-navbar/ScheduleNavbar'
import ScheduleShare from '../../src/schedule/components/schedule-share/ScheduleShare'

vi.mock('solid-ui', async importOriginal => {
  const original = await importOriginal<typeof import('solid-ui')>()
  return { ...original, widgets: { ...original.widgets, appendForm: vi.fn() } }
})

async function expectAxeClean (element: Element): Promise<void> {
  const results = await axe(element)
  expect(results.violations).toEqual([])
}

async function createDetails (): Promise<ScheduleDetails> {
  const details = new ScheduleDetails()
  details.form = {
    subject: sym('https://pod.example/poll/details.ttl#event'),
    definition: sym('https://example.test/forms.ttl#form1'),
    document: sym('https://pod.example/poll/details.ttl'),
    onError: vi.fn(),
    onAllDayChange: vi.fn().mockResolvedValue(undefined)
  }
  document.body.appendChild(details)
  await details.updateComplete
  return details
}

describe('Schedule accessibility', () => {
  beforeEach(() => {
    vi.mocked(widgets.appendForm).mockImplementation((dom, container, _already, _subject, form) => {
      const control = form.value.endsWith('#eventType')
        ? dom.createElement('button')
        : form.value.endsWith('#eventComment')
          ? dom.createElement('textarea')
          : dom.createElement('input')
      const label = dom.createElement('div')
      label.className = 'formFieldName'
      label.textContent = form.value.split('#').at(-1) ?? 'Schedule field'
      const value = dom.createElement('div')
      value.className = 'formFieldValue'
      value.appendChild(control)
      container.append(label, value)
      return container
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.resetAllMocks()
  })

  it('keeps event details accessible', async () => {
    const details = await createDetails()
    await expectAxeClean(details)
  })

  it('keeps schedule navigation accessible', async () => {
    const navbar = new ScheduleNavbar()
    navbar.labels = ['Event details', 'Time proposals', 'Invitees']
    const panels = navbar.labels.map((_, index) => {
      const panel = document.createElement('section')
      panel.id = `schedule-navbar-panel-${index}`
      panel.setAttribute('role', 'tabpanel')
      return panel
    })
    document.body.append(...panels)
    document.body.appendChild(navbar)
    await navbar.updateComplete
    await expectAxeClean(navbar)
  })

  it('keeps sharing controls accessible before and during invitation sharing', async () => {
    const share = new ScheduleShare()
    share.pollTitle = 'Team meeting'
    share.pollUrl = 'https://pod.example/poll/details.ttl#event'
    share.recipients = ['guest@example.test']
    share.ready = true
    document.body.appendChild(share)
    await share.updateComplete
    await expectAxeClean(share)

    share.shadowRoot?.querySelector<HTMLElement>('[data-share-options]')?.click()
    await share.updateComplete
    await expectAxeClean(share)
  })
})
