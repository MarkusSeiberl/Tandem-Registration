import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MailSettings from './MailSettings'
import * as api from './api'
import type { MailSettings as MailState, Settings } from './api'

vi.mock('./api', () => ({
  saveMailSettings: vi.fn(),
  sendTestMail: vi.fn(),
}))

const STORED: MailState = {
  address: 'club@gmail.com', senderName: 'HFSC Skydive Freistadt', hasPassword: true, editable: true,
}

const answer = (mail: Partial<MailState>) => ({ mail: { ...STORED, ...mail } }) as Settings

describe('MailSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.saveMailSettings).mockImplementation(async (m) =>
      answer({ address: m.address, senderName: m.senderName, hasPassword: true }))
    vi.mocked(api.sendTestMail).mockResolvedValue()
  })

  it('shows a stored password as gespeichert with Ändern instead of a field', () => {
    render(<MailSettings mail={STORED} onSaved={vi.fn()} />)
    expect(screen.getByText('gespeichert ••••')).toBeInTheDocument()
    expect(screen.queryByLabelText('App-Passwort')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ändern' })).toBeInTheDocument()
  })

  it('saves address, sender and a new password, and hands the answer back', async () => {
    const onSaved = vi.fn()
    render(<MailSettings mail={{ ...STORED, address: '', hasPassword: false }} onSaved={onSaved} />)
    await userEvent.type(screen.getByLabelText('Gmail-Adresse'), 'new@gmail.com')
    await userEvent.type(screen.getByLabelText('App-Passwort'), 'abcd efgh ijkl mnop')
    await userEvent.click(screen.getByRole('button', { name: 'E-Mail-Einstellungen speichern' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(api.saveMailSettings).toHaveBeenCalledWith({
      address: 'new@gmail.com', senderName: 'HFSC Skydive Freistadt', appPassword: 'abcd efgh ijkl mnop',
    })
    expect(await screen.findByText('gespeichert ••••')).toBeInTheDocument()
  })

  it('keeps the stored password when Ändern is left empty', async () => {
    render(<MailSettings mail={STORED} onSaved={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ändern' }))
    expect(screen.getByLabelText('App-Passwort')).toHaveValue('')
    await userEvent.clear(screen.getByLabelText('Absendername'))
    await userEvent.type(screen.getByLabelText('Absendername'), 'Club')
    await userEvent.click(screen.getByRole('button', { name: 'E-Mail-Einstellungen speichern' }))
    await waitFor(() => expect(api.saveMailSettings).toHaveBeenCalled())
    expect(vi.mocked(api.saveMailSettings).mock.calls[0][0]).toEqual({
      address: 'club@gmail.com', senderName: 'Club',
    })
  })

  it('switches mail off when the address is emptied', async () => {
    render(<MailSettings mail={STORED} onSaved={vi.fn()} />)
    await userEvent.clear(screen.getByLabelText('Gmail-Adresse'))
    await userEvent.click(screen.getByRole('button', { name: 'E-Mail-Einstellungen speichern' }))
    await waitFor(() => expect(api.saveMailSettings).toHaveBeenCalled())
    expect(vi.mocked(api.saveMailSettings).mock.calls[0][0]).toMatchObject({ address: '', clearPassword: true })
  })

  it('shows the server error when saving fails', async () => {
    vi.mocked(api.saveMailSettings).mockRejectedValue(new Error('E-Mail-Adresse ungültig'))
    render(<MailSettings mail={STORED} onSaved={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'E-Mail-Einstellungen speichern' }))
    expect(await screen.findByText('E-Mail-Adresse ungültig')).toBeInTheDocument()
  })

  it('is read-only away from the manifest PC', () => {
    render(<MailSettings mail={{ ...STORED, editable: false }} onSaved={vi.fn()} />)
    expect(screen.getByText('Nur am Manifest-PC änderbar')).toBeInTheDocument()
    expect(screen.getByLabelText('Gmail-Adresse')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Testmail senden' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'E-Mail-Einstellungen speichern' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ändern' })).not.toBeInTheDocument()
  })

  it('sends a test mail with what is typed and reports success', async () => {
    render(<MailSettings mail={STORED} onSaved={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ändern' }))
    await userEvent.type(screen.getByLabelText('App-Passwort'), 'neu')
    await userEvent.click(screen.getByRole('button', { name: 'Testmail senden' }))
    expect(await screen.findByText('Testmail gesendet')).toBeInTheDocument()
    expect(api.sendTestMail).toHaveBeenCalledWith({ address: 'club@gmail.com', appPassword: 'neu' })
  })

  it('shows why the test mail failed', async () => {
    vi.mocked(api.sendTestMail).mockRejectedValue(new Error('Anmeldung abgelehnt – App-Passwort in Einstellungen prüfen'))
    render(<MailSettings mail={STORED} onSaved={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Testmail senden' }))
    expect(await screen.findByText('Anmeldung abgelehnt – App-Passwort in Einstellungen prüfen')).toBeInTheDocument()
  })
})
