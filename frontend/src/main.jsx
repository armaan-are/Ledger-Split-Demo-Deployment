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
  const [filter, setFilter] = useState('all');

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
      const nextUser = await api(path,{method:'POST',body:JSON.stringify(payload)});
      setUser(nextUser); setPassword(''); setTab('dashboard'); setFilter('all'); setMonth(currentMonth());
      setNotice(mode === 'signup' ? 'Account created. Add your first expense to get started.' : `Welcome back, ${nextUser.name.split(' ')[0]}.`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try { await api('/auth/logout', {method:'POST'}); setUser(null); setExpenses([]); setGroups([]); setDashboard(null); setError(''); setNotice(''); setEditing(null); setForm(emptyForm()); setMode('login'); }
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
    setError(''); setNotice(''); setBusy(true);
    try { await api(`/expenses/${expense.id}`,{method:'DELETE'}); setNotice('Expense deleted.');
      if (editing === expense.id) { setEditing(null); setForm(emptyForm()); }
      await loadData(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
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
      <label>{mode==='signup'?'Email':'Email or username'}<input required type={mode==='signup'?'email':'text'} autoComplete={mode==='signup'?'email':'username'} value={email} onChange={e=>setEmail(e.target.value)} placeholder="sam@uconn.edu"/></label>
      <label>Password<input required={mode==='signup'} minLength={mode==='signup'?8:undefined} type="password" autoComplete={mode==='signup'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>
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
      {tab==='dashboard' && (() => {
        const personal = dashboard?.personal_spend_cents || 0, shared = dashboard?.shared_spend_cents || 0, total = personal + shared;
        const cats = [...(dashboard?.categories || [])].filter(c => c.amount_cents > 0).sort((a,b) => b.amount_cents - a.amount_cents);
        const top = Math.max(1, ...cats.map(c => c.amount_cents));
        const recent = expenses.filter(e => e.date.startsWith(month)).slice(0, 6);
        return <div className="content">
          <div className="section-head"><div><h2>{monthLabel(month)}</h2><p>Personal spending plus your share of group expenses.</p></div>
            <div className="month-nav" role="group" aria-label="Choose month">
              <button type="button" onClick={()=>setMonth(shiftMonth(month,-1))} aria-label="Previous month">‹</button>
              <input type="month" aria-label="Month" value={month} onChange={e=>e.target.value && setMonth(e.target.value)}/>
              <button type="button" onClick={()=>setMonth(shiftMonth(month,1))} aria-label="Next month">›</button>
              {month !== currentMonth() && <button type="button" className="today" onClick={()=>setMonth(currentMonth())}>This month</button>}
            </div></div>
          <div className="stat-grid">
            <article className="stat"><span>PERSONAL</span><strong>{money(personal)}</strong><small>Paid on your own</small></article>
            <article className="stat"><span>YOUR GROUP SHARES</span><strong>{money(shared)}</strong><small>Your split of shared bills</small></article>
            <article className="stat highlight"><span>TOTAL SPEND</span><strong>{money(total)}</strong><small>{monthLabel(month)}</small></article>
            <article className="stat"><span>EXPENSES · GROUPS</span><strong>{dashboard?.expense_count||0} · {dashboard?.group_count||0}</strong><small>Logged this month · joined</small></article>
          </div>
          <div className="dash-grid">
            <div className="panel"><h3>Spending by category</h3>{cats.length ? cats.map(c=><div className="category-line" key={c.category}><span>{c.category}</span><b>{money(c.amount_cents)} <em>{Math.round(c.amount_cents/Math.max(1,total)*100)}%</em></b><div className="bar"><span style={{width:`${Math.max(2,Math.round(c.amount_cents/top*100))}%`}}/></div></div>) : <p className="muted">No spending in {monthLabel(month)} yet.</p>}</div>
            <div className="panel"><h3>Recent activity</h3>{recent.length ? <div className="recent-list">{recent.map(e=><div className="recent-row" key={e.id}><div><strong>{e.note || e.category}</strong><span>{fmtDate(e.date)} · {e.group_id ? groupById[e.group_id]?.name || 'Group' : 'Personal'}</span></div><div className="amount"><b>{money(myShare(e))}</b>{e.group_id && <span>of {money(e.amount_cents)}</span>}</div></div>)}</div> : <p className="muted">Nothing logged this month.</p>}
              <button className="text-button" onClick={()=>setTab('expenses')}>Add or view all expenses →</button></div>
          </div>
        </div>;
      })()}
      {tab==='expenses' && <div className="content split-layout"><section className="panel sticky"><h2>{editing?'Edit expense':'Add an expense'}</h2><p>Enter a personal purchase or attach it to a group to split it equally.</p><form className="stack" onSubmit={saveExpense}>
        <label>Amount<div className="money-input"><span>$</span><input required inputMode="decimal" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="24.50"/></div></label>
        <label>Date<input required type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
        <label>Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{(CATEGORIES.includes(form.category)?CATEGORIES:[...CATEGORIES,form.category]).map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Split with<select value={form.group_id} onChange={e=>setForm({...form,group_id:e.target.value})}><option value="">Nobody — personal expense</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name} ({g.members.length} people, split equally)</option>)}</select></label>
        {form.group_id && toCents(form.amount) && (() => { const g = groupById[Number(form.group_id)]; const n = g?.members.length || 1; const c = toCents(form.amount); return <div className="split-preview">Split {n} ways: <b>{money(Math.floor(c/n))}</b> each{c % n ? ` (+1¢ for ${c % n} of them)` : ''}</div>; })()}
        <label>Note<input maxLength={500} value={form.note} onChange={e=>setForm({...form,note:e.target.value})} placeholder="Groceries for the apartment"/></label>
        <button className="primary" type="submit" disabled={busy}>{busy?'Saving…':editing?'Save changes':'Save expense'} <span>→</span></button>{editing && <button type="button" className="text-button" onClick={()=>{setEditing(null);setForm(emptyForm())}}>Cancel edit</button>}</form>
      </section><section className="panel"><div className="list-head"><div><h2>Expense history</h2><p>Only expenses you're allowed to see appear here.</p></div>
        <div className="filter" role="group" aria-label="Filter expenses">{[['all','All'],['personal','Personal'],['group','Groups']].map(([id,label])=><button key={id} type="button" className={filter===id?'on':''} onClick={()=>setFilter(id)}>{label}</button>)}</div></div>
        {visibleExpenses.length ? <div className="expense-list">{visibleExpenses.map(e=>{ const mine = e.paid_by===user.id; return <article className={`expense-row${editing===e.id?' editing':''}`} key={e.id}><div className="expense-main">
          <div className="expense-title"><strong>{e.note || e.category}</strong><b>{money(e.amount_cents)}</b></div>
          <span><i className={`tag ${e.group_id?'group':''}`}>{e.group_id ? groupById[e.group_id]?.name || 'Group' : 'Personal'}</i>{e.category} · {fmtDate(e.date)}{e.group_id ? ` · Paid by ${nameOf(e.paid_by)}` : ''}</span>
          {e.splits.length>0 && <small>Split: {e.splits.map(s=><span key={s.user_id} className={s.user_id===user.id?'me':''}>{nameOf(s.user_id)} {money(s.share_cents)}</span>)}</small>}</div>
          {mine ? <div className="row-actions"><button onClick={()=>editExpense(e)} disabled={busy}>Edit</button><button onClick={()=>deleteExpense(e)} className="danger" disabled={busy}>Delete</button></div> : <div className="row-actions"><span className="view-only" title="Only the person who paid can edit">View only</span></div>}
        </article>; })}</div> : <p className="muted">{expenses.length ? 'No expenses match this filter.' : 'No expenses yet. Create your first one on the left.'}</p>}</section></div>}
      {tab==='groups' && <div className="content"><div className="section-head"><div><h2>Your groups</h2><p>Create a group, add roommates who have registered, and shared expenses split equally.</p></div></div><form className="inline-form panel" onSubmit={createGroup}><label>New group name<input required value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="Apartment 4B"/></label><button className="primary compact" type="submit" disabled={busy}>Create group <span>→</span></button></form>
        <div className="group-grid">{groups.map(g=>{ const st = groupStats(g); return <article className="panel group-card" key={g.id}><div className="group-head"><h3>{g.name}</h3><span className="pill">{g.members.length} member{g.members.length!==1?'s':''}</span></div>
          <div className="group-stats"><div><span>Spent together</span><b>{money(st.total)}</b></div><div><span>Your share</span><b>{money(st.mine)}</b></div><div><span>Expenses</span><b>{st.count}</b></div></div>
          <div className="member-list">{g.members.map(m=><span key={m.id} className={`member-chip${m.id===user.id?' me':''}`}><i>{m.name.split(' ').map(x=>x[0]).slice(0,2).join('')}</i>{m.id===user.id?'You':m.name}{m.id===g.owner_id?' · owner':''}</span>)}</div>
          {g.owner_id===user.id ? <form onSubmit={e=>addMember(e,g)} className="stack add-member"><label>Add a registered roommate by email<input required type="email" placeholder="roommate@uconn.edu" value={memberEmails[g.id]||''} onChange={e=>setMemberEmails({...memberEmails,[g.id]:e.target.value})}/></label><button className="outline" type="submit" disabled={busy}>Add member</button></form> : <p className="fine">Only the owner, {nameOf(g.owner_id)}, can add members.</p>}</article>; })}</div>{!groups.length && <div className="panel"><p className="muted">You have no groups yet. Create your first group above.</p></div>}</div>}
      <div className="roadmap">WEEK 2: expense CRUD · first dashboard · groups and equal splits. &nbsp; COMING NEXT: settle-up, budgets, receipt scanning and payment flags.</div>
    </section>}
    <footer><span>CSE 4095 · Agentic Programming</span><span>LedgerSplit MVP · Week 2 milestone</span></footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
