import { decimal, uniswap } from '../lib/format'
import type { PublicSnapshot } from '../lib/types'
import { Empty, ExternalLink, Panel } from './ui'

export function Portfolio({ data }: { data: PublicSnapshot }) {
  const positions = data.portfolio.uniswap.positions

  return (
    <div className="portfolio-section">
      <section className="panel portfolio-link">
        <div className="portfolio-link-copy">
          <h2>Портфель Фонда</h2>
          <p>Активы и размещение капитала в Avalanche</p>
        </div>
        <ExternalLink
          href={`https://debank.com/profile/${data.chain.oreVein}?chain=avax`}
          className="button secondary"
        >
          Открыть DeBank
        </ExternalLink>
      </section>
      <Panel title="Торговые пары" className="trading-pairs">
        {positions.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Активы</th>
                  <th>Диапазон</th>
                  <th className="align-right">Позиция</th>
                </tr>
              </thead>
              <tbody>
                {positions.map(position => (
                  <tr key={position.tokenId}>
                    <td>
                      <strong>
                        {position.baseSymbol} / {position.quoteSymbol}
                      </strong>
                    </td>
                    <td className="pair-range">
                      {position.range.fullRange ? (
                        'Полный диапазон'
                      ) : (
                        <span className="numeric">
                          {decimal(position.range.lowerPrice, 6)} —{' '}
                          {decimal(position.range.upperPrice, 6)}
                        </span>
                      )}
                    </td>
                    <td className="align-right">
                      <ExternalLink href={uniswap(position.tokenId)}>
                        Uniswap #{position.tokenId}
                      </ExternalLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Торговых пар нет</Empty>
        )}
      </Panel>
    </div>
  )
}
