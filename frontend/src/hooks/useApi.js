import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Load data for a page. `fetcher` returns a promise of the data (or a value); it runs again when
 * `deps` change. ESLint checks `deps` for useApi like a useEffect (see eslint.config.js).
 *
 * - `loading` is true until the first result for the current deps arrives (show a spinner).
 * - `reload()` fetches again but keeps the current data on screen (`refreshing` is true meanwhile),
 *   so a refresh after an action never blanks the page.
 * - Answers to superseded requests are ignored, so a slow old response cannot overwrite a newer one.
 */
export function useApi(fetcher, deps) {
  const [state, setState] = useState({ data: undefined, error: null, loading: true, refreshing: false })
  const [nonce, setNonce] = useState(0)
  const latest = useRef(0)
  const soft = useRef(false)

  useEffect(() => {
    const id = ++latest.current
    const keepData = soft.current
    soft.current = false
    setState(s => (keepData
      ? { ...s, refreshing: true }
      : { data: undefined, error: null, loading: true, refreshing: false }))
    Promise.resolve()
      .then(fetcher)
      .then(
        data => { if (id === latest.current) setState({ data, error: null, loading: false, refreshing: false }) },
        error => { if (id === latest.current) setState(s => ({ ...s, error, loading: false, refreshing: false })) },
      )
    // The caller's deps are checked where useApi is called; `fetcher` is a new function every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce])

  const reload = useCallback(() => {
    soft.current = true
    setNonce(n => n + 1)
  }, [])

  const setData = useCallback(update => {
    setState(s => ({ ...s, data: typeof update === 'function' ? update(s.data) : update }))
  }, [])

  return { ...state, reload, setData }
}
