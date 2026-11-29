import { useEffect, useRef, useState } from 'react'
import { ArrowDownUp, CheckCircle2, RefreshCw } from 'lucide-react'
import { formatUnits, type Hash } from 'viem'

import { amount, explorer } from '../lib/format'
import type { PublicSnapshot } from '../lib/types'
import type { WalletState } from '../lib/use-wallet'
import {
  AVALANCHE_CHAIN_ID,
  buyOre,
  checkTransaction,
  parseTokenAmount,
  quoteOre,
  walletErrorMessage,
} from '../lib/wallet'
import type { TransactionProgress, WalletBalances } from '../lib/wallet'
import { Address, Amount, ExternalLink, Modal } from './ui'

type Draft = { input: string; balances: WalletBalances }

type SubmittedTransaction = {
  hash: Hash
  action: TransactionProgress['action']
}

const actionLabels: Record<TransactionProgress['action'], string> = {
  'approval-reset': 'Сброс предыдущего разрешения',
  approval: 'Разрешение на расход токенов',
  purchase: 'Покупка MagicOre',
  'open-claim': 'Создание заявки',
  'cancel-claim': 'Отмена заявки',
  'redeem-claim': 'Получение выплаты',
}

export function PurchaseWidget({
  data,
  wallet,
  onRefresh,
}: {
  data: PublicSnapshot
  wallet: WalletState
  onRefresh: () => Promise<void>
}) {
  const [input, setInput] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<TransactionProgress | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [success, setSuccess] = useState<{ hash: Hash; label: string } | null>(
    null,
  )
  const [uncertain, setUncertain] = useState<SubmittedTransaction | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkMessage, setCheckMessage] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)
  const latestProgress = useRef<TransactionProgress | null>(null)
  const { session, balances } = wallet
  const symbol = data.fund.magicOre.symbol

  useEffect(() => () => controller.current?.abort(), [session, wallet.chainId])

  let inputError: string | null = null
  let quote: bigint | null = null
  if (input && balances) {
    try {
      const parsed = parseTokenAmount(input, balances.dollarDecimals)
      quote = quoteOre(parsed, balances.dollarDecimals, balances.entryPrice)
      if (quote === 0n) inputError = 'Сумма слишком мала для покупки MagicOre'
      if (parsed > balances.dollarBalance)
        inputError = `Недостаточно ${balances.dollarSymbol}`
      if (
        session?.account.toLowerCase() ===
        data.fund.freeMine.owner.toLowerCase()
      )
        inputError = 'Владелец FreeMine не может покупать MagicOre'
    } catch (error) {
      inputError = walletErrorMessage(error)
    }
  }
  const mismatchedOre =
    balances && balances.ore.toLowerCase() !== data.chain.magicOre.toLowerCase()
  const operationsBlocked =
    busy || Boolean(uncertain) || wallet.chainId !== AVALANCHE_CHAIN_ID
  const canSubmit =
    session &&
    balances &&
    !mismatchedOre &&
    input &&
    !inputError &&
    !operationsBlocked &&
    !wallet.loading

  const completeTransaction = (transaction: SubmittedTransaction) => {
    setSuccess({
      hash: transaction.hash,
      label:
        transaction.action === 'approval' ||
        transaction.action === 'approval-reset'
          ? 'Разрешение подтверждено — покупка ещё не отправлена'
          : 'Транзакция подтверждена',
    })
    setFailure(null)
    setDraft(null)
    setProgress(null)
    setInput('')
  }

  const perform = async () => {
    if (!session || !draft || busy || uncertain) return
    const operation = new AbortController()
    controller.current = operation
    setBusy(true)
    setFailure(null)
    setProgress(null)
    setSuccess(null)
    latestProgress.current = null
    try {
      const hash = await buyOre(
        session,
        data.chain.freeMine,
        draft.input,
        draft.balances,
        {
          signal: operation.signal,
          onProgress: (next: TransactionProgress) => {
            latestProgress.current = next
            if (!operation.signal.aborted) setProgress(next)
          },
        },
      )
      if (operation.signal.aborted) return
      completeTransaction({ hash, action: 'purchase' })
      await Promise.allSettled([wallet.refresh(), onRefresh()])
    } catch (error) {
      if (!operation.signal.aborted) {
        setFailure(walletErrorMessage(error))
        const latest = latestProgress.current as TransactionProgress | null
        if (latest?.status === 'pending' && latest.hash) {
          setUncertain({ hash: latest.hash, action: latest.action })
          setCheckMessage(null)
        }
      }
    } finally {
      setBusy(false)
      if (operation.signal.aborted) {
        setDraft(null)
        setFailure(
          'Аккаунт или сеть изменились. Проверьте отправленные транзакции в кошельке.',
        )
        setProgress(null)
      }
    }
  }

  const resolveTransaction = async () => {
    if (!session || !uncertain || checking) return
    const operation = new AbortController()
    controller.current = operation
    setChecking(true)
    setCheckMessage(null)
    try {
      const result = await checkTransaction(session, uncertain.hash)
      if (operation.signal.aborted) return
      if (result === 'pending') {
        setCheckMessage(
          'Транзакция ещё не подтверждена. Повторите проверку позже.',
        )
        return
      }
      if (result === 'success') {
        completeTransaction(uncertain)
      } else {
        setFailure(
          'Транзакция завершилась с ошибкой в сети. Можно проверить сумму и повторить операцию.',
        )
        setDraft(null)
        setProgress(null)
      }
      setUncertain(null)
      await Promise.allSettled([wallet.refresh(), onRefresh()])
    } catch (error) {
      if (!operation.signal.aborted) setCheckMessage(walletErrorMessage(error))
    } finally {
      setChecking(false)
    }
  }

  const pendingNotice = uncertain && (
    <div className="notice warning" role="status">
      <div>
        <strong>
          {actionLabels[uncertain.action]}: результат пока неизвестен
        </strong>
        <p>Новые операции приостановлены до проверки отправленной транзакции</p>
        {checkMessage && <p>{checkMessage}</p>}
        <ExternalLink href={explorer(uncertain.hash, 'tx')}>
          Открыть транзакцию
        </ExternalLink>
      </div>
      <button
        className="button secondary"
        onClick={() => void resolveTransaction()}
        disabled={checking}
      >
        {checking ? 'Проверяем…' : 'Проверить статус'}
      </button>
    </div>
  )

  return (
    <section className="purchase-widget panel" id="purchase">
      <div className="purchase-heading panel-heading">
        <h2>Цена входа</h2>
        <span className="eyebrow">MAGIC ORE</span>
      </div>
      <div className="purchase-price">
        <div className="price-value">
          <span>$</span>
          {amount(balances?.entryPrice ?? data.fund.freeMine.entryPrice, 18, 6)}
        </div>
        <p>за 1 {symbol}</p>
      </div>
      {session && (
        <div className="purchase-form">
          {wallet.chainId !== AVALANCHE_CHAIN_ID && (
            <div className="notice warning">
              <span>В кошельке выбрана другая сеть</span>
              <button
                className="button secondary"
                onClick={() => void wallet.switchChain()}
                disabled={wallet.connecting}
              >
                Переключить на Avalanche
              </button>
            </div>
          )}
          {wallet.error && (
            <p role="alert" className="notice error">
              {wallet.error}
            </p>
          )}
          {mismatchedOre && (
            <p role="alert" className="notice error">
              Контракт MagicOre отличается от снимка сервера. Обновите данные
              Фонда.
            </p>
          )}
          {success && (
            <div className="notice positive" role="status">
              <CheckCircle2 size={18} />
              <strong>{success.label}</strong>
              <ExternalLink href={explorer(success.hash, 'tx')}>
                Транзакция
              </ExternalLink>
            </div>
          )}
          {!draft && pendingNotice}
          {!draft && failure && (
            <p className="notice error" role="alert">
              {failure}
            </p>
          )}
          <div className="purchase-balance">
            <div>
              <span>Ваш баланс {balances?.dollarSymbol ?? 'USDT'}</span>
              <strong>
                {balances ? (
                  <Amount
                    value={balances.dollarBalance}
                    decimals={balances.dollarDecimals}
                    symbol={balances.dollarSymbol}
                    places={6}
                  />
                ) : wallet.loading ? (
                  'Загрузка…'
                ) : (
                  '—'
                )}
              </strong>
            </div>
            <button
              className="icon-button"
              aria-label="Обновить баланс"
              title="Обновить баланс"
              onClick={() => void wallet.refresh()}
              disabled={wallet.loading || busy}
            >
              <RefreshCw size={17} className={wallet.loading ? 'spin' : ''} />
            </button>
          </div>
          <form
            onSubmit={event => {
              event.preventDefault()
              if (canSubmit && balances) {
                setFailure(null)
                setProgress(null)
                setDraft({ input, balances })
              }
            }}
          >
            <label className="field-label" htmlFor="trade-amount">
              Вы платите
            </label>
            <div className={`amount-input ${inputError ? 'invalid' : ''}`}>
              <input
                id="trade-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                value={input}
                onChange={event => setInput(event.target.value)}
                aria-invalid={!!inputError}
                aria-describedby="amount-help"
                disabled={!balances || operationsBlocked}
              />
              <span>{balances?.dollarSymbol ?? 'USDT'}</span>
            </div>
            <div className="balance-hint">
              <span>
                {balances
                  ? `Доступно: ${amount(balances.dollarBalance, balances.dollarDecimals, 6)}`
                  : 'Загрузите баланс кошелька'}
              </span>
              <button
                type="button"
                disabled={!balances || operationsBlocked}
                onClick={() => {
                  if (balances)
                    setInput(
                      formatUnits(
                        balances.dollarBalance,
                        balances.dollarDecimals,
                      ),
                    )
                }}
              >
                Макс
              </button>
            </div>
            <div id="amount-help">
              {inputError && (
                <p className="field-error" role="alert">
                  {inputError}
                </p>
              )}
            </div>
            <div className="quote-box">
              <ArrowDownUp size={18} />
              <span>Вы получите примерно</span>
              <strong>
                {quote === null ? (
                  '—'
                ) : (
                  <Amount value={quote} symbol={symbol} places={6} />
                )}
              </strong>
            </div>
            <button
              className="button primary full-width"
              type="submit"
              disabled={!canSubmit}
            >
              {busy ? 'Транзакция выполняется…' : 'Продолжить'}
            </button>
          </form>
        </div>
      )}
      {session && draft && (
        <Modal
          title="Покупка MagicOre"
          onClose={() => {
            setDraft(null)
            setFailure(null)
          }}
          busy={busy || checking}
        >
          <dl className="definition-list">
            <div>
              <dt>Аккаунт</dt>
              <dd>
                <Address value={session.account} />
              </dd>
            </div>
            <div>
              <dt>Сумма покупки</dt>
              <dd>
                {draft.input} {draft.balances.dollarSymbol}
              </dd>
            </div>
            <div>
              <dt>Примерно к получению</dt>
              <dd>
                <Amount
                  value={quoteOre(
                    parseTokenAmount(
                      draft.input,
                      draft.balances.dollarDecimals,
                    ),
                    draft.balances.dollarDecimals,
                    draft.balances.entryPrice,
                  )}
                  symbol={symbol}
                  places={6}
                />
              </dd>
            </div>
          </dl>
          <p className="panel-note">
            При необходимости кошелёк запросит разрешение на точную сумму, затем
            — подпись покупки. Итог зависит от цены в момент исполнения.
          </p>
          {progress && (
            <div className="transaction-progress" role="status">
              <strong>{actionLabels[progress.action]}</strong>
              <p>
                {progress.status === 'signature'
                  ? 'Подтвердите запрос в кошельке'
                  : progress.status === 'pending'
                    ? failure
                      ? 'Подтверждение не получено. Перед новой операцией проверьте статус отправленной транзакции по ссылке ниже.'
                      : 'Ожидание подтверждения в сети…'
                    : progress.status === 'failed'
                      ? 'Транзакция не выполнена'
                      : 'Подтверждено в сети'}
              </p>
              {progress.hash && (
                <ExternalLink href={explorer(progress.hash, 'tx')}>
                  Посмотреть транзакцию
                </ExternalLink>
              )}
            </div>
          )}
          {pendingNotice}
          {failure && (
            <p className="notice error" role="alert">
              {failure}
            </p>
          )}
          <button
            className="button primary full-width"
            onClick={() => void perform()}
            disabled={busy || Boolean(uncertain)}
          >
            {busy ? 'Ожидание кошелька и сети…' : 'Подтвердить в кошельке'}
          </button>
        </Modal>
      )}
    </section>
  )
}
