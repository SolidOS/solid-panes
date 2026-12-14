import { afterEach, describe, expect, it, vi } from 'vitest'
import ScheduleShare from '../../src/schedule/components/schedule-share'

describe('schedule sharing', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('does not expose a link or enable sharing before the poll is ready', async () => {
    const share = new ScheduleShare()
    share.pollUrl = 'https://pod.example/poll/details.ttl#event'
    share.pollTitle = 'Team meeting'
    document.body.appendChild(share)
    await share.updateComplete
    expect(share.shadowRoot).toHaveTextContent('Complete setup and preview the poll before sharing.')
    expect(share.shadowRoot).not.toHaveTextContent(share.pollUrl)
    expect(share.shadowRoot?.querySelectorAll('solid-ui-button[disabled]')).toHaveLength(2)
  })

  it('copies the poll link and reports clipboard failures with selectable content', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Denied'))
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const share = new ScheduleShare()
    share.pollUrl = 'https://pod.example/poll/details.ttl#event'
    share.pollTitle = 'Team meeting'
    share.ready = true
    document.body.appendChild(share)
    await share.updateComplete
    const copy = share.shadowRoot?.querySelector<HTMLElement>('solid-ui-button')
    copy?.click()
    await vi.waitFor(() => expect(share.shadowRoot).toHaveTextContent('Poll link copied.'))
    expect(writeText).toHaveBeenCalledWith(share.pollUrl)
    copy?.click()
    await vi.waitFor(() => expect(share.shadowRoot).toHaveTextContent('Could not copy poll link.'))
    expect(share.shadowRoot?.querySelector('.url')).toHaveTextContent('Team meeting')
    expect(share.shadowRoot?.querySelector('.copy-fallback')).toHaveValue(share.pollUrl)
  })

  it('keeps the invitation selectable when clipboard access is unavailable', async () => {
    vi.stubGlobal('navigator', {})
    const share = new ScheduleShare()
    share.pollUrl = 'https://pod.example/poll/details.ttl#event'
    share.pollTitle = 'Team meeting'
    share.recipients = ['guest@example.test']
    share.ready = true
    document.body.appendChild(share)
    await share.updateComplete
    share.shadowRoot?.querySelector<HTMLElement>('[data-share-options]')?.click()
    await share.updateComplete
    const button = Array.from(share.shadowRoot?.querySelectorAll<HTMLElement>('solid-ui-button') ?? [])
      .find(element => element.textContent?.includes('Copy invitation text'))
    button?.click()
    await vi.waitFor(() => expect(share.shadowRoot).toHaveTextContent('Could not copy invitation text.'))
    expect(share.shadowRoot?.querySelector('.invitation-text')?.textContent).toContain('Team meeting')
    expect(share.shadowRoot?.querySelector('.invitation-text')?.textContent).toContain('When can you meet?')
    expect(share.shadowRoot?.querySelector('.invitation-text')?.textContent).toContain('https://pod.example/poll/details.ttl#event')
  })

  it('previews a To draft with encoded recipients, subject, and full poll URL', async () => {
    const share = new ScheduleShare()
    share.pollUrl = 'https://pod.example/poll/details.ttl#event'
    share.pollTitle = 'Meet & plan?'
    share.recipients = ['mailto:a+b@example.test', 'a+b@example.test', 'x&y@example.test']
    share.ready = true
    document.body.appendChild(share)
    await share.updateComplete
    share.shadowRoot?.querySelector<HTMLElement>('[data-share-options]')?.click()
    await share.updateComplete
    const emailButton = share.shadowRoot?.querySelector<HTMLElement>('solid-ui-dialog solid-ui-button[variant="primary"]')
    expect(emailButton).toHaveTextContent('Open email app')
    expect(share.shadowRoot?.querySelector('.invitation-text')?.textContent).toContain('Meet & plan?')
    expect(share.shadowRoot?.querySelector('.invitation-text')?.textContent).toContain('When can you meet?')
    expect(share.shadowRoot?.querySelector('.invitation-text')?.textContent).toContain('https://pod.example/poll/details.ttl#event')
    share.shadowRoot?.querySelector<HTMLElement>('[aria-label="Close share options"]')?.click()
    await share.updateComplete
    expect(share.shadowRoot?.querySelector('solid-ui-dialog')).toBeNull()
  })

  it('presents email invitations as the primary share action', async () => {
    const share = new ScheduleShare()
    share.pollUrl = 'https://pod.example/poll/details.ttl#event'
    share.pollTitle = 'Team meeting'
    share.ready = true
    document.body.appendChild(share)
    await share.updateComplete

    const emailButton = share.shadowRoot?.querySelector<HTMLElement>('[data-share-options]')
    expect(emailButton).toHaveAttribute('variant', 'primary')
    expect(emailButton).toHaveTextContent('Email invitees')
    expect(emailButton?.querySelector('icon-lucide-mail')).not.toBeNull()
  })

  it.each([[[]], [['not-an-address']], [['guest@example.test', 'invalid']]])(
    'does not offer an email draft for missing or invalid recipients: %j',
    async recipients => {
      const share = new ScheduleShare()
      share.ready = true
      share.recipients = recipients
      document.body.appendChild(share)
      await share.updateComplete
      share.shadowRoot?.querySelector<HTMLElement>('[data-share-options]')?.click()
      await share.updateComplete
      expect(share.shadowRoot?.querySelector('solid-ui-dialog solid-ui-button[variant="primary"]')).toBeNull()
      expect(share.shadowRoot).toHaveTextContent('Enter valid invitee email addresses to open an email draft.')
    }
  )
})
