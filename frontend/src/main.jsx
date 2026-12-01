import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createDemo } from './demo.js';
import './style.css';

const demo = createDemo(window.sessionStorage);
const SECTIONS = [['dashboard', 'Overview'], ['expenses', 'Expenses'], ['groups', 'Groups']];

const api = async (path, options = {}) => {
  const response = await fetch(`/api${path}`, {
    credentials: 'include', headers: {'Content-Type': 'application/json'}, ...options,
  });
  const body = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body?.detail === 'string' ? body.detail : 'Request failed. Please check your input.');
  return body;
};
const money = cents => new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format(cents / 100);
const toCents = raw => {
  const value = raw.trim().replace(/^\$/, '').replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [d,c=''] = value.split('.');
  const cents = Number(d) * 100 + Number(c.padEnd(2,'0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
};
const today = () => { const d = new Date(); const z=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}`; };
const currentMonth = () => today().slice(0,7);
const emptyForm = () => ({ amount:'', date:today(), category:'Food', note:'', group_id:'' });
const CATEGORIES = ['Food','Rent','Utilities','Transport','Entertainment','School','Other'];
const fmtDate = iso => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'});
const monthLabel = ym => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-US', {month:'long', year:'numeric'});
const shiftMonth = (ym, delta) => { const [y,m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + delta, 1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; };

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('demo');
  const [demoMode, setDemoMode] = useState(false);
  const [demoName, setDemoName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expenses, setExpenses] = useState([]);
  const [groups, setGroups] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [month, setMonth] = useState(currentMonth());
  const [form, setForm] = useState(emptyForm());
  const [editing, setEditing] = useState(null);
  const [groupName, setGroupName] = useState('');
  const [memberEmails, setMemberEmails] = useState({});
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState('dashboard');
  const [filter, setFilter] = useState('all');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const requestVersion = useRef(0);
  const amountInput = useRef(null);
  const request = demoMode ? demo.request : api;

  // Notices are confirmations, not persistent state: fade them out.
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 3500); return () => clearTimeout(t); }, [notice]);

  const groupById = Object.fromEntries(groups.map(g => [g.id, g]));
  const nameOf = id => {
    if (user && id === user.id) return 'You';
    for (const g of groups) { const m = g.members.find(x => x.id === id); if (m) return m.name; }
    return 'Former member';
  };
  const myShare = e => e.group_id ? (e.splits.find(s => s.user_id === user?.id)?.share_cents ?? 0) : e.amount_cents;
  const visibleExpenses = expenses.filter(e => filter === 'all' || (filter === 'personal' ? !e.group_id : e.group_id));
  const groupStats = g => {
    const list = expenses.filter(e => e.group_id === g.id);
    return { count:list.length, total:list.reduce((a,e)=>a+e.amount_cents,0), mine:list.reduce((a,e)=>a+myShare(e),0) };
  };

  const loadData = async (selectedMonth = month) => {
    const version = ++requestVersion.current;
    const [nextExpenses, nextGroups, nextDashboard] = await Promise.all([
      request('/expenses'), request('/groups'), request(`/dashboard?month=${encodeURIComponent(selectedMonth)}`),
    ]);
    if (version === requestVersion.current) {
      setExpenses(nextExpenses);
      setGroups(nextGroups);
      setDashboard(nextDashboard);
    }
  };
  useEffect(() => {
    const demoUser = demo.user;
    if (demoUser) {
      setDemoMode(true);
      setUser(demoUser);
      setLoading(false);
    } else {
      api('/auth/me').then(setUser).catch(() => {}).finally(() => setLoading(false));
    }
  }, []);
  useEffect(() => {
    if (!user) return;
    let current = true;
    loadData().catch(err => { if (current) setError(err.message); });
    return () => { current = false; requestVersion.current += 1; };
  }, [user, month]);
  useEffect(() => { if (editing && tab === 'expenses') amountInput.current?.focus(); }, [editing, tab]);

  function clearWorkspace() {
    requestVersion.current += 1;
    setExpenses([]); setGroups([]); setDashboard(null);
    setEditing(null); setForm(emptyForm()); setConfirmDelete(null);
    setGroupName(''); setMemberEmails({});
    setNotice(''); setError(''); setFilter('all'); setTab('dashboard');
  }

  function startDemo(event) {
    event.preventDefault();
    if (!demoName.trim()) {
      setError('Enter a username.');
      return;
    }
    try {
      const demoUser = demo.start(demoName, today());
      clearWorkspace();
      setMonth(currentMonth());
      setDemoMode(true);
      setUser(demoUser);
    } catch (err) { setError(err.message); }
  }

  function switchDemoUser(event) {
    const next = demo.switchUser(Number(event.target.value));
    clearWorkspace();
    setUser(next);
  }

  function pickSection(section) {
    setTab(section);
    setError('');
    setNotice('');
    setConfirmDelete(null);
  }

  async function submitAuth(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const path = mode === 'signup' ? '/auth/register' : '/auth/login';
      const payload = mode === 'signup' ? {name,email,password} : {email,password};
      const nextUser = await api(path,{method:'POST',body:JSON.stringify(payload)});
      setUser(nextUser); setPassword(''); setTab('dashboard'); setFilter('all'); setMonth(currentMonth());
      setNotice(mode === 'signup' ? 'Account created. Add your first expense to get started.' : `Welcome back, ${nextUser.name.split(' ')[0]}.`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try {
      if (demoMode) demo.exit();
      else await api('/auth/logout', { method: 'POST' });
      clearWorkspace();
      setUser(null);
      setMode(demoMode ? 'demo' : 'login');
      setDemoMode(false);
    }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function saveExpense(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const amount_cents = toCents(form.amount);
      if (!amount_cents) throw new Error('Enter an amount greater than $0.00 with up to two decimal places.');
      const payload = { amount_cents, date:form.date, category:form.category,
                        note:form.note, group_id: form.group_id ? Number(form.group_id) : null };
      await request(editing ? `/expenses/${editing}` : '/expenses',
                {method:editing ? 'PUT' : 'POST',body:JSON.stringify(payload)});
      setForm(emptyForm()); setEditing(null); setNotice(editing ? 'Expense updated.' : 'Expense added.');
      await loadData(); setTab('expenses');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  function editExpense(expense) {
    setForm({amount:(expense.amount_cents/100).toFixed(2),date:expense.date,
             category:expense.category,note:expense.note,group_id:expense.group_id?.toString() || ''});
    setEditing(expense.id); setTab('expenses'); setConfirmDelete(null);
  }
  async function deleteExpense(expense) {
    setError(''); setNotice(''); setBusy(true);
    try { await request(`/expenses/${expense.id}`,{method:'DELETE'}); setNotice('Expense deleted.'); setConfirmDelete(null);
      if (editing === expense.id) { setEditing(null); setForm(emptyForm()); }
      await loadData(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function createGroup(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await request('/groups',{method:'POST',body:JSON.stringify({name:groupName})});
      setGroupName(''); setNotice('Group created.'); await loadData(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function addMember(event, group) {
    event.preventDefault(); setBusy(true); setError('');
    try { await request(`/groups/${group.id}/members`,{method:'POST',body:JSON.stringify({email:memberEmails[group.id]})});
      setMemberEmails(v => ({...v,[group.id]:''})); setNotice('Member added.'); await loadData(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const personal = dashboard?.personal_spend_cents ?? 0;
  const shared = dashboard?.shared_spend_cents ?? 0;
  const categories = [...(dashboard?.categories ?? [])].filter(category => category.amount_cents > 0)
    .sort((a, b) => b.amount_cents - a.amount_cents);
  const recent = expenses.filter(expense => expense.date.startsWith(month)).slice(0, 6);
  const selectedGroup = groupById[Number(form.group_id)];
  const splitAmount = toCents(form.amount);

  return <div className="shell">
    <header className="site-header">
      <div className="wordmark"><span className="brand-mark" aria-hidden="true" /> LedgerSplit</div>
      {user && <div className="header-controls">
        {demoMode && <label className="actor-control">View as
          <select value={user.id} onChange={switchDemoUser} disabled={busy}>
            {demo.people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>}
        <button type="button" className="header-button" onClick={logout} disabled={busy}>
          {demoMode ? 'Exit demo' : 'Log out'}
        </button>
      </div>}
    </header>

    {!user ? <main className="landing">
      <section className="landing-intro" aria-labelledby="intro-heading">
        <h1 id="intro-heading">Share expenses.<br />Keep track.</h1>
        <p>Track what you spend and split bills with roommates. See your share down to the cent.</p>
        <table className="example-ledger">
          <caption>Example split</caption>
          <tbody>
            <tr><th scope="row">Groceries</th><td>{money(1001)}</td></tr>
            <tr><th scope="row">Your share</th><td>{money(501)}</td></tr>
            <tr><th scope="row">Jo’s share</th><td>{money(500)}</td></tr>
          </tbody>
        </table>
      </section>

      <section className="access" aria-labelledby="access-heading">
        {loading ? <p role="status">Checking your session…</p> : <>
          <div className="switcher access-tabs" role="group" aria-label="Choose how to continue">
            {[['demo', 'Demo'], ['login', 'Log in'], ['signup', 'Sign up']].map(([id, label]) =>
              <button type="button" key={id} aria-pressed={mode === id}
                onClick={() => { setMode(id); setError(''); setPassword(''); }}>{label}</button>
            )}
          </div>
          <h2 id="access-heading">{mode === 'demo' ? 'Try LedgerSplit' : mode === 'signup' ? 'Create an account' : 'Log in'}</h2>
          {mode === 'demo' ? <form onSubmit={startDemo} className="stack" autoComplete="off">
            <p>Use any username and password. The demo starts with sample expenses and saves changes in this tab.</p>
            <label>Username<input required maxLength={120} value={demoName} onChange={event => setDemoName(event.target.value)} /></label>
            <label>Password (optional)<input type="password" autoComplete="off" /></label>
            {error && <p role="alert" className="error">{error}</p>}
            <button className="primary" type="submit">Open demo</button>
          </form> : <form onSubmit={submitAuth} className="stack">
            {mode === 'signup' && <label>Full name<input required maxLength={120} autoComplete="name" value={name} onChange={event => setName(event.target.value)} /></label>}
            <label>{mode === 'signup' ? 'Email' : 'Email or username'}<input required maxLength={255}
              type={mode === 'signup' ? 'email' : 'text'} autoComplete={mode === 'signup' ? 'email' : 'username'}
              value={email} onChange={event => setEmail(event.target.value)} /></label>
            <label>Password<input required={mode === 'signup'} minLength={mode === 'signup' ? 8 : undefined} maxLength={128} type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password}
              onChange={event => setPassword(event.target.value)} />
              {mode === 'signup' && <span className="hint">Use at least 8 characters.</span>}
            </label>
            {error && <p role="alert" className="error">{error}</p>}
            <button className="primary" disabled={busy} type="submit">
              {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Log in'}
            </button>
          </form>}
        </>}
      </section>
    </main> : <main className="workspace">
      <nav className="switcher workspace-nav" aria-label="LedgerSplit sections">
        {SECTIONS.map(([id, label]) => <button type="button" key={id} onClick={() => pickSection(id)}
          aria-current={tab === id ? 'page' : undefined}>{label}</button>)}
      </nav>

      <div className="page-heading">
        <div>
          <h1>{tab === 'dashboard' ? 'Overview' : tab === 'expenses' ? 'Expenses' : 'Groups'}</h1>
          <p>{demoMode ? `Demo workspace · ${user.name}` : user.email}</p>
        </div>
        {tab === 'dashboard' && <div className="month-nav" role="group" aria-label="Choose month">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
          <input type="month" aria-label="Month" value={month} onChange={event => event.target.value && setMonth(event.target.value)} />
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">›</button>
          {month !== currentMonth() && <button type="button" onClick={() => setMonth(currentMonth())}>This month</button>}
        </div>}
      </div>

      {error && <p role="alert" className="error banner">{error}</p>}
      {notice && <p role="status" className="notice banner">{notice}</p>}

      {tab === 'dashboard' && <>
        <section className="summary" aria-label={`Spending in ${monthLabel(month)}`}>
          <div className="summary-total"><span>Total spent</span><strong>{dashboard ? money(personal + shared) : '…'}</strong></div>
          <dl className="summary-breakdown">
            <div><dt>Personal spending</dt><dd>{dashboard ? money(personal) : '…'}</dd></div>
            <div><dt>Your group shares</dt><dd>{dashboard ? money(shared) : '…'}</dd></div>
            <div><dt>Expenses this month</dt><dd>{dashboard?.expense_count ?? '…'}</dd></div>
            <div><dt>Groups joined</dt><dd>{dashboard?.group_count ?? '…'}</dd></div>
          </dl>
        </section>
        <div className="dashboard-grid">
          <section className="ledger-section">
            <h2>Spending by category</h2>
            {categories.length ? <ul className="category-list">
              {categories.map(category => <li key={category.category}>
                <div><span>{category.category}</span><strong>{money(category.amount_cents)}</strong></div>
                <div className="bar" aria-hidden="true"><span style={{ width: `${category.amount_cents / categories[0].amount_cents * 100}%` }} /></div>
              </li>)}
            </ul> : <p className="muted">{dashboard ? `No spending in ${monthLabel(month)}.` : 'Loading spending…'}</p>}
          </section>
          <section className="ledger-section">
            <div className="section-heading"><h2>Recent activity</h2>
              <button type="button" className="text-button" onClick={() => pickSection('expenses')}>All expenses</button>
            </div>
            {recent.length ? <ul className="recent-list">{recent.map(expense => <li key={expense.id}>
              <div><strong>{expense.note || expense.category}</strong><span>{fmtDate(expense.date)} · {groupById[expense.group_id]?.name ?? 'Personal'}</span></div>
              <div className="amount"><strong>{money(myShare(expense))}</strong>
                {expense.group_id !== null && <span>of {money(expense.amount_cents)}</span>}
              </div>
            </li>)}</ul> : <p className="muted">{dashboard ? 'No expenses this month.' : 'Loading expenses…'}</p>}
          </section>
        </div>
      </>}

      {tab === 'expenses' && <div className="expense-layout">
        <section className="ledger-section expense-form">
          <h2>{editing ? 'Edit expense' : 'Add an expense'}</h2>
          <form className="stack" onSubmit={saveExpense}>
            <div className="form-pair">
              <label>Amount ($)<input required ref={amountInput} inputMode="decimal" value={form.amount}
                onChange={event => setForm({ ...form, amount: event.target.value })} placeholder="24.50" /></label>
              <label>Date<input required type="date" value={form.date}
                onChange={event => setForm({ ...form, date: event.target.value })} /></label>
            </div>
            <label>Category<select value={form.category} onChange={event => setForm({ ...form, category: event.target.value })}>
              {(CATEGORIES.includes(form.category) ? CATEGORIES : [...CATEGORIES, form.category]).map(category => <option key={category}>{category}</option>)}
            </select></label>
            <label>Split with<select value={form.group_id} onChange={event => setForm({ ...form, group_id: event.target.value })}>
              <option value="">Personal expense</option>
              {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select></label>
            {selectedGroup && splitAmount && <p className="split-preview">
              {selectedGroup.members.length} {selectedGroup.members.length === 1 ? 'member' : 'members'} at <strong>{money(Math.floor(splitAmount / selectedGroup.members.length))}</strong> each
              {splitAmount % selectedGroup.members.length ? `, plus 1¢ for ${splitAmount % selectedGroup.members.length}.` : '.'}
            </p>}
            <label>Note<input maxLength={500} value={form.note} onChange={event => setForm({ ...form, note: event.target.value })} /></label>
            <div className="form-actions"><button className="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save expense'}</button>
              {editing && <button type="button" onClick={() => { setEditing(null); setForm(emptyForm()); }}>Cancel edit</button>}
            </div>
          </form>
        </section>
        <section className="ledger-section">
          <div className="section-heading">
            <h2>Expense history</h2>
            <div className="switcher filters" role="group" aria-label="Filter expenses">
              {[['all','All'],['personal','Personal'],['group','Groups']].map(([id, label]) =>
                <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setConfirmDelete(null); }}>{label}</button>)}
            </div>
          </div>
          {visibleExpenses.length ? <ul className="expense-list">{visibleExpenses.map(expense => <li key={expense.id}>
            <div className="expense-title"><strong>{expense.note || expense.category}</strong><strong>{money(expense.amount_cents)}</strong></div>
            <div className="expense-meta">
              {fmtDate(expense.date)} · {expense.category} · {groupById[expense.group_id]?.name ?? 'Personal'}
              {expense.group_id !== null && ` · Paid by ${nameOf(expense.paid_by)}`}
            </div>
            {expense.splits.length > 0 && <ul className="shares" aria-label="Equal split">
              {expense.splits.map(split => <li key={split.user_id}>{nameOf(split.user_id)} <strong>{money(split.share_cents)}</strong></li>)}
            </ul>}
            {expense.paid_by === user.id
              ? <div className="row-actions">
                {confirmDelete === expense.id ? <>
                  <span>Delete this expense?</span>
                  <button type="button" className="danger" onClick={() => deleteExpense(expense)} disabled={busy}>Confirm delete</button>
                  <button type="button" onClick={() => setConfirmDelete(null)} disabled={busy}>Keep expense</button>
                </> : <>
                  <button type="button" onClick={() => editExpense(expense)} disabled={busy}>Edit</button>
                  <button type="button" onClick={() => setConfirmDelete(expense.id)} disabled={busy}>Delete</button>
                </>}
              </div> : <p className="hint">Only the payer can make changes.</p>}
          </li>)}</ul> : <p className="muted">{expenses.length ? 'No expenses match this filter.' : 'No expenses yet.'}</p>}
        </section>
      </div>}

      {tab === 'groups' && <div className="groups-layout">
        <section className="ledger-section">
          <h2>New group</h2>
          <form className="stack" onSubmit={createGroup}>
            <label>Group name<input required maxLength={120} value={groupName} onChange={event => setGroupName(event.target.value)} placeholder="Apartment 4B" /></label>
            <button className="primary" type="submit" disabled={busy}>Create group</button>
          </form>
        </section>
        <section className="ledger-section">
          <h2>Your groups</h2>
          {groups.length === 0 && <p className="muted">You haven’t joined a group yet.</p>}
          {groups.map(group => {
            const stats = groupStats(group);
            const isOwner = group.owner_id === user.id;
            const available = demoMode ? demo.people.filter(person => !group.members.some(member => member.id === person.id)) : [];
            return <article className="group-record" key={group.id}>
              <div className="section-heading"><h3>{group.name}</h3>
                <span className="hint">{group.members.length} {group.members.length === 1 ? 'member' : 'members'}</span>
              </div>
              <dl className="group-stats">
                <div><dt>Group spending</dt><dd>{money(stats.total)}</dd></div>
                <div><dt>Your share</dt><dd>{money(stats.mine)}</dd></div>
                <div><dt>Expenses</dt><dd>{stats.count}</dd></div>
              </dl>
              <ul className="member-list" aria-label="Members">
                {group.members.map(member => <li key={member.id}>
                  <span>{nameOf(member.id)}{member.id === group.owner_id ? ' (owner)' : ''}</span><span className="hint">{member.email}</span>
                </li>)}
              </ul>
              {isOwner && (!demoMode || available.length > 0) && <form className="member-form" onSubmit={event => addMember(event, group)}>
                <label>Add a member by email<input required type="email" maxLength={255} value={memberEmails[group.id] ?? ''}
                  onChange={event => setMemberEmails({ ...memberEmails, [group.id]: event.target.value })} />
                </label>
                <button type="submit" disabled={busy}>Add member</button>
                {demoMode && <p className="hint">Sample accounts: {available.map(person => person.email).join(', ')}</p>}
              </form>}
              {!isOwner && <p className="hint">Only {nameOf(group.owner_id)}, the group owner, can add members.</p>}
            </article>;
          })}
        </section>
      </div>}
    </main>}
    <footer className="site-footer"><span>LedgerSplit</span><span>CSE 4095</span></footer>
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
