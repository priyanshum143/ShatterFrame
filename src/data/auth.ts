import type { SupabaseClient, User as SupabaseUser } from '@supabase/supabase-js'

export interface User {
  id: string
  name: string
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** False until .env.local is filled in. The game still works, only without accounts. */
export const accountsEnabled = Boolean(url && key)

let client: Promise<SupabaseClient> | undefined
/** Loaded on demand so the client library does not delay the first screen. */
export function supabase(): Promise<SupabaseClient> {
  if (!url || !key) return Promise.reject(new Error('Supabase is not configured'))
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url, key, { auth: { flowType: 'pkce' } }),
  )
  return client
}

const toUser = (u: SupabaseUser): User => ({
  id: u.id,
  name: u.user_metadata?.full_name || u.user_metadata?.name || u.email || 'Player',
})

/** Also completes a sign-in when the page was opened by Google's redirect. */
export async function currentUser(): Promise<User | null> {
  if (!accountsEnabled) return null
  const { data, error } = await (await supabase()).auth.getSession()
  if (error) throw error
  return data.session ? toUser(data.session.user) : null
}

/** Leaves the page. Anything worth keeping must already be in storage. */
export async function signIn(): Promise<void> {
  const { error } = await (await supabase()).auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + import.meta.env.BASE_URL },
  })
  if (error) throw error
}

export async function signOut(): Promise<void> {
  // This device only; other devices stay signed in.
  const { error } = await (await supabase()).auth.signOut({ scope: 'local' })
  if (error) throw error
}
