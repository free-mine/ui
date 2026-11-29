import {
  claimPayout,
  date,
  dollarDecimals,
  explorer,
  shortAddress,
} from '../lib/format'
import type { PublicSnapshot } from '../lib/types'
import { Address, Amount, Empty, ExternalLink, Panel } from './ui'

const successorNames: Record<string, string> = {
  '0x8a021c8f718f01fa3f6a86db2d06ec14bbd51c96': 'Андрей Тузов',
  '0x4563b78ff3663ebad8b20d77b343a20468b54717': 'Владислав Бобырев',
  '0xbe053740c915872944ffc7a8aaec9494a9b13c5c': 'Роман Тютюнник',
  '0xdc2d9bf40e1b94a37daa0734254aaffe333b8f96': 'Сергей Николаев',
}

export function FundData({ data }: { data: PublicSnapshot }) {
  const { chain, fund } = data
  const { symbol, decimals } = fund.magicOre
  const successors = Object.entries(fund.oreVein.successors)
  const holders = Object.entries(fund.magicOre.holders)
    .filter(([, balance]) => BigInt(balance) > 0n)
    .sort(([firstAddress, first], [secondAddress, second]) => {
      const firstBalance = BigInt(first)
      const secondBalance = BigInt(second)
      return firstBalance === secondBalance
        ? firstAddress.localeCompare(secondAddress)
        : firstBalance > secondBalance
          ? -1
          : 1
    })
    .slice(0, 10)
  const claims = Object.values(fund.freeMine.claims)
  const locked = claims.reduce(
    (sum, claim) => sum + BigInt(claim.oreAmount),
    0n,
  )
  const total = BigInt(fund.magicOre.totalSupply)
  const unlocked = total > locked ? total - locked : 0n
  const lockedPercent =
    total > 0n ? Number((locked * 10_000n) / total) / 100 : 0
  const ratioWidth = Math.min(100, lockedPercent)

  return (
    <>
      <div className="fund-members">
        <Panel title="Преемники" className="successors-panel">
          {successors.length ? (
            <ul className="successors-list">
              {successors.map(([address, claimableAt]) => (
                <li className="successor" key={address}>
                  <span className="successor-name">
                    <strong>
                      {successorNames[address.toLowerCase()] ??
                        shortAddress(address)}
                    </strong>
                    <ExternalLink
                      href={explorer(address)}
                      className="successor-link"
                    >
                      <span className="sr-only">
                        Адрес {address} на Snowtrace
                      </span>
                    </ExternalLink>
                  </span>
                  <span
                    className="successor-date numeric"
                    title={`Может вступить в должность с ${date(claimableAt, false)}`}
                  >
                    {date(claimableAt, false)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Преемники не назначены</Empty>
          )}
        </Panel>
        <Panel
          title="Держатели MagicOre · топ-10"
          className="holders-panel"
          aside={
            <ExternalLink
              href={`https://snowtrace.io/token/${chain.magicOre}/balances`}
            >
              Все держатели на Snowtrace
            </ExternalLink>
          }
        >
          {holders.length ? (
            <div className="table-wrap">
              <table className="holders-table">
                <thead>
                  <tr>
                    <th>Адрес</th>
                    <th className="align-right">Баланс {symbol}</th>
                  </tr>
                </thead>
                <tbody>
                  {holders.map(([address, balance]) => (
                    <tr key={address}>
                      <td>
                        <Address value={address} full />
                      </td>
                      <td className="align-right">
                        <Amount
                          value={balance}
                          decimals={decimals}
                          places={6}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>Держателей пока нет</Empty>
          )}
        </Panel>
      </div>
      <Panel
        title="Активные заявки"
        className="claims-panel"
        aside={<span className="tag">{claims.length}</span>}
      >
        <div className="claims-summary">
          <dl className="claims-totals">
            <div>
              <dt>В заявках</dt>
              <dd>
                <Amount value={locked} decimals={decimals} symbol={symbol} />
                <span className="muted">
                  {' '}
                  · {lockedPercent.toLocaleString('ru-RU')}%
                </span>
              </dd>
            </div>
            <div>
              <dt>Вне заявок</dt>
              <dd>
                <Amount value={unlocked} decimals={decimals} symbol={symbol} />
                <span className="muted">
                  {' '}
                  ·{' '}
                  {(total > 0n ? 100 - lockedPercent : 0).toLocaleString(
                    'ru-RU',
                    { maximumFractionDigits: 2 },
                  )}
                  %
                </span>
              </dd>
            </div>
          </dl>
          <div className="claims-ratio" aria-hidden="true">
            <span style={{ width: `${ratioWidth}%` }} />
            <span style={{ width: `${total > 0n ? 100 - ratioWidth : 0}%` }} />
          </div>
        </div>
        {claims.length ? (
          <div className="table-wrap">
            <table className="claims-table">
              <thead>
                <tr>
                  <th>Смена / заявка</th>
                  <th>Участник</th>
                  <th>{symbol}</th>
                  <th>К выплате</th>
                </tr>
              </thead>
              <tbody>
                {claims.map(claim => {
                  const shift = fund.freeMine.shifts[claim.shiftId]
                  const precision = shift
                    ? dollarDecimals(shift.dollarScale)
                    : null
                  return (
                    <tr key={`${claim.shiftId}:${claim.claimId}`}>
                      <td>
                        #{claim.shiftId} / #{claim.claimId}
                      </td>
                      <td>
                        <Address value={claim.miner} />
                      </td>
                      <td>
                        <Amount value={claim.oreAmount} decimals={decimals} />
                      </td>
                      <td>
                        {shift?.funded ? (
                          precision !== null ? (
                            <>
                              <Amount
                                value={claimPayout(
                                  claim.oreAmount,
                                  shift.price,
                                  shift.dollarScale,
                                )}
                                decimals={precision}
                                places={6}
                              />
                              <Address value={shift.dollar} />
                            </>
                          ) : (
                            'Сумма недоступна'
                          )
                        ) : (
                          'Ожидает финансирования'
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Активных заявок нет</Empty>
        )}
      </Panel>
    </>
  )
}
