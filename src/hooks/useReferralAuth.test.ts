import { act, renderHook } from '@testing-library/react-hooks'

import { REFERRAL_AUTH_KEY, useReferralAuth } from './useReferralAuth'
import { useActiveWeb3React } from './web3'

jest.mock('./web3')
// jsdom has no crypto.getRandomValues
Object.defineProperty(global, 'crypto', { value: require('crypto').webcrypto })
const mockWeb3 = useActiveWeb3React as jest.MockedFunction<typeof useActiveWeb3React>

const store = (address: string, expiresAt: number) =>
  localStorage.setItem(REFERRAL_AUTH_KEY, JSON.stringify({ address, message: 'm', signature: 's', expiresAt }))

describe('useReferralAuth', () => {
  beforeEach(() => localStorage.clear())

  it('returns a valid proof for the same address (case-insensitive)', () => {
    mockWeb3.mockReturnValue({ account: '0xABC' } as any)
    store('0xabc', Date.now() + 10000)
    expect(renderHook(() => useReferralAuth()).result.current.auth).toEqual({ message: 'm', signature: 's' })
  })

  it('drops an expired proof', () => {
    mockWeb3.mockReturnValue({ account: '0xabc' } as any)
    store('0xabc', Date.now() - 1)
    expect(renderHook(() => useReferralAuth()).result.current.auth).toBeNull()
    expect(localStorage.getItem(REFERRAL_AUTH_KEY)).toBeNull()
  })

  it('drops a proof for another address', () => {
    mockWeb3.mockReturnValue({ account: '0xdef' } as any)
    store('0xabc', Date.now() + 10000)
    expect(renderHook(() => useReferralAuth()).result.current.auth).toBeNull()
    expect(localStorage.getItem(REFERRAL_AUTH_KEY)).toBeNull()
  })

  it('signs a SIWE-shaped message with domain and address', async () => {
    const signMessage = jest.fn().mockResolvedValue('sig')
    mockWeb3.mockReturnValue({ account: '0xabc', chainId: 1, library: { getSigner: () => ({ signMessage }) } } as any)
    const { result } = renderHook(() => useReferralAuth())
    await act(() => result.current.sign())
    const message: string = signMessage.mock.calls[0][0]
    expect(message).toContain(`${window.location.host} wants you to sign in with your Ethereum account:\n0xabc`)
    expect(message).toMatch(/Chain ID: 1\nNonce: [0-9a-f]{16}\nIssued At: .+\nExpiration Time: /)
    expect(result.current.auth).toEqual({ message, signature: 'sig' })
  })
})
