import { PaneDefinition } from 'pane-registry'
import { NamedNode } from 'rdflib'
import { icons, login, widgets } from 'solid-ui'
import { store } from 'solid-logic'
import '~icons/lucide/info'
import { createApplicationTable, createIcon, createText } from './trustedApplications.dom'
import './trustedApplications.css'

const trustedApplicationView: PaneDefinition = {
  global: true,
  icon: `${icons.iconBase}noun_15177.svg`,
  name: 'trustedApplications',
  label: () => null,
  render: (subject, context) => {
    const dom = context.dom
    const div = dom.createElement('div')
    div.classList.add('trusted-applications-pane')
    const table = div.appendChild(dom.createElement('table'))
    table.className = 'trusted-apps-layout'
    const main = table.appendChild(dom.createElement('tr'))
    const bottom = table.appendChild(dom.createElement('tr'))
    const statusArea = bottom.appendChild(dom.createElement('div'))
    statusArea.className = 'trusted-apps-status'
    render(dom, main, statusArea).catch(err => statusArea.appendChild(widgets.errorMessageBlock(dom, err)))
    return div
  }
}

async function render (dom, main, statusArea): Promise<void> {
  const authContext = await login.ensureLoadedProfile({ dom, div: main, statusArea, me: null })
  const subject = authContext.me as NamedNode

  const profile = subject.doc()
  if (!store.updater) {
    throw new Error('Store has no updater')
  }
  const editable = store.updater.editable(profile.uri, store)

  const notes = 'Trusted applications will get access to all resources that you have access to. ' +
    'You can limit which modes they have by default. They will not gain more access than you have.'
  const heading = main.appendChild(createText('h3', 'Manage your trusted applications', {
    class: 'trusted-apps-title'
  }))
  const info = heading.appendChild(createText('span', null, {
    role: 'img',
    'aria-label': notes,
    title: notes,
    tabindex: '0',
    class: 'trusted-apps-info'
  }))
  info.appendChild(createIcon('icon-lucide-info'))

  if (!editable) {
    main.appendChild(
      widgets.errorMessageBlock(dom, `Your profile ${subject.doc().uri} is not editable, so we cannot do much here.`)
    )
    return
  }

  main.appendChild(createText('p', 'Before you can use third-party applications, you need to add them to the allowlist via the Trusted Application table.', {
    class: 'trusted-apps-description'
  }))

  const applicationsTable = createApplicationTable(subject)
  main.appendChild(applicationsTable)

  main.appendChild(
    createText('p', 'To add an application, type its URL in the last row and press Enter. Application URLs must be valid URL. Examples are http://localhost:3000, https://trusted.app, and https://sub.trusted.app.', {
      class: 'trusted-apps-description trusted-apps-hint'
    })
  )
}

export default trustedApplicationView
