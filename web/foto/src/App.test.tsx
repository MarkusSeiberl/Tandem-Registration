import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { listPhotoGuests, uploadPhoto } from './api'
import { shrinkPhoto } from './shrink'
import { fireChangedEvent } from './setupTests'

vi.mock('./api', () => ({
  listPhotoGuests: vi.fn(),
  uploadPhoto: vi.fn(),
  photoUrl: (id: number) => `/api/registrations/${id}/photo.jpg`,
}))
vi.mock('./shrink', () => ({ shrinkPhoto: vi.fn() }))

const GUESTS = [
  { id: 1, first_name: 'Anna', last_name: 'Muster', has_photo: false },
  { id: 2, first_name: 'Ben', last_name: 'Beispiel', has_photo: true },
]
const WLAN = 'Speichern fehlgeschlagen. Prüfe das WLAN und versuche es noch einmal.'
const shrunk = new Blob(['x'], { type: 'image/jpeg' })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(listPhotoGuests).mockResolvedValue(GUESTS)
  vi.mocked(shrinkPhoto).mockResolvedValue(shrunk)
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
})

function fileInput(container: HTMLElement) {
  return container.querySelector('input[type="file"]') as HTMLInputElement
}

async function takePhotoOfAnna(container: HTMLElement) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /Anna Muster/ }))
  const file = new File(['raw'], 'p.jpg', { type: 'image/jpeg' })
  await user.upload(fileInput(container), file)
  await screen.findByRole('heading', { name: 'Anna Muster' })
  return { user, file }
}

describe('photo app', () => {
  it('lists the guests the server sends, with their photo state', async () => {
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Anna Muster kein Foto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ben Beispiel Foto ✓' })).toBeInTheDocument()
  })

  it('says so when there are no guests', async () => {
    vi.mocked(listPhotoGuests).mockResolvedValue([])
    render(<App />)
    expect(await screen.findByText('Heute noch keine Anmeldungen.')).toBeInTheDocument()
  })

  it('a tap on a guest without photo opens the camera', async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click')
    render(<App />)
    await userEvent.setup().click(await screen.findByRole('button', { name: /Anna Muster/ }))
    expect(click).toHaveBeenCalled()
    click.mockRestore()
  })

  it('shows the shrunk photo under the guest name before saving', async () => {
    const { container } = render(<App />)
    const { file } = await takePhotoOfAnna(container)
    expect(shrinkPhoto).toHaveBeenCalledWith(file)
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:preview')
    expect(screen.getByRole('button', { name: 'Neu aufnehmen' })).toBeInTheDocument()
  })

  it('saves and returns to the list', async () => {
    vi.mocked(uploadPhoto).mockResolvedValue({ ok: true })
    const { container } = render(<App />)
    const { user } = await takePhotoOfAnna(container)
    await user.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(uploadPhoto).toHaveBeenCalledWith(1, shrunk)
    expect(await screen.findByRole('button', { name: /Ben Beispiel/ })).toBeInTheDocument()
  })

  it('keeps the photo and says why when saving fails', async () => {
    vi.mocked(uploadPhoto).mockResolvedValue({ ok: false, gone: false, message: WLAN })
    const { container } = render(<App />)
    const { user } = await takePhotoOfAnna(container)
    await user.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(WLAN)
    expect(screen.getByRole('img')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeEnabled()
  })

  it('a guest deleted meanwhile sends staff back to the list', async () => {
    const message = 'Diesen Gast gibt es nicht mehr.'
    vi.mocked(uploadPhoto).mockResolvedValue({ ok: false, gone: true, message })
    const { container } = render(<App />)
    const { user } = await takePhotoOfAnna(container)
    await user.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('button', { name: /Ben Beispiel/ })).toBeInTheDocument()
  })

  it('a guest with a photo opens it with Neu aufnehmen', async () => {
    render(<App />)
    await userEvent.setup().click(await screen.findByRole('button', { name: /Ben Beispiel/ }))
    expect(screen.getByRole('heading', { name: 'Ben Beispiel' })).toBeInTheDocument()
    expect(screen.getByRole('img')).toHaveAttribute('src', '/api/registrations/2/photo.jpg')
    expect(screen.getByRole('button', { name: 'Neu aufnehmen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Zurück' })).toBeInTheDocument()
  })

  it('reloads the list when the server reports a change', async () => {
    render(<App />)
    await screen.findByRole('button', { name: /Anna Muster/ })
    fireChangedEvent()
    await waitFor(() => expect(listPhotoGuests).toHaveBeenCalledTimes(2))
  })
})
