import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const api = async (path, options = {}) => {
  const response = await fetch(`/api${path}`, {
    credentials: 'include', headers: {'Content-Type': 'application/json'}, ...options,
  });
  const body = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body?.detail === 'string' ? body.detail : 'Request failed. Please check your input.');
  return body;
};
const money = cents => new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format(cents / 100);
const toCents = value => {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) return null;
  const [d,c=''] = value.trim().split('.');
  const cents = Number(d) * 100 + Number(c.padEnd(2,'0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
};
const today = () => { const d = new Date(); const z=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}`; };
const currentMonth = () => today().slice(0,7);
const emptyForm = () => ({ amount:'', date:today(), category:'Food', note:'', group_id:'' });

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('signup');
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

  const loadData = async (selectedMonth = month) => {
    const [nextExpenses, nextGroups, nextDashboard] = await Promise.all([
      api('/expenses'), api('/groups'), api(`/dashboard?month=${encodeURIComponent(selectedMonth)}`),
    ]);
    setExpenses(nextExpenses); setGroups(nextGroups); setDashboard(nextDashboard);
  };
  useEffect(() => { api('/auth/me').then(setUser).catch(() => {}).finally(() => setLoading(false)); }, []);
  useEffect(() => { if (user) loadData().catch(err => setError(err.message)); }, [user, month]);

  async function submitAuth(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const path = mode === 'signup' ? '/auth/register' : '/auth/login';
      const payload = mode === 'signup' ? {name,email,password} : {email,password};
      setUser(await api(path,{method:'POST',body:JSON.stringify(payload)}));
      setPassword(''); setTab('dashboard'); setNotice('Account ready. Start tracking your expenses!');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try { await api('/auth/logout', {method:'POST'}); setUser(null); setExpenses([]); setGroups([]); setDashboard(null); setError(''); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function saveExpense(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const amount_cents = toCents(form.amount);
      if (!amount_cents) throw new Error('Enter an amount greater than $0.00 with up to two decimal places.');
      const payload = { amount_cents, date:form.date, category:form.category,
                        note:form.note, group_id: form.group_id ? Number(form.group_id) : null };
      await api(editing ? `/expenses/${editing}` : '/expenses',
                {method:editing ? 'PUT' : 'POST',body:JSON.stringify(payload)});
      setForm(emptyForm()); setEditing(null); setNotice(editing ? 'Expense updated.' : 'Expense added.');
      await loadData(); setTab('expenses');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  function editExpense(expense) {
    setForm({amount:(expense.amount_cents/100).toFixed(2),date:expense.date,
             category:expense.category,note:expense.note,group_id:expense.group_id?.toString() || ''});
    setEditing(expense.id); setTab('expenses'); window.scrollTo({top:0,behavior:'smooth'});
  }
  async function deleteExpense(expense) {
    if (!window.confirm(`Delete ${expense.category} (${money(expense.amount_cents)})?`)) return;
    setError(''); setNotice('');
    try { await api(`/expenses/${expense.id}`,{method:'DELETE'}); setNotice('Expense deleted.'); await loadData(); }
    catch (err) { setError(err.message); }
  }
  async function createGroup(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await api('/groups',{method:'POST',body:JSON.stringify({name:groupName})});
      setGroupName(''); setNotice('Group created.'); await loadData(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function addMember(event, group) {
    event.preventDefault(); setBusy(true); setError('');
    try { await api(`/groups/${group.id}/members`,{method:'POST',body:JSON.stringify({email:memberEmails[group.id]})});
      setMemberEmails(v => ({...v,[group.id]:''})); setNotice('Member added.'); await loadData(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const auth = <div className="auth-card">{loading ? <p>Checking your session…</p> : <>
    <div className="tabs"><button type="button" className={mode==='signup'?'selected':''} onClick={() => {setMode('signup');setError('')}}>Sign up</button><button type="button" className={mode==='login'?'selected':''} onClick={() => {setMode('login');setError('')}}>Log in</button></div>
    <h2>{mode==='signup'?'Create your account':'Welcome back'}</h2><p>{mode==='signup'?'Start tracking smarter with your roommates.':'Sign in to your LedgerSplit account.'}</p>
    <form onSubmit={submitAuth} className="stack">
      {mode==='signup' && <label>Full name<input required maxLength={120} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Sam Student"/></label>}
      <label>Email<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="sam@uconn.edu"/></label>
      <label>Password<input required minLength={mode==='signup'?8:1} type="password" autoComplete={mode==='signup'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>
      {error && <div role="alert" className="error">{error}</div>}
      <button className="primary" disabled={busy} type="submit">{busy?'Please wait…':mode==='signup'?'Create account':'Log in'} <span>→</span></button>
    </form><div className="fineprint">No bank connection or real money transfers.</div>
  </>}</div>;

  return <main className="shell">
    <header><div className="wordmark"><span className="mark">◧</span> LedgerSplit</div><div className="header-right"><span className="pill">WEEK 2 BUILD</span>{user && <button type="button" className="logout" onClick={logout} disabled={busy}>Log out</button>}</div></header>
    {!user ? <section className="hero"><div className="intro"><div className="eyebrow">EXPENSES, WITHOUT THE GUESSWORK</div>
      <h1>Roommates, bills,<br/><em>all accounted for.</em></h1><p>A shared expense and personal budget tracker built for college students. Sign up and start tracking real expenses.</p>
      <div className="features"><span>✓ Secure accounts</span><span>✓ Expense tracking</span><span>✓ Group setup</span></div>
      <div className="receipt"><div>LEDGERSPLIT / 4B</div><div className="rule"/><div>rent <b>$1,200.00</b></div><div>groceries <b>$86.40</b></div><div>internet <b>$60.00</b></div><div className="rule"/><div className="highlight">you owe sam <b>$23.10</b></div><small>Illustrative receipt — not a real balance</small></div>
    </div>{auth}</section> : <section className="workspace">
      <div className="welcome"><div><div className="eyebrow">YOUR SHARED-EXPENSE WORKSPACE</div><h1>Hi, {user.name.split(' ')[0]}.</h1><p>Keep track of what you spend — personally and with roommates.</p></div><span className="identity">{user.email}</span></div>
      <nav className="nav-tabs" aria-label="LedgerSplit sections">{[['dashboard','Overview'],['expenses','Expenses'],['groups','Groups']].map(([id,label])=><button key={id} onClick={()=>{setTab(id);setError('');setNotice('')}} className={tab===id?'active':''}>{label}</button>)}</nav>
      {error && <div role="alert" className="error banner">{error}</div>}{notice && <div role="status" className="notice banner">{notice}</div>}
      {tab==='dashboard' && <div className="content"><div className="section-head"><div><h2>Monthly overview</h2><p>Personal spending plus your assigned share of group expenses.</p></div><label className="month-picker">Month<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label></div>
        <div className="stat-grid"><article className="stat"><span>PERSONAL EXPENSES</span><strong>{money(dashboard?.personal_spend_cents||0)}</strong></article><article className="stat"><span>YOUR GROUP SHARES</span><strong>{money(dashboard?.shared_spend_cents||0)}</strong></article><article className="stat"><span>TOTAL SPEND</span><strong>{money((dashboard?.personal_spend_cents||0)+(dashboard?.shared_spend_cents||0))}</strong></article><article className="stat"><span>EXPENSES LOGGED</span><strong>{dashboard?.expense_count||0}</strong></article></div>
        <div className="panel"><h3>Spending by category</h3>{dashboard?.categories?.length ? dashboard.categories.map(c=><div className="category-line" key={c.category}><span>{c.category}</span><b>{money(c.amount_cents)}</b><div className="bar"><span style={{width:`${Math.round(c.amount_cents/Math.max(1,...dashboard.categories.map(x=>x.amount_cents))*100)}%`}}/></div></div>) : <p className="muted">No spending for this month yet. Add an expense to get started.</p>}</div>
        <button className="primary compact" onClick={()=>setTab('expenses')}>Add or view expenses <span>→</span></button>
      </div>}
      {tab==='expenses' && <div className="content split-layout"><section className="panel"><h2>{editing?'Edit expense':'Add an expense'}</h2><p>Enter a personal purchase or attach it to a group.</p><form className="stack" onSubmit={saveExpense}>
        <label>Amount ($)<input required inputMode="decimal" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="24.50"/></label>
        <label>Date<input required type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
        <label>Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{['Food','Rent','Utilities','Transport','Entertainment','School','Other'].map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Group (optional)<select value={form.group_id} onChange={e=>setForm({...form,group_id:e.target.value})}><option value="">Personal expense</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name} — split equally</option>)}</select></label>
        <label>Note<input maxLength={500} value={form.note} onChange={e=>setForm({...form,note:e.target.value})} placeholder="Groceries for the apartment"/></label>
        <button className="primary" type="submit" disabled={busy}>{editing?'Save changes':'Save expense'} <span>→</span></button>{editing && <button type="button" className="text-button" onClick={()=>{setEditing(null);setForm(emptyForm())}}>Cancel edit</button>}</form>
      </section><section className="panel"><h2>Expense history</h2><p>Only expenses you're allowed to view appear here.</p>{expenses.length ? <div className="expense-list">{expenses.map(e=><article className="expense-row" key={e.id}><div><strong>{e.category} · {money(e.amount_cents)}</strong><span>{e.date} · {e.group_id ? groups.find(g=>g.id===e.group_id)?.name || 'Group' : 'Personal'}{e.note && ` · ${e.note}`}</span>{e.splits.length>0 && <small>Equal split: {e.splits.map(s=>`${groups.find(g=>g.id===e.group_id)?.members.find(m=>m.id===s.user_id)?.name||'Member'} ${money(s.share_cents)}`).join(' · ')}</small>}</div>{e.paid_by===user.id && <div className="row-actions"><button onClick={()=>editExpense(e)}>Edit</button><button onClick={()=>deleteExpense(e)} className="danger">Delete</button></div>}</article>)}</div> : <p className="muted">No expenses yet. Create your first one on the left.</p>}</section></div>}
      {tab==='groups' && <div className="content"><div className="section-head"><div><h2>Your groups</h2><p>Create groups and add existing registered users by email. Equal splits are available in Week 2.</p></div></div><form className="inline-form panel" onSubmit={createGroup}><label>New group name<input required value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="Apartment 4B"/></label><button className="primary compact" type="submit" disabled={busy}>Create group <span>→</span></button></form>
        <div className="group-grid">{groups.map(g=><article className="panel group-card" key={g.id}><h3>{g.name}</h3><p>{g.members.length} member{g.members.length!==1?'s':''}</p><div className="member-list">{g.members.map(m=><span key={m.id} className="member-chip">{m.name}{m.id===g.owner_id?' · owner':''}</span>)}</div>{g.owner_id===user.id && <form onSubmit={e=>addMember(e,g)} className="stack add-member"><label>Add registered user by email<input required type="email" placeholder="roommate@example.com" value={memberEmails[g.id]||''} onChange={e=>setMemberEmails({...memberEmails,[g.id]:e.target.value})}/></label><button className="outline" type="submit" disabled={busy}>Add member</button></form>}</article>)}</div>{!groups.length && <div className="panel"><p className="muted">You have no groups yet. Create your first group above.</p></div>}</div>}
      <div className="roadmap">WEEK 2: expense CRUD · first dashboard · groups and equal splits. &nbsp; COMING NEXT: settle-up, budgets, receipt scanning and payment flags.</div>
    </section>}
    <footer><span>CSE 4095 · Agentic Programming</span><span>LedgerSplit MVP · Week 2 milestone</span></footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
