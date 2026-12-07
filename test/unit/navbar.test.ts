import { afterEach, describe, expect, it } from 'vitest'
import '../../src/components/navbar/Navbar'

describe('navbar', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('exposes the selected pane through aria-current', async () => {
    const navbar = document.createElement('solid-panes-navbar') as HTMLElement & {
      navbarItems: Array<{ label: string; selected?: boolean }>
      updateComplete: Promise<boolean>
    }
    navbar.navbarItems = [
      { label: 'Contents', selected: true },
      { label: 'Source' }
    ]
    document.body.appendChild(navbar)
    await navbar.updateComplete

    const buttons = navbar.shadowRoot?.querySelectorAll('button')
    expect(buttons?.[0]).toHaveAttribute('aria-current', 'page')
    expect(buttons?.[1]).not.toHaveAttribute('aria-current')
  })
})
