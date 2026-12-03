import { useCallback, useEffect, useRef, useState } from 'react'

import { useActiveWeb3React } from './web3'

export const REFERRAL_AUTH_KEY = 'metadexa_referral_auth'
const AUTH_TTL_MS = 24 * 60 * 60 * 1000 // 1 day

export interface ReferralAuth {
  message: string
  signature: string
}

interface StoredAuth extends ReferralAuth {
  address: string
  expiresAt: number
}

/** Reads the stored proof; evicts it if expired or signed by another address. */
function loadAuth(account?: string | null): ReferralAuth | null {
  try {
    const raw = localStorage.getItem(REFERRAL_AUTH_KEY)
    if (!raw || !account) return null // no account yet (wallet still connecting): keep storage as is
    const { address, message, signature, expiresAt }: StoredAuth = JSON.parse(raw)
    if (address?.toLowerCase() !== account.toLowerCase() || !(Date.now() < expiresAt)) {
      localStorage.removeItem(REFERRAL_AUTH_KEY)
      return null
    }
    return { message, signature }
  } catch {
    return null
  }
}

/** Signed proof that the connected wallet owns its address, cached for 1 day. */
export function useReferralAuth() {
  const { account, library, chainId } = useActiveWeb3React()
  const [auth, setAuth] = useState<ReferralAuth | null>(() => loadAuth(account))
  const [isSigning, setIsSigning] = useState(false)
  const prevAccount = useRef(account)

  const clear = useCallback(() => {
    try {
      localStorage.removeItem(REFERRAL_AUTH_KEY)
    } catch {}
    setAuth(null)
  }, [])

  useEffect(() => {
    if (prevAccount.current && !account) clear()
    // disconnected
    else setAuth(loadAuth(account))
    prevAccount.current = account
  }, [account, clear])

  const sign = useCallback(async () => {
    if (!account || !library) return
    const now = Date.now()
    const expiresAt = now + AUTH_TTL_MS
    // EIP-4361 (SIWE) shape: wallets warn when the site domain differs from the message domain.
    // The nonce only satisfies the format; the backend does not track it (stateless design).
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
    const message = [
      `${window.location.host} wants you to sign in with your Ethereum account:`,
      account,
      '',
      'Metadexa referral login. No transaction is sent.',
      '',
      `URI: ${window.location.origin}`,
      'Version: 1',
      `Chain ID: ${chainId}`,
      `Nonce: ${nonce}`,
      `Issued At: ${new Date(now).toISOString()}`,
      `Expiration Time: ${new Date(expiresAt).toISOString()}`,
    ].join('\n')
    setIsSigning(true)
    try {
      const signature = await library.getSigner(account).signMessage(message)
      localStorage.setItem(REFERRAL_AUTH_KEY, JSON.stringify({ address: account, message, signature, expiresAt }))
      setAuth({ message, signature })
    } catch {
      // user rejected (or storage failed): stay unauthenticated
    } finally {
      setIsSigning(false)
    }
  }, [account, library, chainId])

  return { auth, sign, isSigning, clear }
}
