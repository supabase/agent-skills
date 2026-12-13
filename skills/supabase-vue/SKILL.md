---
name: supabase-vue
description: "Read this in addition to the supabase skill for ANY task in a Vue project that uses Supabase (package.json lists vue, or the code has .vue files), before writing code. Covers Vue-specific bugs the supabase skill does not: inputs left showing a failed save, async results applied after the route, search or session changed, and watchers in pages cached by KeepAlive. Triggers: Vue 3, Vite, Vue Router, Composition API, composables, supabase-js in .vue components, Realtime in Vue, Auth guards in Vue Router."
metadata:
  author: supabase
  version: "0.0.0"
---

# Supabase with Vue

Vue-specific traps that come up when a Vue 3 app reads and writes Supabase data. Use it together with the `supabase` skill, which covers the Supabase side (RLS, migrations, Realtime publication, typed client).

## 1. A failed save must not leave an input showing the unsaved value

A native input with a one-way binding (`:checked="item.done"`, `:value="item.title"`) keeps whatever the user clicked or typed. Vue only writes the DOM property again when the bound value changes, so if the save fails and the state never changed, the checkbox stays ticked (or the field keeps the text) while the data says otherwise.

When a save is started from an input, make the failure path put the input back. Any of these works:

- Update the state optimistically before the request and roll it back on error, so the bound value changes and Vue re-renders the input.
- On error, reset the element directly: `(event.target as HTMLInputElement).checked = item.done`.
- Bind the input to local state with `v-model` and reset that state on error.

supabase-js does not throw on request or network errors: check `error` from every call (`const { error } = await supabase.from(…).update(…)`) and run the failure path there, not only in a `catch`.

## 2. After an `await`, check that the result still belongs to what is on screen

Between sending a request and getting its response, the user can navigate to another record, change the search text, sign out, or another request can finish first. Code that writes the response into state without checking shows data for the wrong record or the previous user.

After every `await` that writes to state (loads, inserts, updates, rollbacks, counts, "load more"), check that the context it was started for is still current before using the result:

```ts
let generation = 0;

async function loadItems() {
  const current = ++generation;          // bump on route change, sign-out, new search
  const listId = currentListId.value;
  const { data, error } = await supabase.from('items').select('*').eq('list_id', listId);
  if (current !== generation || listId !== currentListId.value) return; // stale
  // …use data / error
}
```

- A staleness check decides whether to *apply a response to the list*; it must never skip the failure handling of a write. If a save fails, always show the error and put the input back (rule 1), even when the context changed in the meantime: check `error` first, then decide whether the data is still current.
- Apply the same check to writes and rollbacks, not only to reads: an insert that finishes after the user navigated away must not be appended to the next page's list, and a rollback must not restore a snapshot taken before sign-out.
- Module-level state in composables outlives components and sessions. On sign-out, clear it **and** invalidate requests still in flight (bump the generation), or a late response puts the previous user's data back.
- Alternatively cancel the previous request with `.abortSignal(signal)` and `onWatcherCleanup` (or the watcher's `onCleanup`).
- "Load more" with offset paging (`.range(loaded, loaded + n - 1)`) is not safe next to live inserts or refreshes: a row inserted at the top shifts every offset, so the next page repeats the last row already shown. A generation check does not fix this. Append only rows whose `id` is not already in the list, or fetch the next page after the last loaded row (keyset: `.lt('created_at', last.created_at)` or `.lt('id', last.id)`), and disable "Load more" while any load or refresh of the list is in flight.
- When several sources update the same number (a local +1/−1 and a Realtime refresh), keep one source of truth: refetch, or apply only the change from the server, never both.

## 3. Pages cached by `<KeepAlive>` keep their watchers running

A component inside `<KeepAlive>` is deactivated, not unmounted, when the user navigates away. Its watchers keep running, and `useRoute()` always returns the *current* route, so on another page `route.params.id` is `undefined` (`Number(undefined)` is `NaN`). A `watch` on the route or on an id computed from it then fires on the other page and again on return, resetting the list, the search and the loaded pages, and querying a missing id.

- Prefer passing the id as a route prop (`props: true` on the route) and watching the prop: a cached page keeps its props while deactivated, so the watcher fires only when the id really changes.
- Otherwise guard the watcher itself: return early unless `route.name` is this page's route and the id is a valid number, and skip the reload when the id has not changed.
- Do not add boolean flags to suppress another watcher ("skip the next search reload"): a flag that is set when the other watcher does not fire (for example the search was already empty) stays set and silently swallows the user's next change. Derive the reload from current values instead: one `watch([id, search], …)` that resets and reloads, or compare with the previous values the watcher receives.
- Use `onActivated`/`onDeactivated` for work that should pause while the page is hidden (Realtime channels, timers, listeners); `onMounted`/`onUnmounted` run only once for a cached page.
- On sign-out, make sure nothing cached keeps the previous user's data: render the `<KeepAlive>` only while signed in, or key or clear the cache when the user changes.
