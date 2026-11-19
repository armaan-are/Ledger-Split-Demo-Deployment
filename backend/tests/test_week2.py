from datetime import date


def register(client, name, email):
    resp = client.post('/api/auth/register', json={'name': name, 'email': email, 'password': 'safe-password-123'})
    assert resp.status_code == 201, resp.text
    return resp.json()['id']


def expense(amount=1234, group_id=None, category='Food', note='Lunch'):
    return {'amount_cents': amount, 'date': '2026-11-17', 'category': category,
            'note': note, 'group_id': group_id}


def test_private_expense_crud_and_dashboard(client):
    assert client.get('/api/expenses').status_code == 401
    register(client, 'Sam', 'sam@example.com')
    created = client.post('/api/expenses', json=expense())
    assert created.status_code == 201, created.text
    eid = created.json()['id']
    assert created.json()['splits'] == []
    assert len(client.get('/api/expenses').json()) == 1
    assert client.get('/api/expenses/'+str(eid)).status_code == 200
    updated = client.put(f'/api/expenses/{eid}', json=expense(amount=2500, category='Travel'))
    assert updated.status_code == 200, updated.text
    assert updated.json()['amount_cents'] == 2500
    dash = client.get('/api/dashboard?month=2026-11')
    assert dash.status_code == 200, dash.text
    assert dash.json()['personal_spend_cents'] == 2500
    assert dash.json()['categories'] == [{'category': 'Travel', 'amount_cents': 2500}]
    assert client.delete(f'/api/expenses/{eid}').status_code == 204
    assert client.get(f'/api/expenses/{eid}').status_code == 404
    assert client.get('/api/dashboard?month=2026-11').json()['expense_count'] == 0


def test_cross_account_isolation(client):
    register(client, 'Sam', 'sam@example.com')
    eid = client.post('/api/expenses', json=expense()).json()['id']
    client.post('/api/auth/logout')
    register(client, 'Jo', 'jo@example.com')
    assert client.get('/api/expenses').json() == []
    assert client.get(f'/api/expenses/{eid}').status_code == 404
    assert client.put(f'/api/expenses/{eid}', json=expense()).status_code == 404
    assert client.delete(f'/api/expenses/{eid}').status_code == 404


def test_groups_and_equal_split_rounding(client):
    sam_id = register(client, 'Sam', 'sam@example.com')
    group = client.post('/api/groups', json={'name': 'Apartment 4B'})
    assert group.status_code == 201, group.text
    group_id = group.json()['id']
    client.post('/api/auth/logout')
    jo_id = register(client, 'Jo', 'jo@example.com')
    assert client.get(f'/api/groups/{group_id}').status_code == 404
    assert client.post('/api/expenses', json=expense(group_id=group_id)).status_code == 404
    assert client.get('/api/groups').json() == []
    client.post('/api/auth/logout')
    assert client.post('/api/auth/login', json={'email': 'sam@example.com', 'password':'safe-password-123'}).status_code == 200
    assert client.post(f'/api/groups/{group_id}/members', json={'email': 'jo@example.com'}).status_code == 200
    assert client.post(f'/api/groups/{group_id}/members', json={'email': 'jo@example.com'}).status_code == 409
    created = client.post('/api/expenses', json=expense(amount=1001, group_id=group_id))
    assert created.status_code == 201, created.text
    eid = created.json()['id']
    assert created.json()['splits'] == [{'user_id':sam_id,'share_cents':501}, {'user_id':jo_id,'share_cents':500}]
    assert sum(s['share_cents'] for s in created.json()['splits']) == 1001
    # Editing a group expense should replace the split rows transactionally.
    updated = client.put(f'/api/expenses/{eid}', json=expense(amount=2003, group_id=group_id))
    assert updated.status_code == 200, updated.text
    assert sum(s['share_cents'] for s in updated.json()['splits']) == 2003
    assert client.get('/api/dashboard?month=2026-11').json()['shared_spend_cents'] == 1002
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'email': 'jo@example.com', 'password':'safe-password-123'})
    assert len(client.get('/api/expenses').json()) == 1
    assert client.get('/api/dashboard?month=2026-11').json()['shared_spend_cents'] == 1001
    assert client.put(f'/api/expenses/{eid}', json=expense(group_id=group_id)).status_code == 403
    assert client.delete(f'/api/expenses/{eid}').status_code == 403
    assert client.post(f'/api/groups/{group_id}/members', json={'email': 'other@example.com'}).status_code == 403


def test_validation_and_group_visibility(client):
    register(client, 'Sam', 'sam@example.com')
    for bad in [expense(amount=0), expense(amount=-5), expense(category='   '), expense(group_id=999)]:
        assert client.post('/api/expenses', json=bad).status_code in (404, 422)
    assert client.get('/api/dashboard?month=2026-13').status_code == 422
    assert client.get('/api/dashboard?month=incorrect').status_code == 422
    assert client.post('/api/groups', json={'name':'  '}).status_code == 422
