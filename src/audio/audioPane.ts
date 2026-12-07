/*   Single audio play Pane
 **
 */
import { icons, log, ns } from 'solid-ui'
import { Util, Node } from 'rdflib'
import type { NamedNode } from 'rdflib'
import type { DataBrowserContext } from 'pane-registry'
import 'solid-ui/components/error-state'

function isNamedNode (node: Node | null | undefined): node is NamedNode {
  return node?.termType === 'NamedNode'
}

type AudioPane = {
  icon: string
  name: string
  label: (subject: NamedNode, context: DataBrowserContext) => string | null
  render: (subject: NamedNode, context: DataBrowserContext) => HTMLDivElement
}

const audioPane: AudioPane = {
  icon: icons.iconBase + 'noun_534313.svg',

  name: 'audio',

  // Does the subject deserve an audio play pane?
  label: function (subject: NamedNode, context: DataBrowserContext) {
    const kb = context.session.store
    const typeURIs = kb.findTypeURIs(subject)

    const prefix = Util.mediaTypeClass('audio/*').uri.split('*')[0]
    for (const t in typeURIs) {
      if (t.startsWith(prefix)) return 'Play audio'
    }
    return null
  },

  render: function (subject: NamedNode, context: DataBrowserContext) {
    const kb = context.session.store
    const dom = context.dom
    const options = {
      autoplay: false,
      chain: true,
      chainAlbums: true,
      loop: false
    }
    let active = true
    const objectURLs = new Set<string>()

    const removeExtension = function (str: string) {
      const dot = str.lastIndexOf('.')
      if (dot < 0) return str // if any
      const slash = str.lastIndexOf('/')
      if (dot < slash) return str
      return str.slice(0, dot)
    }

    // True if there is another file like song.mp3 when this is "song 1.mp3"
    // or this is song.m4a
    //
    const looksRedundant = function (x: NamedNode) {
      const containingFolder = kb.any(undefined, ns.ldp('contains'), x)
      const folder = isNamedNode(containingFolder) ? containingFolder : null
      if (!folder) return false
      const contents = kb.each(folder, ns.ldp('contains')).filter(isNamedNode)
      if (contents.length < 2) return false
      const thisName = x.uri
      for (let k = 0; k < contents.length; k++) {
        const otherName = contents[k].uri
        if (
          thisName.length > otherName.length &&
          thisName.startsWith(removeExtension(otherName))
        ) {
          return true
        }
        if (
          thisName.endsWith('.m4a') &&
          otherName.endsWith('.mp3') &&
          removeExtension(thisName) === removeExtension(otherName)
        ) {
          return true
        }
      }
      return false
    }

    // Alternative methods could include:
    // Accesing metadata in the audio contol, or paring the audio file
    const guessNames = function (x: NamedNode) {
      const a = x.uri.split('/').slice(-3) // Hope artist, album, track
      const decode = function (str) {
        try {
          return decodeURIComponent(str)
        } catch (e) {
          return str
        }
      }
      artistRow.textContent = decode(a[0])
      albumRow.textContent = decode(a[1])
      trackRow.textContent = decode(removeExtension(a[2]))
    }

    const moveOn = function (current: NamedNode, level = 0): Promise<NamedNode | null> {
      return new Promise(function (resolve) {
        if (!options.chain) return resolve(null)
        // Ideally navigate graph else cheat with URI munging:
        const containingFolder = kb.any(undefined, ns.ldp('contains'), current)
        const folder = isNamedNode(containingFolder) ? containingFolder : current.dir()
        if (!folder) return resolve(null)
        kb.fetcher.load(folder).then(function (_xhr) {
          const contents = kb.each(folder, ns.ldp('contains')).filter(isNamedNode) // @@ load if not loaded
          // if (contents.length < 2) return resolve(null)   NO might move on from 1-track album
          let j
          contents.sort() // sort by URI which hopefully will get tracks in order
          for (let i = 0; i < contents.length; i++) {
            if (current.uri === contents[i].uri) {
              j = (i + 1) % contents.length
              if (j === 0) {
                if (!options.chainAlbums) {
                  if (options.loop) {
                    return resolve(contents[j])
                  }
                  return resolve(null) // No more music needed
                } else {
                  // chain albums
                  if (level === 1 || !options.chainAlbums) return resolve(null) // limit of navigating treee
                  moveOn(folder, level + 1).then(function (folder2) {
                    if (folder2) {
                      kb.fetcher.load(folder2).then(function (_xhr) {
                        const contents = kb.each(folder2, ns.ldp('contains')).filter(isNamedNode)
                        if (contents.length === 0) return resolve(null)
                        contents.sort()
                        log.info('New Album: ' + folder2)
                        return resolve(contents[0]) // Start off new album
                      })
                    }
                  })
                }
              } else {
                return resolve(contents[j])
              }
            }
          } // for
        })
      })
    }
    const endedListener = function (event: Event) {
      const audio = event.target
      if (!(audio instanceof HTMLAudioElement)) return
      const currentUri = audio.dataset.sourceUri
      if (!currentUri) return
      const current = kb.sym(currentUri)
      if (!options.chain) return
      const tryNext = function (cur: NamedNode) {
        const current = cur
        moveOn(current).then(function (next) {
          if (!next) {
            log.info('No successor to ' + current)
            return
          }
          if (!looksRedundant(next)) {
            log.info('Moving on to ' + next)
            guessNames(next)
            controlRow.appendChild(audioControl(next, true)) // Force autoplay
            controlRow.removeChild(audio)
          } else {
            log.info('Ignoring redundant ' + next)
            tryNext(next)
          }
        })
      }
      tryNext(current)
    }

    const showAudioError = function (error: unknown) {
      if (div.querySelector('solid-ui-error-state')) return
      const errorState = dom.createElement('solid-ui-error-state')
      errorState.setAttribute('title', 'Unable to load audio')
      errorState.setAttribute('message', 'Unable to load the audio resource.')
      errorState.addEventListener('close', () => errorState.remove())
      div.appendChild(errorState)
      log.warn('Unable to load audio resource: ' + error)
    }

    const audioControl = function (song: NamedNode, autoplay: boolean) {
      const audio = dom.createElement('audio')
      audio.setAttribute('controls', 'yes')
      audio.setAttribute('aria-label', `Audio preview of ${removeExtension(song.uri.split('/').pop() || song.uri)}`)
      audio.dataset.sourceUri = song.uri
      audio.addEventListener('error', () => showAudioError('media playback error'))
      // get audio with authenticated fetch
      kb.fetcher._fetch(song.uri)
        .then(function (response) {
          return response.blob()
        })
        .then(function (myBlob) {
          if (!active || !div.isConnected) return
          const objectURL = URL.createObjectURL(myBlob)
          objectURLs.add(objectURL)
          audio.setAttribute('src', objectURL) // w640 h480 //
        })
        .catch(showAudioError)

      if (autoplay) {
        audio.setAttribute('autoplay', 'autoplay') // Make this a personal preference
      }
      audio.addEventListener('ended', endedListener, false)
      return audio
    }

    const div = dom.createElement('div')
    const observer = new MutationObserver(() => {
      if (!div.isConnected) {
        active = false
        objectURLs.forEach(objectURL => URL.revokeObjectURL(objectURL))
        objectURLs.clear()
        observer.disconnect()
      }
    })
    const observationRoot = dom.body ?? dom.documentElement
    if (observationRoot) observer.observe(observationRoot, { childList: true, subtree: true })
    const table = div.appendChild(dom.createElement('table'))
    const labelStyle = 'padding: 0.3em; color:white; background-color: black;'
    const artistRow = table.appendChild(dom.createElement('tr'))
    artistRow.style.cssText = labelStyle
    const albumRow = table.appendChild(dom.createElement('tr'))
    albumRow.style.cssText = labelStyle
    const trackRow = table.appendChild(dom.createElement('tr'))
    trackRow.style.cssText = labelStyle
    const controlRow = table.appendChild(dom.createElement('tr'))
    guessNames(subject)
    controlRow.appendChild(audioControl(subject, options.autoplay))

    const parent = subject.dir()
    if (!kb.holds(undefined, ns.ldp('contains'), subject) && parent) {
      kb.fetcher.load(parent) // Prefetch enclosing @@ or playlist
    }

    return div
  }
}

export default audioPane

// ends
