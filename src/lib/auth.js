const ITERATIONS = 120000
const KEY_BYTES = 32
const SALT_BYTES = 16

function toBase64(bytes) {
  let binary = ''
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  for (let i = 0; i < array.length; i += 1) binary += String.fromCharCode(array[i])
  return btoa(binary)
}

function fromBase64(text) {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function requireCrypto() {
  if (!window.crypto?.subtle) throw new Error('当前环境不支持密码加密')
  return window.crypto
}

async function derive(password, salt, iterations) {
  const crypto = requireCrypto()
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    KEY_BYTES * 8
  )
  return new Uint8Array(bits)
}

export async function hashPassword(password) {
  const crypto = requireCrypto()
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const hash = await derive(String(password), salt, ITERATIONS)
  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`
}

export async function verifyPassword(password, stored) {
  if (!stored) return false
  const parts = String(stored).split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false
  const iterations = Number(parts[1]) || ITERATIONS
  try {
    const salt = fromBase64(parts[2])
    const expected = fromBase64(parts[3])
    const actual = await derive(String(password), salt, iterations)
    if (actual.length !== expected.length) return false
    let diff = 0
    for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ expected[i]
    return diff === 0
  } catch {
    return false
  }
}
