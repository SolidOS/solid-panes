/**
 * UI helpers for the Schedule pane's legacy read-only/template bootstrap
 * flow, which lets a user choose where to create a new poll.
 */

import { login } from 'solid-ui'
import { sym, type NamedNode } from 'rdflib'

type BootstrapOptions = {
  dom: Document
  container: HTMLElement
  appPathSegment: string
  initializeNewInstanceAtDestination: (destination: NamedNode) => void
  initializeNewInstanceAtBase: (thisInstance: NamedNode, newBase: string) => void
  thisInstance: NamedNode
}

export function showBootstrap (options: BootstrapOptions): void {
  const {
    dom,
    container,
    appPathSegment,
    initializeNewInstanceAtDestination,
    initializeNewInstanceAtBase,
    thisInstance
  } = options

  while (container.firstChild) {
    container.removeChild(container.firstChild)
  }

  container.appendChild(
    login.newAppInstance(
      dom,
      { noun: 'poll', appPathSegment },
      function (workspace: string | null, newBase: string) {
        return initializeNewInstanceAtDestination(
          // The workspace picker may return no workspace, in which case its
          // manually entered destination is used.
          sym(workspace || newBase)
        )
      }
    )
  )

  container.appendChild(dom.createElement('hr'))

  const description = container.appendChild(dom.createElement('p'))
  description.textContent =
    'Where would you like to store the data for the poll?  ' +
    'Give the URL of the directory where you would like the data stored.'
  const baseField = container.appendChild(dom.createElement('input'))
  baseField.setAttribute('type', 'text')
  baseField.size = 80
  baseField.setAttribute('aria-label', 'Base URL')
  baseField.autocomplete = 'on'

  container.appendChild(dom.createElement('br'))

  const button = container.appendChild(dom.createElement('solid-ui-button'))
  button.setAttribute('variant', 'primary')
  button.setAttribute('type', 'button')
  button.textContent = 'Start new poll at this URI'
  button.addEventListener('click', function () {
    let newBase = baseField.value
    if (newBase.slice(-1) !== '/') {
      newBase += '/'
    }
    initializeNewInstanceAtBase(thisInstance, newBase)
  })
}

type ResultsOptions = {
  resultsUri: string
  fetchResults: (
    callback: (ok: boolean, body: string, response?: { status?: number }) => void
  ) => void
  createResults: (callback: (uri: string, ok: boolean, message?: string) => void) => void
  clearMain: () => void
  showResults: () => void
  complainIfBad: (ok: boolean, message: string) => void
  logDebug: (message: string) => void
}

// TODO: Use solid-logic's loadOrCreateIfNotExists() once it is exported.
// Keep this local implementation until the current solid-logic notification
// changes are settled.
export function getScheduleResults (options: ResultsOptions): void {
  options.fetchResults((ok, body, response) => {
    if (!ok) {
      if (response?.status === 404) {
        options.createResults((uri, createOk, message) => {
          if (createOk) {
            options.clearMain()
            options.showResults()
          } else {
            const errorMessage =
              'Failed to create results file at ' +
              options.resultsUri +
              ' : ' +
              message
            options.complainIfBad(createOk, errorMessage)
            options.logDebug(errorMessage)
          }
        })
      } else {
        options.complainIfBad(ok, 'FAILED to read results file: ' + body)
      }
    } else {
      options.clearMain()
      options.showResults()
    }
  })
}
