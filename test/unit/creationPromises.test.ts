import { afterEach, describe, expect, it, vi } from 'vitest'
import * as $rdf from 'rdflib'
import dokieliPane from '../../src/dokieli/dokieliPane'
import padPane from '../../src/pad/padPane'
import { schedulePane } from '../../src/schedule/schedulePane'
import { authn, solidLogicSingleton } from 'solid-logic'

describe('pane creation promise contracts', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('creates a Dokieli document with one HTML PUT', async () => {
    const webOperation = vi.fn().mockResolvedValue({})
    const context = {
      session: {
        store: {
          sym: (uri: string) => $rdf.sym(uri),
          fetcher: { webOperation }
        }
      }
    }

    const options = await dokieliPane.mintNew(context as any, {
      newBase: 'https://pod.example/docs/'
    })

    expect(options.newInstance.uri).toBe('https://pod.example/docs.html')
    expect(webOperation).toHaveBeenCalledOnce()
    expect(webOperation).toHaveBeenCalledWith('PUT', 'https://pod.example/docs.html', {
      data: expect.stringContaining('<script src="https://dokie.li/scripts/dokieli.js"></script>'),
      contentType: 'text/html'
    })
  })

  it('rejects when Dokieli cannot write its document', async () => {
    const error = new Error('write failed')
    const context = {
      session: {
        store: {
          sym: (uri: string) => $rdf.sym(uri),
          fetcher: {
            webOperation: vi.fn().mockRejectedValue(error)
          }
        }
      }
    }

    await expect(dokieliPane.mintNew(context as any, {
      newBase: 'https://pod.example/docs/'
    })).rejects.toBe(error)
  })

  it('rejects immediately when schedule creation has no user', async () => {
    vi.spyOn(authn, 'currentUser').mockReturnValue(null)

    await expect(schedulePane.mintNew({
      session: { store: {} }
    } as any, {
      newBase: 'https://pod.example/schedule/'
    })).rejects.toThrow('logged-in user')
  })

  it('rejects once and stops the schedule agenda after a data write fails', async () => {
    const put = vi.fn((doc, statements, contentType, callback) => {
      callback(doc.uri, false, 'write failed')
      callback(doc.uri, false, 'write failed again')
    })
    const context = {
      session: {
        store: {
          sym: (uri: string) => $rdf.sym(uri),
          add: vi.fn(),
          statementsMatching: vi.fn().mockReturnValue([]),
          any: vi.fn().mockReturnValue(null),
          fetcher: {
            webCopy: vi.fn(),
            webOperation: vi.fn(),
            load: vi.fn()
          },
          updater: { put }
        }
      }
    }

    await expect(schedulePane.mintNew(context as any, {
      newBase: 'https://pod.example/schedule/',
      noIndexHTML: true,
      me: $rdf.sym('https://pod.example/profile#me')
    })).rejects.toThrow('write failed')

    expect(put).toHaveBeenCalledOnce()
    expect(context.session.store.fetcher.webOperation).not.toHaveBeenCalled()
  })

  it('rejects with the results resource when its ACL write is rejected', async () => {
    const resultsAcl = $rdf.sym('https://pod.example/schedule/results.ttl.acl')
    const webOperation = vi.fn()
      .mockResolvedValueOnce({ ok: true })
      .mockRejectedValueOnce(new Error('ACL write failed'))
    const store = {
      sym: (uri: string) => $rdf.sym(uri),
      add: vi.fn(),
      statementsMatching: vi.fn().mockReturnValue([]),
      any: vi.fn().mockReturnValue(resultsAcl),
      fetcher: {
        webOperation,
        webCopy: vi.fn(),
        load: vi.fn()
      },
      updater: {
        put: vi.fn((_doc, _statements, _contentType, callback) => {
          callback(_doc.uri, true)
        })
      }
    }

    await expect(schedulePane.mintNew({ session: { store } } as any, {
      newBase: 'https://pod.example/schedule/',
      noIndexHTML: true,
      me: $rdf.sym('https://pod.example/profile#me')
    })).rejects.toThrow(
      'Failed to set Read-Write ACL on results file https://pod.example/schedule/results.ttl'
    )
  })

  it('reports the results resource and stops before applying its ACL when initialization fails', async () => {
    const resultsUri = 'https://pod.example/schedule/results.ttl'
    const webOperation = vi.fn().mockRejectedValue(new Error('results write failed'))
    const store = {
      sym: (uri: string) => $rdf.sym(uri),
      add: vi.fn(),
      statementsMatching: vi.fn().mockReturnValue([]),
      any: vi.fn().mockReturnValue($rdf.sym(`${resultsUri}.acl`)),
      fetcher: {
        webOperation,
        webCopy: vi.fn(),
        load: vi.fn()
      },
      updater: {
        put: vi.fn((_doc, _statements, _contentType, callback) => {
          callback(_doc.uri, true)
        })
      }
    }

    await expect(schedulePane.mintNew({ session: { store } } as any, {
      newBase: 'https://pod.example/schedule/',
      noIndexHTML: true,
      me: $rdf.sym('https://pod.example/profile#me')
    })).rejects.toThrow(
      `Failed to initialize empty results file at ${resultsUri}: results write failed`
    )

    expect(webOperation).toHaveBeenCalledOnce()
  })

  it('requests the expected owner and authenticated-agent grants through singleton ACL logic', async () => {
    const detailsUri = 'https://pod.example/schedule/details.ttl'
    const resultsUri = 'https://pod.example/schedule/results.ttl'
    const ownerUri = 'https://pod.example/profile#me'
    const setACLUserPublic = vi.spyOn(solidLogicSingleton.acl, 'setACLUserPublic')
      .mockResolvedValue($rdf.sym('https://pod.example/acl'))
    const store = {
      sym: (uri: string) => $rdf.sym(uri),
      add: vi.fn(),
      statementsMatching: vi.fn().mockReturnValue([]),
      any: vi.fn(),
      fetcher: {
        webOperation: vi.fn().mockResolvedValue({ ok: true }),
        webCopy: vi.fn(),
        load: vi.fn().mockResolvedValue({ ok: true })
      },
      updater: {
        put: vi.fn((_doc, _statements, _contentType, callback) => {
          callback(_doc.uri, true)
        })
      }
    }

    await schedulePane.mintNew({ session: { store } } as any, {
      newBase: 'https://pod.example/schedule/',
      noIndexHTML: true,
      me: $rdf.sym(ownerUri)
    })

    expect(setACLUserPublic).toHaveBeenNthCalledWith(
      1,
      resultsUri,
      expect.objectContaining({ uri: ownerUri }),
      { public: ['Read', 'Write'] }
    )
    expect(setACLUserPublic).toHaveBeenNthCalledWith(
      2,
      detailsUri,
      expect.objectContaining({ uri: ownerUri }),
      { public: ['Read'] }
    )
  })

  it('rejects when singleton ACL logic rejects', async () => {
    const resultsUri = 'https://pod.example/schedule/results.ttl'
    const setACLUserPublic = vi.spyOn(solidLogicSingleton.acl, 'setACLUserPublic')
      .mockRejectedValue(new Error('ACL server rejected PUT'))
    const store = {
      sym: (uri: string) => $rdf.sym(uri),
      add: vi.fn(),
      statementsMatching: vi.fn().mockReturnValue([]),
      any: vi.fn(),
      fetcher: {
        webOperation: vi.fn().mockResolvedValue({ ok: true }),
        webCopy: vi.fn(),
        load: vi.fn()
      },
      updater: {
        put: vi.fn((_doc, _statements, _contentType, callback) => {
          callback(_doc.uri, true)
        })
      }
    }

    await expect(schedulePane.mintNew({ session: { store } } as any, {
      newBase: 'https://pod.example/schedule/',
      noIndexHTML: true,
      me: $rdf.sym('https://pod.example/profile#me')
    })).rejects.toThrow(`Failed to set Read-Write ACL on results file ${resultsUri}`)

    expect(setACLUserPublic).toHaveBeenCalledOnce()
  })

  it('rejects Pad minting when its resource write fails', async () => {
    const store = {
      updater: {
        put: vi.fn((_doc, _statements, _contentType, callback) => {
          const callbackFn = callback as any
          callbackFn(
            'https://pod.example/pad/index.ttl',
            false,
            'write failed'
          )
        })
      },
      sym: (uri: string) => $rdf.sym(uri),
      add: vi.fn(),
      statementsMatching: vi.fn().mockReturnValue([])
    }

    await expect((padPane as any).mintNew({
      session: { store }
    }, {
      newBase: 'https://pod.example/pad/'
    })).rejects.toThrow('write failed')
  })

  it('writes the initial Pad linked-list pointers to the indexed subject', async () => {
    const store = $rdf.graph()
    const put = vi.fn((_doc, statements, _contentType, callback) => {
      expect(statements).toEqual(expect.arrayContaining([
        expect.objectContaining({
          subject: expect.objectContaining({
            uri: 'https://pod.example/pad/index.ttl#this'
          }),
          predicate: expect.objectContaining({ uri: 'http://www.w3.org/ns/pim/pad#next' }),
          object: expect.objectContaining({
            uri: 'https://pod.example/pad/index.ttl#this_line0'
          })
        }),
        expect.objectContaining({
          subject: expect.objectContaining({
            uri: 'https://pod.example/pad/index.ttl#this_line0'
          }),
          predicate: expect.objectContaining({ uri: 'http://www.w3.org/ns/pim/pad#next' }),
          object: expect.objectContaining({
            uri: 'https://pod.example/pad/index.ttl#this'
          })
        })
      ]))
      callback(_doc.uri, true)
    })
    store.updater = { put } as any

    await (padPane as any).mintNew({ session: { store } }, {
      newBase: 'https://pod.example/pad/',
      me: $rdf.sym('https://pod.example/profile#me')
    })

    expect((store.any(
      $rdf.sym('https://pod.example/pad/index.ttl#this'),
      $rdf.sym('http://www.w3.org/ns/pim/pad#next')
    ) as $rdf.NamedNode | undefined)?.uri).toBe('https://pod.example/pad/index.ttl#this_line0')
  })
})
