import React, { useState } from 'react';
import { dailySpending } from './dashboard.js';

const dayLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const axisCurrency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const formatDay = (month, day) => dayLabel.format(new Date(`${month}-${String(day).padStart(2, '0')}T12:00:00Z`));

function DailyChart({ month, expenses, userId, money }) {
  const { days, ticks } = dailySpending(month, expenses, userId);
  const [selectedDay, setSelectedDay] = useState(null);
  const active = days.filter(day => day.personal + day.shared > 0);
  const selected = active.find(day => day.day === selectedDay) ?? active.at(-1);
  const [maximum] = ticks;
  if (!selected) return <p className="muted">No daily spending to show.</p>;

  return <>
    <ul className="chart-legend" aria-label="Spending types">
      <li><span className="chart-key chart-personal" aria-hidden="true" />Personal</li>
      <li><span className="chart-key chart-shared" aria-hidden="true" />Your group shares</li>
    </ul>
    <div className="daily-chart" aria-hidden="true">
      <div className="chart-scale">
        {ticks.map(tick => <span key={tick}>{tick % 100 ? money(tick) : axisCurrency.format(tick / 100)}</span>)}
      </div>
      <div className="chart-gridlines">{ticks.map(tick => <span key={tick} />)}</div>
      <div className="chart-plot" style={{ '--days': days.length }}>
        {days.map(day => <div className="chart-column" key={day.day} data-selected={day.day === selected.day || undefined}
          title={`${formatDay(month, day.day)}: ${money(day.personal + day.shared)}`}>
          <span className="chart-personal" style={{ height: `${day.personal / maximum * 100}%` }} />
          <span className="chart-shared" style={{ height: `${day.shared / maximum * 100}%` }} />
        </div>)}
      </div>
      <div className="chart-days" style={{ '--days': days.length }}>
        {[1, 8, 15, 22, days.length].map(day => <span key={day} style={{ gridColumn: day }}>{day}</span>)}
      </div>
    </div>
    <div className="chart-detail">
      <label>Day<select value={selected.day} onChange={event => setSelectedDay(Number(event.target.value))}>
        {active.map(day => <option key={day.day} value={day.day}>{formatDay(month, day.day)}</option>)}
      </select></label>
      <dl aria-live="polite">
        <div><dt>Personal</dt><dd>{money(selected.personal)}</dd></div>
        <div><dt>Group shares</dt><dd>{money(selected.shared)}</dd></div>
        <div><dt>Total</dt><dd>{money(selected.personal + selected.shared)}</dd></div>
      </dl>
    </div>
  </>;
}

export function DashboardCharts({ dashboard, month, expenses, userId, money }) {
  const total = dashboard ? dashboard.personal_spend_cents + dashboard.shared_spend_cents : 0;
  const categories = [...(dashboard?.categories ?? [])].filter(category => category.amount_cents > 0)
    .sort((a, b) => b.amount_cents - a.amount_cents);
  const empty = dashboard ? 'No spending this month.' : 'Loading spending…';

  return <div className="dashboard-charts">
    <section className="ledger-section">
      <h2>Daily spending</h2>
      {total > 0 ? <DailyChart key={month} month={month} expenses={expenses} userId={userId} money={money} />
        : <p className="muted">{empty}</p>}
    </section>
    <section className="ledger-section">
      <h2>Spending by category</h2>
      {categories.length > 0 ? <ul className="category-list">{categories.map(category => {
        const percent = category.amount_cents / total * 100;
        return <li key={category.category}>
          <div><span>{category.category}</span><strong>{money(category.amount_cents)}</strong></div>
          <div className="category-share">
            <div className="bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
            <span>{percent < 1 ? '<1' : Math.round(percent)}%</span>
          </div>
        </li>;
      })}</ul> : <p className="muted">{empty}</p>}
    </section>
  </div>;
}
