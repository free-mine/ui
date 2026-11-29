import { useEffect, useState } from 'react'
import {
  Activity,
  Database,
  LogOut,
  RefreshCw,
  Wallet,
  WifiOff,
} from 'lucide-react'

import { PurchaseWidget } from './components/account'
import { BackupDownload } from './components/backup-download'
import { FundData } from './components/fund-data'
import { Portfolio } from './components/portfolio'
import { BrandMark, ExternalLink, Modal } from './components/ui'
import { date, shortAddress } from './lib/format'
import { useSnapshot } from './lib/use-snapshot'
import { useWallet } from './lib/use-wallet'

export default function App() {
  const [walletPicker, setWalletPicker] = useState(false)
  const [now, setNow] = useState(Date.now)
  const { snapshot, status, error, loading, refresh } = useSnapshot()
  const wallet = useWallet(snapshot?.chain.freeMine)
  const stale =
    snapshot &&
    now - Date.parse(snapshot.updatedAt) >
      Math.max((status?.intervalMs ?? 3_600_000) * 2, 120_000)
  const degraded = !!error || !!status?.lastError || stale

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#main-content"
        onClick={event => {
          event.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
      >
        К содержимому
      </a>
      <div className="main-shell">
        <header className="topbar">
          <a
            className="brand"
            href="#main-content"
            aria-label="Free Mine — Фонд"
          >
            <span className="brand-mark">
              <BrandMark />
            </span>
            <span>free mine</span>
          </a>
          <div className="topbar-actions">
            <span className="network-pill">Avalanche C-Chain</span>
            {wallet.session ? (
              <a
                className="button secondary wallet-button"
                href="#purchase"
                title={wallet.session.account}
              >
                <Wallet size={16} />
                {shortAddress(wallet.session.account)}
              </a>
            ) : (
              <button
                className="button primary wallet-button"
                onClick={() => setWalletPicker(true)}
              >
                <Wallet size={16} />
                Подключить кошелёк
              </button>
            )}
            {wallet.session && (
              <button
                className="icon-button"
                onClick={wallet.disconnect}
                aria-label="Отключить кошелёк"
              >
                <LogOut size={18} />
              </button>
            )}
          </div>
        </header>
        <main id="main-content" className="main-content" tabIndex={-1}>
          <div className="page-heading">
            <h1>Фонд Free Mine</h1>
          </div>
          <div
            className={`sync-line ${degraded ? 'degraded' : ''}`}
            role="status"
          >
            <Activity size={14} />
            <span>
              {snapshot
                ? `Данные актуальны на ${date(snapshot.updatedAt)}`
                : loading
                  ? 'Загрузка состояния Фонда…'
                  : 'Нет доступного снимка'}
            </span>
            {snapshot && <BackupDownload />}
            {status?.running && (
              <span className="tag">Сервер обновляет данные</span>
            )}
          </div>
          {degraded && (
            <div className="notice warning" role="alert">
              <WifiOff size={18} />
              <div>
                <strong>
                  {error ??
                    (status?.lastError
                      ? 'Сервер не смог обновить снимок'
                      : 'Снимок давно не обновлялся')}
                </strong>
                {snapshot && (
                  <p>
                    Показаны последние доступные данные от{' '}
                    {date(snapshot.updatedAt)}
                  </p>
                )}
                {status?.lastError && (
                  <p className="break-word">{status.lastError}</p>
                )}
              </div>
              <button
                className="text-button"
                onClick={() => void refresh()}
                disabled={loading}
              >
                Повторить <RefreshCw size={14} />
              </button>
            </div>
          )}
          {!snapshot &&
            (loading ? (
              <div className="skeleton-grid" aria-label="Загрузка данных">
                <div />
                <div />
                <div />
                <div />
              </div>
            ) : (
              <section className="unavailable">
                <span className="unavailable-icon">
                  <Database size={30} />
                </span>
                <h2>Данные Фонда пока недоступны</h2>
                <p>
                  Дождитесь завершения синхронизации сервера или повторите
                  запрос
                </p>
                <button
                  className="button primary"
                  onClick={() => void refresh()}
                >
                  Повторить загрузку
                </button>
              </section>
            ))}
          {snapshot && (
            <>
              <div className="fund-overview">
                <PurchaseWidget
                  key={`${wallet.session?.account ?? 'disconnected'}:${wallet.chainId}:${snapshot.chain.freeMine}`}
                  data={snapshot}
                  wallet={wallet}
                  onRefresh={refresh}
                />
                <Portfolio data={snapshot} />
              </div>
              <FundData data={snapshot} />
            </>
          )}
        </main>
        <footer className="footer">
          <span>Free Mine by Nelkor</span>
          <ExternalLink href="https://github.com/free-mine">
            Исходный код Фонда
          </ExternalLink>
        </footer>
      </div>
      {walletPicker && (
        <Modal
          title="Подключить кошелёк"
          onClose={() => setWalletPicker(false)}
          busy={wallet.connecting}
        >
          <p className="modal-description">
            Выберите браузерный кошелёк. Для операций используется Avalanche
            C-Chain.
          </p>
          <div className="wallet-options">
            {wallet.wallets.length === 0 ? (
              <div className="empty-wallet">
                <Wallet size={30} />
                <h3>Кошельки не обнаружены</h3>
                <p>
                  Установите MetaMask или Rabby, затем обновите страницу. На
                  телефоне откройте сайт во встроенном браузере кошелька.
                </p>
                <div>
                  <ExternalLink href="https://metamask.io/download/">
                    MetaMask
                  </ExternalLink>
                  <ExternalLink href="https://rabby.io/">Rabby</ExternalLink>
                </div>
              </div>
            ) : (
              wallet.wallets.map(option => (
                <button
                  key={option.id}
                  className="wallet-option"
                  disabled={wallet.connecting}
                  onClick={() => {
                    void wallet.connect(option).then(connected => {
                      if (connected) {
                        setWalletPicker(false)
                      }
                    })
                  }}
                >
                  {option.icon ? (
                    <img src={option.icon} width="32" height="32" alt="" />
                  ) : (
                    <Wallet size={26} />
                  )}
                  <span>{option.name}</span>
                </button>
              ))
            )}
          </div>
          {wallet.connecting && (
            <p className="notice" role="status">
              Подтвердите подключение и выбор сети в кошельке
            </p>
          )}
          {wallet.error && (
            <p className="notice error" role="alert">
              {wallet.error}
            </p>
          )}
          <p className="panel-note">
            Подключение открывает доступ к адресу. Любая операция с токенами
            требует отдельной подписи.
          </p>
        </Modal>
      )}
    </div>
  )
}
