import { uri } from 'rdflib'
import { utils } from 'solid-ui'

type OutlineIcon = {
  src: string
  alt: string
  tooltip?: string
  width: number
}

type TermWidget = {
  construct: (domArg?: Document) => HTMLElement
  addIcon: (iconHost: ParentNode, icon: OutlineIcon, listener?: EventListener) => void
  removeIcon: (iconHost: ParentNode, icon: OutlineIcon) => void
  replaceIcon: (iconHost: ParentNode, oldIcon: OutlineIcon, newIcon: OutlineIcon, listener?: EventListener) => void
}

export function createOutlineDomHelpers ({
  dom,
  UI,
  kb,
  outlineIcons,
  expandMouseDownListener,
  selectableTDClickListener,
  setSelected,
  viewAsBoringDefault,
  removeNodeIconMouseDownListener
}) {
  function addKeyboardActivation (element: HTMLElement, listener: EventListener): void {
    element.addEventListener('keydown', event => {
      const keyboardEvent = event as KeyboardEvent
      if (keyboardEvent.key !== 'Enter' && keyboardEvent.key !== ' ') return
      keyboardEvent.preventDefault()
      listener(event)
    })
  }

  function appendRemoveIcon (node, subject, removeNode) {
    const image = utils.AJARImage(
      outlineIcons.src.icon_remove_node,
      'remove',
      undefined,
      dom
    )
    image.addEventListener('click', removeNodeIconMouseDownListener)
    addKeyboardActivation(image, removeNodeIconMouseDownListener)
    image.setAttribute('role', 'button')
    image.setAttribute('tabindex', '0')
    image.setAttribute('aria-label', 'Remove')
    image.node = removeNode
    image.setAttribute('about', subject.toNT())
    image.style.marginLeft = '5px'
    image.style.marginRight = '10px'
    node.appendChild(image)
    return image
  }

  const termWidget = {} as TermWidget
  globalThis.termWidget = termWidget

  termWidget.construct = function (domArg) {
    domArg = domArg || document
    const iconContainer = domArg.createElement('div')
    iconContainer.setAttribute(
      'style',
      'margin: 0.2em; border: none; padding: 0; vertical-align: top;'
    )
    iconContainer.setAttribute('class', 'iconTD')
    iconContainer.setAttribute('notSelectable', 'true')
    iconContainer.style.width = '0px'
    return iconContainer
  }

  termWidget.addIcon = function (iconHost, icon, listener) {
    const iconTD = iconHost.childNodes[1] as HTMLElement | undefined
    if (!iconTD) return
    const img = utils.AJARImage(icon.src, icon.alt, icon.tooltip, dom)
    const width = Number.parseInt(iconTD.style.width || '0', 10) + icon.width
    iconTD.style.width = width + 'px'
    iconTD.appendChild(img)
    if (listener) {
      img.addEventListener('click', listener)
    }
  }

  termWidget.removeIcon = function (iconHost, icon) {
    const iconTD = iconHost.childNodes[1] as HTMLElement | undefined
    let baseURI
    if (!iconTD) return
    const width = Number.parseInt(iconTD.style.width || '0', 10) - icon.width
    iconTD.style.width = width + 'px'
    for (let x = 0; x < iconTD.childNodes.length; x++) {
      const elt = iconTD.childNodes[x] as HTMLImageElement
      const eltSrc = elt.src

      try {
        baseURI = dom.location.href.split('?')[0]
      } catch (e) {
        baseURI = ''
      }
      const relativeIconSrc = uri.join(icon.src, baseURI)
      if (eltSrc === relativeIconSrc) {
        iconTD.removeChild(elt)
      }
    }
  }

  termWidget.replaceIcon = function (iconHost, oldIcon, newIcon, listener) {
    termWidget.removeIcon(iconHost, oldIcon)
    termWidget.addIcon(iconHost, newIcon, listener)
  }

  // old name: outlineObjectTD
  function outlineObjectDiv (
    obj,
    view,
    deleteNode,
    statement
  ) {
    const objectDiv = dom.createElement('div')
    objectDiv.classList.add('obj')
    objectDiv.setAttribute('notSelectable', 'false')
    objectDiv.setAttribute('role', 'gridcell')
    objectDiv.setAttribute('tabindex', '0')
    objectDiv.setAttribute('data-outline-node', 'object')
    if (!obj) {
      objectDiv.textContent = 'No object available.'
      return objectDiv
    }
    const theClass = 'obj'

    if (
      obj.termType === 'NamedNode' ||
      obj.termType === 'BlankNode' ||
      (obj.termType === 'Literal' &&
        obj.value.slice &&
        (obj.value.slice(0, 6) === 'ftp://' ||
          obj.value.slice(0, 8) === 'https://' ||
          obj.value.slice(0, 7) === 'http://'))
    ) {
      objectDiv.setAttribute('about', obj.toNT())
      objectDiv.appendChild(
        UI.utils.AJARImage(
          UI.icons.originalIconBase + 'tbl-expand-trans.png',
          'expand',
          undefined,
          dom
        )
      ).addEventListener('click', expandMouseDownListener)
      const expandIcon = objectDiv.firstChild as HTMLElement
      expandIcon.setAttribute('role', 'button')
      expandIcon.setAttribute('tabindex', '0')
      expandIcon.setAttribute('aria-label', 'Expand')
      addKeyboardActivation(expandIcon, expandMouseDownListener)
    }
    objectDiv.setAttribute('class', theClass)
    if (kb.whether(obj, UI.ns.rdf('type'), UI.ns.link('Request'))) {
      objectDiv.className = 'undetermined'
    }

    if (!view) {
      view = viewAsBoringDefault
    }
    objectDiv.appendChild(view(obj))
    if (deleteNode) {
      appendRemoveIcon(objectDiv, obj, deleteNode)
    }

    objectDiv.tabulatorSelect = function () {
      setSelected(this, true)
    }
    objectDiv.tabulatorDeselect = function () {
      setSelected(this, false)
    }

    objectDiv.addEventListener('click', selectableTDClickListener)
    return objectDiv
  }

  // old name: outlinePredicateTD
  function outlinePredicateDiv (
    predicate,
    newTr,
    inverse,
    internal
  ) {
    const predicateTD = dom.createElement('div')
    predicateTD.setAttribute('about', predicate.toNT())
    predicateTD.setAttribute('class', internal ? 'pred internal' : 'pred')
    predicateTD.setAttribute('role', 'gridcell')
    predicateTD.setAttribute('data-outline-node', 'predicate')

    let lab
    switch (predicate.termType) {
      case 'BlankNode':
        predicateTD.className = 'undetermined'
        break
      case 'NamedNode':
        lab = UI.utils.predicateLabelForXML(predicate, inverse)
        break
      case 'Collection':
        lab = UI.utils.predicateLabelForXML(predicate.elements[0], inverse)
    }
    lab = lab ? lab.slice(0, 1).toUpperCase() + lab.slice(1) : '...'

    const labelTD = dom.createElement('div')
    labelTD.classList.add('labelTD')
    labelTD.setAttribute('notSelectable', 'true')
    labelTD.appendChild(dom.createTextNode(lab))
    predicateTD.appendChild(labelTD)
    labelTD.style.width = '100%'
    predicateTD.appendChild(termWidget.construct(dom))
    for (const w in outlineIcons.termWidgets) {
      if (!newTr || !newTr.AJAR_statement) break
      if (
        outlineIcons.termWidgets[w].filter &&
        outlineIcons.termWidgets[w].filter(
          newTr.AJAR_statement,
          'pred',
          inverse
        )
      ) {
        termWidget.addIcon(predicateTD, outlineIcons.termWidgets[w])
      }
    }

    predicateTD.tabulatorSelect = function () {
      setSelected(this, true)
    }
    predicateTD.tabulatorDeselect = function () {
      setSelected(this, false)
    }
    predicateTD.addEventListener('click', selectableTDClickListener)
    return predicateTD
  }

  return {
    appendRemoveIcon,
    outlineObjectDiv,
    outlinePredicateDiv,
    termWidget
  }
}
