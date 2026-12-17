/**
 * Serialize account and settings mutations.
 *
 * Every account route persists a full settings snapshot, so two concurrent
 * requests that each read `live()` can lose one write. One queue per route
 * registration keeps adds, deletes, renames and active-account switches in a
 * single order and re-reads the snapshot inside the queued task.
 */
export function createAccountMutationQueue({ ctx, live, getSettingsApi, syncProviderState, Config, plainConfig }) {
  let tail = Promise.resolve()

  function runAccountMutation(task) {
    const run = tail.then(task)
    tail = run.catch((err) => {
      ctx?.logger?.warn?.(`[dsh-clinebot] Account mutation queue task failed: ${err?.message || err}`)
    })
    return run
  }

  function runSettingsMutation(mutate) {
    return runAccountMutation(async () => {
      const settingsApi = getSettingsApi()
      if (!settingsApi || (typeof settingsApi.replace !== 'function' && typeof settingsApi.mutate !== 'function')) {
        const err = new Error('Settings service unavailable or read-only')
        err.status = 503
        throw err
      }
      if (typeof settingsApi.mutate === 'function') {
        return settingsApi.mutate((current) => mutate(current))
      }
      const current = plainConfig(live())
      const next = plainConfig(Config({ ...current, ...mutate(current) }))
      await settingsApi.replace(next)
      await syncProviderState(next)
      return next
    })
  }

  return { runAccountMutation, runSettingsMutation }
}
