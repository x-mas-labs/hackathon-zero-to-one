import { client } from './google'
import { locale, t, type Locale } from './locale'

const storageKey = 'merry.alert.order'
const pendingKey = (owner: string) => 'xauna.pendingMail.' + owner
export function pendingOrder(owner: string) {
  try { return localStorage.getItem(pendingKey(owner)) } catch { return null }
}
function remember(owner: string, orderId: string, clear = false) {
  try {
    if (!clear) localStorage.setItem(pendingKey(owner), orderId)
    else if (pendingOrder(owner) === orderId) localStorage.removeItem(pendingKey(owner))
  } catch { /* Same-tab retries still have the order in session storage. */ }
}
const inbox = '/?mailbox=inbox&lang=' + locale

async function payment(owner: string, input: object) {
  const session = (await client?.auth.getSession())?.data.session
  if (!session || session.user.id !== owner) throw new Error('Account changed')
  const result = await fetch('/api/alert-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify({ ...input, owner }),
  })
  if (!result.ok) throw new Error('Payment unavailable')
  return result.json()
}

export async function startAlertCheckout(owner: string, sealedAt: string, language: Locale) {
  if (pendingOrder(owner)) throw Error('Check the previous order first')
  const order = await payment(owner, { action: 'order', sealedAt, language })
  if (!order.orderId || order.amount !== 990 || !order.clientKey) throw new Error('Invalid order')
  sessionStorage.setItem(
    storageKey,
    JSON.stringify({ owner, language, orderId: order.orderId, clientKey: order.clientKey }),
  )
  location.assign('/alert-checkout.html')
}

export async function recoverOrder(owner: string) {
  const orderId = pendingOrder(owner)
  if (!orderId) throw Error('Missing order')
  const result = await payment(owner, { action: 'recover', orderId, amount: 990 })
  if (result.paid !== true && result.canceled !== true) throw Error('Unconfirmed')
  remember(owner, orderId, true)
  try {
    const current = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
    if (current?.orderId === orderId) sessionStorage.removeItem(storageKey)
  } catch { /* The server has already resolved this order. */ }
  return result.paid === true
}

// Remove provider parameters from history before loading the mailbox or rendering a link.
export function paymentReturn() {
  const params = new URLSearchParams(location.search)
  const status = params.get('alertPayment')
  if (!status) return
  const recovering = status === 'recover'
  history.replaceState(null, '', status === 'success' || recovering ? inbox + '&alertPayment=recover' : inbox)
  const main = document.createElement('main')
  main.className = 'panel stack'
  const title = document.createElement('h1')
  title.textContent = t('매칭 이메일 알림', 'Match email alert', 'マッチ通知メール')
  const message = document.createElement('p')
  message.setAttribute('role', 'status')
  const retry = document.createElement('button')
  retry.textContent = t('같은 주문 다시 확인', 'Check this order again', '同じ注文を再確認')
  const back = document.createElement('a')
  back.href = inbox
  back.textContent = t('X-AUNA로 돌아가기', 'Return to X-AUNA', 'X-AUNAに戻る')
  main.append(title, message, back)
  document.getElementById('root')!.replaceChildren(main)
  async function check() {
    retry.remove()
    message.textContent = t('결제를 확인하고 있어요.', 'Checking payment.', '決済を確認しています。')
    try {
      const order = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
      if (status !== 'success' && !recovering) {
        sessionStorage.removeItem(storageKey)
        message.textContent = t(
          '결제를 완료하지 않았어요.',
          'Checkout was not completed.',
          '決済は完了していません。',
        )
        return
      }
      if (
        !order?.owner ||
        !order.orderId ||
        (!recovering && (params.get('orderId') !== order.orderId ||
          params.get('amount') !== '990' || !params.get('paymentKey')))
      )
        throw new Error()
      remember(order.owner, order.orderId)
      const result = await payment(order.owner, {
        action: recovering ? 'recover' : 'confirm',
        orderId: order.orderId,
        amount: 990,
        paymentKey: recovering ? undefined : params.get('paymentKey'),
      })
      if (result.paid !== true && result.canceled !== true) throw new Error()
      remember(order.owner, order.orderId, true)
      history.replaceState(null, '', inbox)
      sessionStorage.removeItem(storageKey)
      message.textContent = result.paid
        ? t(
            '990원 결제를 확인했어요. 편지함에서 알림 상태를 확인하세요.',
            '₩990 payment confirmed. Check the email alert status in your mailbox.',
            '990ウォンの決済を確認しました。郵便受けで通知設定をご確認ください。',
          )
        : t(
            '결제가 취소됐거나 만료됐어요.',
            'The payment was canceled or expired.',
            '決済はキャンセルまたは期限切れになりました。',
          )
    } catch {
      message.textContent = t(
        '결제 상태를 확인하지 못했어요. 다시 결제하지 말고 같은 주문을 확인해 주세요.',
        'Payment unconfirmed. Check the same order before paying again.',
        '決済状況を確認できませんでした。再度支払わず、同じ注文をご確認ください。',
      )
      back.before(retry)
    }
  }
  retry.onclick = check
  void check()
  return true
}
