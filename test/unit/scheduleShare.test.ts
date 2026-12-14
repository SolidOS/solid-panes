import { afterEach, describe, expect, it, vi } from 'vitest'
import ScheduleShare from '../../src/schedule/components/schedule-share'

describe('schedule sharing', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('does not render sharing before the poll is ready', async () => {
    const share = new ScheduleShare()
    share.pollUrl = 'https://pod.example/poll/details.ttl#event'
    share.pollTitle = 'Team meeting'
    document.body.appendChild(share)
    await share.updateComplete
    expect(share.shadowRoot?.querySelector('section')).toBeNull()
    expect(share).not.toHaveAttribute('ready')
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
    expect(share.shadowRoot?.querySelector('section')).not.toHaveTextContent('Team meeting')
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

  it('renders icon-only mobile actions without the decorative icon and restores desktop sharing', async () => {
    const share = new ScheduleShare()
    share.layout = 'mobile'
    document.body.appendChild(share)
    await share.updateComplete

    expect(share.shadowRoot?.querySelector('.icon')).toBeNull()
    expect(share.shadowRoot?.querySelector('section')).toBeNull()

    share.ready = true
    await share.updateComplete

    const copy = share.shadowRoot?.querySelector<HTMLElement>('[aria-label="Copy link"]')
    const email = share.shadowRoot?.querySelector<HTMLElement>('[data-share-options]')
    for (const action of [copy, email]) {
      expect(action).toHaveAttribute('variant', 'ghost')
      expect(action?.textContent?.trim()).toBe('')
      expect(action?.querySelector('[slot="icon"]')).not.toBeNull()
    }

    expect(copy).not.toHaveAttribute('disabled')
    expect(email).not.toHaveAttribute('disabled')
    email?.click()
    await share.updateComplete
    expect(share.shadowRoot?.querySelector('solid-ui-dialog')).not.toBeNull()

    share.layout = 'desktop'
    await share.updateComplete
    expect(share.shadowRoot?.querySelector('.icon icon-lucide-link')).not.toBeNull()
    expect(copy).toHaveAttribute('variant', 'secondary')
    expect(copy).toHaveTextContent('Copy link')
    expect(email).toHaveAttribute('variant', 'primary')
    expect(email).toHaveTextContent('Email invitees')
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
