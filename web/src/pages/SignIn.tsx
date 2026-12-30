import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api'
import { Logo } from '../App'
import { InstallButton } from '../install'
import { Button, Form, Problem, useSession } from '../ui'

export default function SignIn() {
  const { session: { app }, refresh } = useSession()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const go = useNavigate()
  const enter = async (path: string, values?: unknown) => { await api(path, 'POST', values); go(path === 'register' ? '/devices/new' : '/'); await refresh() }
  return (
    <div className="grid min-h-full md:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col justify-between gap-10 bg-sign p-6 text-white md:p-12">
        <div><Logo name={app.name} /></div>
        <div className="max-w-lg">
          <h1 className="text-4xl font-extrabold leading-[1.08] md:text-5xl">Know where every truck is.</h1>
          <p className="mt-4 text-lg text-white/90">Connect the GPS tracker you already have, or start with a phone. Then follow vehicles, trips and deliveries in one place.</p>
        </div>
        <p className="hidden text-sm text-white/85 md:block">Works with more than 2,000 tracker models through the open source Traccar engine.</p>
      </div>
      <div className="flex items-center justify-center bg-white p-6">
        <div className="w-full max-w-sm">
          <Problem>{error}</Problem>
          {app.demo && !creating && (
            <div className="mb-7 rounded-xl bg-sign-tint p-4">
              <p className="mb-3">Look around with six simulated vehicles. No account needed.</p>
              <Button onClick={() => enter('demo').catch((e: Error) => setError(e.message))}>Open the demo fleet</Button>
            </div>
          )}
          <h2 className="mb-4 text-xl font-bold">{creating ? 'Create your company' : 'Sign in'}</h2>
          {creating
            ? <Form key="new" submit="Create company" onSubmit={(v) => enter('register', v)} fields={[
                { name: 'company', label: 'Company name', required: true, autoComplete: 'organization' }, { name: 'name', label: 'Your name', required: true, autoComplete: 'name' },
                { name: 'email', label: 'Email', type: 'email', required: true, autoComplete: 'email' }, { name: 'password', label: 'Password', type: 'password', required: true, help: 'At least 10 characters.', autoComplete: 'new-password' }]} />
            : <Form key="in" submit="Sign in" onSubmit={(v) => enter('login', v)} fields={[
                { name: 'email', label: 'Email', type: 'email', required: true, autoComplete: 'email' }, { name: 'password', label: 'Password', type: 'password', required: true, autoComplete: 'current-password' }]} />}
          <InstallButton className="mt-6 flex h-11 items-center gap-2 font-semibold text-sign underline underline-offset-2" />
          {app.registration && <p className="mt-6">{creating ? 'Already have an account?' : 'New here?'} <button className="font-semibold text-sign underline underline-offset-2" onClick={() => setCreating(!creating)}>{creating ? 'Sign in' : 'Create your company'}</button></p>}
        </div>
      </div>
    </div>
  )
}
