/**
 * Model-picker selection state and debounced persistence.
 *
 * Model toggles are immediate by design: the picker is a direct inventory
 * control, not part of the staged settings form.
 */
function useModelSelection({ status, draft, setDraft, load, setErr }) {
  const debounceTimerRef = React.useRef(null)
  const pendingRef = React.useRef(null)
  const saveChainRef = React.useRef(Promise.resolve())

  const postDisabledModels = React.useCallback((nextDisabled) => {
    const run = async () => {
      try {
        const res = await fetchWithTimeout(`${ROUTE_PREFIX}/models/toggle`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ disabledModels: nextDisabled }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`)
        await load()
      } catch (error) {
        console.warn('[dsh-clinebot] Failed saving disabled models:', error)
        setErr(String(error?.message || error))
      }
    }
    saveChainRef.current = saveChainRef.current.then(run, run)
    return saveChainRef.current
  }, [load, setErr])

  React.useEffect(() => () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    const pending = pendingRef.current
    pendingRef.current = null
    if (pending && typeof fetch === 'function') {
      // Flush a pending debounce on unmount so a quick navigation does not
      // silently discard the last toggle.
      fetch(`${ROUTE_PREFIX}/models/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disabledModels: pending }),
        keepalive: true,
      }).catch(() => null)
    }
  }, [])

  function debounceSaveDisabledModels(nextDisabled, previousDisabled) {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    pendingRef.current = nextDisabled
    debounceTimerRef.current = setTimeout(() => {
      pendingRef.current = null
      postDisabledModels(nextDisabled)
    }, 400)
  }

  function handleToggleModel(id) {
    const current = draft?.disabledModels || []
    const next = current.includes(id)
      ? current.filter((entry) => entry !== id)
      : [...current, id]
    const all = status?.availableModels || []
    const enabled = all.map((model) => model.id).filter((modelId) => !next.includes(modelId))
    setDraft({ ...(draft || {}), disabledModels: next, enabledModels: enabled })
    debounceSaveDisabledModels(next, current)
  }

  function handleSetModelsFilter(type) {
    const all = status?.availableModels || []
    let allowed = new Set()
    if (type === 'all') allowed = new Set(all.map((model) => model.id))
    else if (type === 'vision') allowed = new Set(all.filter((model) => model.input?.includes('image') || model.input?.includes('vision')).map((model) => model.id))
    else if (type === 'coding') allowed = new Set(all.filter((model) => model.category === 'coding').map((model) => model.id))
    else if (type === 'recommended') allowed = new Set(all.filter((model) => model.recommended).map((model) => model.id))

    const current = draft?.disabledModels || []
    const nextDisabled = all.map((model) => model.id).filter((id) => !allowed.has(id))
    const nextEnabled = Array.from(allowed)
    setDraft({ ...(draft || {}), disabledModels: nextDisabled, enabledModels: nextEnabled })
    debounceSaveDisabledModels(nextDisabled, current)
  }

  return { handleToggleModel, handleSetModelsFilter }
}
